// The console specs that need the whole local stack and the demo seed (a real sign-in with its second factor):
// apps/console/e2e-stack. Apart from playwright.config.ts, whose specs stand in for the staff API. One worker: the
// specs share one persona's second factor. Run after `pnpm demo:reset --target local`:
// pnpm e2e:console -- --config playwright.stack.config.ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e-stack',
  // Not *.spec.ts: vitest would collect it.
  testMatch: '**/*.stack.ts',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: process.env['CONSOLE_E2E_URL'] ?? 'http://localhost:8088',
    trace: 'off',
  },
  projects: [{ name: 'chromium-desktop', use: { ...devices['Desktop Chrome'] } }],
});
