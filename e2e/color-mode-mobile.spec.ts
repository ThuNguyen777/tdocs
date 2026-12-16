import {expect, test, type Locator, type Page} from '@playwright/test';

// Issue 2026-12-16-FE-layout-mobile-color-mode: below 997px the light/dark button sits in the navbar, right of the search
// box. The box grows when it is tapped and its suggestions are as wide as the screen allows: neither may hit anything.
const INTRO = '/docs/getting-started/introduction';

const button = (page: Page) => page.locator('.navbar__items--right').getByRole('button', {name: /^Switch to (dark|light) mode$/});
const input = (page: Page) => page.locator('.navbar input.navbar__search-input');
const box = async (locator: Locator) => {
  const b = (await locator.boundingBox())!;
  return {left: b.x, right: b.x + b.width, top: b.y, bottom: b.y + b.height};
};
const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.getBoundingClientRect().width);
/** The pale disc is a pseudo-element 34px wide, centred on the 20px button box. */
const disc = async (page: Page) => {
  const b = await box(button(page));
  const centre = (b.left + b.right) / 2;
  return {left: centre - 17, right: centre + 17};
};

async function open(page: Page, width: number) {
  await page.setViewportSize({width, height: 800});
  await page.goto(INTRO);
  await expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});
}

test.use({colorScheme: 'light'});

for (const width of [320, 390, 996]) {
  test(`at ${width}px the navbar shows the button, clear of the search box, the name and the edge`, async ({page}) => {
    await open(page, width);
    await expect(button(page)).toBeVisible();
    const [round, search, name, full] = [await disc(page), await box(input(page)), await box(page.locator('.navbar__inner .navbar__title')), await pageWidth(page)];
    expect(round.left, 'button right of the search box').toBeGreaterThanOrEqual(search.right + 4);
    expect(search.left, 'search box right of the name').toBeGreaterThanOrEqual(name.right + 4);
    expect(Math.round(full - round.right), 'same 24px to the edge as the menu button on the left').toBe(24);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), 'page scrolls sideways').toBe(false);
  });
}

// Issue 2026-12-16-FE-package-release-0-2-0: from 577px the search plugin shows the shortcut hint (Ctrl K) inside the box.
for (const width of [577, 768, 996]) {
  test(`at ${width}px the placeholder of the search box is whole and ends before the shortcut hint`, async ({page}) => {
    await open(page, width);
    const hint = page.locator('.navbar__search div:has(> kbd)');
    await expect(hint).toBeVisible();
    const {textEnd, textWidth, room} = await input(page).evaluate((el) => {
      const s = getComputedStyle(el);
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const textWidth = ctx.measureText((el as HTMLInputElement).placeholder).width;
      const room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      return {textWidth, room, textEnd: el.getBoundingClientRect().left + parseFloat(s.paddingLeft) + textWidth};
    });
    expect(textWidth, 'nothing is cut off at its end').toBeLessThanOrEqual(room);
    const firstKey = await box(hint.locator('kbd').first());
    expect(firstKey.left - textEnd, `text ends at ${textEnd}, the hint starts at ${firstKey.left}`).toBeGreaterThanOrEqual(4);
    await expect(input(page), 'iOS zooms the page into smaller text').toHaveCSS('font-size', '16px');
  });
}

for (const width of [320, 390]) {
  test(`at ${width}px the search box that is being used covers neither the button nor the logo`, async ({page}) => {
    await open(page, width);
    const before = await box(button(page));
    const closed = await box(input(page));
    await input(page).click();
    await expect(async () => expect((await box(input(page))).left).toBeLessThan(closed.left - 50)).toPass(); // it grew
    const search = await box(input(page));
    expect((await disc(page)).left).toBeGreaterThanOrEqual(search.right + 4);
    expect(search.left).toBeGreaterThanOrEqual((await box(page.locator('.navbar__inner .navbar__logo'))).right);
    expect(await box(button(page)), 'the button stays where the finger saw it').toEqual(before);
  });
}

for (const width of [320, 390, 577]) {
  test(`at ${width}px the suggestions stay on the screen`, async ({page}) => {
    await open(page, width);
    await input(page).click();
    await input(page).pressSequentially('token');
    const list = page.locator('.navbar__search [role="listbox"]');
    await expect(list.locator('[role="option"]').first()).toBeVisible({timeout: 15_000});
    const {left, right} = await box(list);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(await pageWidth(page));
    expect(right - left, 'not squeezed').toBeGreaterThanOrEqual(270);
  });
}

test('on a phone the button switches to dark and back', async ({page}) => {
  await open(page, 390);
  await button(page).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await button(page).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('on a phone the first press works while the search box is in use', async ({page}) => {
  await open(page, 390);
  await input(page).click();
  await expect(input(page)).toBeFocused();
  // Pressing takes the focus away and the search box shrinks before the finger is lifted.
  await button(page).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
