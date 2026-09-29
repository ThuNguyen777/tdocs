import {expect, test} from '@playwright/test';

test('root redirects to Introduction with no console errors', async ({page}) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  const response = await page.goto('/');
  expect(response?.status()).toBe(200);

  await expect(page).toHaveURL(/\/docs\/getting-started\/introduction\/?$/);
  await expect(page.getByRole('heading', {level: 1, name: 'Introduction'})).toBeVisible();
  await page.waitForLoadState('networkidle');

  expect(errors).toEqual([]);
});
