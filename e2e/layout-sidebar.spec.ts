import {expect, test, type Locator, type Page} from '@playwright/test';

// Issue 0007. Colours are token values converted by hand:
// --color-bg-sidebar #F9FDFB = rgb(249, 253, 251) · --color-border-soft #ECF1F6 = rgb(236, 241, 246)
// --color-brand-200 #D8F4E3 = rgb(216, 244, 227) · --color-brand-800 #0B6843 = rgb(11, 104, 67)
// --sidebar-item-bg-hover #F1F7F4 = rgb(241, 247, 244) · --color-text-primary #0F172A = rgb(15, 23, 42)
const INTRO = '/docs/getting-started/introduction';

const near = (actual: number, expected: number, tolerance: number, what: string) =>
  expect(Math.abs(actual - expected), `${what}: ${actual} vs ${expected}`).toBeLessThanOrEqual(tolerance);

const rect = async (locator: Locator) => {
  const b = await locator.boundingBox();
  expect(b, 'element has no box').not.toBeNull();
  return {...b!, right: b!.x + b!.width, bottom: b!.y + b!.height};
};

const frame = (page: Page) => rect(page.locator('#__docusaurus'));
const container = (page: Page) => page.locator('.theme-doc-sidebar-container');
const titles = (page: Page) => container(page).locator('li.theme-doc-sidebar-item-category-level-1 > .menu__list-item-collapsible .menu__link');
const groups = (page: Page) => container(page).locator('li.theme-doc-sidebar-item-category-level-1');
const itemLinks = (scope: Locator) => scope.locator('li.theme-doc-sidebar-item-link-level-2 > a.menu__link');

/** React replaces server-rendered DOM while it hydrates (up to 15s: a cold, fully parallel run hydrates slowly); anything a test injects before that can vanish. */
const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});

/** The item's icon (a ::before pseudo-element): box in viewport coordinates, mask, colour; plus the label's box. */
const iconOf = (link: Locator) =>
  link.evaluate((el) => {
    const s = getComputedStyle(el, '::before');
    const label = el.querySelector('span')!.getBoundingClientRect();
    // A pseudo-element has no box API: it is the link's first flex child, so its box starts at the link's
    // content edge plus its own margin, and its size is the used width/height.
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const width = parseFloat(s.width);
    const height = parseFloat(s.height);
    const left = r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft) + parseFloat(s.marginLeft);
    const top = r.top + parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop) + parseFloat(s.marginTop);
    return {
      content: s.content,
      width,
      height,
      left,
      top,
      right: left + width,
      mask: s.maskImage || s.webkitMaskImage,
      color: s.backgroundColor,
      linkColor: cs.color,
      labelLeft: label.left,
      labelTop: label.top,
      labelHeight: label.height,
    };
  });

/**
 * Top edge (viewport y) of what is actually painted for the item's icon: the label is hidden, the link is
 * screenshotted, and the first pixel row that differs from the link's background is found in the browser.
 * Measures the rendered pseudo-element instead of trusting the CSS that places it.
 */
const iconInkTop = async (page: Page, link: Locator) => {
  await link.evaluate((el) => (el.querySelector('span')!.style.visibility = 'hidden'));
  const box = await rect(link);
  const png = (await link.screenshot()).toString('base64');
  await link.evaluate((el) => (el.querySelector('span')!.style.visibility = ''));
  const row = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const {data: px, width, height} = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    const bg = [px[0], px[1], px[2]];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]) > 60) return y;
      }
    }
    return -1;
  }, png);
  expect(row, 'no icon pixels found').toBeGreaterThanOrEqual(0);
  return box.y + row;
};

test('A1: sidebar is 256 wide on the pale green background with a 1px soft right border', async ({page}) => {
  await page.goto(INTRO);
  const box = await rect(container(page));
  near(box.width, 256, 0, 'sidebar width');
  await expect(container(page)).toHaveCSS('background-color', 'rgb(249, 253, 251)');
  await expect(container(page)).toHaveCSS('border-right-width', '1px');
  await expect(container(page)).toHaveCSS('border-right-color', 'rgb(236, 241, 246)');
});

test('E6: a page without a sidebar has no sidebar box and no page error', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/api');
  await expect(container(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('A2: four group titles, 16px / 700 / primary text, not clickable-looking, no caret, text 30 from the frame edge', async ({page}) => {
  await page.goto(INTRO);
  const f = await frame(page);
  await expect(titles(page)).toHaveText(['Getting Started', 'Architecture', 'Database', 'Workflows']);
  for (const title of await titles(page).all()) {
    // Full HD tier at the 1440px test viewport; 18px from 2200px up (e2e/responsive-type.spec.ts).
    await expect(title).toHaveCSS('font-size', '16px');
    await expect(title).toHaveCSS('font-weight', '700');
    await expect(title).toHaveCSS('color', 'rgb(15, 23, 42)');
    await expect(title).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(await title.evaluate((el) => getComputedStyle(el).cursor)).not.toBe('pointer');
    expect(await title.evaluate((el) => getComputedStyle(el, '::after').content)).toBe('none');
    near((await rect(title.locator('span'))).x - f.x, 30, 1, 'title text left');
  }
  await expect(container(page).locator('.menu__caret')).toHaveCount(0);

  // Titles are not links: hovering one shows no fill on the title or its row. Infima animates the fill, so read the
  // colour only after every running transition has finished — otherwise the first frame still reads transparent.
  const title = titles(page).nth(1);
  await title.hover();
  const settledBg = (l: Locator) =>
    l.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished));
      return getComputedStyle(el).backgroundColor;
    });
  expect(await settledBg(title)).toBe('rgba(0, 0, 0, 0)');
  expect(await settledBg(title.locator('xpath=..'))).toBe('rgba(0, 0, 0, 0)');
});

test('A3: the first group title starts 24px below the navbar', async ({page}) => {
  await page.goto(INTRO);
  const nav = await rect(page.locator('.navbar'));
  near((await rect(titles(page).first())).y - nav.bottom, 24, 2, 'title top below navbar');
});

test('A4: items are 36 tall with 14px text and a 36px pitch', async ({page}) => {
  await page.goto(INTRO);
  for (const group of await groups(page).all()) {
    const links = await itemLinks(group).all();
    const boxes = [];
    for (const link of links) {
      await expect(link).toHaveCSS('font-size', '14px');
      boxes.push(await rect(link));
    }
    for (const b of boxes) near(b.height, 36, 0, 'item height');
    for (let i = 1; i < boxes.length; i++) near(boxes[i].y - boxes[i - 1].y, 36, 1, 'item pitch');
  }
});

const expectActive = async (page: Page, label: string) => {
  const f = await frame(page);
  const active = container(page).locator('a.menu__link--active[href]');
  await expect(active).toHaveCount(1);
  await expect(active).toHaveText(label);
  const b = await rect(active);
  near(b.width, 216, 0, 'active pill width');
  near(b.x - f.x, 24, 1, 'active pill left');
  await expect(active).toHaveCSS('background-color', 'rgb(216, 244, 227)');
  await expect(active).toHaveCSS('border-radius', '8px');
  await expect(active).toHaveCSS('color', 'rgb(11, 104, 67)');
  return active;
};

test('A5: the open page sits in a 216px green pill, 24px from the frame edge', async ({page}) => {
  await page.goto(INTRO);
  await expectActive(page, 'Introduction');
});

const EXPECTED_ICON: Record<string, string> = {
  Introduction: 'home',
  'Quick Start': 'play-circle',
  Installation: 'download',
  Configuration: 'settings',
  Environment: 'server',
  'System Overview': 'network',
  Services: 'cube',
  Deployment: 'cloud',
  Security: 'shield',
  'Schema Overview': 'database',
  Tables: 'table',
  Relationships: 'link',
  Migrations: 'file-text',
  'User Flow': 'workflow',
  'Betting Flow': 'workflow',
  'Settlement Flow': 'flag',
};

test('A6: every item has an 18px icon, 13px in, 15px before the label, in the label colour, masked with its own file', async ({page}) => {
  await page.goto(INTRO);
  const links = itemLinks(container(page));
  await expect(links).toHaveCount(16);
  for (const link of await links.all()) {
    const label = (await link.innerText()).trim();
    const icon = await iconOf(link);
    const b = await rect(link);
    expect(icon.content, label).not.toBe('none');
    // User 2026-09-16: icons 18px, labels 16px; the label keeps its mockup position (46px into the pill).
    expect({w: icon.width, h: icon.height}, label).toEqual({w: 18, h: 18});
    near(icon.left - b.x, 13, 1, `${label} icon left`);
    near(icon.labelLeft - icon.right, 15, 1, `${label} icon → text`);
    near(icon.labelLeft - b.x, 46, 1, `${label} label left`);
    expect(icon.color, `${label} icon colour`).toBe(icon.linkColor);
    const cls = await link.evaluate((el) => el.parentElement!.className);
    expect(cls, label).toContain(`sidebar-icon--${EXPECTED_ICON[label]}`);
    expect(icon.mask, label).toContain('url(');
  }
});

test('E1: on Tables only Tables is active, its icon turns brand-800, the others keep the idle colour', async ({page}) => {
  await page.goto('/docs/database/tables');
  const active = await expectActive(page, 'Tables');
  expect((await iconOf(active)).color).toBe('rgb(11, 104, 67)');
  const idle = container(page).locator('li.theme-doc-sidebar-item-link-level-2 > a.menu__link:not(.menu__link--active)');
  const colours = await idle.evaluateAll((els) => els.map((el) => getComputedStyle(el, '::before').backgroundColor));
  expect(new Set(colours).size).toBe(1);
  expect(colours[0]).not.toBe('rgb(11, 104, 67)');
});

test('E2: hovering an idle item shows the hover fill without changing its width', async ({page}) => {
  await page.goto(INTRO);
  const item = itemLinks(container(page)).filter({hasText: 'Services'});
  const before = await rect(item);
  await item.hover();
  await expect(item).toHaveCSS('background-color', 'rgb(241, 247, 244)');
  expect((await rect(item)).width).toBe(before.width);
});

test('A8: 8px from a group title to its first item, 20px from a last item to the next title', async ({page}) => {
  await page.goto(INTRO);
  const g = await groups(page).all();
  for (let i = 0; i < g.length; i++) {
    const title = await rect(titles(page).nth(i));
    const links = itemLinks(g[i]);
    near((await rect(links.first())).y - title.bottom, 8, 1, `group ${i} title → first item`);
    if (i + 1 < g.length) {
      const nextTitle = await rect(titles(page).nth(i + 1));
      near(nextTitle.y - (await rect(links.last())).bottom, 20, 1, `group ${i} last item → next title`);
    }
  }
});

test('E4: a label that wraps keeps the icon on the first line', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  const item = itemLinks(container(page)).filter({hasText: 'Settlement Flow'});
  const linkTop = (await rect(item)).y;
  const before = (await iconInkTop(page, item)) - linkTop;
  await item.evaluate((el) => {
    const span = el.querySelector('span')!;
    span.style.fontSize = '32px';
    span.style.lineHeight = '40px';
  });
  const after = await iconOf(item);
  // Precondition: the label really wraps onto a second line.
  expect(after.labelHeight).toBeGreaterThan(40);
  // The painted icon keeps its offset from the top of the item instead of sliding to the middle.
  near((await iconInkTop(page, item)) - (await rect(item)).y, before, 1, 'icon ink top within the item');
});

test('E5: at 996px the sidebar lives in the mobile menu and the icons still show', async ({page}) => {
  await page.setViewportSize({width: 996, height: 800});
  await page.goto(INTRO);
  await page.locator('.navbar__toggle').click();
  const mobileLinks = page.locator('.navbar-sidebar li.theme-doc-sidebar-item-link-level-2 > a.menu__link');
  await expect(mobileLinks.first()).toBeVisible();
  const icon = await iconOf(mobileLinks.first());
  expect(icon.content).not.toBe('none');
  expect({w: icon.width, h: icon.height}).toEqual({w: 18, h: 18});
  expect(icon.mask).toContain('url(');
});

// ---------------------------------------------------------------- issue 0026: items without an icon, any pack icon

/** Replaces the item's `sidebar-icon--*` class (null removes it), as a project's sidebars.ts would. */
const setIcon = (link: Locator, icon: string | null) =>
  link.evaluate((el, name) => {
    const li = el.parentElement!;
    li.className = li.className
      .split(/\s+/)
      .filter((c) => c && !c.startsWith('sidebar-icon--'))
      .concat(name ? [`sidebar-icon--${name}`] : [])
      .join(' ');
  }, icon);

/**
 * Painted pixels in the item's icon box, label hidden. The screenshot starts 4px into the item, left of the icon box,
 * so its first pixel is the item's own background even when the whole box is filled (the grey square this issue
 * removes paints every pixel of the box). 0 = nothing drawn.
 */
const iconInk = async (page: Page, link: Locator) => {
  await link.evaluate((el) => (el.querySelector('span')!.style.visibility = 'hidden'));
  const icon = await iconOf(link);
  const x = (await rect(link)).x + 4;
  const png = (await page.screenshot({clip: {x, y: icon.top, width: icon.right - x, height: icon.height}})).toString('base64');
  await link.evaluate((el) => (el.querySelector('span')!.style.visibility = ''));
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const px = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
    let painted = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (Math.abs(px[i] - px[0]) + Math.abs(px[i + 1] - px[1]) + Math.abs(px[i + 2] - px[2]) > 60) painted++;
    }
    return painted;
  }, png);
};

const labelLeftInItem = async (link: Locator) => (await iconOf(link)).labelLeft - (await rect(link)).x;

test('0026 A1 + A5: an item without an icon paints nothing where the icon goes, and its label stays 46px in', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  const item = itemLinks(container(page)).filter({hasText: 'Installation'});
  expect(await iconInk(page, item), 'control: the item still has its download icon').toBeGreaterThan(0);
  await setIcon(item, null);
  expect(await iconInk(page, item)).toBe(0);
  near(await labelLeftInItem(item), 46, 1, 'label left without an icon');
});

test('0026 E5: an item naming an icon that is not in the pack paints nothing', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  const item = itemLinks(container(page)).filter({hasText: 'Quick Start'});
  await setIcon(item, 'khong-co');
  expect(await iconInk(page, item)).toBe(0);
  near(await labelLeftInItem(item), 46, 1, 'label left with an unknown icon');
});

test('0026 M2: an icon outside the 15 the TDocs pages use draws its own file', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  const item = itemLinks(container(page)).filter({hasText: 'Installation'});
  await setIcon(item, 'user');
  expect((await iconOf(item)).mask).toContain('url(');
  expect(await iconInk(page, item)).toBeGreaterThan(0);
});

test('0026 E1: the open item without an icon keeps its 216px green pill and paints no icon', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  const item = await expectActive(page, 'Introduction');
  await setIcon(item, null);
  expect(await iconInk(page, item)).toBe(0);
  await expect(item).toHaveCSS('background-color', 'rgb(216, 244, 227)');
  near((await rect(item)).width, 216, 1, 'pill width');
});

test('0026 E2: in dark mode an item without an icon paints nothing', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const item = itemLinks(container(page)).filter({hasText: 'Services'});
  expect(await iconInk(page, item), 'control: the item still has its cube icon').toBeGreaterThan(0);
  await setIcon(item, null);
  expect(await iconInk(page, item)).toBe(0);
});

test('0026 E3: in the mobile menu an item without an icon paints nothing', async ({page}) => {
  await page.setViewportSize({width: 996, height: 800});
  await page.goto(INTRO);
  await hydrated(page);
  // Known separate bug (found 2026-09-18, not this issue's): the navbar's `backdrop-filter` makes it the containing
  // block of the fixed mobile menu, which is then clipped to the navbar's 67px and hidden under the page. Lifted here
  // so the icon itself can be measured; the menu bug needs its own issue and test.
  await page.addStyleTag({content: '.navbar { backdrop-filter: none !important; }'});
  await page.locator('.navbar__toggle').click();
  const item = page.locator('.navbar-sidebar li.theme-doc-sidebar-item-link-level-2 > a.menu__link').filter({hasText: 'Quick Start'});
  await expect(item).toBeVisible();
  // The menu slides in: measure only once the item has stopped moving.
  await expect.poll(async () => {
    const a = (await rect(item)).x;
    await page.waitForTimeout(50);
    return a === (await rect(item)).x && a >= 0;
  }).toBe(true);
  expect(await iconInk(page, item), 'control: the item still has its play icon').toBeGreaterThan(0);
  await setIcon(item, null);
  expect(await iconInk(page, item)).toBe(0);
});

test('0026 E4: a wrapped label on an item without an icon stays in one column, 46px in', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  const item = itemLinks(container(page)).filter({hasText: 'Settlement Flow'});
  await setIcon(item, null);
  await item.evaluate((el) => {
    const span = el.querySelector('span')!;
    span.style.fontSize = '32px';
    span.style.lineHeight = '40px';
  });
  expect((await iconOf(item)).labelHeight, 'precondition: the label wraps').toBeGreaterThan(40);
  near(await labelLeftInItem(item), 46, 1, 'wrapped label left');
  expect(await iconInk(page, item)).toBe(0);
});

test('A10: screenshot of the sidebar for manual comparison', async ({page}, testInfo) => {
  await page.goto(INTRO);
  await page.evaluate(() => document.fonts.ready);
  const path = testInfo.outputPath('layout-sidebar.png');
  await container(page).screenshot({path});
  await testInfo.attach('sidebar', {path, contentType: 'image/png'});
});
