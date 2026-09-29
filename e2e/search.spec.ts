import {expect, test, type Page} from '@playwright/test';

// Issue 0010: search actually works (local index, @easyops-cn/docusaurus-search-local).
const INTRO = '/docs/getting-started/introduction';

/** React replaces server-rendered DOM while it hydrates (up to 15s: a cold, fully parallel run hydrates slowly); typing before that can be lost. */
const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});
const input = (page: Page) => page.locator('.navbar input.navbar__search-input');
const suggestions = (page: Page) => page.locator('.navbar__search [class*="suggestion"]');

const open = async (page: Page, path = INTRO) => {
  await page.goto(path);
  await hydrated(page);
};

test('A2 + E5: Ctrl+K puts the cursor in the search box, also when pressed twice', async ({page}) => {
  await open(page);
  await page.keyboard.press('Control+k');
  await expect(input(page)).toBeFocused();
  await page.keyboard.press('Control+k');
  await expect(input(page)).toBeFocused();
  await expect(page.locator('.navbar__search')).toHaveCount(1);
});

test('A3: typing "Settlement" suggests Settlement Flow and Enter opens it', async ({page}) => {
  await open(page);
  await input(page).fill('Settlement');
  await expect(suggestions(page).filter({hasText: 'Settlement Flow'}).first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/docs\/workflows\/settlement-flow\/?$/);
});

test('E3: lowercase "settlement" finds the same page', async ({page}) => {
  await open(page);
  await input(page).fill('settlement');
  await expect(suggestions(page).filter({hasText: 'Settlement Flow'}).first()).toBeVisible();
});

test('A4: clicking the first suggestion for "Tables" opens the Tables page', async ({page}) => {
  await open(page);
  await input(page).fill('Tables');
  // One row, not `suggestions()`: that also matches the list wrapper, and a click on the wrapper lands in its middle,
  // on another page's hit once the list is longer than a couple of rows (a long page matches "tables" too).
  const first = page.locator('.navbar__search [role="option"]').first();
  await expect(first).toContainText('Tables');
  await first.click();
  await expect(page).toHaveURL(/\/docs\/database\/tables\/?$/);
});

test('E1: a word that appears nowhere gives no suggestion and no console error', async ({page}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  // Precondition: the index is loaded and search answers, otherwise "no suggestion" proves nothing.
  await input(page).fill('Tables');
  await expect(suggestions(page).first()).toBeVisible();
  await input(page).fill('zzzqqq');
  await expect(suggestions(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('E2: Enter in an empty search box stays on the page', async ({page}) => {
  await open(page);
  await input(page).click();
  await page.keyboard.press('Enter');
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveURL(/\/docs\/getting-started\/introduction\/?$/);
});

test('E4: the API and Guides placeholder pages never show up in suggestions', async ({page}) => {
  await open(page);
  // "placeholder" is on every placeholder page — the 15 docs, and API and Guides if they were indexed.
  // (Searching "Guides" is no use: stemming matches "guide" in the Introduction text.)
  await input(page).fill('placeholder');
  await expect(suggestions(page).first()).toBeVisible();
  await page.waitForTimeout(500);
  // A suggestion reads "<snippet> <page title>"; none may belong to a page titled API or Guides.
  const titles = (await suggestions(page).allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  expect(titles.filter((t) => / (API|Guides)$/.test(t))).toEqual([]);
});

test('A5: loading a page and searching requests nothing outside the local server', async ({page}) => {
  const external: string[] = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.protocol.startsWith('http') && !['127.0.0.1', 'localhost'].includes(url.hostname)) external.push(req.url());
  });
  await open(page);
  await input(page).fill('Deployment');
  await expect(suggestions(page).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(external).toEqual([]);
});

test('E6: at 996px the navbar with search does not overflow', async ({page}) => {
  await page.setViewportSize({width: 996, height: 800});
  await open(page);
  // The page's own width, not the window's: the 15px kept for the scrollbar (issue 0017) is outside it.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.getBoundingClientRect().width)).toBe(0);
});

test('A9: screenshot of the open suggestion list', async ({page}, testInfo) => {
  await open(page);
  await input(page).fill('Flow');
  await expect(suggestions(page).first()).toBeVisible();
  const path = testInfo.outputPath('search-suggestions.png');
  await page.screenshot({path, clip: {x: 700, y: 0, width: 740, height: 520}});
  await testInfo.attach('suggestions', {path, contentType: 'image/png'});
});
