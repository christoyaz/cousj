// The administrator guide's screenshots (docs/ag/img, design 09 §9.3), taken from the demo seed with a real sign-in:
// pnpm docs:screenshots. Apart from the test configs: it writes into docs/. It DROPS the local database (demo
// reset); it needs `pnpm dev:up` first and Playwright's Chromium.
import { defineConfig, devices } from '@playwright/test';

// A failed test otherwise saves a snapshot of its page in test-results, and the /mfa page shows the TOTP key.
process.env['PLAYWRIGHT_NO_COPY_PROMPT'] = '1';

export default defineConfig({
  testDir: './e2e-shots',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  timeout: 90_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:8088',
    trace: 'off',
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    locale: 'en-GB',
    timezoneId: 'Asia/Beirut',
  },
});
