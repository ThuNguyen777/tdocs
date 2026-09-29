import {expect, test, type Page, type Response} from '@playwright/test';

// The template keeps working under a Content-Security-Policy without 'unsafe-eval' (hardening, 2026-09-29). The policy
// belongs to whoever hosts the site, so the tests add it to every page response themselves (page.route).
// 'unsafe-inline' stays for scripts (Docusaurus' colour-mode script is inline) and styles (Scalar and Mermaid inject
// <style> elements and style attributes). A host that keeps Test Request must also allow its API origin in connect-src;
// that button is not exercised here.
const POLICY =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'";
const INTRO = '/docs/getting-started/introduction';

type Violation = {directive: string; blocked: string; source: string};

async function underPolicy(page: Page) {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(`${error.name}: ${error.message}`));
  await page.addInitScript(() => {
    const seen: {directive: string; blocked: string; source: string}[] = [];
    (window as unknown as {__cspViolations: typeof seen}).__cspViolations = seen;
    document.addEventListener('securitypolicyviolation', (e) => seen.push({directive: e.violatedDirective, blocked: e.blockedURI, source: e.sourceFile}));
  });
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch();
    await route.fulfill({response, headers: {...response.headers(), 'content-security-policy': POLICY}});
  });
  return {pageErrors, violations: () => page.evaluate(() => (window as unknown as {__cspViolations: Violation[]}).__cspViolations)};
}

/** Without this every test below would pass if the header injection silently stopped working. */
const policyArrived = (response: Response | null) => expect(response?.headers()['content-security-policy']).toBe(POLICY);
const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});
/** Late violations (lazy chunks, fonts, diagrams) arrive after the first paint. */
const settle = (page: Page) => page.waitForTimeout(1_000);
/** Scalar 1.69.0 bundles Zod v4, which tries `Function("")` once inside try/catch to pick its fast path. */
const isScalarZodProbe = (v: Violation) => v.blocked === 'eval' && /\/scalar\/[^/]+\/standalone\.js$/.test(v.source);

test('the injected policy is live: the header arrives and eval throws EvalError in the page', async ({page}) => {
  await underPolicy(page);
  policyArrived(await page.goto(INTRO));
  await hydrated(page);
  // A timer, not a direct call: code run by page.evaluate itself is allowed to eval.
  const outcome = await page.evaluate(
    () =>
      new Promise<string>((resolve) =>
        setTimeout(() => {
          try {
            (0, eval)('1');
            resolve('allowed');
          } catch (error) {
            resolve((error as Error).name);
          }
        }, 0),
      ),
  );
  expect(outcome).toBe('EvalError');
});

test('/api draws the reference without unsafe-eval, and nothing but Scalar\'s own Zod probe is blocked', async ({page}) => {
  const csp = await underPolicy(page);
  policyArrived(await page.goto('/api'));
  await hydrated(page);
  await expect(page.locator('.scalar-api-reference')).toHaveCount(1, {timeout: 20_000});
  await expect(page.locator('section[id$="/tag/users/GET/users"]').getByRole('heading', {name: 'List users'})).toBeVisible({timeout: 20_000});
  await expect(page.getByRole('alert')).toHaveCount(0);
  await settle(page);
  expect(csp.pageErrors).toEqual([]);
  const violations = await csp.violations();
  expect(violations.filter((v) => !isScalarZodProbe(v))).toEqual([]);
  // Zod falls back and the page works; a second eval inside Scalar would be something new to look at.
  expect(violations.filter(isScalarZodProbe).length).toBeLessThanOrEqual(1);
});

test('a docs page raises no violation', async ({page}) => {
  const csp = await underPolicy(page);
  policyArrived(await page.goto(INTRO));
  await hydrated(page);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await settle(page);
  expect(csp.pageErrors).toEqual([]);
  expect(await csp.violations()).toEqual([]);
});

test('a page with Mermaid diagrams draws them and raises no violation', async ({page}) => {
  const csp = await underPolicy(page);
  policyArrived(await page.goto('/docs/workflows/user-flow'));
  await hydrated(page);
  await expect(page.locator('.docusaurus-mermaid-container svg')).toHaveCount(2, {timeout: 20_000});
  await settle(page);
  expect(csp.pageErrors).toEqual([]);
  expect(await csp.violations()).toEqual([]);
});
