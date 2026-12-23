// Every console page under the same accessibility checks (design 06 §8.3, WCAG 2.2 AA): one first-level heading,
// axe (contrast included), every control reached with Tab and showing where the focus is, and no sideways scrolling
// at 320 px (1.4.10). The staff APIs are stand-ins. The two-step pages and pages still being built are not listed.
import type { Page } from '@playwright/test';
import { expect, expectAccessible, test } from './fixtures';
import { fakeCampusApi } from './fake-campus-api';
import { fakeContestsApi, LATE } from './fake-contests-api';
import { fakePeopleApi, MAYA } from './fake-people-api';
import { fakeStaffApi, SEED_REPORT } from './fake-staff-api';
import { openSignedIn } from './rpc-stub';

const contests = (page: Page) => fakeContestsApi(page);
const people = (page: Page) => fakePeopleApi(page, ['admin']);
const reports = (page: Page) => fakeStaffApi(page, ['admin']);
const campuses = (page: Page) => fakeCampusApi(page, ['admin']);

const PAGES: [string, string, (page: Page) => Promise<unknown>][] = [
  ['Overview', '/', contests],
  ['Contests', '/contests', contests],
  ['one contest', `/contests/${LATE}`, contests],
  ['Reports', '/reports', reports],
  ['one report', `/reports/${SEED_REPORT}`, reports],
  ['Users', '/users', people],
  ['one member', `/users/${MAYA.user_id}`, people],
  ['Sanctions', '/sanctions', people],
  ['Staff', '/staff', people],
  ['Campuses', '/campuses', campuses],
  ['one campus', '/campuses/00000000-0000-4000-8000-0000000000c2', campuses],
  ['new campus', '/campuses/new', campuses],
  ['Page not found', '/no/such/page', campuses],
];

/** Marks the controls Tab should reach: shown, enabled, and one per radio group. Returns how many there are. */
const markControls = (page: Page) =>
  page.evaluate(() => {
    const radios = new Set<string>();
    let count = 0;
    const all = document.querySelectorAll<HTMLElement>(
      'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    for (const element of all) {
      if (element.matches(':disabled') || element.getClientRects().length === 0) continue;
      if (getComputedStyle(element).visibility === 'hidden') continue;
      if (element instanceof HTMLInputElement && element.type === 'radio') {
        if (radios.has(element.name)) continue;
        radios.add(element.name);
      }
      element.dataset['a11y'] = String(count);
      count += 1;
    }
    return count;
  });

/** Tabs through the page: which marked controls took the focus, and which of those showed no sign of it. */
async function tabThrough(page: Page, count: number) {
  const reached = new Set<string>();
  const unmarked: string[] = [];
  for (let presses = 0; presses < count + 20 && reached.size < count; presses += 1) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (element === null || element === document.body) return null;
      const style = getComputedStyle(element);
      const outlined = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
      return {
        id: element.dataset['a11y'] ?? null,
        visible: outlined || style.boxShadow !== 'none',
        what: `${element.tagName} ${element.textContent?.slice(0, 60) ?? ''}`,
      };
    });
    if (focus === null || focus.id === null) continue;
    reached.add(focus.id);
    if (!focus.visible) unmarked.push(focus.what);
  }
  const missed = await page.evaluate(
    (ids) =>
      [...document.querySelectorAll<HTMLElement>('[data-a11y]')]
        .filter((element) => !ids.includes(element.dataset['a11y'] ?? ''))
        .map((element) => `${element.tagName} ${element.textContent?.slice(0, 60) ?? ''}`),
    [...reached],
  );
  return { missed, unmarked: [...new Set(unmarked)] };
}

async function check(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('main').getByText(/^Loading/)).toHaveCount(0);
  await expectAccessible(page);
  const count = await markControls(page);
  expect(await tabThrough(page, count)).toEqual({ missed: [], unmarked: [] });
  await page.setViewportSize({ width: 320, height: 640 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
      message: 'no sideways scrolling at 320 px',
    })
    .toBeLessThanOrEqual(320);
  await expectAccessible(page);
}

for (const [name, path, serve] of PAGES) {
  test(`${name} is accessible with a keyboard and at 320 px`, async ({ page }) => {
    await serve(page);
    await openSignedIn(page, path);
    await check(page);
  });
}

test('the sign-in and "No access" pages are accessible with a keyboard and at 320 px', async ({
  page,
}) => {
  await campuses(page);
  for (const path of ['/login', '/no-access']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await check(page);
  }
});
