import {expect, test, type Locator, type Page} from '@playwright/test';

// Issue 0008. Colours are token values converted by hand:
// --color-border-soft #ECF1F6 = rgb(236, 241, 246) · --color-brand-300 #C9EAD7 = rgb(201, 234, 215)
// --toc-item-color = --color-text-secondary #5C678C = rgb(92, 103, 140) · --color-brand-800 #0B6843 = rgb(11, 104, 67)
// --color-text-body #424F74 = rgb(66, 79, 116) · --color-text-primary #0F172A = rgb(15, 23, 42)
// The default 1440px viewport is the Full HD type tier (src/css/tokens-responsive.css). The mockup's own type sizes apply
// from 2200px up and are checked in e2e/responsive-type.spec.ts.
const INTRO = '/docs/getting-started/introduction';

const near = (actual: number, expected: number, tolerance: number, what: string) =>
  expect(Math.abs(actual - expected), `${what}: ${actual} vs ${expected}`).toBeLessThanOrEqual(tolerance);

const rect = async (locator: Locator) => {
  const b = await locator.boundingBox();
  expect(b, 'element has no box').not.toBeNull();
  return {...b!, right: b!.x + b!.width, bottom: b!.y + b!.height};
};

const frame = (page: Page) => rect(page.locator('#__docusaurus'));
const rail = (page: Page) => page.locator('.row > .col--3:has(.theme-doc-toc-desktop)');
const railHeading = (page: Page, text: string) => rail(page).getByText(text, {exact: true});

/** React replaces server-rendered DOM while it hydrates (up to 15s: a cold, fully parallel run hydrates slowly); anything a test injects before that can vanish. */
const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});

const expectRailHeading = async (page: Page, heading: Locator) => {
  await expect(heading).toHaveCSS('font-size', '16px');
  await expect(heading).toHaveCSS('font-weight', '700');
  await expect(heading).toHaveCSS('color', 'rgb(15, 23, 42)');
  near((await rect(heading)).x - (await rect(rail(page))).x, 20, 1, 'heading left inside the rail');
};

test('A1: right rail is 252 wide, flush with the frame, down to the footer, with no border of its own', async ({page}) => {
  await page.goto(INTRO);
  const r = await rect(rail(page));
  near(r.width, 252, 0, 'rail width');
  near(r.right, (await frame(page)).right, 1, 'rail right');
  near(r.bottom, (await rect(page.locator('footer.footer'))).y, 1, 'rail bottom');
  // User 2026-09-16: the border must not run down through the illustration.
  await expect(rail(page)).toHaveCSS('border-left-width', '0px');
});

test('A1b: the 1px soft border runs only along the rail content — from the heading to 32px under the last Related link', async ({page}) => {
  await page.goto(INTRO);
  const r = await rect(rail(page));
  // the column holds a track (how far the rail may stick), the track holds the bordered block
  const block = rail(page).locator(':scope > * > *').first();
  await expect(block).toHaveCSS('border-left-width', '1px');
  await expect(block).toHaveCSS('border-left-color', 'rgb(236, 241, 246)');
  const b = await rect(block);
  near(b.x, r.x, 0, 'border at the rail edge');
  near(b.y, (await rect(railHeading(page, 'On this page'))).y, 1, 'border top = heading top');
  const lastLink = await rect(rail(page).locator('a[data-related-link]').last());
  near(b.bottom - lastLink.bottom, 32, 1, 'border bottom under the last link');
  // It stops above the illustration.
  const artTop = await page.evaluate(() => {
    const host = document.querySelector('.main-wrapper')!;
    return host.getBoundingClientRect().top + parseFloat(getComputedStyle(host, '::before').top);
  });
  expect(b.bottom).toBeLessThan(artTop);
});

test('A2: "On this page" heading, 28px below the navbar', async ({page}) => {
  await page.goto(INTRO);
  const heading = railHeading(page, 'On this page');
  await expectRailHeading(page, heading);
  near((await rect(heading)).y - (await rect(page.locator('.navbar'))).bottom, 28, 2, 'heading top below navbar');
});

test('A3: TOC list — 2px brand-300 rail line, 14px secondary text 38px in, 30px pitch, active item not highlighted', async ({page}) => {
  await page.goto(INTRO);
  const list = rail(page).locator('ul.table-of-contents').first();
  await expect(list).toHaveCSS('border-left-width', '2px');
  await expect(list).toHaveCSS('border-left-color', 'rgb(201, 234, 215)');
  const links = list.locator('a.table-of-contents__link');
  await expect(links).toHaveText(['What is TDocs?', 'What’s inside?', 'Quick Start', 'Next Steps']);
  // Make one item active the way a reader would: jump to its heading.
  await page.goto(`${INTRO}#next-steps`);
  await expect(list.locator('a.table-of-contents__link--active')).toHaveCount(1);
  const railBox = await rect(rail(page));
  const boxes = [];
  for (const link of await links.all()) {
    await expect(link).toHaveCSS('font-size', '14px');
    await expect(link).toHaveCSS('color', 'rgb(92, 103, 140)');
    boxes.push(await rect(link));
  }
  near(boxes[0].x - railBox.x, 38, 1, 'TOC text left inside the rail');
  // 20px line + 10px gap (24 + 10 = 34 on the 2K tier)
  for (let i = 1; i < boxes.length; i++) near(boxes[i].y - boxes[i - 1].y, 30, 1, `TOC pitch ${i}`);
});

// Issue 2026-12-16-FE-layout-sidebar-levels-toc. Configuration has sub-headings; the Introduction mockup has none.
test('TOC: entries are 10px apart on a page with sub-headings, the first sub-entry included', async ({page}) => {
  await page.goto('/docs/getting-started/configuration');
  const links = rail(page).locator('a.table-of-contents__link');
  await expect(rail(page).locator('ul.table-of-contents ul a.table-of-contents__link').first()).toBeAttached();
  const gaps = await links.evaluateAll((all) =>
    all.slice(1).map((link, i) => Math.round(link.getBoundingClientRect().top - all[i].getBoundingClientRect().bottom)),
  );
  expect(gaps.length).toBeGreaterThan(10);
  expect([...new Set(gaps)]).toEqual([10]);
});

test('TOC: the entry under the pointer turns green, the entry being read does not', async ({page}) => {
  await page.goto(INTRO);
  const read = rail(page).locator('a.table-of-contents__link--active');
  await expect(read).toHaveText('What is TDocs?');
  const other = rail(page).locator('a.table-of-contents__link').filter({hasText: 'Next Steps'});
  await other.hover();
  await expect(other).toHaveCSS('color', 'rgb(11, 104, 67)');
  await expect(read).toHaveCSS('color', 'rgb(92, 103, 140)');
});

for (const [mode, expected] of [
  ['light', 'rgb(247, 249, 251)'], // --color-code-bg #F7F9FB
  ['dark', 'rgb(18, 26, 23)'], //     --color-code-bg #121A17
] as const) {
  test(`code blocks have the site's own background in ${mode} mode`, async ({page}) => {
    await page.emulateMedia({colorScheme: mode});
    await page.goto('/docs/getting-started/configuration');
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
    const block = page.locator('.theme-code-block').first();
    await expect(block).toHaveCSS('background-color', expected);
    await expect(block.locator('pre')).toHaveCSS('background-color', expected);
  });
}

// Docusaurus' default fill for a highlighted line is a dark grey made for dark syntax themes, in both modes.
// Measured on the colon, which has the syntax theme's plain text colour. The coloured words are the syntax theme's own
// choice (`themeConfig.prism`): GitHub's light blue reaches only 2.7 on an ordinary line too.
for (const [mode, expected] of [
  ['light', 'rgb(223, 247, 233)'], // --color-brand-100 #DFF7E9
  ['dark', 'rgb(20, 53, 36)'], //     --color-brand-100 #143524
] as const) {
  test(`plain text on a highlighted code line can be read in ${mode} mode (contrast 4.5 or more)`, async ({page}) => {
    await page.emulateMedia({colorScheme: mode});
    await page.goto('/docs/getting-started/configuration');
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
    await expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000}); // hydration redraws code blocks
    const line = page.locator('.theme-code-block-highlighted-line').filter({hasText: 'runOnStart'}).first();
    const painted = await line.evaluate((el) => {
      const colon = [...el.querySelectorAll('span.token.punctuation')].find((span) => span.textContent === ':')!;
      return {text: getComputedStyle(colon).color, background: getComputedStyle(el).backgroundColor};
    });
    const luminance = (colour: string) => {
      const [r, g, b] = colour.match(/[\d.]+/g)!.map(Number).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [high, low] = [luminance(painted.text), luminance(painted.background)].sort((x, y) => y - x);
    expect((high + 0.05) / (low + 0.05), `${painted.text} on ${painted.background}`).toBeGreaterThanOrEqual(4.5);
    expect(painted.background).toBe(expected);
  });
}

test('A4: divider is 208 wide, soft, 24px under the list', async ({page}) => {
  await page.goto(INTRO);
  const divider = rail(page).locator('hr');
  await expect(divider).toHaveCount(1);
  const d = await rect(divider);
  near(d.width, 208, 0, 'divider width');
  const color = await divider.evaluate((el) => {
    const s = getComputedStyle(el);
    return parseFloat(s.borderTopWidth) > 0 ? s.borderTopColor : s.backgroundColor;
  });
  expect(color).toBe('rgb(236, 241, 246)');
  const list = await rect(rail(page).locator('ul.table-of-contents').first());
  near(d.y - list.bottom, 24, 1, 'divider below list');
});

test('A5: "Related" heading and three links from front matter, with icons', async ({page}) => {
  await page.goto(INTRO);
  await expectRailHeading(page, railHeading(page, 'Related'));
  const links = rail(page).locator('a[data-related-link]');
  await expect(links).toHaveText(['System Overview', 'API Authentication', 'Database Schema']);
  expect(await links.evaluateAll((els) => els.map((el) => el.getAttribute('href')))).toEqual([
    '/docs/architecture/system-overview',
    '/api',
    '/docs/database/schema-overview',
  ]);
  const icons = links.locator('svg');
  expect(await icons.evaluateAll((els) => els.map((el) => el.getAttribute('data-icon')))).toEqual(['file-text', 'settings', 'database']);
  const rows = [];
  for (const link of await links.all()) {
    const icon = await rect(link.locator('svg'));
    expect({w: icon.width, h: icon.height}).toEqual({w: 24, h: 24});
    const text = await rect(link.locator('span').last());
    near(text.x - icon.right, 12, 1, 'icon → text');
    rows.push(await rect(link));
  }
  for (let i = 1; i < rows.length; i++) near(rows[i].y - rows[i - 1].y, 34, 1, `related pitch ${i}`);
});

test('A6: breadcrumb reads Docs › Getting Started › Introduction, "Docs" is a green text link, 14px', async ({page}) => {
  await page.goto(INTRO);
  const items = page.locator('nav.theme-doc-breadcrumbs li.breadcrumbs__item');
  await expect(items).toHaveText(['Docs', 'Getting Started', 'Introduction']);
  const docs = items.first().locator('a');
  await expect(docs).toHaveText('Docs');
  await expect(docs).toHaveCSS('color', 'rgb(11, 104, 67)');
  await expect(items.first().locator('svg')).toHaveCount(0);
  for (const item of await items.all()) await expect(item).toHaveCSS('font-size', '14px');
});

test('A7: content starts 40px after the sidebar and the markdown is at most 1100 wide', async ({page}) => {
  await page.goto(INTRO);
  const sidebar = await rect(page.locator('.theme-doc-sidebar-container'));
  near((await rect(page.locator('nav.theme-doc-breadcrumbs'))).x - sidebar.right, 40, 1, 'breadcrumb left');
  await expect(page.locator('.theme-doc-markdown')).toHaveCSS('max-width', '1100px');
});

// User 2026-09-17: on Full HD the content felt narrow next to wide empty sides; it now uses the wider frame.
// Issue 0030 then dropped the frame's width cap, so the space left over is shared evenly between the two
// sides instead of all piling up on the right — the gap to the rail was a fixed 72px until then.
test('A7b: on a 1920px viewport the markdown is 1100 wide and sits centred between the sidebar and the rail', async ({page}) => {
  await page.setViewportSize({width: 1920, height: 1080});
  await page.goto(INTRO);
  const md = await rect(page.locator('.theme-doc-markdown'));
  near(md.width, 1100, 0, 'markdown width');
  const sidebar = await rect(page.locator('.theme-doc-sidebar-container'));
  const railLeft = (await rect(rail(page))).x;
  near(md.x - sidebar.right, railLeft - md.right, 1, `space each side: ${md.x - sidebar.right} vs ${railLeft - md.right}`);
});

// User 2026-09-17: the Next card at the bottom sat on the illustration with no fill of its own and sank into it.
test('A11: the previous / next card has the card fill and border, and the linked-card border on hover', async ({page}) => {
  await page.goto(INTRO);
  const next = page.locator('nav.pagination-nav a.pagination-nav__link');
  await expect(next).toHaveCount(1);
  // --card-bg #FFFFFF · --color-border-default #E5EBF3 · --color-brand-300 #C9EAD7
  await expect(next).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(next).toHaveCSS('border-top-color', 'rgb(229, 235, 243)');
  await next.hover();
  const hoverBorder = await next.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((a) => a.finished));
    return getComputedStyle(el).borderTopColor;
  });
  expect(hoverBorder).toBe('rgb(201, 234, 215)');
});

test('A8: h1 40/48, 12px under the breadcrumb; paragraph 15/24 body colour, 8px under the h1', async ({page}) => {
  await page.goto(INTRO);
  const h1 = page.locator('.theme-doc-markdown h1');
  // User 2026-09-16: title 46px and body text 16px on every doc page (measured 56/64 and 20/30) — now the 2K tier.
  await expect(h1).toHaveCSS('font-size', '40px');
  await expect(h1).toHaveCSS('line-height', '48px');
  const crumbs = await rect(page.locator('nav.theme-doc-breadcrumbs'));
  const h = await rect(h1);
  near(h.y - crumbs.bottom, 12, 2, 'h1 below breadcrumb');
  const p = page.locator('.theme-doc-markdown p').first();
  await expect(p).toHaveCSS('font-size', '15px');
  await expect(p).toHaveCSS('line-height', '24px');
  await expect(p).toHaveCSS('color', 'rgb(66, 79, 116)');
  near((await rect(p)).y - h.bottom, 8, 2, 'paragraph below h1');
});

test('A8b: a placeholder page (Quick Start) uses the same 40px title and 15px text', async ({page}) => {
  await page.goto('/docs/getting-started/quick-start');
  await expect(page.locator('.theme-doc-markdown h1')).toHaveCSS('font-size', '40px');
  const p = page.locator('.theme-doc-markdown p').first();
  await expect(p).toHaveText('This page is a placeholder.');
  await expect(p).toHaveCSS('font-size', '15px');
});

test('E2: a page with no headings has no rail and its content column is not capped at 75%', async ({page}) => {
  await page.goto('/docs/getting-started/installation');
  await expect(page.locator('.theme-doc-toc-desktop')).toHaveCount(0);
  const column = page.locator('.row > .col:has(article)');
  near((await rect(column)).right, (await frame(page)).right, 1, 'content column right');
  const sidebar = await rect(page.locator('.theme-doc-sidebar-container'));
  near((await rect(page.locator('nav.theme-doc-breadcrumbs'))).x - sidebar.right, 40, 1, 'breadcrumb left');
});

test('E6: scrolling keeps "On this page" 28px under the navbar with the list right below it', async ({page}) => {
  await page.goto(INTRO);
  const heading = railHeading(page, 'On this page');
  const list = rail(page).locator('ul.table-of-contents').first();
  const gapBefore = (await rect(list)).y - (await rect(heading)).bottom;
  await hydrated(page);
  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.style.height = '3000px';
    document.querySelector('article')!.appendChild(spacer);
    window.scrollTo(0, 600);
  });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);
  near((await rect(heading)).y - (await rect(page.locator('.navbar'))).bottom, 28, 2, 'heading top after scroll');
  near((await rect(list)).y - (await rect(heading)).bottom, gapBefore, 1, 'list follows the heading');
});

// User 2026-09-17: on a page with a long table of contents the rail was taller than the screen, and at the bottom of the
// page its border ran down over the illustration.
test('E7: a table of contents longer than the screen scrolls inside the rail, and at the bottom the rail ends above the illustration', async ({page}) => {
  await page.goto('/docs/getting-started/configuration');
  await hydrated(page);
  const block = rail(page).locator(':scope > * > *').first();
  const list = rail(page).locator('.theme-doc-toc-desktop');
  const related = rail(page).locator('a[data-related-link]').last();
  const viewport = page.viewportSize()!;
  const scroll = await list.evaluate((el) => ({client: el.clientHeight, content: el.scrollHeight, sideways: el.scrollWidth - el.clientWidth}));
  expect(scroll.content, 'this page must have a TOC taller than the rail can show').toBeGreaterThan(scroll.client);
  expect(scroll.sideways, 'no sideways scroll in the list').toBe(0);

  await page.evaluate(() => window.scrollTo(0, 1500));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1500);
  const mid = await rect(block);
  near(mid.y - (await rect(page.locator('.navbar'))).bottom, 28, 2, 'rail still sticks 28px under the navbar');
  expect(mid.bottom, 'rail fits the screen').toBeLessThanOrEqual(viewport.height);
  expect((await rect(related)).bottom, 'the last Related link is on screen').toBeLessThanOrEqual(viewport.height);

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1)).toBe(true);
  const artTop = await page.evaluate(() => {
    const host = document.querySelector('.main-wrapper')!;
    return host.getBoundingClientRect().bottom - parseFloat(getComputedStyle(host, '::before').height);
  });
  expect((await rect(block)).bottom, 'rail border ends above the illustration').toBeLessThan(artTop);
});

test('A10: screenshot of Introduction for manual comparison', async ({page}, testInfo) => {
  await page.goto(INTRO);
  await page.evaluate(() => document.fonts.ready);
  const path = testInfo.outputPath('layout-content-introduction.png');
  await page.screenshot({path, fullPage: true});
  await testInfo.attach('introduction', {path, contentType: 'image/png'});
});
