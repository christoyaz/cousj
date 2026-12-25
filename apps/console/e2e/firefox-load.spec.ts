// The first navigation of a fresh page finishes loading in every browser (Fri 25 Dec 2026): Firefox lost the load of
// /login now and then, because Caddy's Cross-Origin-Opener-Policy makes it swap process (the note of
// apps/console/playwright.config.ts). A fresh context each time is the case that failed. Without the preference
// 30 opens fail at least once with a chance of 99.7% on the tablet size and 71% on desktop, so both Firefox
// projects together miss it about 1 time in 1000.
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
