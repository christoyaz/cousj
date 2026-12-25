// The first navigation of a fresh page finishes loading in every browser (Fri 25 Dec 2026): Playwright's Firefox lost
// the load of /login now and then, linked in CI to Caddy's Cross-Origin-Opener-Policy header (the note of
// apps/console/playwright.config.ts). A fresh context each time is the case that failed. In the CI runs without the
// preference, 30 opens had at least one failure on both sizes in the run that counted (1 on tablet, 2 on desktop),
// and 27 of 150 and 6 of 150 in the probe: a single run can still pass by luck, so a green run proves less than a red.
import { expect, test } from './fixtures';

const OPENS = 30;
const OPEN_TIMEOUT_MS = 10_000;

test(`a fresh page finishes loading /login, ${String(OPENS)} times in a row`, async ({
  browser,
}, testInfo) => {
  test.setTimeout(OPENS * OPEN_TIMEOUT_MS + 60_000);
  const unfinished: string[] = [];
  for (let open = 0; open < OPENS; open += 1) {
    const context = await browser.newContext({ ...testInfo.project.use });
    try {
      const page = await context.newPage();
      const response = await page.goto('/login', { timeout: OPEN_TIMEOUT_MS });
      if (response?.ok() !== true)
        unfinished.push(`open ${String(open)}: answered ${String(response?.status())}`);
    } catch (error) {
      unfinished.push(`open ${String(open)}: ${String(error).split('\n')[0] ?? ''}`);
    } finally {
      await context.close();
    }
  }
  expect(unfinished, 'opens whose load never came').toEqual([]);
});
