import {expect, test, type Locator, type Page} from '@playwright/test';

// Issue 0014: the Introduction page body — callout, card grid, Quick Start steps, buttons.
// Texts are read off the docs mockup by hand. Colours are token values converted by hand:
// --callout-bg #EDFBF2 = rgb(237, 251, 242) · --color-brand-100 #DFF7E9 = rgb(223, 247, 233)
// --color-brand-800 #0B6843 = rgb(11, 104, 67) · --color-brand-900 #034E31 = rgb(3, 78, 49)
// --color-brand-600 #2C8D5B = rgb(44, 141, 91) · --color-surface-blue-50 #EFF6FF = rgb(239, 246, 255)
// --color-accent-blue-500 #2563FF = rgb(37, 99, 255) · --color-text-primary #0F172A = rgb(15, 23, 42)
// --color-text-secondary #5C678C = rgb(92, 103, 140) · --color-border-default #E5EBF3 = rgb(229, 235, 243)
// dark --color-bg-card / --btn-secondary-bg #141C19 = rgb(20, 28, 25)
// The default 1440px viewport is the Full HD type tier (src/css/tokens-responsive.css). The mockup's own type sizes apply
// from 2200px up and are checked in e2e/responsive-type.spec.ts.
const INTRO = '/docs/getting-started/introduction';
const WHITE = 'rgb(255, 255, 255)';

const near = (actual: number, expected: number, tolerance: number, what: string) =>
  expect(Math.abs(actual - expected), `${what}: ${actual} vs ${expected}`).toBeLessThanOrEqual(tolerance);

const rect = async (locator: Locator) => {
  const b = await locator.boundingBox();
  expect(b, 'element has no box').not.toBeNull();
  return {...b!, right: b!.x + b!.width, bottom: b!.y + b!.height};
};

const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});

const article = (page: Page) => page.locator('article .theme-doc-markdown');
const block = (page: Page, name: string) => article(page).locator(`[data-block="${name}"]`);
const cards = (page: Page) => block(page, 'card');
const steps = (page: Page) => block(page, 'step');
const buttons = (page: Page) => block(page, 'button');
const h2 = (page: Page, text: string) => article(page).locator('h2', {hasText: text});

const expectType = async (locator: Locator, size: number, lineHeight: number, weight: number, color: string) => {
  await expect(locator).toHaveCSS('font-size', `${size}px`);
  await expect(locator).toHaveCSS('line-height', `${lineHeight}px`);
  await expect(locator).toHaveCSS('font-weight', `${weight}`);
  await expect(locator).toHaveCSS('color', color);
};

const CARDS = [
  {title: 'API Reference', description: 'Complete REST & WebSocket API docs with examples', icon: 'book-open', to: '/api'},
  {title: 'Database Schema', description: 'Detailed database structure and ER diagrams', icon: 'database', to: '/docs/database/schema-overview'},
  {title: 'Workflows', description: 'Business flows and sequence diagrams', icon: 'workflow', to: '/docs/workflows/user-flow'},
  {title: 'Deployment', description: 'Infrastructure and deployment guide', icon: 'cloud', to: '/docs/architecture/deployment'},
];

const STEPS = [
  {title: 'Set up your environment', description: 'Follow the installation guide to set up your development environment.'},
  {title: 'Get your API key', description: 'Create an account and obtain your API credentials.'},
  {title: 'Make your first request', description: 'Try a simple API request and explore the response.'},
];

test.beforeEach(async ({page}) => {
  await page.goto(INTRO);
  await page.evaluate(() => document.fonts.ready);
});

test('A1: callout — texts, fill, border, radius, type, leaf icon, padding', async ({page}) => {
  const callout = block(page, 'callout');
  await expect(callout).toHaveCount(1);
  const title = callout.locator('[data-part="title"]');
  const body = callout.locator('[data-part="body"]');
  await expect(title).toHaveText('Build something amazing');
  // The body also holds the hidden "What is TDocs?" heading (A7), so the visible text is its paragraph.
  await expect(body.locator('> p')).toHaveText(['TDocs provides real-time data, high performance APIs, and a flexible architecture for modern applications.']);
  await expect(callout).toHaveCSS('background-color', 'rgb(237, 251, 242)');
  await expect(callout).toHaveCSS('border-top-width', '1px');
  await expect(callout).toHaveCSS('border-top-color', 'rgb(223, 247, 233)');
  await expect(callout).toHaveCSS('border-radius', '8px');
  await expectType(title, 18, 28, 700, 'rgb(3, 78, 49)');
  await expectType(body.locator('p').first(), 16, 24, 400, 'rgb(11, 104, 67)');

  const icon = callout.locator('svg[data-icon="leaf"]');
  const c = await rect(callout);
  const i = await rect(icon);
  const t = await rect(title);
  expect({w: i.width, h: i.height}).toEqual({w: 48, h: 48});
  // --callout-icon-color → --color-brand-700 #1D784D = rgb(29, 120, 77)
  await expect(icon).toHaveCSS('color', 'rgb(29, 120, 77)');
  near(i.x - c.x, 16 + 1, 1, 'border + padding → icon');
  near(t.y - c.y, 16 + 1, 1, 'border + padding → title');
  near(t.x - i.right, 20, 1, 'icon → title');
  near(c.bottom - (await rect(body)).bottom, 16 + 1, 1, 'body → padding + border');
  // Full content column width.
  near(c.width, (await rect(article(page))).width, 1, 'callout width');
});

test('A2 + A3: four cards in mockup order, texts, links, icons', async ({page}) => {
  await expect(cards(page)).toHaveCount(4);
  for (const [n, card] of CARDS.entries()) {
    const el = cards(page).nth(n);
    await expect(el.locator('[data-part="title"]')).toHaveText(card.title);
    await expect(el.locator('[data-part="description"]')).toHaveText(card.description);
    await expect(el.locator(`svg[data-icon="${card.icon}"]`)).toHaveCount(1);
    expect(await el.evaluate((node) => node.tagName)).toBe('A');
    await expect(el).toHaveAttribute('href', card.to);
  }
});

test('A2: card geometry — 2 equal columns, 16 gaps, 56 tile, 40 glyph, paddings', async ({page}) => {
  const [a, b, c, d] = await Promise.all([0, 1, 2, 3].map((n) => rect(cards(page).nth(n))));
  const grid = await rect(block(page, 'card-grid'));
  near(a.width, b.width, 1, 'columns equal');
  near(a.x, grid.x, 1, 'first column left');
  near(b.right, grid.right, 1, 'second column right');
  near(b.x - a.right, 16, 1, 'column gap');
  near(c.y - a.bottom, 16, 1, 'row gap');
  near(c.x, a.x, 1, 'row 2 lines up');
  near(d.x, b.x, 1, 'row 2 lines up');

  const card = cards(page).first();
  await expect(card).toHaveCSS('background-color', WHITE);
  await expect(card).toHaveCSS('border-top-color', 'rgb(229, 235, 243)');
  await expect(card).toHaveCSS('border-radius', '8px');
  const tile = card.locator('[data-part="icon"]');
  const tileBox = await rect(tile);
  expect({w: tileBox.width, h: tileBox.height}).toEqual({w: 56, h: 56});
  await expect(tile).toHaveCSS('background-color', 'rgb(239, 246, 255)');
  await expect(tile).toHaveCSS('border-radius', '16px');
  const glyph = tile.locator('svg');
  const g = await rect(glyph);
  expect({w: g.width, h: g.height}).toEqual({w: 40, h: 40});
  await expect(glyph).toHaveCSS('color', 'rgb(37, 99, 255)');
  near(g.x + g.width / 2, tileBox.x + tileBox.width / 2, 1, 'glyph centred');

  const title = card.locator('[data-part="title"]');
  const description = card.locator('[data-part="description"]');
  await expectType(title, 16, 24, 700, 'rgb(15, 23, 42)');
  await expectType(description, 14, 20, 400, 'rgb(92, 103, 140)');
  near(tileBox.x - a.x, 18 + 1, 1, 'border + inline padding → tile');
  near(tileBox.y - a.y, 14 + 1, 1, 'border + block padding → tile');
  const t = await rect(title);
  near(t.x - tileBox.right, 20, 1, 'tile → title');
  near((await rect(description)).y - t.bottom, 2, 1, 'title → description');
});

test('E3: cards in the same row are equally tall', async ({page}) => {
  const [a, b, c, d] = await Promise.all([0, 1, 2, 3].map((n) => rect(cards(page).nth(n))));
  near(a.height, b.height, 0.5, 'row 1 heights');
  near(c.height, d.height, 0.5, 'row 2 heights');
});

test('A4: three steps — texts, 44px circle, number type, gaps', async ({page}) => {
  await expect(steps(page)).toHaveCount(3);
  for (const [n, step] of STEPS.entries()) {
    const el = steps(page).nth(n);
    await expect(el.locator('[data-part="number"]')).toHaveText(String(n + 1));
    await expect(el.locator('[data-part="title"]')).toHaveText(step.title);
    await expect(el.locator('[data-part="description"]')).toHaveText(step.description);
  }
  const first = steps(page).first();
  const circle = first.locator('[data-part="number"]');
  const c = await rect(circle);
  expect({w: c.width, h: c.height}).toEqual({w: 44, h: 44});
  await expect(circle).toHaveCSS('border-radius', '50%');
  await expect(circle).toHaveCSS('background-color', 'rgb(223, 247, 233)');
  await expect(circle).toHaveCSS('color', 'rgb(11, 104, 67)');
  await expect(circle).toHaveCSS('font-size', '20px');
  await expect(circle).toHaveCSS('font-weight', '700');

  const title = first.locator('[data-part="title"]');
  const description = first.locator('[data-part="description"]');
  await expectType(title, 16, 24, 700, 'rgb(15, 23, 42)');
  await expectType(description, 14, 20, 400, 'rgb(92, 103, 140)');
  const t = await rect(title);
  const d = await rect(description);
  near(t.x - c.right, 44, 1, 'circle → text');
  near(d.y, t.bottom, 1, 'title → description');
  near(c.y + c.height / 2, (t.y + d.bottom) / 2, 1, 'circle centred on the text');
  const [s1, s2] = await Promise.all([rect(steps(page).nth(0)), rect(steps(page).nth(1))]);
  near(s2.y - s1.bottom, 8, 1, 'step gap');
  // The steps are not a Markdown list: no bullets, no list indent.
  near((await rect(circle)).x, (await rect(article(page))).x, 1, 'circle on the content edge');
});

test('A5: buttons — size, colours, icons, targets, gap', async ({page}) => {
  await expect(buttons(page)).toHaveCount(2);
  const primary = buttons(page).nth(0);
  const secondary = buttons(page).nth(1);
  await expect(primary).toHaveText('Get Started');
  await expect(secondary).toHaveText('View on GitHub');
  await expect(primary).toHaveAttribute('href', '/docs/getting-started/quick-start');
  // docusaurus.config.ts › customFields.githubUrl, today's value.
  await expect(secondary).toHaveAttribute('href', 'https://github.com/');

  const p = await rect(primary);
  const s = await rect(secondary);
  near(p.height, 45, 0.5, 'primary height');
  near(s.height, 45, 0.5, 'secondary height');
  near(s.x - p.right, 16, 1, 'button gap');
  near(p.y, s.y, 0.5, 'same row');
  await expect(primary).toHaveCSS('background-color', 'rgb(44, 141, 91)');
  await expect(primary).toHaveCSS('color', WHITE);
  await expect(primary).toHaveCSS('border-radius', '8px');
  await expect(primary).toHaveCSS('font-size', '16px');
  await expect(primary).toHaveCSS('font-weight', '500');
  await expect(secondary).toHaveCSS('background-color', WHITE);
  await expect(secondary).toHaveCSS('border-top-color', 'rgb(229, 235, 243)');
  await expect(secondary).toHaveCSS('color', 'rgb(15, 23, 42)');

  const arrow = await rect(primary.locator('svg[data-icon="arrow-right"]'));
  const primaryLabel = await rect(primary.locator('[data-part="label"]'));
  expect({w: arrow.width, h: arrow.height}).toEqual({w: 20, h: 20});
  near(arrow.x - primaryLabel.right, 10, 1, 'label → arrow');
  near(primaryLabel.x - p.x, 24, 1, 'primary left padding');
  near(p.right - arrow.right, 24, 1, 'primary right padding');

  const mark = await rect(secondary.locator('svg[data-icon="github"]'));
  const secondaryLabel = await rect(secondary.locator('[data-part="label"]'));
  expect({w: mark.width, h: mark.height}).toEqual({w: 24, h: 24});
  near(secondaryLabel.x - mark.right, 10, 1, 'mark → label');
  near(mark.x - s.x, 24, 1, 'secondary left padding');
});

test('A6: vertical rhythm between the blocks', async ({page}) => {
  const lead = await rect(article(page).locator('> p').first());
  const callout = await rect(block(page, 'callout'));
  const inside = await rect(h2(page, 'What’s inside?'));
  const grid = await rect(block(page, 'card-grid'));
  const quickStart = await rect(h2(page, 'Quick Start'));
  const stepList = await rect(block(page, 'steps'));
  const row = await rect(block(page, 'button-row'));
  near(callout.y - lead.bottom, 24, 2, 'lead → callout');
  near(inside.y - callout.bottom, 24, 2, 'callout → "What’s inside?"');
  near(grid.y - inside.bottom, 12, 2, '"What’s inside?" → cards');
  near(quickStart.y - grid.bottom, 24, 2, 'cards → "Quick Start"');
  near(stepList.y - quickStart.bottom, 12, 2, '"Quick Start" → steps');
  near(row.y - stepList.bottom, 16, 2, 'steps → buttons');
  expect(inside.height).toBe(36);
});

test('A7: "What is TDocs?" and "Next Steps" are real headings, hidden from sight, and the rail jumps to their blocks', async ({page}) => {
  await hydrated(page);
  for (const [id, text, target] of [
    ['what-is-tdocs', 'What is TDocs?', 'callout'],
    ['next-steps', 'Next Steps', 'button-row'],
  ] as const) {
    const heading = article(page).locator(`h2#${id}`);
    await expect(heading).toHaveCount(1);
    await expect(heading).toContainText(text);
    const box = await rect(heading);
    expect(box.width, `${text} width`).toBeLessThanOrEqual(1);
    expect(box.height, `${text} height`).toBeLessThanOrEqual(1);
    // Hidden from sight only: still in the accessibility tree.
    await expect(page.getByRole('heading', {level: 2, name: text})).toHaveCount(1);
    expect(await heading.evaluate((el, name) => !!el.closest(`[data-block="${name}"]`), target)).toBe(true);
  }
  await page.locator('.theme-doc-toc-desktop a', {hasText: 'Next Steps'}).click();
  await expect(page).toHaveURL(/#next-steps$/);
  await expect(block(page, 'button-row')).toBeInViewport();
  await page.locator('.theme-doc-toc-desktop a', {hasText: 'What is TDocs?'}).click();
  await expect(page).toHaveURL(/#what-is-tdocs$/);
  await expect(block(page, 'callout')).toBeInViewport();
});

test('E6: Tab walks the four cards, the "Quick Start" anchor, then both buttons — the hidden heading is no stop; blocks show a focus ring', async ({page}) => {
  await hydrated(page);
  const quickStartAnchor = h2(page, 'Quick Start').locator('a.hash-link');
  const order = [...[0, 1, 2, 3].map((n) => cards(page).nth(n)), quickStartAnchor, buttons(page).nth(0), buttons(page).nth(1)];
  // Start from the "What’s inside?" heading's anchor link, the focusable element just before the grid.
  await h2(page, 'What’s inside?').locator('a.hash-link').focus();
  for (const target of order) {
    await page.keyboard.press('Tab');
    await expect(target).toBeFocused();
    if (target === quickStartAnchor) continue;
    await expect(target).toHaveCSS('outline-style', 'solid');
    await expect(target).toHaveCSS('outline-width', '2px');
    await expect(target).toHaveCSS('outline-color', 'rgb(44, 141, 91)');
  }
});

test.describe('dark mode', () => {
  test.use({colorScheme: 'dark'});

  test('A9: blocks take the dark palette; nothing keeps a white fill', async ({page}) => {
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(cards(page).first()).toHaveCSS('background-color', 'rgb(20, 28, 25)');
    await expect(buttons(page).nth(1)).toHaveCSS('background-color', 'rgb(20, 28, 25)');
    const fills = await article(page)
      .locator('[data-block], [data-block] *')
      .evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
    expect(fills.filter((fill) => fill === 'rgb(255, 255, 255)')).toEqual([]);
  });
});

test.describe('390px', () => {
  test.use({viewport: {width: 390, height: 844}});

  test('E4: one card column, no horizontal scroll', async ({page}) => {
    const [a, b] = await Promise.all([rect(cards(page).nth(0)), rect(cards(page).nth(1))]);
    near(b.x, a.x, 1, 'second card under the first');
    expect(b.y).toBeGreaterThan(a.bottom);
    // The page's own width, not the window's: the 15px kept for the scrollbar (issue 0017) is outside it.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.getBoundingClientRect().width)).toBe(0);
  });
});

test('S5 screenshot: Introduction body for comparison with the mockup', async ({page}, testInfo) => {
  const path = testInfo.outputPath('intro-content.png');
  await page.screenshot({path, fullPage: true});
  await testInfo.attach('introduction', {path, contentType: 'image/png'});
});
