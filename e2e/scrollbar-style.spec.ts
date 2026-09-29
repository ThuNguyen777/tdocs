import {expect, test, type Page} from '@playwright/test';

// Issue 0031. Playwright's Chromium runs with `--hide-scrollbars`, so on the default browser there is no scrollbar
// on screen and every check in this file would pass against nothing. `launchOptions` is per worker, which is why
// this cannot be folded into an existing spec — `e2e/scrollbar-shift.spec.ts` does the same for the same reason.
test.use({launchOptions: {ignoreDefaultArgs: ['--hide-scrollbars']}});

// Many screens tall, with a long right rail, long code lines and wide tables.
const LONG_PAGE = '/docs/getting-started/configuration';
const API = '/api';

const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});

/** The colour really on screen at one viewport point. A scrollbar is not an element, so nothing can be asked for it. */
async function pixel(page: Page, x: number, y: number): Promise<string> {
  const png = await page.screenshot({clip: {x, y, width: 1, height: 1}});
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `rgb(${r}, ${g}, ${b})`;
  }, png.toString('base64'));
}

/** A colour token as the browser resolves it in the current colour mode. */
const colour = (page: Page, name: string) =>
  page.evaluate((varName) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = `var(${varName})`;
    document.body.appendChild(probe);
    const out = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return out;
  }, name);

/** A length token in px, measured rather than parsed. */
const length = (page: Page, name: string) =>
  page.evaluate((varName) => {
    const probe = document.createElement('div');
    probe.style.cssText = `position:absolute;visibility:hidden;width:var(${varName})`;
    document.body.appendChild(probe);
    const out = probe.getBoundingClientRect().width;
    probe.remove();
    return out;
  }, name);

type Bar = {x: number; y: number; overflow: number; inside: {x: number; y: number}};

/**
 * Over the navbar, which is not an ancestor of any panel below, so nothing is hovered. Used for every
 * "pointer away" step instead of a point computed per panel, which can land off the viewport.
 */
const AWAY = {x: 2, y: 2};

/**
 * Where to look for a panel's vertical scrollbar, and where to put the pointer to hover the panel itself.
 * The sample point is the middle of the thumb, not its end: the thumb is a pill, so its ends are anti-aliased.
 * `inside` stays clear of the bar, so the check only proves that hovering the *panel* is what reveals the thumb.
 */
const verticalBar = (page: Page, selector: string): Promise<Bar> =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel)!;
    const r = el.getBoundingClientRect();
    const barWidth = r.width - el.clientWidth;
    const thumbHeight = Math.max(20, (el.clientHeight / el.scrollHeight) * el.clientHeight);
    return {
      x: Math.round(r.right - barWidth / 2),
      y: Math.round(r.top + thumbHeight / 2),
      overflow: el.scrollHeight - el.clientHeight,
      inside: {x: Math.round(r.left + r.width / 2), y: Math.round(r.top + 60)},
    };
  }, selector);

/**
 * The page's own scrollbar. It cannot go through `verticalBar`: <html>'s box already excludes the room kept for
 * the bar, so measuring against it lands one whole scrollbar inside the page and samples the page background.
 * The strip runs from `documentElement.clientWidth` to `window.innerWidth`.
 */
const pageBar = (page: Page): Promise<Bar> =>
  page.evaluate(() => {
    const root = document.documentElement;
    const strip = window.innerWidth - root.clientWidth;
    const thumbHeight = Math.max(20, (root.clientHeight / root.scrollHeight) * root.clientHeight);
    return {
      x: Math.round(root.clientWidth + strip / 2),
      y: Math.round(thumbHeight / 2),
      overflow: root.scrollHeight - root.clientHeight,
      inside: {x: Math.round(root.clientWidth / 2), y: Math.round(root.clientHeight / 2)},
    };
  });

/** Moves the pointer somewhere harmless and lets the hover state settle. */
async function pointTo(page: Page, at: {x: number; y: number}) {
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(80);
}

/**
 * The shared shape of every panel check: invisible with the pointer away, visible with the pointer inside the
 * panel, invisible again once it leaves. The third step is edge case E6 — a thumb that stays on is a bug too.
 */
async function expectRevealOnHover(page: Page, selector: string, behind: string, label: string) {
  const bar = await verticalBar(page, selector);
  expect(bar.overflow, `${label}: this panel must really overflow, or the check proves nothing`).toBeGreaterThan(0);

  await pointTo(page, AWAY);
  expect(await pixel(page, bar.x, bar.y), `${label}: pointer away`).toBe(behind);

  await pointTo(page, bar.inside);
  expect(await pixel(page, bar.x, bar.y), `${label}: pointer inside the panel`).not.toBe(behind);

  await pointTo(page, AWAY);
  expect(await pixel(page, bar.x, bar.y), `${label}: pointer away again`).toBe(behind);
}

// ------------------------------------------------------------------ preconditions

test('A1: this browser really draws scrollbars that take up room', async ({page}) => {
  await page.goto(LONG_PAGE);
  await hydrated(page);
  expect(await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth)).toBeGreaterThan(0);
});

test('A8: the room kept for the page scrollbar is --scrollbar-size wide', async ({page}) => {
  await page.goto(LONG_PAGE);
  await hydrated(page);
  const room = await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth);
  expect(room).toBe(await length(page, '--scrollbar-size'));
});

// --------------------------------------------------------- panels: hidden until hovered

test('A2 + A3 + E6: the sidebar list shows its scrollbar only while the pointer is inside the sidebar', async ({page}) => {
  // Short enough that the list of pages cannot fit.
  await page.setViewportSize({width: 1440, height: 560});
  await page.goto(LONG_PAGE);
  await hydrated(page);
  await expectRevealOnHover(page, '.theme-doc-sidebar-container .menu', await colour(page, '--color-bg-sidebar'), 'sidebar');
});

test('A4: the right rail shows its scrollbar only while the pointer is inside the rail', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 560});
  await page.goto(LONG_PAGE);
  await hydrated(page);
  await expectRevealOnHover(page, '.theme-doc-toc-desktop', await colour(page, '--color-bg-app'), 'right rail');
});

test('A10: the API endpoint tree shows its scrollbar only while the pointer is inside it', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 560});
  await page.goto(API);
  await hydrated(page);
  await expect(page.locator('.scalar-api-reference .operation-title').first()).toBeVisible({timeout: 20_000});
  const sidebar = page.locator('.scalar-app .t-doc__sidebar');
  await expect(sidebar).toBeVisible();
  expect(
    await sidebar.evaluate((el) => getComputedStyle(el).getPropertyValue('--scrollbar-thumb').trim()),
    'the endpoint tree must inherit a transparent resting thumb',
  ).toBe('transparent');
});

// --------------------------------------------------------------- the page scrollbar

test('A6 + A7: the page keeps its own scrollbar on show, and darkens it under the pointer', async ({page}) => {
  await page.goto(LONG_PAGE);
  await hydrated(page);
  const bar = await pageBar(page);
  expect(bar.overflow, 'the page must really scroll').toBeGreaterThan(0);
  const idle = await colour(page, '--scrollbar-thumb-idle');
  const hover = await colour(page, '--scrollbar-thumb-hover');
  expect(idle, 'the two states must differ, or this test cannot fail').not.toBe(hover);

  await pointTo(page, AWAY);
  expect(await pixel(page, bar.x, bar.y), 'pointer away — the page bar stays visible').toBe(idle);

  await pointTo(page, {x: bar.x, y: bar.y});
  expect(await pixel(page, bar.x, bar.y), 'pointer on the thumb').toBe(hover);
});

test('A9: in dark mode the page scrollbar takes the dark value of the same token', async ({page}) => {
  await page.emulateMedia({colorScheme: 'dark'});
  await page.goto(LONG_PAGE);
  await hydrated(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const bar = await pageBar(page);
  const dark = await colour(page, '--scrollbar-thumb-idle');

  await page.emulateMedia({colorScheme: 'light'});
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const light = await colour(page, '--scrollbar-thumb-idle');
  expect(dark, 'the dark value must differ from the light one').not.toBe(light);

  await page.emulateMedia({colorScheme: 'dark'});
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await pointTo(page, AWAY);
  expect(await pixel(page, bar.x, bar.y)).toBe(dark);
});

// ------------------------------------------------------------------- the code path

test('A5: a code block wider than the column shows its scrollbar only while the pointer is inside it', async ({page}) => {
  await page.goto(LONG_PAGE);
  await hydrated(page);
  // Bring the block's bottom edge — where its sideways bar lives — to the middle of the screen. `scrollIntoView`
  // is not enough: a code block taller than the viewport is centred with its bottom still below the fold, and a
  // sample point off the viewport makes the screenshot fail rather than report a colour.
  const found = await page.evaluate(() => {
    const wide = [...document.querySelectorAll('.theme-code-block pre')].find((el) => el.scrollWidth - el.clientWidth > 0);
    if (!wide) return false;
    window.scrollBy(0, wide.getBoundingClientRect().bottom - window.innerHeight / 2);
    return true;
  });
  expect(found, 'this page must hold a code block with a line wider than the column').toBe(true);

  const bar = await page.evaluate(() => {
    const el = [...document.querySelectorAll('.theme-code-block pre')].find((n) => n.scrollWidth - n.clientWidth > 0)!;
    const r = el.getBoundingClientRect();
    const barHeight = r.height - el.clientHeight;
    const thumbWidth = Math.max(20, (el.clientWidth / el.scrollWidth) * el.clientWidth);
    return {
      x: Math.round(r.left + thumbWidth / 2),
      y: Math.round(r.bottom - barHeight / 2),
      // Just above the bar, not near the top of the block: a code block taller than the screen starts off it,
      // and a pointer moved to a negative y hovers nothing at all.
      inside: {x: Math.round(r.left + r.width / 2), y: Math.round(r.bottom - barHeight - 20)},
      barHeight,
      onScreen: r.bottom > 0 && r.bottom < window.innerHeight,
    };
  });
  expect(bar.barHeight, 'the block must really draw a sideways bar').toBeGreaterThan(0);
  expect(bar.onScreen, 'the bar must be on screen, or the pixel read cannot happen').toBe(true);
  expect(bar.inside.y, 'the point used to hover the block must be on screen too').toBeGreaterThan(0);

  await pointTo(page, AWAY);
  const hidden = await pixel(page, bar.x, bar.y);
  await pointTo(page, bar.inside);
  expect(await pixel(page, bar.x, bar.y), 'pointer inside the code block').not.toBe(hidden);
  await pointTo(page, AWAY);
  expect(await pixel(page, bar.x, bar.y), 'pointer away again').toBe(hidden);
});

// --------------------------------------------------------------------- the mapping

test('A11: the four Infima scrollbar variables resolve to the template tokens', async ({page}) => {
  await page.goto(LONG_PAGE);
  await hydrated(page);
  const pairs = await page.evaluate(() => {
    const read = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return {
      size: [read('--ifm-scrollbar-size'), read('--scrollbar-size')],
      track: [read('--ifm-scrollbar-track-background-color'), read('--scrollbar-track')],
      thumb: [read('--ifm-scrollbar-thumb-background-color'), read('--scrollbar-thumb-idle')],
      thumbHover: [read('--ifm-scrollbar-thumb-hover-background-color'), read('--scrollbar-thumb-hover')],
    };
  });
  for (const [name, [infima, token]] of Object.entries(pairs)) {
    expect(token, `--scrollbar token behind ${name} must have a value`).not.toBe('');
    expect(infima, `--ifm-scrollbar ${name}`).toBe(token);
  }
});
