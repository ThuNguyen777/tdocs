import {expect, test, type Page} from '@playwright/test';

// Issue 0003: every label, order and route below is read off the docs mockup by hand.
// Never derive these from docusaurus.config.ts or sidebars.ts.

const NAV_LABELS = ['Docs', 'API', 'Architecture', 'Database', 'Workflows', 'Guides'];

const SIDEBAR = [
  {label: 'Getting Started', items: ['Introduction', 'Quick Start', 'Installation', 'Configuration', 'Environment']},
  {label: 'Architecture', items: ['System Overview', 'Services', 'Deployment', 'Security']},
  {label: 'Database', items: ['Schema Overview', 'Tables', 'Relationships', 'Migrations']},
  {label: 'Workflows', items: ['User Flow', 'Betting Flow', 'Settlement Flow']},
];

const INTRO = '/docs/getting-started/introduction';

const navLinks = (page: Page) => page.locator('.navbar__items:not(.navbar__items--right) a.navbar__link');
const sidebar = (page: Page) => page.locator('.theme-doc-sidebar-menu');

test('A1: navbar left links read the six mockup labels in order', async ({page}) => {
  await page.goto(INTRO);
  await expect(navLinks(page)).toHaveText(NAV_LABELS);
});

// A2 + E2 + E3: the link of the open group lights up, and only that one. Middle pages of a group
// (not its first page) are listed on purpose: a link lit only on its target page fails them.
const ACTIVE_CASES: Array<[string, string]> = [
  ['/docs/getting-started/introduction', 'Docs'],
  ['/docs/getting-started/installation', 'Docs'],
  ['/docs/architecture/services', 'Architecture'],
  ['/docs/database/tables', 'Database'],
  ['/docs/workflows/betting-flow', 'Workflows'],
  ['/api', 'API'],
  ['/guides', 'Guides'],
];

for (const [path, label] of ACTIVE_CASES) {
  test(`A2: only "${label}" is active on ${path}`, async ({page}) => {
    await page.goto(path);
    await expect(page.locator('.navbar__items:not(.navbar__items--right) a.navbar__link--active')).toHaveText([label]);
  });
}

for (const path of ['/api', '/guides']) {
  test(`E2: ${path} renders without a docs sidebar`, async ({page}) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.theme-doc-sidebar-container')).toHaveCount(0);
  });
}

test('A3: sidebar has the four mockup groups with their items, in order', async ({page}) => {
  await page.goto(INTRO);
  const groups = sidebar(page).locator(':scope > li.theme-doc-sidebar-item-category-level-1');
  await expect(groups).toHaveCount(SIDEBAR.length);

  const actual = [];
  for (let i = 0; i < SIDEBAR.length; i++) {
    const group = groups.nth(i);
    actual.push({
      label: (await group.locator(':scope > .menu__list-item-collapsible .menu__link').innerText()).trim(),
      items: (await group.locator('li.theme-doc-sidebar-item-link-level-2 a.menu__link').allInnerTexts()).map((t) => t.trim()),
    });
  }
  expect(actual).toEqual(SIDEBAR);
});

test('A3: no sidebar group can be collapsed', async ({page}) => {
  await page.goto('/docs/database/tables');
  await expect(sidebar(page).locator('.menu__caret, [aria-expanded]')).toHaveCount(0);
  await expect(sidebar(page).locator('.menu__list-item--collapsed')).toHaveCount(0);

  // A group that is not the open one must stay open after its title is clicked.
  await sidebar(page).locator('.menu__list-item-collapsible .menu__link', {hasText: 'Workflows'}).click();
  const itemLinks = sidebar(page).locator('li.theme-doc-sidebar-item-link-level-2 a.menu__link');
  await expect(itemLinks).toHaveCount(16);
  for (const link of await itemLinks.all()) await expect(link).toBeVisible();
});

test('A4: footer shows site name, tagline and the six links in order', async ({page}) => {
  await page.goto(INTRO);
  const footer = page.locator('footer.footer');
  await expect(footer).toContainText('TDocs');
  await expect(footer).toContainText('Build. Integrate. Scale.');
  await expect(footer.locator('a.footer__link-item')).toHaveText(NAV_LABELS);
});

test('A5 + E4: Introduction has the mockup title, opening paragraph and on-this-page list', async ({page}) => {
  await page.goto(INTRO);
  const article = page.locator('article');
  await expect(article.locator('h1')).toHaveText('Introduction');
  await expect(article.locator('.theme-doc-markdown p').first()).toHaveText(
    'Welcome to TDocs documentation. This guide will help you understand our platform and get started quickly.',
  );
  // U+2019 written as an escape so a straight apostrophe cannot slip in unnoticed.
  await expect(page.locator('.theme-doc-toc-desktop a.table-of-contents__link')).toHaveText([
    'What is TDocs?',
    'What’s inside?',
    'Quick Start',
    'Next Steps',
  ]);
});

test('A6: every navbar, footer and sidebar link opens a real page', async ({page}) => {
  await page.goto(INTRO);
  const hrefs = [
    ...(await navLinks(page).evaluateAll((els) => els.map((el) => el.getAttribute('href')))),
    ...(await page.locator('footer.footer a.footer__link-item').evaluateAll((els) => els.map((el) => el.getAttribute('href')))),
    ...(await sidebar(page).locator('a.menu__link[href]').evaluateAll((els) => els.map((el) => el.getAttribute('href')))),
  ];
  const unique = [...new Set(hrefs)];
  // 16 docs pages + /api + /guides; navbar and footer targets are among them.
  expect(unique).toHaveLength(18);

  const failures = [];
  for (const href of unique) {
    const response = await page.request.get(href!);
    if (response.status() !== 200) failures.push(`${href} → ${response.status()}`);
  }
  expect(failures).toEqual([]);
});

test('E1: a page that does not exist answers 404', async ({page}) => {
  const response = await page.request.get('/docs/khong-co');
  expect(response.status()).toBe(404);
});

test('A7: the Introduction tab title is "Introduction | TDocs"', async ({page}) => {
  await page.goto(INTRO);
  await expect(page).toHaveTitle('Introduction | TDocs');
});
