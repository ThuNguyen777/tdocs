import {expect, test, type Page} from '@playwright/test';

// Issue 0005. Colours are the token values converted by hand:
// --color-border-soft #ECF1F6 = rgb(236, 241, 246) · --color-text-secondary #5C678C = rgb(92, 103, 140).
const INTRO = '/docs/getting-started/introduction';
// Issue 0014 filled Introduction past one screen; checks that need a short page use this placeholder.
const SHORT_PAGE = '/docs/getting-started/quick-start';
const BORDER_SOFT = 'rgb(236, 241, 246)';
const TEXT_SECONDARY = 'rgb(92, 103, 140)';

/** React replaces server-rendered DOM while it hydrates (up to 15s: a cold, fully parallel run hydrates slowly); anything a test injects before that can vanish. */
const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox();
  expect(b, `${selector} has no box`).not.toBeNull();
  return b!;
};

const near = (actual: number, expected: number, tolerance: number, what: string) =>
  expect(Math.abs(actual - expected), `${what}: ${actual} vs ${expected}`).toBeLessThanOrEqual(tolerance);

/** Page-coordinate box of the illustration pseudo-element, read from its used position — not from the rule that places it. */
const illustration = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector('.main-wrapper')!;
    const s = getComputedStyle(host, '::before');
    const h = host.getBoundingClientRect();
    const left = h.left + host.clientLeft + parseFloat(s.left) + window.scrollX;
    const top = h.top + host.clientTop + parseFloat(s.top) + window.scrollY;
    return {
      left,
      top,
      right: left + parseFloat(s.width),
      bottom: top + parseFloat(s.height),
      width: parseFloat(s.width),
      height: parseFloat(s.height),
      position: s.position,
      pointerEvents: s.pointerEvents,
      image: s.backgroundImage,
      content: s.content,
      mask: s.maskImage || s.webkitMaskImage,
      // Read in the same call: the page still grows while fonts load and Scalar renders, and a footer measured a moment
      // later sat 24px (Introduction) or a whole screen (API) lower than the illustration measured before it.
      footerTop: document.querySelector('footer.footer')!.getBoundingClientRect().top + window.scrollY,
    };
  });

/**
 * The colour really painted at a viewport point: the nearest element up the tree whose own box covers the point and
 * has a fill, otherwise the page canvas (<html>'s background). Walking up by DOM alone would wrongly report <body>'s
 * colour below the end of <body>'s box.
 */
const paintedAt = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => {
      for (let el = document.elementFromPoint(px, py); el && el !== document.documentElement; el = el.parentElement) {
        const r = el.getBoundingClientRect();
        const bg = getComputedStyle(el).backgroundColor;
        if (bg !== 'rgba(0, 0, 0, 0)' && px >= r.left && px < r.right && py >= r.top && py < r.bottom) return bg;
      }
      return getComputedStyle(document.documentElement).backgroundColor;
    },
    [x, y],
  );

/** Width the page lays out in: the window minus any room kept for a vertical scrollbar. */
const pageWidthOf = (page: Page) => page.evaluate(() => document.documentElement.getBoundingClientRect().width);

const scrollToEnd = (page: Page) => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

const insertSpacer = async (page: Page, height: number) => {
  await hydrated(page);
  await page.evaluate((h) => {
    const spacer = document.createElement('div');
    spacer.style.height = `${h}px`;
    document.querySelector('article')!.appendChild(spacer);
  }, height);
};

// ------------------------------------------------------------------ the shell

/** A token's value as the browser resolves it in the current colour mode. */
const resolvedColor = (page: Page, token: string) =>
  page.evaluate((name) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = `var(${name})`;
    document.body.appendChild(probe);
    const out = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return out;
  }, token);

/** A length token in px, measured rather than parsed, so `calc()` and the responsive overrides resolve too. */
const resolvedLength = (page: Page, token: string) =>
  page.evaluate((name) => {
    const probe = document.createElement('div');
    probe.style.cssText = `position:absolute;visibility:hidden;width:var(${name})`;
    document.body.appendChild(probe);
    const out = probe.getBoundingClientRect().width;
    probe.remove();
    return out;
  }, token);

// Issue 0030: the app fills the window, so the only place the page colour still shows is the strip
// `scrollbar-gutter: stable` keeps on the right. A page colour unlike the app reads as a stripe down that edge.
test('A1: the page behind the app carries the same colour as the app', async ({page}) => {
  await page.goto(INTRO);
  const bgApp = await resolvedColor(page, '--color-bg-app');
  expect(await resolvedColor(page, '--color-bg-page'), '--color-bg-page must match --color-bg-app').toBe(bgApp);
  await expect(page.locator('body')).toHaveCSS('background-color', bgApp);
});

test('A2 + A3: the frame fills the page, has square corners, and reaches the bottom on a short page', async ({page}) => {
  await page.goto(SHORT_PAGE);
  const frame = await box(page, '#__docusaurus');
  // The page's own width, not the window's: the strip kept for the scrollbar (issue 0017) is outside it.
  const pageWidth = await pageWidthOf(page);
  expect({x: frame.x, y: frame.y, width: frame.width}).toEqual({x: 0, y: 0, width: pageWidth});
  near(frame.y + frame.height, 1086, 1, 'frame bottom');
  const root = page.locator('#__docusaurus');
  await expect(root).toHaveCSS('border-radius', '0px');
  await expect(root).toHaveCSS('background-color', await resolvedColor(page, '--color-bg-app'));
  // A short page must not scroll: the frame's top margin leaking out of <body> once made it 1106 tall.
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(1086);
});

test('E1: after scrolling a long page by 600px the navbar still sits at the top of the viewport', async ({page}) => {
  await page.goto(INTRO);
  await insertSpacer(page, 3000);
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);
  expect((await box(page, '.navbar')).y).toBe(0);
});

// User 2026-09-18: the page must always fill the screen. The frame was capped at 1440, then at 1720; both
// left the canvas showing beside the content on a wide screen. 3840 is the widest screen worth guarding.
for (const width of [1920, 2560, 3840]) {
  test(`E2 (${width}px): the frame fills the page — no width cap and no side margin left`, async ({page}) => {
    await page.setViewportSize({width, height: 1080});
    await page.goto(INTRO);
    const frame = await box(page, '#__docusaurus');
    expect({x: frame.x, width: frame.width}).toEqual({x: 0, width: await pageWidthOf(page)});
  });
}

// Issue 0005: <body> used to stop after one screen, and the white <html> showed below it down both sides.
test('E5: <body> covers the whole page, not just the first screen', async ({page}) => {
  await page.setViewportSize({width: 1920, height: 950});
  await page.goto(INTRO);
  await scrollToEnd(page);
  const r = await page.evaluate(() => ({
    body: document.body.getBoundingClientRect().height,
    doc: document.documentElement.scrollHeight,
  }));
  expect(r.doc, 'the page must really be taller than the screen').toBeGreaterThan(950 + 100);
  expect(r.body).toBeGreaterThanOrEqual(r.doc - 1);
});

test('E6: a page taller than the screen ends at the frame bottom, with nothing left under it', async ({page}) => {
  await page.setViewportSize({width: 1920, height: 950});
  await page.goto(INTRO);
  await scrollToEnd(page);
  const gap = await page.evaluate(() => {
    const frame = document.querySelector('#__docusaurus')!.getBoundingClientRect();
    return document.documentElement.scrollHeight - (frame.bottom + window.scrollY);
  });
  // scrollHeight is a whole number, the frame bottom can be half a pixel
  near(gap, 0, 1, 'strip under the frame');
});

test('E7: on a phone the page colour also continues past the first screen', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto(INTRO);
  await scrollToEnd(page);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(844 + 200);
  expect(await paintedAt(page, 2, 840)).toBe(await resolvedColor(page, '--color-bg-page'));
});

test('E3: on a 390px phone the frame reaches the edges and there is no horizontal scroll', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto(INTRO);
  expect((await box(page, '#__docusaurus')).x).toBe(0);
  await expect(page.locator('#__docusaurus')).toHaveCSS('border-radius', '0px');
  // The page's own width, not the window's: the strip kept for the scrollbar (issue 0017) is outside it.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.getBoundingClientRect().width)).toBe(0);
});

// ------------------------------------------- content centred in its column (issue 0030)

/**
 * The doc item's box against the column that holds it. The item is the column child that wraps the article;
 * its own class comes from a CSS module, so it carries a build hash and cannot be selected by name.
 */
const contentGaps = (page: Page) =>
  page.evaluate(() => {
    const col = document.querySelector('.docs-doc-page main > .container > .row > .col:not(.col--3)')!;
    const item = col.querySelector('article')!.parentElement!;
    const c = col.getBoundingClientRect();
    const i = item.getBoundingClientRect();
    return {left: i.left - c.left, right: c.right - i.right, width: i.width};
  });

test('A11: on a 2560px screen the text stops at --content-max-width and sits centred in its column', async ({page}) => {
  await page.setViewportSize({width: 2560, height: 1080});
  await page.goto(INTRO);
  await hydrated(page);
  const gaps = await contentGaps(page);
  near(gaps.width, await resolvedLength(page, '--content-max-width'), 1, 'content width');
  near(gaps.left, gaps.right, 1, 'space each side of the content');
  expect(gaps.left, 'a 2560px screen must leave real space beside the text').toBeGreaterThan(100);
});

test('A12: at 1440 the column is the limit, so the text keeps the column padding on both sides', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  const gaps = await contentGaps(page);
  const padding = await resolvedLength(page, '--layout-padding-content');
  expect(gaps.width).toBeLessThan(await resolvedLength(page, '--content-max-width'));
  near(gaps.left, padding, 1, 'space left of the content');
  near(gaps.right, padding, 1, 'space right of the content');
});

test('A13: widening the window from 1440 to 2560 changes neither the sidebar nor the right rail', async ({page}) => {
  const RAIL = '.docs-doc-page main > .container > .row > .col--3';
  await page.setViewportSize({width: 1440, height: 1080});
  await page.goto(INTRO);
  await hydrated(page);
  const narrow = {sidebar: (await box(page, '.theme-doc-sidebar-container')).width, rail: (await box(page, RAIL)).width};
  await page.setViewportSize({width: 2560, height: 1080});
  const wide = {sidebar: (await box(page, '.theme-doc-sidebar-container')).width, rail: (await box(page, RAIL)).width};
  expect(wide).toEqual(narrow);
});

test('A14: breadcrumb, heading, body text and the previous/next pair share one left edge', async ({page}) => {
  await page.setViewportSize({width: 2560, height: 1080});
  await page.goto(INTRO);
  await hydrated(page);
  const edges = await page.evaluate(() => {
    const left = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().left ?? null;
    return {
      breadcrumb: left('.theme-doc-breadcrumbs'),
      heading: left('.theme-doc-markdown h1'),
      paragraph: left('.theme-doc-markdown p'),
      pagination: left('.pagination-nav'),
    };
  });
  expect(Object.entries(edges).filter(([, v]) => v === null).map(([k]) => k), 'every block must be on the page').toEqual([]);
  const values = Object.values(edges) as number[];
  near(Math.max(...values), Math.min(...values), 1, `left edges ${JSON.stringify(edges)}`);
});

test('A4: footer has a 1px soft top border, is 74 tall and ends at the frame bottom', async ({page}) => {
  await page.goto(INTRO);
  const footer = page.locator('footer.footer');
  await expect(footer).toHaveCSS('border-top-width', '1px');
  await expect(footer).toHaveCSS('border-top-color', BORDER_SOFT);
  const f = await box(page, 'footer.footer');
  const frame = await box(page, '#__docusaurus');
  near(f.height, 74, 1, 'footer height');
  near(f.y + f.height, frame.y + frame.height, 1, 'footer bottom vs frame bottom');
});

test('A5: footer logo, name and tagline', async ({page}) => {
  await page.goto(INTRO);
  const frame = await box(page, '#__docusaurus');
  const logo = await box(page, 'footer.footer img');
  expect({width: logo.width, height: logo.height}).toEqual({width: 36, height: 36});
  near(logo.x - frame.x, 24, 1, 'logo left inset');

  const name = page.locator('footer.footer').getByText('TDocs', {exact: true});
  const nameBox = (await name.boundingBox())!;
  near(nameBox.x - (logo.x + logo.width), 8, 1, 'logo → name gap');
  await expect(name).toHaveCSS('font-size', '16px');
  await expect(name).toHaveCSS('font-weight', '700');
  await expect(name).toHaveCSS('color', 'rgb(15, 23, 42)');

  const tagline = page.locator('footer.footer').getByText('Build. Integrate. Scale.', {exact: true});
  await expect(tagline).toHaveCSS('font-size', '14px');
  await expect(tagline).toHaveCSS('color', TEXT_SECONDARY);
});

test('A6: six footer links, 14px, secondary colour, 24px apart', async ({page}) => {
  await page.goto(INTRO);
  const links = page.locator('footer.footer a.footer__link-item');
  await expect(links).toHaveCount(6);
  const boxes = [];
  for (const link of await links.all()) {
    await expect(link).toHaveCSS('font-size', '14px');
    await expect(link).toHaveCSS('color', TEXT_SECONDARY);
    boxes.push((await link.boundingBox())!);
  }
  for (let i = 1; i < boxes.length; i++) near(boxes[i].x - (boxes[i - 1].x + boxes[i - 1].width), 24, 1, `gap before link ${i}`);
});

test('A7: GitHub link from config opens a new tab; the sun is the colour-mode button at the right edge (issue 0012 replaced rule L4)', async ({page}) => {
  await page.goto(INTRO);
  const github = page.locator('footer.footer a[aria-label="GitHub"]');
  await expect(github).toHaveAttribute('href', 'https://github.com/');
  await expect(github).toHaveAttribute('target', '_blank');
  const githubIcon = (await github.locator('svg').boundingBox())!;
  expect({w: githubIcon.width, h: githubIcon.height}).toEqual({w: 24, h: 24});

  const sun = page.locator('footer.footer svg:visible').last();
  const sunBox = (await sun.boundingBox())!;
  expect({w: sunBox.width, h: sunBox.height}).toEqual({w: 24, h: 24});
  expect(await sun.evaluate((el) => el.closest('button')?.getAttribute('aria-label'))).toMatch(/^Switch to (dark|light) mode$/);
  const frame = await box(page, '#__docusaurus');
  near(frame.x + frame.width - (sunBox.x + sunBox.width), 24, 1, 'sun right inset');
});

for (const path of [INTRO, '/api']) {
  test(`A8${path === '/api' ? ' + E6' : ''}: illustration sits bottom-right of the content area on ${path}`, async ({page}) => {
    await page.goto(path);
    const art = await illustration(page);
    const frame = await box(page, '#__docusaurus');
    expect(art.image).toContain('url(');
    expect(art.pointerEvents).toBe('none');
    near(art.right, frame.x + frame.width, 1, 'illustration right');
    near(art.bottom, art.footerTop, 1, 'illustration bottom');
    // User 2026-09-16: the whole picture at 490 tall (1412 × 994 source → 696 wide), no crop, so the hillside
    // runs out to the bottom-left like the mockup; then a light left-to-right fade (30% opaque → full at 50%).
    near(art.height, 490, 2, 'illustration height');
    near(art.width, (490 * 1412) / 994, 1, 'illustration width = whole picture at that height');
    expect(art.mask.replace(/\s+/g, ' ')).toBe('linear-gradient(to right, rgba(0, 0, 0, 0.3), rgb(0, 0, 0) 50%)');
  });
}

test('E4: on a page taller than the viewport the illustration stays at the end of the content, not on the screen', async ({page}) => {
  await page.goto(INTRO);
  await insertSpacer(page, 1500);
  const art = await illustration(page);
  const footerTop = await page.evaluate(() => document.querySelector('footer')!.getBoundingClientRect().top + window.scrollY);
  expect(art.position).toBe('absolute');
  near(art.bottom, footerTop, 1, 'illustration bottom vs footer top (page coordinates)');
  expect(art.bottom).toBeGreaterThan(1086);
});

test('A9: a link under the illustration still receives the click', async ({page}) => {
  await page.goto(SHORT_PAGE);
  await hydrated(page);
  await page.evaluate(() => {
    // Pushes the link down into the illustration, which is anchored 490px above the footer. It was 260px
    // while the frame was inset 20px top and bottom; issue 0030 gave a short page those 40px back, which
    // moved the footer — and the illustration with it — below the link. Anything from ~285 to ~770 works.
    const spacer = document.createElement('div');
    spacer.style.height = '340px';
    const p = document.createElement('p');
    const a = document.createElement('a');
    a.href = '#under-illustration';
    a.id = 'under-illustration';
    a.textContent = 'link under the illustration';
    a.style.display = 'block';
    p.append(a);
    document.querySelector('article')!.append(spacer, p);
  });
  const art = await illustration(page);
  const link = (await page.locator('#under-illustration').boundingBox())!;
  const x = Math.max(art.left, link.x) + 5;
  const y = link.y + link.height / 2;
  // Precondition: the probe point is inside both boxes, otherwise the check proves nothing.
  expect(x < link.x + link.width && x < art.right && y > art.top && y < art.bottom, JSON.stringify({x, y, art, link})).toBe(true);
  const hit = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest('a')?.id, [x, y]);
  expect(hit).toBe('under-illustration');
});

test('A10: screenshot of Introduction for manual comparison', async ({page}, testInfo) => {
  await page.goto(INTRO);
  await page.evaluate(() => document.fonts.ready);
  const path = testInfo.outputPath('layout-frame-introduction.png');
  await page.screenshot({path, fullPage: true});
  await testInfo.attach('introduction', {path, contentType: 'image/png'});
});
