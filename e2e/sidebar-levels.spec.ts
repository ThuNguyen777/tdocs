import {spawnSync} from 'node:child_process';
import {existsSync, readFileSync, statSync} from 'node:fs';
import {extname, join} from 'node:path';
import {expect, test, type Locator, type Page} from '@playwright/test';

// Issue 2026-12-16-FE-layout-sidebar-levels-toc: sidebar shapes the example site does not use — pages outside a group,
// folding groups, a group with its own page, a group inside a group. The markup comes from a real Docusaurus build of
// the small site in e2e/fixtures/sidebar-levels, styled by the real theme package.
// Token values by hand: --color-brand-200 #D8F4E3 = rgb(216, 244, 227) · --color-brand-800 #0B6843 = rgb(11, 104, 67)
// --sidebar-item-color #5E6D88 = rgb(94, 109, 136) · --color-text-primary #0F172A = rgb(15, 23, 42)

const SITE = join(process.cwd(), 'e2e', 'fixtures', 'sidebar-levels');
const ORIGIN = 'http://sidebar-levels.test';
const ITEM = 'rgb(94, 109, 136)';
const ACTIVE = 'rgb(11, 104, 67)';
const PILL = 'rgb(216, 244, 227)';
const NONE = 'rgba(0, 0, 0, 0)';

const TYPES: Record<string, string> = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'};

// One build for the whole file: its tests run one after another in one worker.
test.describe.configure({mode: 'default'});
test.beforeAll(() => {
  test.setTimeout(120_000);
  const run = spawnSync('npx docusaurus build e2e/fixtures/sidebar-levels', {shell: true, encoding: 'utf8'});
  expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
});

/** Opens a page of the small site, served from its build folder without a second web server. */
async function open(page: Page, path: string) {
  await page.route(`${ORIGIN}/**`, (route) => {
    let file = join(SITE, 'build', decodeURIComponent(new URL(route.request().url()).pathname));
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) return route.fulfill({status: 404, body: ''});
    return route.fulfill({contentType: TYPES[extname(file)] ?? 'application/octet-stream', body: readFileSync(file)});
  });
  await page.goto(`${ORIGIN}${path}`);
  await expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});
}

const SIDEBAR = '.theme-doc-sidebar-container';
const row = (page: Page, label: string, root = SIDEBAR): Locator => page.locator(`${root} .menu__link`).filter({has: page.getByText(label, {exact: true})});

const measure = (link: Locator) =>
  link.evaluate((el) => {
    const s = getComputedStyle(el);
    const icon = getComputedStyle(el, '::before');
    const box = el.getBoundingClientRect();
    return {
      height: Math.round(box.height),
      left: Math.round(box.left),
      right: Math.round(box.right),
      label: Math.round(el.querySelector('span')!.getBoundingClientRect().left),
      type: `${s.fontSize}/${s.lineHeight}/${s.fontWeight}`,
      radius: s.borderRadius,
      color: s.color,
      icon: {width: icon.width, height: icon.height, drawn: icon.maskImage.startsWith('url(')},
    };
  });

/** The colour behind the row's text: its own, or that of the row box around a group's link. */
const fill = (link: Locator) =>
  link.evaluate((el) => {
    const own = getComputedStyle(el).backgroundColor;
    const box = el.parentElement!.closest('.menu__list-item-collapsible');
    return own === 'rgba(0, 0, 0, 0)' && box?.contains(el) ? getComputedStyle(box).backgroundColor : own;
  });

test('a page outside any group and a page two groups deep look like a page in a group: 36px row, same text, icon', async ({page}) => {
  await open(page, '/plain/');
  const reference = await measure(row(page, 'Fixed item'));
  expect(reference).toMatchObject({height: 36, type: '14px/20px/500', icon: {width: '18px', height: '18px', drawn: true}});
  expect(await measure(row(page, 'Top page'))).toEqual(reference);
  const {left, label, ...deep} = await measure(row(page, 'Third level'));
  const {left: referenceLeft, label: referenceLabel, ...same} = reference;
  expect(deep).toEqual(same);
  expect([left - referenceLeft, label - referenceLabel], 'one 16px step in').toEqual([16, 16]);
});

test('a page without an icon keeps its label in line and draws no square', async ({page}) => {
  await open(page, '/first/');
  const plain = await measure(row(page, 'Top page without icon'));
  expect(plain.label).toBe((await measure(row(page, 'Top page'))).label);
  expect(plain.icon.drawn).toBe(false);
});

test('a group inside a group is a 36px row with its label in line with the pages around it', async ({page}) => {
  await open(page, '/plain/');
  const nested = await measure(row(page, 'Nested group'));
  const sibling = await measure(row(page, 'Second level'));
  expect({...nested, icon: null}).toEqual({...sibling, icon: null});
});

test('groups that fold show a hand and fold when pressed; a fixed group shows an arrow', async ({page}) => {
  await open(page, '/plain/');
  await expect(row(page, 'Fixed group')).toHaveCSS('cursor', 'default');
  for (const label of ['Folding group', 'Nested group', 'Linked group']) await expect(row(page, label)).toHaveCSS('cursor', 'pointer');
  await row(page, 'Folding group').click();
  await expect(row(page, 'Second level')).toBeHidden();
  await row(page, 'Folding group').click();
  await expect(row(page, 'Second level')).toBeVisible();
});

test('top-level titles keep one look, folding or not, and 20px of air above', async ({page}) => {
  await open(page, '/plain/');
  const fixed = await measure(row(page, 'Fixed group'));
  expect(fixed).toMatchObject({height: 24, type: '16px/24px/700', color: 'rgb(15, 23, 42)'});
  for (const label of ['Folding group', 'Linked group']) {
    const {right: _right, ...title} = await measure(row(page, label)); // a linked group gives room to its arrow button
    const {right: _fixedRight, ...same} = fixed;
    expect(title, label).toEqual(same);
  }
  const bottom = (await row(page, 'Top page without icon').boundingBox())!;
  expect(Math.round((await row(page, 'Fixed group').boundingBox())!.y - bottom.y - bottom.height)).toBe(20);
});

test('only the open page has the green pill; the two groups around it keep the normal colours', async ({page}) => {
  await open(page, '/deep-two/');
  const open3 = row(page, 'Third level');
  expect([await fill(open3), (await measure(open3)).color]).toEqual([PILL, ACTIVE]);
  const nested = row(page, 'Nested group');
  expect([await fill(nested), (await measure(nested)).color]).toEqual([NONE, ITEM]);
  expect((await measure(row(page, 'Folding group'))).color).toBe('rgb(15, 23, 42)');
});

test('on the page of a linked group its title turns green, and only then', async ({page}) => {
  await open(page, '/linked/');
  expect((await measure(row(page, 'Linked group'))).color).toBe(ACTIVE);
  await open(page, '/closed-page/');
  expect((await measure(row(page, 'Linked group'))).color).toBe('rgb(15, 23, 42)');
});

test('on the page of a group inside a group that row has the pill, the groups around it do not', async ({page}) => {
  await open(page, '/nested-linked/');
  const linked = row(page, 'Nested page');
  expect([await fill(linked), (await measure(linked)).color]).toEqual([PILL, ACTIVE]);
  expect((await measure(linked)).height).toBe(36);
  expect(await fill(row(page, 'Folding group'))).toBe(NONE);
  // One level further the group is only a parent again.
  await open(page, '/nested-child/');
  expect([await fill(linked), (await measure(linked)).color]).toEqual([NONE, ITEM]);
});

test('the phone menu draws the same rows in the same colours', async ({page}) => {
  await open(page, '/deep-two/');
  const desktop = Object.fromEntries(await Promise.all(['Top page', 'Second level', 'Nested group', 'Third level'].map(async (label) => [label, await measure(row(page, label))] as const)));
  await page.setViewportSize({width: 390, height: 844});
  await page.locator('.navbar__toggle').click();
  for (const [label, expected] of Object.entries(desktop)) {
    const phone = row(page, label, '.navbar-sidebar');
    await expect(phone).toBeVisible();
    const actual = await measure(phone);
    for (const key of ['height', 'color', 'radius', 'icon'] as const) expect(actual[key], `${label}: ${key}`).toEqual(expected[key]);
  }
  expect(await fill(row(page, 'Third level', '.navbar-sidebar'))).toBe(PILL);
});
