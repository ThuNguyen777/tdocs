import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {expect, test, type Page} from '@playwright/test';

// Issue 0011. Expected colours come from the token files themselves: this spec checks that the cascade
// (tokens → Infima → elements) delivers them, not which colours were chosen — dark-palette.test.mjs owns that.
const INTRO = '/docs/getting-started/introduction';

const props = (file: string, block?: RegExp) => {
  // Playwright compiles specs to CommonJS, so __dirname (not import.meta) locates the token files.
  const url = join(__dirname, '..', 'packages', 'docusaurus-theme-tdocs', 'src', 'css', file);
  // A missing file reads as "no values", so the tests fail on colours instead of erroring at load.
  if (!existsSync(url)) return new Map<string, string>();
  let css = readFileSync(url, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  if (block) css = block.exec(css)?.[1] ?? '';
  return new Map([...css.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+);/g)].map((m) => [m[1], m[2].trim()]));
};
const LIGHT = props('tokens.css');
const DARK = props('tokens-dark.css', /html\[data-theme=['"]dark['"]\]\s*\{([^}]*)\}/);

const resolve = (mode: 'light' | 'dark', name: string): string => {
  const value = (mode === 'dark' ? DARK.get(name) : undefined) ?? LIGHT.get(name)!;
  const ref = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value);
  return ref ? resolve(mode, ref[1]) : value;
};

/** '#0E1412' → 'rgb(14, 20, 18)'; 'rgba(…)' passes through with normalised spacing. */
const css = (value: string) => {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) return `rgb(${[0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).join(', ')})`;
  return value.replace(/\s*,\s*/g, ', ').replace(/\(\s*/, '(').replace(/\s*\)/, ')');
};

const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});

const setMode = async (page: Page, mode: 'light' | 'dark') => {
  // Precondition for every dark check: a dark value exists, otherwise "dark" silently equals "light".
  if (mode === 'dark') expect(resolve('dark', '--color-bg-app')).not.toBe(resolve('light', '--color-bg-app'));
  await page.goto(INTRO);
  await hydrated(page);
  // Issue 0012 adds the real switch; until then the attribute is set by hand.
  await page.evaluate((m) => document.documentElement.setAttribute('data-theme', m), mode);
  await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
};

const surfaces = (page: Page) =>
  page.evaluate(() => {
    const bg = (sel: string) => getComputedStyle(document.querySelector(sel)!).backgroundColor;
    return {
      body: bg('body'),
      frame: bg('#__docusaurus'),
      sidebar: bg('.theme-doc-sidebar-container'),
      navbar: bg('.navbar'),
      searchBox: bg('.navbar__search'),
      h1: getComputedStyle(document.querySelector('.theme-doc-markdown h1')!).color,
      paragraph: getComputedStyle(document.querySelector('.theme-doc-markdown p')!).color,
    };
  });

for (const mode of ['dark', 'light'] as const) {
  test(`${mode === 'dark' ? 'A4' : 'A5'}: ${mode} mode surfaces and text take the ${mode} token values`, async ({page}) => {
    await setMode(page, mode);
    expect(await surfaces(page)).toEqual({
      body: css(resolve(mode, '--color-bg-page')),
      frame: css(resolve(mode, '--color-bg-app')),
      sidebar: css(resolve(mode, '--color-bg-sidebar')),
      navbar: css(resolve(mode, '--navbar-bg')),
      searchBox: css(resolve(mode, '--search-bg')),
      h1: css(resolve(mode, '--color-text-primary')),
      paragraph: css(resolve(mode, '--color-text-body')),
    });
  });
}

test('A4 precondition: the dark values really differ from the light ones', () => {
  expect(resolve('dark', '--color-bg-app')).not.toBe(resolve('light', '--color-bg-app'));
  expect(resolve('dark', '--color-text-primary')).not.toBe(resolve('light', '--color-text-primary'));
});

test('A6: the illustration is dimmed in dark mode only', async ({page}) => {
  const filter = () => page.evaluate(() => getComputedStyle(document.querySelector('.main-wrapper')!, '::before').filter);
  await setMode(page, 'light');
  expect(['none', 'brightness(1)']).toContain(await filter());
  await setMode(page, 'dark');
  const dark = await filter();
  const level = Number(/^brightness\(([\d.]+)\)$/.exec(dark)?.[1]);
  expect(level, dark).toBeGreaterThan(0);
  expect(level, dark).toBeLessThan(1);
});

test('E5: the search result list is dark in dark mode', async ({page}) => {
  await setMode(page, 'dark');
  await page.locator('.navbar input.navbar__search-input').fill('Tables');
  const hit = page.locator('.navbar__search [class*="suggestion"]').first();
  await expect(hit).toBeVisible();
  const colours = await hit.evaluate((el) => {
    const menu = el.closest('[class*="dropdownMenu"]') as HTMLElement;
    return {menu: getComputedStyle(menu).backgroundColor, text: getComputedStyle(el).color};
  });
  expect(colours.menu).toBe(css(resolve('dark', '--color-bg-app')));
  expect(colours.text).toBe(css(resolve('dark', '--color-text-body')));
});

for (const mode of ['light', 'dark'] as const) {
  test(`A7: screenshot of Introduction in ${mode} mode for the user's review`, async ({page}, testInfo) => {
    await setMode(page, mode);
    await page.evaluate(() => document.fonts.ready);
    const path = testInfo.outputPath(`introduction-${mode}.png`);
    await page.screenshot({path, fullPage: true});
    await testInfo.attach(mode, {path, contentType: 'image/png'});
  });
}
