import {defineConfig, devices} from '@playwright/test';

// Tests run against the production build (`docusaurus serve`), never `docusaurus start`:
// the dev server loads CSS in a different order, so measurements taken there can pass while the build is wrong.
const PORT = 3210;
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // Capped on purpose (issue 0028). Every page now loads ~1.4 MB of JavaScript (3.7 MB on a page with diagrams), and
  // with one worker per two cores the pages hydrated too slowly for the 15s waits: 2–4 unrelated tests went red on
  // each run, a different set every time. At three workers the suite passed 246/246 twice in a row, in ~1.3 min.
  workers: 3,
  forbidOnly: true,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: BASE_URL,
    // The viewport every mockup measurement was taken at. Type sizes here are the Full HD tier
    // (src/css/tokens-responsive.css); the mockup's own type sizes apply from 2200px and are checked in e2e/responsive-type.spec.ts.
    viewport: {width: 1440, height: 1086},
    trace: 'retain-on-failure',
  },
  projects: [{name: 'chromium', use: {...devices['Desktop Chrome'], viewport: {width: 1440, height: 1086}}}],
  webServer: {
    command: `npm run serve -- --port ${PORT} --host 127.0.0.1 --no-open`,
    url: BASE_URL,
    // A server already on this port is someone else's: fail instead of testing it.
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
