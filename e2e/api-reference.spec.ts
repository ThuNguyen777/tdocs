import {expect, test, type Page, type Request} from '@playwright/test';

// Issue 0015: Scalar renders the sample OpenAPI document on /api, inside the site shell, with nothing leaving the site.
// Expected labels come from the sample file website/openapi/tdocs.yaml (written from the API mockup), typed by hand here.
// Two-tab colour-mode sync (edge case E8) is the existing issue 0012 suite; it runs unchanged in `npm run verify`.

const API = '/api';
const INTRO = '/docs/getting-started/introduction';
const GROUPS = ['Users', 'Wallet', 'WebSocket'];
const USER_PARAMS = ['page', 'limit', 'status', 'search'];
/** Scalar prefixes element ids with its document slug (`api-1/tag/…`) while the URL hash stays `#tag/…`. */
const listUsers = (page: Page) => page.locator('section[id$="/tag/users/GET/users"]');

const reference = (page: Page) => page.locator('.scalar-api-reference');
const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});
/** Scalar draws in the browser after hydration and after its 3.8 MB script is parsed. */
const rendered = async (page: Page) => {
  await hydrated(page);
  await expect(reference(page)).toHaveCount(1, {timeout: 20_000});
  await expect(page.getByRole('heading', {name: 'TDocs API', level: 1})).toBeVisible({timeout: 20_000});
};
const sidebar = (page: Page) => page.locator('.scalar-api-reference .t-doc__sidebar, .scalar-api-reference nav').first();

/** Aborts every request that is not for this site, and remembers it: "no internet" plus a list of what tried to leave. */
async function blockInternet(page: Page, baseURL: string) {
  const left: string[] = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(baseURL) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
    left.push(url);
    return route.abort('internetdisconnected');
  });
  return left;
}

test('A2: /api shows the sample document with its three groups, and no Matches or Bets (user 2026-09-17)', async ({page}) => {
  await page.goto(API);
  await rendered(page);
  for (const group of GROUPS) await expect(sidebar(page).getByText(group, {exact: true})).toBeVisible();
  await expect(sidebar(page).getByText(/^(Matches|Bets)$/)).toHaveCount(0);
});

test('A2: clicking "List users" scrolls to it and shows its four query parameters', async ({page}) => {
  await page.goto(API);
  await rendered(page);
  await sidebar(page).getByText('List users', {exact: true}).click();
  await expect(page).toHaveURL(/#tag\/users\/GET\/users$/);
  const operation = listUsers(page);
  await expect(operation.getByRole('heading', {name: 'List users'})).toBeInViewport();
  for (const name of USER_PARAMS) await expect(operation.getByText(name, {exact: true}).first()).toBeVisible();
});

test('A3: the page keeps the site navbar and footer, with "API" active', async ({page}) => {
  await page.goto(API);
  await rendered(page);
  await expect(page.locator('.navbar__items:not(.navbar__items--right) a.navbar__link--active')).toHaveText(['API']);
  await expect(page.locator('footer.footer')).toBeVisible();
});

test('A4: the navbar still has exactly the six site links, no "Scalar"', async ({page}) => {
  await page.goto(API);
  await rendered(page);
  await expect(page.locator('.navbar__items:not(.navbar__items--right) a.navbar__link')).toHaveText(['Docs', 'API', 'Architecture', 'Database', 'Workflows', 'Guides']);
});

test('A5: opening the page, an operation and its code sample sends nothing outside the site', async ({page, baseURL}) => {
  const left = await blockInternet(page, baseURL!);
  await page.goto(API);
  await rendered(page);
  await sidebar(page).getByText('List users', {exact: true}).click();
  await listUsers(page).getByRole('button', {name: /A list of users/}).click();
  await listUsers(page).getByRole('button', {name: 'Shell Curl'}).click();
  await page.keyboard.press('Escape');
  // Asserting that nothing happens needs a quiet period; Scalar's AI agent fired its requests within ~1 s of load (notes 0015).
  await page.waitForTimeout(3_000);
  expect(left).toEqual([]);
});

test('A6 + E6: with the internet cut off the reference still renders in full', async ({page, baseURL}) => {
  await blockInternet(page, baseURL!);
  const errors: string[] = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.goto(API);
  await rendered(page);
  for (const group of GROUPS) await expect(sidebar(page).getByText(group, {exact: true})).toBeVisible();
  expect(errors).toEqual([]);
});

// The test-request button came back in issue 0019 (e2e/api-test-request.spec.ts); the other three stay off.
test('M4: no Scalar service button, AI agent or "Powered by Scalar"', async ({page}) => {
  await page.goto(`${API}#tag/users/GET/users`);
  await rendered(page);
  for (const text of ['Open API Client', 'Ask AI', 'Powered by Scalar']) {
    await expect(page.getByText(text)).toBeHidden();
  }
});

test('A7: the site dark toggle turns the reference dark, and back', async ({page}) => {
  await page.goto(API);
  await rendered(page);
  /** The colour the reader sees behind the reference: its own fill, or the first filled ancestor (0016 made it transparent). */
  const background = () =>
    reference(page).evaluate((el) => {
      for (let node: Element | null = el; node; node = node.parentElement) {
        const bg = getComputedStyle(node).backgroundColor;
        if (bg !== 'rgba(0, 0, 0, 0)') return bg;
      }
      return 'none';
    });
  /** The dark app background as the browser resolves it, so the test never hard-codes the token value. */
  const appBackground = () =>
    page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('div'));
      probe.style.background = 'var(--color-bg-app)';
      const value = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return value;
    });
  const toggle = page.locator('.navbar').getByRole('button', {name: /^Switch to (dark|light) mode$/});

  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const dark = await appBackground();
  expect(dark).not.toBe('rgb(255, 255, 255)');
  expect(await background()).toBe(dark);

  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await background()).not.toBe(dark);
});

test('E2: the self-hosted script renders a document with no endpoints without errors', async ({page}) => {
  await page.goto(API);
  await rendered(page);
  const scriptSrc = await page.locator('script[data-scalar-api-reference]').getAttribute('src');
  // A fresh document on the site's origin with nothing but the self-hosted script; errors are collected from here on.
  await page.route('**/scalar-empty-document.html', (route) => route.fulfill({contentType: 'text/html', body: '<!doctype html><title>empty</title>'}));
  await page.goto('/scalar-empty-document.html');
  const errors: string[] = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setContent('<div id="empty"></div>');
  await page.addScriptTag({url: scriptSrc!});
  await page.evaluate(() =>
    (window as unknown as {Scalar: {createApiReference: (el: Element, c: object) => void}}).Scalar.createApiReference(document.getElementById('empty')!, {
      content: {openapi: '3.1.0', info: {title: 'Empty API', version: 'v1'}, paths: {}},
      agent: {disabled: true},
      telemetry: false,
      withDefaultFonts: false,
    }),
  );
  await expect(page.getByRole('heading', {name: 'Empty API', level: 1})).toBeVisible({timeout: 20_000});
  expect(errors).toEqual([]);
});

test('E3: a deep link survives a reload', async ({page}) => {
  await page.goto(`${API}#tag/users/GET/users`);
  await rendered(page);
  await page.reload();
  await rendered(page);
  await expect(listUsers(page).getByRole('heading', {name: 'List users'})).toBeInViewport({timeout: 20_000});
});

test('E4: going to the API page twice without a reload draws one reference and loads the script once', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  const navbar = page.locator('.navbar__items:not(.navbar__items--right)');
  await navbar.getByRole('link', {name: 'API', exact: true}).click();
  await rendered(page);
  await navbar.getByRole('link', {name: 'Docs', exact: true}).click();
  await expect(reference(page)).toHaveCount(0);
  await navbar.getByRole('link', {name: 'API', exact: true}).click();
  await rendered(page);
  await expect(reference(page)).toHaveCount(1);
  await expect(page.locator('script[data-scalar-api-reference]')).toHaveCount(1);
});

test('E4: leaving the API page tears Scalar down, so its document listeners do not pile up per visit', async ({page}) => {
  // Measured (notes 0015): with teardown the document holds 81 listeners on every visit; without it 81 → 158 → 235.
  const cdp = await page.context().newCDPSession(page);
  const documentListeners = async () => {
    const {result} = await cdp.send('Runtime.evaluate', {expression: 'document'});
    const {listeners} = await cdp.send('DOMDebugger.getEventListeners', {objectId: result.objectId!});
    return listeners.length;
  };
  await page.goto(INTRO);
  await hydrated(page);
  const navbar = page.locator('.navbar__items:not(.navbar__items--right)');
  const visitApi = async () => {
    await navbar.getByRole('link', {name: 'API', exact: true}).click();
    await rendered(page);
    await expect(sidebar(page).getByText('Users', {exact: true})).toBeVisible();
    return documentListeners();
  };
  const first = await visitApi();
  await navbar.getByRole('link', {name: 'Docs', exact: true}).click();
  await expect(reference(page)).toHaveCount(0);
  const second = await visitApi();
  expect(second).toBe(first);
});

test('E7: a docs page does not download the Scalar script', async ({page}) => {
  const scripts: string[] = [];
  page.on('request', (request: Request) => request.url().includes('standalone') && scripts.push(request.url()));
  await page.goto(INTRO);
  await hydrated(page);
  await page.waitForLoadState('networkidle');
  expect(scripts).toEqual([]);
});

test('E9: when the script cannot be loaded, the page says so instead of staying blank', async ({page}) => {
  await page.route('**/standalone.js', (route) => route.fulfill({status: 404, body: 'missing'}));
  await page.goto(API);
  await hydrated(page);
  await expect(page.getByRole('alert')).toHaveText('The API reference could not be loaded.', {timeout: 20_000});
  await expect(reference(page)).toHaveCount(0);
});

test('E10: when Scalar refuses the configuration, the page says so instead of staying blank', async ({page}) => {
  // Same message as a failed script load for any error while handing Scalar its configuration — for example function
  // options under a Content-Security-Policy without 'unsafe-eval'. The reason stays in the console.
  await page.addInitScript(() => {
    let wrapped: unknown;
    Object.defineProperty(window, 'Scalar', {
      configurable: true,
      get: () => wrapped,
      set: (real: object) => {
        wrapped = {
          ...real,
          createApiReference: () => {
            throw new Error('configuration refused (test)');
          },
        };
      },
    });
  });
  const consoleErrors: string[] = [];
  page.on('console', (message) => message.type() === 'error' && consoleErrors.push(message.text()));
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(API);
  await hydrated(page);
  await expect(page.getByRole('alert')).toHaveText('The API reference could not be loaded.', {timeout: 20_000});
  await expect(reference(page)).toHaveCount(0);
  expect(consoleErrors.some((text) => text.includes('configuration refused (test)'))).toBe(true);
  expect(pageErrors).toEqual([]);
});
