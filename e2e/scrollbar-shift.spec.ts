import {expect, test, type Page} from '@playwright/test';

// Issue 0017: going from a short page to a long one must not move the frame.
// Headless Chromium hides scrollbars (`--hide-scrollbars`), which made every page 1440 wide and hid the bug; this file
// launches its own browser with real 15px scrollbars. `launchOptions` is per worker, so it cannot live in an existing file.
test.use({launchOptions: {ignoreDefaultArgs: ['--hide-scrollbars']}});

// Placeholder page, exactly one screen tall at 1440 × 1086 (edge case E5); Configuration and /api are many screens tall.
const SHORT_PAGE = '/docs/getting-started/installation';
const LONG_PAGE = '/docs/getting-started/configuration';
const API = '/api';
const VIEWPORT_HEIGHT = 1086;

const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});

type Shell = {frameLeft: number; frameWidth: number; navRightLeft: number; scrollHeight: number};

async function shell(page: Page): Promise<Shell> {
  await hydrated(page);
  // Scalar renders after hydration and grows the page; its scrollbar only appears once it has.
  if (page.url().includes(API)) await expect(page.locator('.scalar-api-reference .operation-title').first()).toBeVisible({timeout: 20_000});
  return page.evaluate(() => {
    const frame = document.querySelector('#__docusaurus')!.getBoundingClientRect();
    const navRight = document.querySelector('.navbar__items--right')!.getBoundingClientRect();
    return {frameLeft: frame.left, frameWidth: frame.width, navRightLeft: navRight.left, scrollHeight: document.documentElement.scrollHeight};
  });
}

/** The colour actually on screen at one viewport point, read from a screenshot (the scrollbar gutter has no element to ask). */
async function pixel(page: Page, x: number, y: number): Promise<string> {
  const png = await page.screenshot({clip: {x, y, width: 1, height: 1}});
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `rgb(${r}, ${g}, ${b})`;
  }, png.toString('base64'));
}

/** A colour token as the browser resolves it in the current colour mode. */
const token = (page: Page, name: string) =>
  page.evaluate((varName) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = `var(${varName})`;
    document.body.appendChild(probe);
    const out = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return out;
  }, name);

test('precondition: this browser really draws scrollbars that take up room', async ({page}) => {
  await page.goto(LONG_PAGE);
  await hydrated(page);
  expect(await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth)).toBeGreaterThan(0);
});

test('A1 + A2: short page, long page and the API page share one frame box and one navbar right edge', async ({page}) => {
  await page.goto(SHORT_PAGE);
  const short = await shell(page);
  expect(short.scrollHeight, 'short page must not scroll').toBeLessThanOrEqual(VIEWPORT_HEIGHT);

  await page.goto(LONG_PAGE);
  const long = await shell(page);
  expect(long.scrollHeight, 'long page must scroll').toBeGreaterThan(VIEWPORT_HEIGHT);

  await page.goto(API);
  const api = await shell(page);
  expect(api.scrollHeight, 'API page must scroll').toBeGreaterThan(VIEWPORT_HEIGHT);

  for (const [name, other] of [['long page', long], ['API page', api]] as const) {
    expect({frameLeft: other.frameLeft, frameWidth: other.frameWidth}, name).toEqual({frameLeft: short.frameLeft, frameWidth: short.frameWidth});
    expect(other.navRightLeft, `${name}: navbar right items`).toBe(short.navRightLeft);
  }
});

test('E1: clicking from a short page to a long page in the sidebar keeps the frame box', async ({page}) => {
  await page.goto(SHORT_PAGE);
  const before = await shell(page);
  await page.locator('.theme-doc-sidebar-container a.menu__link', {hasText: 'Configuration'}).click();
  await expect(page).toHaveURL(new RegExp(`${LONG_PAGE}/?$`));
  // Wait for the long page to be laid out, so a late scrollbar cannot be missed.
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(VIEWPORT_HEIGHT);
  const after = await shell(page);
  expect({frameLeft: after.frameLeft, frameWidth: after.frameWidth, navRightLeft: after.navRightLeft}).toEqual({
    frameLeft: before.frameLeft,
    frameWidth: before.frameWidth,
    navRightLeft: before.navRightLeft,
  });
});

test('A3: the room kept for the scrollbar does not make a short page scrollable', async ({page}) => {
  await page.goto(SHORT_PAGE);
  const s = await shell(page);
  expect(s.scrollHeight).toBeLessThanOrEqual(VIEWPORT_HEIGHT);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.getBoundingClientRect().width), 'no sideways scroll').toBe(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`A4 / E2 (${scheme}): on a short page the strip kept for the scrollbar carries the app colour`, async ({page}) => {
    await page.emulateMedia({colorScheme: scheme});
    await page.goto(SHORT_PAGE);
    await shell(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    const width = await page.evaluate(() => window.innerWidth);
    // Since issue 0030 the app reaches the window edge, so this strip is the only thing still painted by
    // <html>. Anything but the app colour shows up as a stripe running down the right-hand edge of the page.
    const bgApp = await token(page, '--color-bg-app');
    expect(await token(page, '--color-bg-page'), `${scheme}: --color-bg-page must match --color-bg-app`).toBe(bgApp);
    // 3px in from the window edge: inside the strip, right of everything the page lays out in.
    expect(await pixel(page, width - 3, 500)).toBe(bgApp);
  });
}
