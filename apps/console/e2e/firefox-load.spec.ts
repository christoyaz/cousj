// The first navigation of a fresh page finishes loading in every browser (Fri 25 Dec 2026): Firefox lost the load of
// /login now and then, because Caddy's Cross-Origin-Opener-Policy makes it swap process (the note of
// apps/console/playwright.config.ts). A fresh context each time is the case that failed; 30 opens leave a
// Firefox without the preference a chance of under 1 in 400 to pass on the tablet size.
import { expect, test } from './fixtures';

const OPENS = 30;

test(`a fresh page finishes loading /login, ${String(OPENS)} times in a row`, async ({
  browser,
}, testInfo) => {
  test.setTimeout(5 * 60_000);
  const unfinished: number[] = [];
  for (let open = 0; open < OPENS; open += 1) {
    const context = await browser.newContext({ ...testInfo.project.use });
    const page = await context.newPage();
    try {
      await page.goto('/login', { timeout: 10_000 });
    } catch {
      unfinished.push(open);
    }
    await context.close();
  }
  expect(unfinished, 'opens whose load never came').toEqual([]);
});
