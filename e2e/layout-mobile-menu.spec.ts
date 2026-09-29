import {expect, test, type Locator, type Page} from '@playwright/test';

// Mobile menu (2026-09-29, story "package-theme-npm", member 40). At 996px and below the open menu must cover the
// window and sit on top of the page. The old bug: `backdrop-filter` on `.navbar` makes the navbar the containing block
// of the fixed `.navbar-sidebar`, which then shrank to the navbar's 67px and slid under the page.

const INTRO = '/docs/getting-started/introduction';
const PHONE = {width: 390, height: 844};
const TABLET = {width: 996, height: 800};

const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});
const quickStart = (page: Page) =>
  page.locator('.navbar-sidebar li.theme-doc-sidebar-item-link-level-2 > a.menu__link').filter({hasText: 'Quick Start'});

/** Opens the menu and waits until it has stopped sliding in. */
async function openMenu(page: Page): Promise<Locator> {
  await page.goto(INTRO);
  await hydrated(page);
  await page.locator('.navbar__toggle').click();
  const item = quickStart(page);
  await expect(item).toBeVisible();
  await expect
    .poll(async () => {
      const before = (await item.boundingBox())?.x;
      await page.waitForTimeout(50);
      return before !== undefined && before === (await item.boundingBox())?.x;
    })
    .toBe(true);
  return item;
}

/** True when the point in the middle of the element is the element itself (or inside it), not something drawn over it. */
const onTop = (item: Locator) =>
  item.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return hit !== null && el.contains(hit);
  });

for (const size of [PHONE, TABLET]) {
  test(`at ${size.width}px the open menu is as tall as the window`, async ({page}) => {
    await page.setViewportSize(size);
    await openMenu(page);
    const menu = await page.locator('.navbar-sidebar').boundingBox();
    expect(Math.round(menu!.height)).toBe(size.height);
  });

  test(`at ${size.width}px the menu items sit on top of the page`, async ({page}) => {
    await page.setViewportSize(size);
    const item = await openMenu(page);
    expect(await onTop(item), 'the middle of "Quick Start" is the menu item, not the page under it').toBe(true);
  });
}

test('tapping a menu item opens that page and closes the menu', async ({page}) => {
  await page.setViewportSize(PHONE);
  const item = await openMenu(page);
  await item.click();
  await expect(page).toHaveURL(/\/docs\/getting-started\/quick-start$/);
  await expect(page.locator('nav.navbar')).not.toHaveClass(/navbar-sidebar--show/);
});

for (const size of [{width: 1440, height: 900}, PHONE]) {
  test(`at ${size.width}px with the menu closed the navbar keeps its background blur`, async ({page}) => {
    await page.setViewportSize(size);
    await page.goto(INTRO);
    await hydrated(page);
    expect(await page.locator('nav.navbar').evaluate((el) => getComputedStyle(el).backdropFilter)).toBe('blur(8px)');
  });
}
