import {expect, test, type Locator, type Page} from '@playwright/test';

// Issue 2026-12-16-FE-api-page-load-cards: how /api opens. Scalar draws its page in several passes; the reader must see
// one page that stays still, and something other than an empty screen while the 3.7 MB script loads.

const API = '/api';
const LOADING = 'Loading the API reference…';
const FAILED = 'The API reference could not be loaded.';
const GOOD_CLS = 0.1; // web.dev: "good" is 0.1 or less

const title = (page: Page) => page.getByRole('heading', {name: 'TDocs API', level: 1});
/** True once the reader can see the element: nothing around it is transparent any more (Playwright calls opacity 0 visible). */
const shown = (locator: Locator) =>
  locator.evaluate((el) => {
    for (let node: Element | null = el; node; node = node.parentElement) if (getComputedStyle(node).opacity === '0') return false;
    return true;
  });
const loading = (page: Page) => page.getByRole('status').filter({hasText: LOADING});

/** Records every layout shift from the first paint on, the way Chrome scores them. */
const recordShifts = (page: Page) =>
  page.addInitScript(() => {
    const shifts: number[] = [];
    (window as unknown as {shifts: number[]}).shifts = shifts;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & {value: number; hadRecentInput: boolean}>) {
        if (!entry.hadRecentInput) shifts.push(entry.value);
      }
    }).observe({type: 'layout-shift', buffered: true});
  });

const totalShift = (page: Page) => page.evaluate(() => (window as unknown as {shifts: number[]}).shifts.reduce((sum, value) => sum + value, 0));

/** Holds the Scalar script back until the returned function is called. */
async function holdScript(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/standalone.js', async (route) => {
    await held;
    await route.continue();
  });
  return () => release();
}

test('checker: the recorder sees a shift when something is pushed down', async ({page}) => {
  await recordShifts(page);
  await page.goto('/docs/getting-started/introduction');
  await expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});
  await page.evaluate(() => {
    const block = document.createElement('div');
    block.style.height = '400px';
    document.querySelector('.theme-doc-markdown')!.prepend(block);
  });
  await expect.poll(() => totalShift(page)).toBeGreaterThan(GOOD_CLS);
});

for (const [what, size, path, heading] of [
  ['on a desktop screen', {width: 1440, height: 1086}, API, 'TDocs API'],
  ['on a phone', {width: 390, height: 844}, API, 'TDocs API'],
  ['through the link of one operation', {width: 1440, height: 1086}, `${API}#tag/users/POST/users`, 'Create user'],
] as const) {
  test(`opening /api ${what} does not push content around (CLS below ${GOOD_CLS})`, async ({page}) => {
    await page.setViewportSize(size);
    await recordShifts(page);
    await page.goto(path);
    await expect(page.getByRole('heading', {name: heading, exact: true})).toBeInViewport({timeout: 20_000});
    await page.waitForTimeout(1500); // Scalar's own drawing passes end within ~200 ms; anything later counts too
    expect(await totalShift(page)).toBeLessThan(GOOD_CLS);
  });
}

test('while the script loads the page says so and the footer stays below the first screen; then the message goes', async ({page}) => {
  const release = await holdScript(page);
  await page.goto(API);
  await expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});
  await expect(loading(page)).toBeVisible();
  const footerTop = await page.locator('footer.footer').evaluate((el) => el.getBoundingClientRect().top);
  expect(footerTop).toBeGreaterThanOrEqual(1086);
  release();
  await expect(title(page)).toBeVisible({timeout: 20_000});
  await expect(loading(page)).toHaveCount(0);
  expect(await shown(title(page))).toBe(true);
});

test('the loading message is in the HTML file, so it shows before any JavaScript runs', async ({request}) => {
  expect(await (await request.get(API)).text()).toContain(LOADING);
});

test('when the script cannot be loaded only the error is left, not the loading message', async ({page}) => {
  await page.route('**/standalone.js', (route) => route.fulfill({status: 404, body: 'missing'}));
  await page.goto(API);
  await expect(page.getByRole('alert')).toHaveText(FAILED, {timeout: 20_000});
  await expect(loading(page)).toHaveCount(0);
});

// Issue 2026-12-16-FE-package-release-0-2-0: an empty or cut-off script still "loads", it just leaves no window.Scalar.
const leaveAndReturn = async (page: Page) => {
  await page.locator('.navbar').getByRole('link', {name: 'Docs', exact: true}).click();
  await expect(page.locator('.theme-doc-markdown h1')).toBeVisible();
  await page.locator('.navbar').getByRole('link', {name: 'API', exact: true}).click();
};

test('a script that arrived empty is fetched again on the next visit', async ({page}) => {
  let visits = 0;
  await page.route('**/standalone.js', (route) => (++visits === 1 ? route.fulfill({contentType: 'text/javascript', body: ''}) : route.continue()));
  await page.goto(API);
  await expect(page.getByRole('alert')).toHaveText(FAILED, {timeout: 20_000});
  await leaveAndReturn(page);
  await expect(title(page)).toBeVisible({timeout: 20_000});
  await expect(loading(page)).toHaveCount(0);
  expect(visits).toBe(2);
});

test('a script that is still broken on the next visit gives the error again, not an endless loading message', async ({page}) => {
  await page.route('**/standalone.js', (route) => route.fulfill({contentType: 'text/javascript', body: 'window.Scal'}));
  await page.goto(API);
  await expect(page.getByRole('alert')).toHaveText(FAILED, {timeout: 20_000});
  await leaveAndReturn(page);
  await expect(page.getByRole('alert')).toHaveText(FAILED, {timeout: 20_000});
  await expect(loading(page)).toHaveCount(0);
});

test('a page whose height never settles is shown anyway, after about two seconds', async ({page}) => {
  await page.addInitScript(() => {
    let tall = false;
    setInterval(() => {
      const app = document.querySelector<HTMLElement>('.scalar-app');
      if (!app) return;
      (window as unknown as {mountedAt?: number}).mountedAt ??= performance.now();
      tall = !tall;
      app.style.paddingBottom = tall ? '40px' : '0px';
    }, 30);
  });
  await page.goto(API);
  await expect(title(page)).toBeVisible({timeout: 20_000});
  await expect.poll(() => shown(title(page)), {timeout: 10_000, intervals: [50]}).toBe(true);
  const hiddenFor = await page.evaluate(() => performance.now() - (window as unknown as {mountedAt: number}).mountedAt);
  expect(hiddenFor, 'it did wait for the page to settle').toBeGreaterThan(1500);
  expect(hiddenFor).toBeLessThan(5000);
});

test('the link of one operation still lands on that operation, with the keyboard focus on it', async ({page}) => {
  await page.goto(`${API}#tag/users/POST/users`);
  const operation = page.locator('section[id$="/tag/users/POST/users"]');
  await expect(operation.getByRole('heading', {name: 'Create user'})).toBeInViewport({timeout: 20_000});
  await expect(loading(page)).toHaveCount(0);
  await expect(operation).toBeFocused();
});

test('opening /api leaves the console clean', async ({page}) => {
  const messages: string[] = [];
  page.on('console', (message) => ['warning', 'error'].includes(message.type()) && messages.push(message.text()));
  page.on('pageerror', (error) => messages.push(error.message));
  await page.goto(API);
  await expect(title(page)).toBeVisible({timeout: 20_000});
  await page.waitForTimeout(500);
  expect(messages).toEqual([]);
});
