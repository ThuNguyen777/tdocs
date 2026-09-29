import {expect, test, type Locator, type Page} from '@playwright/test';

// Issue 0012: the navbar and footer suns switch light ↔ dark; first visit follows the OS; the choice is remembered.
const INTRO = '/docs/getting-started/introduction';

/** React replaces server-rendered DOM while it hydrates (up to 15s on a cold, fully parallel run). */
const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});
const html = (page: Page) => page.locator('html');
const MODE_BUTTON = /^Switch to (dark|light) mode$/;
const navbarSun = (page: Page) => page.locator('.navbar').getByRole('button', {name: MODE_BUTTON});
const footerSun = (page: Page) => page.locator('footer.footer').getByRole('button', {name: MODE_BUTTON});

const open = async (page: Page, path = INTRO) => {
  await page.goto(path);
  await hydrated(page);
};

/** Marks the current window so a full reload can be told apart from an in-page switch. */
const markWindow = (page: Page) => page.evaluate(() => ((window as unknown as {__probe: number}).__probe = 42));
const sameWindow = (page: Page) => page.evaluate(() => (window as unknown as {__probe?: number}).__probe === 42);

const expectMode = async (page: Page, mode: 'light' | 'dark', button?: Locator) => {
  await expect(html(page)).toHaveAttribute('data-theme', mode);
  if (button) await expect(button).toHaveAttribute('aria-label', mode === 'light' ? 'Switch to dark mode' : 'Switch to light mode');
};

test.describe('first visit, OS dark', () => {
  test.use({colorScheme: 'dark'});
  test('A1: the site opens dark', async ({page}) => {
    await open(page);
    await expectMode(page, 'dark', navbarSun(page));
  });
});

test.describe('first visit, OS light', () => {
  test.use({colorScheme: 'light'});

  test('A1: the site opens light', async ({page}) => {
    await open(page);
    await expectMode(page, 'light', navbarSun(page));
  });

  test('A5: ?docusaurus-theme=dark opens dark', async ({page}) => {
    await open(page, `${INTRO}?docusaurus-theme=dark`);
    await expectMode(page, 'dark');
  });

  test('A2: the navbar sun switches to dark and back without reloading', async ({page}) => {
    await open(page);
    await markWindow(page);
    await navbarSun(page).click();
    await expectMode(page, 'dark', navbarSun(page));
    await navbarSun(page).click();
    await expectMode(page, 'light', navbarSun(page));
    expect(await sameWindow(page)).toBe(true);
  });

  test('E1: two quick clicks end where they started', async ({page}) => {
    await open(page);
    await navbarSun(page).dblclick();
    await expectMode(page, 'light', navbarSun(page));
  });

  test('A3: the footer sun switches too, and both buttons stay in step', async ({page}) => {
    await open(page);
    await footerSun(page).click();
    await expectMode(page, 'dark', footerSun(page));
    await expect(navbarSun(page)).toHaveAttribute('aria-label', 'Switch to light mode');
    await navbarSun(page).click();
    await expectMode(page, 'light', footerSun(page));
  });

  test('A4: the choice survives a reload and a move to another page', async ({page}) => {
    await open(page);
    await navbarSun(page).click();
    await expectMode(page, 'dark');
    await page.reload();
    await hydrated(page);
    await expectMode(page, 'dark', navbarSun(page));
    await page.locator('.theme-doc-sidebar-container').getByRole('link', {name: 'Tables'}).click();
    await expect(page).toHaveURL(/\/docs\/database\/tables\/?$/);
    await expectMode(page, 'dark');
    await open(page, '/docs/architecture/services');
    await expectMode(page, 'dark', navbarSun(page));
  });

  test('E5: on a page without a sidebar (/api) both buttons work', async ({page}) => {
    await open(page, '/api');
    await navbarSun(page).click();
    await expectMode(page, 'dark');
    await footerSun(page).click();
    await expectMode(page, 'light');
  });

  test('A6: the navbar has exactly one mode button — Docusaurus’s own toggle is gone', async ({page}) => {
    await open(page);
    await expect(navbarSun(page)).toHaveCount(1);
    await expect(page.locator('[class*="toggleButton"]')).toHaveCount(0);
  });

  test('A6 + G2: the mobile menu has no stock toggle either, and the footer sun still switches at 996px (E4)', async ({page}) => {
    await page.setViewportSize({width: 996, height: 800});
    await open(page);
    await page.locator('.navbar__toggle').click();
    await expect(page.locator('.navbar-sidebar')).toBeVisible();
    await expect(page.locator('[class*="toggleButton"]')).toHaveCount(0);
    // Fresh page with the menu closed, then the footer sun (the navbar sun is hidden below 997px).
    await open(page);
    await expect(navbarSun(page)).toBeHidden();
    await footerSun(page).click();
    await expectMode(page, 'dark');
  });

  test('A7: the navbar button works from the keyboard — Tab, Enter, Space', async ({page}) => {
    await open(page);
    const button = navbarSun(page);
    expect(await button.evaluate((el) => el.tagName)).toBe('BUTTON');
    await page.locator('.navbar input.navbar__search-input').focus();
    // Focusing the box makes the search plugin load its index and then put the cursor back in the box. The same step
    // wraps the input in a <span>; wait for it, or a large index (a long page) pulls focus back after the Tab below.
    await expect(page.locator('.navbar__search > span input.navbar__search-input')).toHaveCount(1);
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    await page.keyboard.press('Enter');
    await expectMode(page, 'dark', button);
    await page.keyboard.press('Space');
    await expectMode(page, 'light', button);
  });

  test('E2: a strange stored choice ("blue") still gives a working light/dark page', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // The key is theme-<3 hex chars>; write every possible one (see notes 0006).
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('theme', 'blue');
      for (let i = 0; i < 4096; i++) localStorage.setItem(`theme-${i.toString(16).padStart(3, '0')}`, 'blue');
    });
    await open(page);
    await expect(page.locator('.theme-doc-markdown h1')).toBeVisible();
    await navbarSun(page).click();
    const mode = await html(page).getAttribute('data-theme');
    expect(['light', 'dark']).toContain(mode);
    expect(errors).toEqual([]);
  });

  test('E3: with localStorage blocked the buttons still switch the page', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
          throw new Error('localStorage blocked');
        },
      });
    });
    await open(page);
    await navbarSun(page).click();
    await expectMode(page, 'dark');
    await footerSun(page).click();
    await expectMode(page, 'light');
    expect(errors).toEqual([]);
  });

  test('A9: screenshots of navbar and footer in both modes', async ({page}, testInfo) => {
    await open(page);
    for (const mode of ['light', 'dark'] as const) {
      if ((await html(page).getAttribute('data-theme')) !== mode) await navbarSun(page).click();
      await expectMode(page, mode);
      for (const [part, locator] of [['navbar', page.locator('.navbar')], ['footer', page.locator('footer.footer')]] as const) {
        const path = testInfo.outputPath(`${part}-${mode}.png`);
        await locator.screenshot({path});
        await testInfo.attach(`${part}-${mode}`, {path, contentType: 'image/png'});
      }
    }
  });
});
