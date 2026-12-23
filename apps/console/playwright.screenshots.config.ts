// The administrator guide's screenshots (docs/ag/img, design 09 §9.3), taken from the demo seed with a real sign-in:
// pnpm docs:screenshots. Apart from the test configs: it writes into docs/ and needs the local stack.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e-shots',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  timeout: 90_000,
  reporter: 'list',
  use: {
    baseURL: process.env['CONSOLE_E2E_URL'] ?? 'http://localhost:8088',
    trace: 'off',
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    locale: 'en-GB',
    timezoneId: 'Asia/Beirut',
  },
});
