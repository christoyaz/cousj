// PROBE ONLY (25 Dec 2026, the Firefox page-load fault of the nightly 51717915222): opens /login in a fresh
// context many times and, when goto does not answer in 12 s, writes down which requests were still open, what
// document.readyState said and which lifecycle events came. The variants differ by the COOP header of the
// served page (a Caddy copy without it on :8089) and by what goto waits for. Never merged.
import { test, expect, type Page, type Request } from '@playwright/test';

const ITERATIONS = Number(process.env['PROBE_ITERATIONS'] ?? '150');

interface Variant {
  name: string;
  base: string;
  waitUntil: 'load' | 'domcontentloaded' | 'commit';
  /** After goto, also wait for document.readyState === 'complete' (the page's own state, not the event). */
  thenReady: boolean;
}
const VARIANTS: Variant[] = [
  { name: 'coop-load', base: 'http://localhost:8088', waitUntil: 'load', thenReady: false },
  { name: 'nocoop-load', base: 'http://localhost:8089', waitUntil: 'load', thenReady: false },
  {
    name: 'coop-dcl',
    base: 'http://localhost:8088',
    waitUntil: 'domcontentloaded',
    thenReady: false,
  },
  {
    name: 'coop-commit-ready',
    base: 'http://localhost:8088',
    waitUntil: 'commit',
    thenReady: true,
  },
];

interface Failure {
  variant: string;
  index: number;
  pending: string[];
  readyState: string;
  events: string[];
}

async function probe(page: Page, variant: Variant, index: number): Promise<Failure | undefined> {
  const pending = new Map<Request, string>();
  const events: string[] = [];
  const started = Date.now();
  const at = () => `${String(Date.now() - started)}ms`;
  page.on('request', (r) =>
    pending.set(r, `${r.method()} ${r.resourceType()} ${r.url()} @${at()}`),
  );
  page.on('requestfinished', (r) => pending.delete(r));
  page.on('requestfailed', (r) => {
    pending.delete(r);
    events.push(`failed ${r.url()} ${r.failure()?.errorText ?? ''} @${at()}`);
  });
  page.on('domcontentloaded', () => events.push(`domcontentloaded @${at()}`));
  page.on('load', () => events.push(`load @${at()}`));
  page.on('framenavigated', (f) => events.push(`framenavigated ${f.url()} @${at()}`));
  try {
    await page.goto(`${variant.base}/login`, { timeout: 12_000, waitUntil: variant.waitUntil });
    if (variant.thenReady) {
      await page.waitForFunction(() => document.readyState === 'complete', null, {
        timeout: 12_000,
      });
    }
    return undefined;
  } catch {
    let readyState: string;
    try {
      readyState = await Promise.race([
        page.evaluate(() => document.readyState),
        new Promise<string>((resolve) => setTimeout(() => resolve('unknown (timed out)'), 3000)),
      ]);
    } catch (error) {
      readyState = `evaluate threw ${String(error).slice(0, 120)}`;
    }
    return { variant: variant.name, index, pending: [...pending.values()], readyState, events };
  }
}

for (const variant of VARIANTS) {
  test(`probe: ${variant.name} /login ${String(ITERATIONS)} times`, async ({
    browser,
  }, testInfo) => {
    test.setTimeout(20 * 60_000);
    const failures: Failure[] = [];
    for (let index = 0; index < ITERATIONS; index += 1) {
      const context = await browser.newContext({ ...testInfo.project.use });
      const page = await context.newPage();
      const failure = await probe(page, variant, index);
      if (failure !== undefined) {
        failures.push(failure);
        process.stdout.write(`PROBE FAILURE ${JSON.stringify(failure)}\n`);
      }
      await context.close();
    }
    process.stdout.write(
      `PROBE ${testInfo.project.name} ${variant.name}: ${String(failures.length)} of ${String(ITERATIONS)} did not load\n`,
    );
    expect(failures).toEqual([]);
  });
}
