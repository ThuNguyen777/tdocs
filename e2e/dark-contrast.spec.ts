import {expect, test, type Locator, type Page} from '@playwright/test';

// Issue 2026-12-16-FE-tokens-dark-contrast: text in dark mode, measured as the browser paints it.
// tests/dark-palette.test.mjs checks token pairs; a component that combines the wrong two tokens only shows up here.

test.use({colorScheme: 'dark'});

const AA = 4.5; // WCAG AA for normal-size text
const API = '/api';
const INTRO = '/docs/getting-started/introduction';

type Painted = {text: string; background: string; ratio: number};

/** Text colour against what is really behind it: every translucent layer up the tree is composited, like the browser does. */
async function painted(locator: Locator, pseudo?: '::before'): Promise<Painted> {
  await expect(locator).toHaveCount(1);
  return locator.evaluate((el, pse) => {
    const context = Object.assign(document.createElement('canvas'), {width: 1, height: 1}).getContext('2d', {willReadFrequently: true})!;
    const rgba = (colour: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (front: number[], back: number[]) => [0, 1, 2].map((i) => front[i] * front[3] + back[i] * (1 - front[3])).concat(1);
    const luminance = (c: number[]) => {
      const f = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };

    const own = getComputedStyle(el, pse);
    const layers = pse ? [rgba(own.backgroundColor)] : [];
    for (let node: Element | null = el; node && layers.at(-1)?.[3] !== 1; node = node.parentElement) layers.push(rgba(getComputedStyle(node).backgroundColor));
    const background = layers.reduceRight((back, layer) => over(layer, back), [255, 255, 255, 1]);
    const text = over(rgba(own.color), background);
    const [high, low] = [luminance(text), luminance(background)].sort((a, b) => b - a);
    const show = (c: number[]) => `rgb(${c.slice(0, 3).map(Math.round).join(', ')})`;
    return {text: show(text), background: show(background), ratio: Number(((high + 0.05) / (low + 0.05)).toFixed(2))};
  }, pseudo);
}

const expectReadable = (measured: Painted, what: string) =>
  expect(measured.ratio, `${what}: ${measured.text} on ${measured.background}`).toBeGreaterThanOrEqual(AA);

const dark = async (page: Page) => {
  await expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
};

/** No operation hash: Scalar 1.69.0 opens an empty dialog for the operation the page was loaded on (issue 0019). */
async function openApi(page: Page) {
  await page.goto(API);
  await dark(page);
  await expect(page.getByRole('heading', {name: 'List users'})).toBeVisible({timeout: 20_000});
}

const testRequest = (page: Page) => page.locator('section[id$="/tag/users/GET/users"]').getByRole('button', {name: /^Test Request/});
// The label the reader sees is the inner span; the <button> itself keeps an inherited colour it never paints with.
const label = (button: Locator) => button.locator('span:not(.screenreader-only)').first();

// ---------------------------------------------------------------- the measurement itself

test('checker: the measured ratio matches known WCAG values, also through a translucent layer', async ({page}) => {
  await page.setContent(`
    <p id="grey" style="color:#777777;background:#FFFFFF">a</p>
    <div style="background:#000000"><p id="layered" style="color:#FFFFFF;background:rgba(255,255,255,0.5)">b</p></div>`);
  expect(await painted(page.locator('#grey'))).toEqual({text: 'rgb(119, 119, 119)', background: 'rgb(255, 255, 255)', ratio: 4.48});
  expect((await painted(page.locator('#layered'))).background).toBe('rgb(128, 128, 128)');
});

// ---------------------------------------------------------------- API page: buttons

test('the Test Request label is readable', async ({page}) => {
  await openApi(page);
  expectReadable(await painted(label(testRequest(page))), 'Test Request');
});

test('the Test Request label stays readable under the pointer', async ({page}) => {
  await openApi(page);
  const button = testRequest(page);
  const background = () => button.evaluate((el) => getComputedStyle(el).backgroundColor);
  const resting = await background();
  await button.hover();
  await expect.poll(background, 'hover changes the fill').not.toBe(resting);
  await button.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
  expectReadable(await painted(label(button)), 'Test Request, hover');
});

test('the Send label of the test-request dialog is readable', async ({page}) => {
  await openApi(page);
  await testRequest(page).click();
  const send = page.getByRole('dialog').locator('button[data-addressbar-action="send"]').filter({visible: true});
  await expect(send).toContainText('Send get request to', {timeout: 10_000});
  expectReadable(await painted(send.getByText('Send', {exact: true})), 'Send');
});

// ---------------------------------------------------------------- API page: method badges

const OPERATIONS: Array<[string, string]> = [
  ['GET', '/tag/users/GET/users'],
  ['POST', '/tag/users/POST/users'],
  ['PATCH', '/tag/users/PATCH/users/{id}'],
  ['DELETE', '/tag/users/DELETE/users/{id}'],
];

for (const [method, id] of OPERATIONS) {
  test(`the ${method} badge is readable`, async ({page}) => {
    await openApi(page);
    await page.locator(`aside.t-doc__sidebar li[data-sidebar-id$="${id}"] > a`).click();
    const title = page.locator(`section[id$="${id}"] .operation-title`);
    await expect(title).toBeVisible();
    expect(await title.evaluate((el) => getComputedStyle(el, '::before').content)).toBe(`"${method}"`);
    expectReadable(await painted(title, '::before'), `${method} badge`);
  });
}

test('the PUT badge is readable', async ({page}) => {
  await openApi(page);
  // The sample API has no PUT operation: a copy of a real one, renamed, is what Scalar would print. The site's CSS paints it.
  await page.locator('section[id$="/tag/users/GET/users"]').evaluate((el) => {
    const copy = el.cloneNode(true) as HTMLElement;
    copy.id = copy.id.replace('/GET/', '/PUT/');
    el.after(copy);
  });
  const title = page.locator('section[id$="/PUT/users"] .operation-title');
  expect(await title.evaluate((el) => getComputedStyle(el, '::before').content)).toBe('"PUT"');
  expectReadable(await painted(title, '::before'), 'PUT badge');
});

// ---------------------------------------------------------------- search suggestions

async function searchTables(page: Page) {
  await page.goto(INTRO);
  await dark(page);
  const input = page.locator('.navbar input.navbar__search-input');
  await input.fill('Tables');
  const rows = page.locator('.navbar__search [class*="suggestion_"]');
  await expect(rows.nth(1)).toBeVisible();
  await input.press('ArrowDown');
  const selected = page.locator('.navbar__search [class*="suggestion_"][class*="cursor_"]');
  await expect(selected).toHaveCount(1);
  return {selected, others: page.locator('.navbar__search [class*="suggestion_"]:not([class*="cursor_"])')};
}

for (const [part, selector] of [['title', '[class*="hitTitle_"]'], ['matched letters', 'mark'], ['path', '[class*="hitPath_"]']]) {
  test(`selected suggestion: the ${part} can be read`, async ({page}) => {
    const {selected} = await searchTables(page);
    expectReadable(await painted(selected.locator(selector).first()), `selected suggestion, ${part}`);
  });
}

test('the matched letters of a suggestion that is not selected stay readable', async ({page}) => {
  const {others} = await searchTables(page);
  expectReadable(await painted(others.locator('mark').first()), 'other suggestion, matched letters');
});
