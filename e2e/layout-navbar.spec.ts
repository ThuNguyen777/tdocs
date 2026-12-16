import {expect, test, type Locator, type Page} from '@playwright/test';

// Issue 0006. Colours are token values converted by hand:
// --navbar-item-color #52627E = rgb(82, 98, 126) · --color-brand-800 #0B6843 = rgb(11, 104, 67)
// --color-brand-700 #1D784D = rgb(29, 120, 77) · --color-border-soft #ECF1F6 = rgb(236, 241, 246)
// --color-border-default #E5EBF3 = rgb(229, 235, 243) · --search-color #737F9D = rgb(115, 127, 157)
const INTRO = '/docs/getting-started/introduction';
const LABELS = ['Docs', 'API', 'Architecture', 'Database', 'Workflows', 'Guides'];

const near = (actual: number, expected: number, tolerance: number, what: string) =>
  expect(Math.abs(actual - expected), `${what}: ${actual} vs ${expected}`).toBeLessThanOrEqual(tolerance);

const rect = async (locator: Locator) => {
  const b = await locator.boundingBox();
  expect(b, 'element has no box').not.toBeNull();
  return {...b!, right: b!.x + b!.width, bottom: b!.y + b!.height};
};

const frame = (page: Page) => rect(page.locator('#__docusaurus'));
const navLinks = (page: Page) => page.locator('.navbar__items:not(.navbar__items--right) a.navbar__link');
// Issue 0010: the box is the search plugin's own markup (`div.navbar__search` > `input.navbar__search-input` + `kbd` hints).
const searchBox = (page: Page) => page.locator('.navbar .navbar__search');
const searchInput = (page: Page) => searchBox(page).locator('input.navbar__search-input');
const rightItems = (page: Page) => page.locator('.navbar__items--right');

/** React replaces server-rendered DOM while it hydrates (up to 15s: a cold, fully parallel run hydrates slowly); anything a test injects before that can vanish. */
const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});

/** Box of the active link's underline (a pseudo-element), plus the width of the link's text. */
const underline = (link: Locator) =>
  link.evaluate((el) => {
    const s = getComputedStyle(el, '::after');
    const r = el.getBoundingClientRect();
    const height =
      parseFloat(s.height) + parseFloat(s.paddingTop) + parseFloat(s.paddingBottom) + parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth);
    const width = parseFloat(s.width) + parseFloat(s.paddingLeft) + parseFloat(s.paddingRight);
    const top = r.top + el.clientTop + parseFloat(s.top);
    const range = document.createRange();
    range.selectNodeContents(el);
    return {
      content: s.content,
      width,
      height,
      bottom: top + height,
      color: parseFloat(s.borderBottomWidth) > 0 ? s.borderBottomColor : s.backgroundColor,
      textWidth: range.getBoundingClientRect().width,
    };
  });

test('A1: navbar is 68 tall, white, with a 1px soft bottom border', async ({page}) => {
  await page.goto(INTRO);
  const navbar = page.locator('.navbar');
  near((await rect(navbar)).height, 68, 0, 'navbar height');
  const bg = await navbar.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(['rgb(255, 255, 255)', 'rgba(255, 255, 255, 0.92)']).toContain(bg);
  await expect(navbar).toHaveCSS('border-bottom-width', '1px');
  await expect(navbar).toHaveCSS('border-bottom-color', 'rgb(236, 241, 246)');
});

test('A2: logo is 40 × 40, 24px from the frame, vertically centred', async ({page}) => {
  await page.goto(INTRO);
  const f = await frame(page);
  const nav = await rect(page.locator('.navbar'));
  const logo = await rect(page.locator('.navbar__logo img').filter({visible: true}));
  expect({w: logo.width, h: logo.height}).toEqual({w: 40, h: 40});
  near(logo.x - f.x, 24, 1, 'logo left inset');
  near(logo.y + logo.height / 2, nav.y + nav.height / 2, 1, 'logo vertical centre');
});

test('A3: wordmark is 20px / 700 / primary text, 8px after the logo box', async ({page}) => {
  await page.goto(INTRO);
  const title = page.locator('.navbar__title');
  await expect(title).toHaveText('TDocs');
  // Full HD tier at the 1440px test viewport; 24px from 2200px up (e2e/responsive-type.spec.ts).
  await expect(title).toHaveCSS('font-size', '20px');
  await expect(title).toHaveCSS('font-weight', '700');
  await expect(title).toHaveCSS('color', 'rgb(15, 23, 42)');
  const logo = await rect(page.locator('.navbar__logo img').filter({visible: true}));
  near((await rect(title)).x - logo.right, 8, 1, 'logo → wordmark gap');
});

const expectLinkGeometry = async (page: Page) => {
  const f = await frame(page);
  const links = navLinks(page);
  await expect(links).toHaveText(LABELS);
  near((await rect(links.first())).x - f.x, 296, 2, 'Docs link left');
  for (const link of await links.all()) {
    await expect(link).toHaveCSS('font-size', '14px');
    await expect(link).toHaveCSS('font-weight', '500');
    await expect(link).toHaveCSS('padding-left', '20px');
    await expect(link).toHaveCSS('padding-right', '20px');
  }
};

test('A4: first link lines up with the content column; links are 14px / 500 with 20px side padding', async ({page}) => {
  await page.goto(INTRO);
  await expectLinkGeometry(page);
});

test('E4: on a 1920px viewport the first link is still 296px from the frame edge', async ({page}) => {
  await page.setViewportSize({width: 1920, height: 1080});
  await page.goto(INTRO);
  await expectLinkGeometry(page);
});

test('G2: a longer brand name does not move the links', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  const before = (await rect(navLinks(page).first())).x;
  await page.locator('.navbar__title').evaluate((el) => (el.textContent = 'A Much Longer Product Name Docs'));
  expect((await rect(navLinks(page).first())).x).toBe(before);
});

test('A5: idle links use --navbar-item-color, the active link --color-brand-800', async ({page}) => {
  await page.goto(INTRO);
  const colors = await navLinks(page).evaluateAll((els) => els.map((el) => getComputedStyle(el).color));
  expect(colors).toEqual(['rgb(11, 104, 67)', ...Array(5).fill('rgb(82, 98, 126)')]);
});

const UNDERLINE_CASES: Array<[string, string]> = [
  [INTRO, 'Docs'],
  ['/docs/architecture/services', 'Architecture'],
  ['/api', 'API'],
];

for (const [path, label] of UNDERLINE_CASES) {
  test(`A6${label === 'Docs' ? '' : label === 'API' ? ' + E2' : ' + E1'}: 2px underline under "${label}" on ${path}, text width + 2, on the navbar bottom`, async ({page}) => {
    await page.goto(path);
    const active = page.locator('a.navbar__link--active');
    await expect(active).toHaveText(label);
    const line = await underline(active);
    const nav = await rect(page.locator('.navbar'));
    expect(line.content).not.toBe('none');
    near(line.height, 2, 0, 'underline height');
    expect(line.color).toBe('rgb(29, 120, 77)');
    near(line.width, line.textWidth + 2, 1, 'underline width');
    near(line.bottom, nav.bottom, 1, 'underline bottom');
    // No other link carries an underline.
    const others = await page
      .locator('a.navbar__link:not(.navbar__link--active)')
      .evaluateAll((els) => els.map((el) => getComputedStyle(el, '::after').content));
    expect(others.filter((c) => c !== 'none')).toEqual([]);
  });
}

test('E2: link positions on /api are the same as on a docs page', async ({page}) => {
  await page.goto(INTRO);
  const docs = await navLinks(page).evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().x)));
  await page.goto('/api');
  const api = await navLinks(page).evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().x)));
  expect(api).toEqual(docs);
});

test('A7: search box geometry (260 × 38), 20px glass icon from the icon pack, placeholder, shortcut hint', async ({page}) => {
  await page.goto(INTRO);
  // The shortcut hint only renders in the browser, after hydration.
  await hydrated(page);
  const box = searchBox(page);
  const b = await rect(box);
  // User 2026-09-16: the right-hand cluster shrinks (was 280 × 42, 24px icon).
  expect({w: b.width, h: b.height}).toEqual({w: 260, h: 38});
  await expect(box).toHaveCSS('border-radius', '8px');
  await expect(box).toHaveCSS('border-top-width', '1px');
  await expect(box).toHaveCSS('border-top-color', 'rgb(229, 235, 243)');

  // Icon: search.svg from the pack, drawn as a mask on the box; the plugin's own glass is not shown.
  const icon = await box.evaluate((el) => {
    const s = getComputedStyle(el, '::before');
    const r = el.getBoundingClientRect();
    return {
      content: s.content,
      w: parseFloat(s.width),
      h: parseFloat(s.height),
      left: r.left + el.clientLeft + parseFloat(s.left) - r.left,
      mask: s.maskImage || s.webkitMaskImage,
    };
  });
  expect(icon.content).not.toBe('none');
  expect({w: icon.w, h: icon.h}).toEqual({w: 20, h: 20});
  near(icon.left, 12, 1, 'icon left inset');
  expect(icon.mask).toContain('url(');
  await expect(box.locator('> svg')).toBeHidden();

  const input = searchInput(page);
  await expect(input).toHaveAttribute('placeholder', 'Search documentation…');
  await expect(input).toHaveCSS('font-size', '14px');
  expect(await input.evaluate((el) => getComputedStyle(el, '::placeholder').color)).toBe('rgb(115, 127, 157)');
  // The whole placeholder fits: its rendered width is not larger than the input's content box.
  const fits = await input.evaluate((el) => {
    const s = getComputedStyle(el);
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const content = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    return {text: ctx.measureText((el as HTMLInputElement).placeholder).width, content};
  });
  expect(fits.text, JSON.stringify(fits)).toBeLessThanOrEqual(fits.content);

  // The keys (`ctrl` `K` / `⌘` `K`) sit in one hint chip; the chip is what lines up 12px from the right.
  expect(await box.locator('kbd').count()).toBeGreaterThan(0);
  const chip = box.locator('div:has(> kbd)');
  near(b.right - (await rect(chip)).right, 12, 1, 'shortcut hint right inset');

  // The hint is drawn over the input: the placeholder must end before it (at least 4px), not run under it.
  const textEnd = await input.evaluate((el) => {
    const s = getComputedStyle(el);
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    return el.getBoundingClientRect().left + el.clientLeft + parseFloat(s.paddingLeft) + ctx.measureText((el as HTMLInputElement).placeholder).width;
  });
  const hintLeft = (await rect(chip)).x;
  expect(hintLeft - textEnd, `placeholder ends at ${textEnd}, hint starts at ${hintLeft}`).toBeGreaterThanOrEqual(4);
});

test('A7b: while typing, the input still fills the search box (the suggestion library wraps it in a span)', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  const box = searchBox(page);
  const b = await rect(box);
  await searchInput(page).click();
  await searchInput(page).fill('Flow');
  await expect(box.locator('span > input.navbar__search-input')).toHaveCount(1);
  const i = await rect(searchInput(page));
  // Inner box: 1px border on each side.
  near(i.y, b.y + 1, 1, 'input top while typing');
  near(i.height, b.height - 2, 1, 'input height while typing');
  near(i.x, b.x + 1, 1, 'input left while typing');
});

test('A11 (issue 0010): the search box is a real input — reachable with Tab, focused by a click on the icon', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  await navLinks(page).last().focus();
  await page.keyboard.press('Tab');
  await expect(searchInput(page)).toBeFocused();
  await page.locator('body').click({position: {x: 5, y: 500}});
  // Risk G1: the drawn icon sits over the box edge; clicking it must still focus the input.
  const b = await rect(searchBox(page));
  await page.mouse.click(b.x + 22, b.y + b.height / 2);
  await expect(searchInput(page)).toBeFocused();
});

// Issue 0013: the avatar is switched off on this site (the component stays in the template), so the sun is the last item.
// --navbar-icon-bg-size 34px, --navbar-icon-size 20px.
const noAvatarAndSunGeometry = async (page: Page) => {
  await page.goto(INTRO);
  await hydrated(page);
  // A1: no right-side item reads exactly "N".
  await expect(rightItems(page).getByText('N', {exact: true})).toHaveCount(0);
  // A2: the search box is the only right-side item holding a <kbd>; the first icon shown outside it is the sun (the moon in dark mode).
  const sunIcon = page.locator('.navbar__items--right > :not(:has(kbd)) svg:visible').first();
  const s = await rect(sunIcon);
  expect({w: s.width, h: s.height}).toEqual({w: 20, h: 20});
  // Issue 0012: the sun is the colour-mode button.
  expect(await sunIcon.evaluate((el) => el.closest('button')?.getAttribute('aria-label'))).toMatch(/^Switch to (dark|light) mode$/);
  const discRight = s.x + s.width / 2 + 34 / 2;
  near((await frame(page)).right - discRight, 24, 1, 'sun disc → frame edge');
  near(s.x - (await rect(searchBox(page))).right, 20, 1, 'search → sun');
};

test('A8 + A9 (issue 0013): no avatar; the sun disc sits 24px from the frame edge, the icon 20px after the search box', async ({page}) => {
  await noAvatarAndSunGeometry(page);
});

test.describe('dark mode', () => {
  test.use({colorScheme: 'dark'});
  test('E1 (issue 0013): no avatar and the same sun geometry in dark mode', async ({page}) => {
    await noAvatarAndSunGeometry(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});

test('S6 fidelity: the navbar sun sits on a 34px pale circle and uses the primary text colour; ⌘K reads darker than the placeholder', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  // Measured on the mockup: circle #F6F8FB = rgb(246, 248, 251), centred on the icon — Ø 38 measured, 34 since the user shrank the cluster;
  // sun stroke near-black → --color-text-primary #0F172A = rgb(15, 23, 42); chip text → --color-text-secondary rgb(92, 103, 140) / 600.
  const holder = page.locator('.navbar__items--right > :not(:has(kbd)):has(svg)').first();
  const icon = await rect(holder.locator('svg:visible'));
  const circle = await holder.evaluate((el) => {
    const s = getComputedStyle(el, '::before');
    const r = el.getBoundingClientRect();
    const w = parseFloat(s.width);
    const h = parseFloat(s.height);
    // `translate` may be 'none', px or % of the pseudo's own size.
    const parts = s.translate === 'none' ? [] : s.translate.split(' ');
    const shift = (v: string | undefined, size: number) => (!v ? 0 : v.endsWith('%') ? (parseFloat(v) / 100) * size : parseFloat(v));
    const left = r.left + parseFloat(s.left) + shift(parts[0], w);
    const top = r.top + parseFloat(s.top) + shift(parts[1], h);
    return {w, h, cx: left + w / 2, cy: top + h / 2, bg: s.backgroundColor, radius: s.borderRadius, content: s.content};
  });
  expect(circle.content).not.toBe('none');
  expect({w: circle.w, h: circle.h, bg: circle.bg, radius: circle.radius}).toEqual({w: 34, h: 34, bg: 'rgb(246, 248, 251)', radius: '50%'});
  near(circle.cx, icon.x + icon.width / 2, 1, 'circle centre x');
  near(circle.cy, icon.y + icon.height / 2, 1, 'circle centre y');
  await expect(holder).toHaveCSS('color', 'rgb(15, 23, 42)');

  for (const kbd of await searchBox(page).locator('kbd').all()) {
    await expect(kbd).toHaveCSS('color', 'rgb(92, 103, 140)');
    await expect(kbd).toHaveCSS('font-weight', '600');
  }
});

// A10 ("always light, no switch") was superseded by issue 0012 — the switch now works; see e2e/color-mode.spec.ts.

test('E3: at 996px the mobile menu button shows and nothing overflows', async ({page}) => {
  await page.setViewportSize({width: 996, height: 800});
  await page.goto(INTRO);
  await expect(page.locator('.navbar__toggle')).toBeVisible();
  // The page's own width, not the window's: the 15px kept for the scrollbar (issue 0017) is outside it.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.getBoundingClientRect().width)).toBe(0);
});

test('A12: screenshot of the navbar for manual comparison', async ({page}, testInfo) => {
  await page.goto(INTRO);
  await page.evaluate(() => document.fonts.ready);
  const path = testInfo.outputPath('layout-navbar.png');
  await page.locator('.navbar').screenshot({path});
  await testInfo.attach('navbar', {path, contentType: 'image/png'});
});
