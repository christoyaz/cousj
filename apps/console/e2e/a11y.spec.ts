// Every console page under the same accessibility checks (design 06 §8.3, WCAG 2.2 AA): one first-level heading,
// axe (contrast included), every control reached with Tab and showing where the focus is, and no sideways scrolling
// at 320 px (1.4.10). The staff APIs are stand-ins. The two-step pages and pages still being built are not listed.
import type { Locator, Page } from '@playwright/test';
import { en, expect, expectAccessible, test } from './fixtures';
import { fakeCampusApi } from './fake-campus-api';
import { fakeContestsApi, LATE, NOTE } from './fake-contests-api';
import { fakePeopleApi, MAYA } from './fake-people-api';
import { fakeStaffApi, SEED_REPORT } from './fake-staff-api';
import { openSignedIn } from './rpc-stub';

const contests = (page: Page) => fakeContestsApi(page);
const people = (page: Page) => fakePeopleApi(page, ['admin']);
const reports = (page: Page) => fakeStaffApi(page, ['admin']);
const campuses = (page: Page) => fakeCampusApi(page, ['admin']);

/** What shows that the page asked for, with its data, is the one on screen: its heading and one loaded thing. */
type Ready = (page: Page) => [heading: string, loaded: Locator | null];

const table =
  (heading: string, name: string): Ready =>
  (page) => [en(heading), page.getByRole('table', { name: en(name) })];

const PAGES: [string, string, (page: Page) => Promise<unknown>, Ready][] = [
  ['Overview', '/', contests, table('console.overview.title', 'console.overview.campuses.caption')],
  ['Contests', '/contests', contests, table('console.contests.title', 'console.contests.caption')],
  ['one contest', `/contests/${LATE}`, contests, (page) => ['', page.getByText(NOTE)]],
  ['Reports', '/reports', reports, table('console.reports.title', 'console.reports.title')],
  [
    'one report',
    `/reports/${SEED_REPORT}`,
    reports,
    (page) => ['', page.getByText('Asked me for cash on the way.')],
  ],
  [
    'Users',
    '/users',
    people,
    (page) => [
      en('console.users.title'),
      page.getByRole('form', { name: en('console.users.search.title') }),
    ],
  ],
  [
    'one member',
    `/users/${MAYA.user_id}`,
    people,
    (page) => [
      MAYA.display_name,
      page.getByRole('region', { name: en('console.users.block.identity') }),
    ],
  ],
  ['Sanctions', '/sanctions', people, () => [en('console.sanctions.title'), null]],
  ['Staff', '/staff', people, table('console.staff.title', 'console.staff.caption')],
  ['Campuses', '/campuses', campuses, table('console.campuses.title', 'console.campuses.caption')],
  [
    'one campus',
    '/campuses/00000000-0000-4000-8000-0000000000c2',
    campuses,
    (page) => ['Abed Huvelin', page.getByLabel(en('console.campuses.field.outline'))],
  ],
  [
    'new campus',
    '/campuses/new',
    campuses,
    (page) => [
      en('console.campuses.newTitle'),
      page.getByLabel(en('console.campuses.field.outline')),
    ],
  ],
  ['Page not found', '/no/such/page', campuses, () => [en('console.notFound.title'), null]],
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
      // A tab not selected is reached with the arrow keys, not Tab (the tabs pattern): walked by `arrows`.
      if (element.getAttribute('role') === 'tab' && element.getAttribute('tabindex') === '-1')
        continue;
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
        visible: outlined,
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
  return { reached: reached.size, missed, unmarked: [...new Set(unmarked)] };
}

/** From the selected tab of each tab list, the arrow keys reach every other tab, and each shows the focus. */
async function arrows(page: Page) {
  for (const list of await page.getByRole('tablist').all()) {
    const tabs = list.getByRole('tab');
    const count = await tabs.count();
    await list.locator('[role="tab"][aria-selected="true"]').focus();
    const seen = new Set<string>();
    for (let presses = 0; presses < count; presses += 1) {
      await page.keyboard.press('ArrowRight');
      const focus = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement;
        const style = getComputedStyle(element);
        return {
          role: element.getAttribute('role'),
          name: element.textContent ?? '',
          outlined: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0,
        };
      });
      expect(focus).toMatchObject({ role: 'tab', outlined: true });
      seen.add(focus.name);
    }
    expect(seen.size).toBe(count);
  }
}

/** Every control on screen is reached by Tab, and each shows where the focus is. */
async function walk(page: Page) {
  // Chromium only: whether Tab reaches links is a browser setting in WebKit and Firefox, so the walk would test that.
  if (page.context().browser()?.browserType().name() !== 'chromium') return;
  const count = await markControls(page);
  expect(count).toBeGreaterThan(0);
  expect(await tabThrough(page, count)).toEqual({ reached: count, missed: [], unmarked: [] });
}

async function check(page: Page, [heading, loaded]: ReturnType<Ready>) {
  const h1 = page.getByRole('heading', { level: 1 });
  if (heading !== '') await expect(h1).toHaveText(heading);
  if (loaded !== null) await expect(loaded).toBeVisible();
  await expect(h1).toHaveCount(1);
  await expect(page.getByRole('main').getByText(/^Loading/)).toHaveCount(0);
  await expectAccessible(page);
  await walk(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
      message: 'no sideways scrolling at 320 px',
    })
    .toBeLessThanOrEqual(320);
  // The sections are behind the Menu button here.
  const menu = page.getByRole('button', { name: en('console.shell.menu') });
  if ((await menu.count()) > 0) await menu.click();
  await expectAccessible(page);
  await page.evaluate(() => {
    for (const element of document.querySelectorAll<HTMLElement>('[data-a11y]')) {
      delete element.dataset['a11y'];
    }
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await walk(page);
  await arrows(page);
}

for (const [name, path, serve, ready] of PAGES) {
  test(`${name} is accessible with a keyboard, also at 320 px`, async ({ page }) => {
    await serve(page);
    await openSignedIn(page, path);
    await check(page, ready(page));
  });
}

test('the sign-in and "No access" pages are accessible with a keyboard, also at 320 px', async ({
  page,
}) => {
  await campuses(page);
  for (const [path, heading] of [
    ['/login', 'console.login.title'],
    ['/no-access', 'console.noAccess.title'],
  ] as const) {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(path);
    await check(page, [en(heading), null]);
  }
});
