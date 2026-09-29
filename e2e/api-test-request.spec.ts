import {expect, test, type Page, type Route} from '@playwright/test';

// Issue 0019: the "Test Request" button on /api opens Scalar's request dialog, and "Send" goes straight from the browser
// to the server named in openapi/tdocs.yaml — never through a Scalar host. That server does not exist, so every test
// that sends answers it with `page.route`.

const API = '/api';
const SERVER = 'https://api.tdocs.co';

const reference = (page: Page) => page.locator('.scalar-api-reference');
const operation = (page: Page, id: string) => page.locator(`section[id$="/tag/users/${id}"]`);
const sidebar = (page: Page) => page.locator('.scalar-api-reference .t-doc__sidebar');
const dialog = (page: Page) => page.getByRole('dialog').filter({visible: true});
const sendButton = (page: Page) => dialog(page).locator('button[data-addressbar-action="send"]').filter({visible: true});

const rendered = async (page: Page) => {
  await expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});
  await expect(reference(page)).toHaveCount(1, {timeout: 20_000});
  await expect(page.getByRole('heading', {name: 'TDocs API', level: 1})).toBeVisible({timeout: 20_000});
};

/** Every request for a host other than the site, in the order the browser made them. */
function outsideRequests(page: Page, baseURL: string) {
  const seen: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !url.startsWith(baseURL)) seen.push(`${request.method()} ${url}`);
  });
  return seen;
}

/** Answers every request that leaves the site; the handler decides how. */
const answerOutside = (page: Page, baseURL: string, handler: (route: Route) => Promise<void>) =>
  page.route((url) => /^https?:$/.test(url.protocol) && !url.href.startsWith(baseURL), handler);

const json = (status: number, body: unknown) => (route: Route) =>
  route.fulfill({status, contentType: 'application/json', headers: {'access-control-allow-origin': '*'}, body: JSON.stringify(body)});

/** Opens the dialog from an operation card and waits until it shows that operation (not Scalar's empty state). */
async function openDialog(page: Page, id: string, path: string) {
  await operation(page, id).getByRole('button', {name: /^Test Request/}).click();
  await expect(sendButton(page)).toContainText(`Send get request to ${SERVER}${path}`, {timeout: 10_000});
}

/** A colour token as the browser resolves it, so no test hard-codes a token value. */
const tokenColor = (page: Page, token: string) =>
  page.evaluate((name) => {
    const probe = document.body.appendChild(document.createElement('div'));
    probe.style.color = `var(${name})`;
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, token);

// ---------------------------------------------------------------- the button (A1, A5)

test('A1: the "List users" card has exactly one Test Request button', async ({page}) => {
  await page.goto(API);
  await rendered(page);
  await expect(operation(page, 'GET/users').getByRole('button', {name: /^Test Request/})).toHaveCount(1);
});

test('A5: the Test Request button is filled with the dark button tokens', async ({page}) => {
  await page.goto(API);
  await rendered(page);
  const button = operation(page, 'GET/users').getByRole('button', {name: /^Test Request/});
  // The label the reader sees is the inner span; the <button> itself keeps an inherited colour it never paints with.
  const style = await button.evaluate((el) => ({
    bg: getComputedStyle(el).backgroundColor,
    color: getComputedStyle(el.querySelector('span:not(.screenreader-only)')!).color,
  }));
  expect(style).toEqual({bg: await tokenColor(page, '--btn-dark-bg'), color: await tokenColor(page, '--btn-dark-color')});
});

// ---------------------------------------------------------------- sending (A2, A3, A4, E1, E2, E4, E5)

test('A2 + A3: Send goes once, straight to the document server, and shows the 200 answer', async ({page, baseURL}) => {
  const outside = outsideRequests(page, baseURL!);
  await answerOutside(page, baseURL!, json(200, {data: []}));
  await page.goto(API);
  await rendered(page);
  await openDialog(page, 'GET/users', '/users');
  expect(outside, 'opening the dialog must not reach outside the site').toEqual([]);

  await sendButton(page).click();
  await expect(dialog(page)).toContainText('200 OK');
  // Exactly one request, to the document server: a proxy would show up here as a different host.
  expect(outside).toEqual([`GET ${SERVER}/users`]);
});

test('E2: a 500 from the server is shown as "500 Internal Server Error"', async ({page, baseURL}) => {
  await answerOutside(page, baseURL!, json(500, {error: 'boom'}));
  await page.goto(API);
  await rendered(page);
  await openDialog(page, 'GET/users', '/users');
  await sendButton(page).click();
  await expect(dialog(page)).toContainText('500 Internal Server Error');
});

test('A4 + E1: with no network the dialog says "Failed to fetch" and nothing is thrown uncaught', async ({page, baseURL}) => {
  const thrown: string[] = [];
  page.on('pageerror', (error) => thrown.push(error.message));
  await answerOutside(page, baseURL!, (route) => route.abort('internetdisconnected'));
  await page.goto(API);
  await rendered(page);
  await openDialog(page, 'GET/users', '/users');
  await sendButton(page).click();
  await expect(page.getByText('Failed to fetch').first()).toBeVisible();
  expect(thrown).toEqual([]);
  // The page is still usable: the dialog stays open on the same operation.
  await expect(sendButton(page)).toContainText(`Send get request to ${SERVER}/users`);
});

test('E4: a path parameter is filled from the example value', async ({page, baseURL}) => {
  const outside = outsideRequests(page, baseURL!);
  await answerOutside(page, baseURL!, json(200, {id: 'usr_123456'}));
  await page.goto(API);
  await rendered(page);
  await sidebar(page).getByText('Get user', {exact: true}).click();
  await operation(page, 'GET/users/{id}').getByRole('button', {name: /^Test Request/}).click();
  await expect(sendButton(page)).toBeVisible({timeout: 10_000});
  await sendButton(page).click();
  await expect(dialog(page)).toContainText('200 OK');
  expect(outside).toEqual([`GET ${SERVER}/users/usr_123456`]);
});

test('E5: sending twice makes two direct requests', async ({page, baseURL}) => {
  const outside = outsideRequests(page, baseURL!);
  await answerOutside(page, baseURL!, json(200, {data: []}));
  await page.goto(API);
  await rendered(page);
  await openDialog(page, 'GET/users', '/users');
  await sendButton(page).click();
  await expect(dialog(page)).toContainText('200 OK');
  await sendButton(page).click();
  await expect.poll(() => outside.length).toBe(2);
  expect(outside).toEqual([`GET ${SERVER}/users`, `GET ${SERVER}/users`]);
});

// ---------------------------------------------------------------- the site navbar (A11, A12)

test('A11: the open dialog sits above the site navbar, so its Send button and top edge take the clicks', async ({page}) => {
  await page.goto(API);
  await rendered(page);
  await openDialog(page, 'GET/users', '/users');
  const box = (await dialog(page).boundingBox())!;
  const send = (await sendButton(page).boundingBox())!;
  const hits = await page.evaluate(
    ({send, box}) => {
      const dialog = [...document.querySelectorAll('[role=dialog]')].find((d) => d.getBoundingClientRect().width > 0)!;
      const at = (x: number, y: number) => document.elementFromPoint(x, y);
      const navbar = document.querySelector('.navbar')!.getBoundingClientRect();
      return {
        sendHit: at(send.x + send.width / 2, send.y + send.height / 2)?.closest('[data-addressbar-action="send"]') !== null,
        // A point on the dialog's top strip that the 68px navbar also covers.
        topStripInDialog: dialog.contains(at(box.x + box.width / 2, Math.min(navbar.bottom, box.y + box.height) - 2)),
      };
    },
    {send, box},
  );
  expect(hits).toEqual({sendHit: true, topStripInDialog: true});
});

test('A12: after the dialog closes, the navbar is on top of the scrolled page again', async ({page}) => {
  await page.goto(API);
  await rendered(page);
  await openDialog(page, 'GET/users', '/users');
  await dialog(page).getByRole('button', {name: 'Close Client'}).click();
  await expect(dialog(page)).toHaveCount(0);
  // Scroll so page content passes under the navbar; the navbar's "API" link must still be what a click there hits.
  await page.evaluate(() => window.scrollBy(0, 600));
  const onNavbar = await page.evaluate(() => {
    const link = [...document.querySelectorAll('.navbar a.navbar__link')].find((a) => a.textContent === 'API')!;
    const r = link.getBoundingClientRect();
    return link.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  });
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  expect(onNavbar).toBe(true);
});

// ---------------------------------------------------------------- dark mode and narrow screens (A6, A10)

test.describe('dark mode', () => {
  test.use({colorScheme: 'dark'});

  test('A6: the dialog uses the dark app background and has no white surface', async ({page}) => {
    await page.goto(API);
    await rendered(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await openDialog(page, 'GET/users', '/users');
    const darkApp = await page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('div'));
      probe.style.background = 'var(--color-bg-app)';
      const value = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return value;
    });
    expect(darkApp).not.toBe('rgb(255, 255, 255)');
    const surfaces = await dialog(page).evaluate((el) => ({
      own: getComputedStyle(el).backgroundColor,
      white: [el, ...el.querySelectorAll('*')].filter((n) => getComputedStyle(n).backgroundColor === 'rgb(255, 255, 255)').length,
    }));
    expect(surfaces).toEqual({own: darkApp, white: 0});
  });
});

test.describe('800px wide', () => {
  test.use({viewport: {width: 800, height: 900}});

  test('A10 + E7: the dialog opens inside the window and the page does not scroll sideways', async ({page}) => {
    await page.goto(API);
    await rendered(page);
    await openDialog(page, 'GET/users', '/users');
    const size = await dialog(page).evaluate((el) => ({
      right: el.getBoundingClientRect().right,
      page: document.documentElement.getBoundingClientRect().width,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(size.right).toBeLessThanOrEqual(size.page);
    expect(size.scroll).toBeLessThanOrEqual(size.page);
  });
});

// ---------------------------------------------------------------- known Scalar 1.69.0 defect (A13, E9)

// Loading the page on an operation's own hash and pressing that operation's button opens an empty dialog
// ("Select an operation to view details"). Accepted by the user 2026-09-17 (issue 0019, Q6). `test.fail` keeps this
// recorded: the day a Scalar upgrade fixes it, this test reports "expected to fail but passed" — then remove the mark.
test('A13 + E9: KNOWN SCALAR DEFECT — deep link to an operation, its own button opens an empty dialog', async ({page}) => {
  test.fail();
  await page.goto(`${API}#tag/users/GET/users`);
  await rendered(page);
  await operation(page, 'GET/users').getByRole('button', {name: /^Test Request/}).click();
  await expect(sendButton(page)).toContainText(`Send get request to ${SERVER}/users`, {timeout: 5_000});
});
