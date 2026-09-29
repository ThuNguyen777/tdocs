import {expect, test, type Page} from '@playwright/test';

// Issue 0004. Expected values are the measured tokens, written out by hand.
const INTRO = '/docs/getting-started/introduction';

/** React replaces server-rendered DOM while it hydrates (up to 15s: a cold, fully parallel run hydrates slowly); anything a test injects before that can vanish. */
const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});

const rootVar = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name);

test('A8: Infima reads the tokens — primary colour, navbar height, sidebar width, h1', async ({page}) => {
  await page.goto(INTRO);
  const h1 = page.locator('article h1');
  const actual = {
    primary: await rootVar(page, '--ifm-color-primary'),
    navbarHeight: (await page.locator('.navbar').boundingBox())?.height,
    sidebarWidth: (await page.locator('.theme-doc-sidebar-container').boundingBox())?.width,
    h1: await h1.evaluate((el) => {
      const s = getComputedStyle(el);
      return {size: s.fontSize, weight: s.fontWeight, color: s.color};
    }),
  };
  expect(actual).toEqual({
    primary: '#2c8d5b',
    navbarHeight: 68,
    sidebarWidth: 256,
    // h1 measured 56px; 46px by the user's call (2026-09-16) — that is the 2K tier. The 1440px test viewport is
    // the Full HD tier (src/css/tokens-responsive.css); e2e/responsive-type.spec.ts checks both.
    h1: {size: '40px', weight: '800', color: 'rgb(15, 23, 42)'},
  });
});

// Issue 0011 replaced the old expectation ("dark mode still shows a white page"): dark mode now has its own token
// values, and Infima must follow them rather than its own dark palette.
test('E1: with dark mode on, Infima follows the dark token values', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  // Issue 0006 locks the site to light, so neither the URL nor storage can reach dark mode any more.
  // Setting the attribute by hand still runs Infima's `html[data-theme='dark']` rules against the tokens.
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  // Precondition: dark mode is really on, otherwise this test proves nothing.
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const state = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const colourOf = (value: string) => {
      const probe = document.createElement('div');
      probe.style.backgroundColor = value;
      document.body.append(probe);
      const colour = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return colour;
    };
    return {
      primary: root.getPropertyValue('--ifm-color-primary').trim().toLowerCase(),
      brand600: root.getPropertyValue('--color-brand-600').trim().toLowerCase(),
      // Infima's own variable, not <html>'s paint: <html> carries the canvas colour since 2026-09-17 (layout-frame.css).
      background: colourOf('var(--ifm-background-color)'),
      bgApp: colourOf('var(--color-bg-app)'),
    };
  });
  // Precondition: the dark token set is loaded (the frame colour is no longer white).
  expect(state.bgApp).not.toBe('rgb(255, 255, 255)');
  expect(state.primary).toBe(state.brand600);
  expect(state.background).toBe(state.bgApp);
});

test('A9 + E5: body text uses self-hosted Inter, code uses self-hosted JetBrains Mono', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  await page.evaluate(() => document.fonts.ready);

  const families = await page.evaluate(() => {
    // No placeholder page has code yet; a real <code> inside the article gets the real cascade.
    const code = document.createElement('code');
    code.textContent = 'const x = 1;';
    document.querySelector('article .theme-doc-markdown')!.appendChild(code);
    return {body: getComputedStyle(document.body).fontFamily, code: getComputedStyle(code).fontFamily};
  });
  expect(families.body.startsWith('"Inter Variable"'), families.body).toBe(true);
  expect(families.code.startsWith('"JetBrains Mono Variable"'), families.code).toBe(true);

  // `document.fonts.check` alone is true for a family with no @font-face at all; `load` must find a real face first.
  const loaded = await page.evaluate(async () => {
    const result: Record<string, {faces: number; check: boolean}> = {};
    for (const font of ['16px "Inter Variable"', '16px "JetBrains Mono Variable"']) {
      const faces = await document.fonts.load(font);
      result[font] = {faces: faces.filter((f) => f.status === 'loaded').length, check: document.fonts.check(font)};
    }
    return result;
  });
  for (const [font, state] of Object.entries(loaded)) {
    expect(state.faces, `${font} loaded faces`).toBeGreaterThan(0);
    expect(state.check, `${font} check`).toBe(true);
  }
});

test('A10: loading a page requests nothing outside the local server', async ({page}) => {
  const external: string[] = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.protocol.startsWith('http') && !['127.0.0.1', 'localhost'].includes(url.hostname)) external.push(req.url());
  });
  await page.goto(INTRO);
  await page.waitForLoadState('networkidle');
  expect(external).toEqual([]);
});
