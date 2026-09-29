import {expect, test, type Locator, type Page} from '@playwright/test';

// Issue 0020: the TDocs logo (navbar + footer) and favicon: the pages point at the files in static/img/ and the
// browser can draw them.
const INTRO = '/docs/getting-started/introduction';

const navbarLogo = (page: Page) => page.locator('.navbar__logo img').filter({visible: true});
const footerLogo = (page: Page) => page.locator('footer.footer img');

/** The image's resolved URL path and whether the browser decoded it (naturalWidth 0 = broken image). */
const imageState = (img: Locator) =>
  img.evaluate((el: HTMLImageElement) => ({path: new URL(el.currentSrc || el.src).pathname, drawn: el.complete && el.naturalWidth > 0}));

const expectLogos = async (page: Page) => {
  await expect(navbarLogo(page)).toHaveCount(1);
  await expect.poll(() => imageState(navbarLogo(page))).toEqual({path: '/img/logo.svg', drawn: true});
  await expect.poll(() => imageState(footerLogo(page))).toEqual({path: '/img/logo.svg', drawn: true});
};

test('A1: the navbar name is TDocs', async ({page}) => {
  await page.goto(INTRO);
  await expect(page.locator('.navbar__title')).toHaveText('TDocs');
});

test('A4: navbar and footer draw /img/logo.svg', async ({page}) => {
  await page.goto(INTRO);
  await expectLogos(page);
});

test('A5: the page links /img/favicon.svg and the server returns it as SVG', async ({page, request}) => {
  await page.goto(INTRO);
  const icons = page.locator('link[rel="icon"]');
  await expect(icons).toHaveCount(1);
  await expect(icons).toHaveAttribute('href', '/img/favicon.svg');
  const res = await request.get('/img/favicon.svg');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('image/svg+xml');
  expect((await request.get('/img/favicon.ico')).status()).toBe(404);
});

test.describe('dark mode', () => {
  test.use({colorScheme: 'dark'});

  test('E1: the logo files still load in dark mode (no dark-only swap that could be missing)', async ({page}) => {
    await page.goto(INTRO);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expectLogos(page);
  });
});
