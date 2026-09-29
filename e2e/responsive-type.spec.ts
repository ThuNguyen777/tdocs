import {expect, test, type Locator, type Page} from '@playwright/test';

// Type sizes follow the screen width (src/css/tokens-responsive.css, user 2026-09-17): the mockup sizes on a 2K screen,
// smaller on Full HD, tablet and phone. Every expected value is written out by hand as "font-size/line-height".
// Tiers: ≥2200 mockup · ≤2199 Full HD · ≤996 tablet · ≤767 phone.
const INTRO = '/docs/getting-started/introduction';
const SHORT_PAGE = '/docs/getting-started/quick-start';
// The long mock page: sections with h2 + h3, lists, tables, code, admonitions.
const LONG_PAGE = '/docs/getting-started/configuration';

/** React replaces server-rendered DOM while it hydrates (up to 15s on a cold, fully parallel run). */
const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});

const open = async (page: Page, width: number, height: number, path: string) => {
  await page.setViewportSize({width, height});
  await page.goto(path);
  await hydrated(page);
};

/** "font-size/line-height" of the first match, e.g. "16px/24px". */
const type = async (locator: Locator) => {
  await expect(locator.first()).toBeAttached();
  return locator.first().evaluate((el) => {
    const s = getComputedStyle(el);
    return `${s.fontSize}/${s.lineHeight}`;
  });
};

const markdown = (page: Page) => page.locator('article .theme-doc-markdown');

/** The Introduction page's text roles, read in one place so each tier test lists only its expected values. */
async function introRoles(page: Page, withDesktopChrome: boolean) {
  const md = markdown(page);
  const roles: Record<string, string> = {
    h1: await type(md.locator('h1')),
    sectionHeading: await type(md.locator('> h2', {hasText: 'inside'})),
    lead: await type(md.locator('> p')),
    calloutTitle: await type(md.locator('[data-block="callout"] [data-part="title"]')),
    calloutBody: await type(md.locator('[data-block="callout"] [data-part="body"] p')),
    cardTitle: await type(md.locator('[data-block="card"] [data-part="title"]')),
    cardDescription: await type(md.locator('[data-block="card"] [data-part="description"]')),
    wordmark: await type(page.locator('.navbar__title')),
  };
  if (withDesktopChrome) {
    roles.sidebarItem = await type(page.locator('.theme-doc-sidebar-item-link-level-2 > .menu__link'));
    roles.sidebarGroup = await type(page.locator('.theme-doc-sidebar-item-category-level-1 > .menu__list-item-collapsible > .menu__link'));
    roles.tocItem = await type(page.locator('.theme-doc-toc-desktop a.table-of-contents__link'));
  }
  return roles;
}

// ---------------------------------------------------------------- one test per tier

test('2560px (2K): the mockup sizes, unchanged', async ({page}) => {
  await open(page, 2560, 1440, INTRO);
  expect(await introRoles(page, true)).toEqual({
    h1: '46px/54px',
    sectionHeading: '32px/40px',
    lead: '16px/24px',
    calloutTitle: '20px/30px',
    calloutBody: '18px/28px',
    cardTitle: '18px/28px',
    cardDescription: '16px/24px',
    wordmark: '24px/34px',
    sidebarItem: '16px/24px',
    sidebarGroup: '18px/28px',
    tocItem: '16px/24px',
  });
});

test('1920px (Full HD): every role one step smaller', async ({page}) => {
  await open(page, 1920, 1080, INTRO);
  expect(await introRoles(page, true)).toEqual({
    h1: '40px/48px',
    sectionHeading: '28px/36px',
    lead: '15px/24px',
    calloutTitle: '18px/28px',
    calloutBody: '16px/24px',
    cardTitle: '16px/24px',
    cardDescription: '14px/20px',
    wordmark: '20px/30px',
    sidebarItem: '14px/20px',
    sidebarGroup: '16px/24px',
    tocItem: '14px/20px',
  });
});

test('768px (tablet): headings smaller again, body text as on Full HD', async ({page}) => {
  await open(page, 768, 1024, INTRO);
  expect(await introRoles(page, false)).toEqual({
    h1: '36px/44px',
    sectionHeading: '26px/34px',
    lead: '15px/24px',
    calloutTitle: '18px/28px',
    calloutBody: '16px/24px',
    cardTitle: '16px/24px',
    cardDescription: '14px/20px',
    wordmark: '20px/30px',
  });
});

test('390px (phone): the smallest headings and callout', async ({page}) => {
  await open(page, 390, 844, INTRO);
  expect(await introRoles(page, false)).toEqual({
    h1: '30px/38px',
    sectionHeading: '24px/34px',
    lead: '15px/24px',
    calloutTitle: '16px/24px',
    calloutBody: '15px/24px',
    cardTitle: '16px/24px',
    cardDescription: '14px/20px',
    wordmark: '20px/30px',
  });
});

// ---------------------------------------------------------------- tier edges (the page title changes at each one)

for (const [narrow, wide, narrowH1, wideH1] of [
  [2199, 2200, '40px/48px', '46px/54px'],
  [996, 997, '36px/44px', '40px/48px'],
  [767, 768, '30px/38px', '36px/44px'],
] as const) {
  test(`edge: ${narrow}px and ${wide}px fall in different tiers`, async ({page}) => {
    await open(page, narrow, 900, SHORT_PAGE);
    const atNarrow = await type(markdown(page).locator('h1'));
    await page.setViewportSize({width: wide, height: 900});
    const atWide = await type(markdown(page).locator('h1'));
    expect({[narrow]: atNarrow, [wide]: atWide}).toEqual({[narrow]: narrowH1, [wide]: wideH1});
  });
}

// ---------------------------------------------------------------- the long page

// Infima re-declares the size on `.markdown > h2` and `.markdown > h3` themselves (2rem / 1.5rem), so a :root mapping
// alone leaves section headings at 32 / 24 on every screen.
test('long page, 1920px: section h2 and h3 follow the tier, not Infima’s own sizes', async ({page}) => {
  await open(page, 1920, 1080, LONG_PAGE);
  const md = markdown(page);
  expect({h2: await type(md.locator('> h2')), h3: await type(md.locator('> h3'))}).toEqual({h2: '28px/36px', h3: '20px/30px'});
  await expect(md.locator('> h3').first()).toHaveCSS('font-weight', '700');
});

test('long page, 2560px: section h2 and h3 keep the large sizes', async ({page}) => {
  await open(page, 2560, 1440, LONG_PAGE);
  const md = markdown(page);
  expect({h2: await type(md.locator('> h2')), h3: await type(md.locator('> h3'))}).toEqual({h2: '32px/40px', h3: '24px/34px'});
});

// Below 576px Infima sets h1 to 2rem (32) and h3 to 1.25rem (20); the phone tier must still win.
test('long page, 390px: Infima’s small-screen heading sizes do not win', async ({page}) => {
  await open(page, 390, 844, LONG_PAGE);
  const md = markdown(page);
  expect({h1: await type(md.locator('h1')), h3: await type(md.locator('> h3'))}).toEqual({h1: '30px/38px', h3: '18px/28px'});
});

// Only <p> had the body size before: list items, table cells and admonition text inherited 16px from <html> everywhere.
test('long page, 1920px: list items, table cells and admonition text use the body size too', async ({page}) => {
  await open(page, 1920, 1080, LONG_PAGE);
  const md = markdown(page);
  expect({
    listItem: await type(md.locator('> ol > li')),
    tableCell: await type(md.locator('table td')),
    admonition: await type(md.locator('.theme-admonition p')),
  }).toEqual({listItem: '15px/24px', tableCell: '15px/24px', admonition: '15px/24px'});
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
] as const) {
  test(`long page, ${width}px: wide tables and long code lines scroll inside their block, never the whole page`, async ({page}) => {
    await open(page, width, height, LONG_PAGE);
    // Precondition: the page really holds content wider than the screen, otherwise this proves nothing.
    const widest = await markdown(page).locator('table, pre').evaluateAll((els) => Math.max(...els.map((el) => el.scrollWidth)));
    expect(widest).toBeGreaterThan(width);
    // The page's own width, not the window's: the 15px kept for the scrollbar (issue 0017) is outside it.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.getBoundingClientRect().width)).toBe(0);
  });
}

// ---------------------------------------------------------------- API page (Scalar)

const API_OPERATION = 'section[id$="/tag/users/GET/users"]';

async function apiRoles(page: Page, width: number, height: number) {
  await open(page, width, height, '/api#tag/users/GET/users');
  await expect(page.locator(API_OPERATION).getByRole('heading', {name: 'List users'})).toBeVisible({timeout: 20_000});
  const title = page.locator(`${API_OPERATION} .operation-title`);
  const scalarVar = (name: string) =>
    page.locator('.scalar-app').first().evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim(), name);
  return {
    endpointTitle: await type(title.locator('h3')),
    methodBadge: await title.evaluate((el) => getComputedStyle(el, '::before').fontSize),
    sidebarItem: await type(page.locator('.scalar-api-reference aside.t-doc__sidebar li[data-sidebar-id$="/tag/users/GET/users"] > a')),
    // Scalar's own text (markdown headings, schema rows) reads these variables; they must follow the tier too.
    scalarHeading1: await scalarVar('--scalar-heading-1'),
    scalarFontSize2: await scalarVar('--scalar-font-size-2'),
  };
}

test('API page, 2560px: endpoint title, method badge, sidebar and Scalar’s text variables at the mockup sizes', async ({page}) => {
  expect(await apiRoles(page, 2560, 1440)).toEqual({
    endpointTitle: '32px/40px',
    methodBadge: '18px',
    sidebarItem: '16px/24px',
    scalarHeading1: '32px',
    scalarFontSize2: '16px',
  });
});

test('API page, 1920px: the same elements one step smaller', async ({page}) => {
  expect(await apiRoles(page, 1920, 1080)).toEqual({
    endpointTitle: '28px/36px',
    methodBadge: '16px',
    sidebarItem: '14px/20px',
    scalarHeading1: '28px',
    scalarFontSize2: '15px',
  });
});
