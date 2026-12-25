// PROBE ONLY (25 Dec 2026, the Firefox page-load fault of the nightly 51717915222): opens /login in a fresh
// context many times and, when "load" does not come in 12 s, writes down which requests were still open, what
// document.readyState said and which lifecycle events came. Never merged.
import { test, expect, type Page, type Request } from '@playwright/test';
import { serveRpc, bootAnswer } from './rpc-stub';

const ITERATIONS = Number(process.env['PROBE_ITERATIONS'] ?? '150');
const staff = {
  user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b',
  display_name: 'Lina Fares',
  roles: ['moderator'],
};

interface Failure {
  variant: string;
  index: number;
  pending: string[];
  readyState: string;
  events: string[];
}

async function probe(page: Page, variant: string, index: number): Promise<Failure | undefined> {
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
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning')
      events.push(`console ${m.type()}: ${m.text().slice(0, 160)}`);
  });
  try {
    await page.goto('/login', { timeout: 12_000 });
    return undefined;
  } catch {
    let readyState: string;
    try {
      readyState = await Promise.race([
        page.evaluate(() => document.readyState),
        new Promise<string>((resolve) =>
          setTimeout(() => resolve('unknown (evaluate timed out)'), 3000),
        ),
      ]);
    } catch (error) {
      readyState = `evaluate threw ${String(error).slice(0, 120)}`;
    }
    return { variant, index, pending: [...pending.values()], readyState, events };
  }
}

/** What fixtures.ts does to every page of the specs: a binding and an init script. */
async function withFixture(page: Page): Promise<void> {
  await page.exposeFunction('__cousjCspViolation', () => undefined);
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      const report = (window as unknown as Record<string, (value: unknown) => void>)[
        '__cousjCspViolation'
      ];
      report?.({ directive: event.effectiveDirective });
    });
  });
}

for (const variant of ['plain', 'fixture', 'fixture+stubbed']) {
  test(`probe: ${variant} /login ${String(ITERATIONS)} times`, async ({ browser }, testInfo) => {
    test.setTimeout(20 * 60_000);
    const failures: Failure[] = [];
    for (let index = 0; index < ITERATIONS; index += 1) {
      const context = await browser.newContext({
        ...testInfo.project.use,
        baseURL: 'http://localhost:8088',
      });
      const page = await context.newPage();
      if (variant !== 'plain') await withFixture(page);
      if (variant === 'fixture+stubbed') {
        await serveRpc(page, (name) => bootAnswer(name, staff) ?? { status: 404, body: {} });
      }
      const failure = await probe(page, variant, index);
      if (failure !== undefined) {
        failures.push(failure);
        process.stdout.write(`PROBE FAILURE ${JSON.stringify(failure)}\n`);
      }
      await context.close();
    }
    process.stdout.write(
      `PROBE ${testInfo.project.name} ${variant}: ${String(failures.length)} of ${String(ITERATIONS)} did not load\n`,
    );
    expect(failures).toEqual([]);
  });
}
