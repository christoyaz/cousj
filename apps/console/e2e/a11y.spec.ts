// Every console page under the same accessibility checks (design 06 §8.3, WCAG 2.2 AA): one first-level heading,
// axe (contrast included), every control reached with Tab and showing where the focus is, and no sideways scrolling
// at 320 px (1.4.10). The staff APIs are stand-ins. The two-step pages, a campus's Gates tab (only its tabs are walked)
// and pages still being built are not covered.
import type { Locator, Page } from '@playwright/test';
import { en, expect, expectAccessible, test } from './fixtures';
import { fakeCampusApi } from './fake-campus-api';
import { fakeContestsApi, LATE, NOTE } from './fake-contests-api';
import { fakePeopleApi, MAYA } from './fake-people-api';
import { fakeStaffApi, SEED_REPORT } from './fake-staff-api';
import { bootAnswer, ok, openSignedIn, refuse, serveRpc } from './rpc-stub';

// The fuel page with a held table, so that its buttons are walked too.
const fuelRow = (id: number, status: 'approved' | 'pending', effectiveOn: string) => ({
  id,
  grade: 'ron95',
  price_lbp_per_20l: status === 'pending' ? 2_500_000 : 2_000_000,
  effective_on: effectiveOn,
  decision_no: null,
  source: 'ipt',
  source_url: 'https://www.iptgroup.com.lb/',
  notes: status === 'pending' ? ['jump_over_bound'] : [],
  status,
  decided_by_name: null,
  decided_at: null,
  reason: null,
  fetched_at: '2027-03-09T08:00:00Z',
  change_pct: status === 'pending' ? 25 : null,
});
const RATE_ENTRY = {
  source_url: 'https://prices.example.test/a',
  status: 'approved',
  decided_by_name: 'Staff Tester',
  reason: 'As the source says',
  created_at: '2026-12-23T08:00:00+00:00',
};
const ELECTRICITY = {
  ...RATE_ENTRY,
  id: 1,
  tier: 'urban_below_700m',
  period_month: '2026-08-01',
  price_lbp_per_kwh: 48241,
};
const FX = { ...RATE_ENTRY, id: 2, rate_lbp_per_usd: 89500, effective_on: '2026-08-01' };

const FUEL = {
  held: [fuelRow(2, 'pending', '2027-03-09')],
  rows: [fuelRow(1, 'approved', '2027-03-02')],
  next_before: null,
  health: {
    last_good_at: '2027-03-09T08:00:00Z',
    last_failure_at: null,
    last_failure: null,
    stale: false,
  },
};

// The stats page with its by-campus table, the widest thing on it.
const STATS = {
  from: '2027-03-01',
  to: '2027-03-07',
  campus_id: null,
  members: {
    total: 41,
    new: 3,
    active: 'hidden',
    active_drivers: 'hidden',
    by_role: { student: 30, teacher: 11, psg: 0, unset: 0 },
  },
  trips: { published: 9, completed: 8, cancelled_by_driver: 'hidden', cancelled_late: 0 },
  seats: { offered: 30, booked: 11, fill_rate: 37 },
  requests: { created: 6, accepted: 5, declined: 0, expired: 0, withdrawn: 0 },
  reliability: { late_cancel: '<5', no_show: 0, late_arrival: 0 },
  reports: { opened: '<5', closed: 0, median_first_action_h: null },
  sanctions: { warn: 0, suspend: 0, ban: 0 },
  impact: {
    since: '2026-09-01',
    through: '2027-03-06',
    totals: {
      rides: 42,
      on_board_m: 610_000,
      co2_g: 96_000,
      litres_ml: 40_900,
      money_minor: null,
    },
  },
  by_campus: ['CSM', 'CST'].map((code, i) => ({
    campus_id: `00000000-0000-4000-8000-0000000000c${i + 1}`,
    code,
    short_name: code,
    active: true,
    active_members: 'hidden',
    active_drivers: 'hidden',
    published: 9,
    completed: 8,
    cancelled_by_driver: 'hidden',
    cancelled_late: 0,
    seats_offered: 30,
    seats_booked: 11,
    requests_created: 6,
    reports_opened: 'hidden',
  })),
};

const stats = (page: Page) =>
  serveRpc(page, (name) => {
    const boot = bootAnswer(name, ADMIN);
    if (boot !== undefined) {
      // The page is behind its flag.
      return name === 'admin_whoami'
        ? ok({ ...(boot.body as object), flags: { admin_stats: true } })
        : boot;
    }
    return name === 'admin_stats' ? ok(STATS) : ok([]);
  });

const contests = (page: Page) => fakeContestsApi(page);
const people = (page: Page) => fakePeopleApi(page, ['admin']);
const reports = (page: Page) => fakeStaffApi(page, ['admin']);
const campuses = (page: Page) => fakeCampusApi(page, ['admin']);

const ADMIN = {
  user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b',
  display_name: 'Joseph Chahine',
  roles: ['admin'],
};

// Long keys, some of the registry's and one made up, which must wrap on a narrow screen.
const VISIBILITY_KEY = 'visibility.departure_pin_before_acceptance';
const CONTEST_KEY = 'contest.response_window_minutes_after_report';
const SETTING_KEYS = [VISIBILITY_KEY, 'wallet.max_paid_trips_per_driver_day', CONTEST_KEY];

const RULES = {
  version: 1,
  effective_from: '2027-03-02T09:00:00+00:00',
  driver_weight: 0.5,
  min_seat_minor: 100,
  rounding_step_minor: 5,
  peak_factor: 1.14,
  peak_windows: [{ days: [1, 2], start: '07:00', end: '09:00' }],
  rw_factor_epa: 1,
  rw_factor_wltp: 1.2,
  rw_factor_nedc: 1.4,
  full_cost_usd_per_km: 0.4,
  full_cost_source: 'An invented cost table',
  frozen_fuel_price_id: null,
  created_by_name: 'Staff Tester',
  reason: 'The rules were agreed',
  created_at: '2027-03-02T09:00:00+00:00',
};

/** The audit trail and the settings registry, as an admin or a moderator reads them. */
const registry = (page: Page, role = 'admin') =>
  serveRpc(page, (name) => {
    const boot = bootAnswer(name, { ...ADMIN, roles: [role] });
    if (boot !== undefined) return boot;
    if (name === 'admin_list_audit') {
      return ok({
        rows: [
          {
            id: 1,
            at: '2026-12-23T08:00:00+00:00',
            actor: { user_id: ADMIN.user_id, display_name: ADMIN.display_name },
            action: 'report.dismiss',
            entity: 'report',
            entity_id: SEED_REPORT,
            reason: 'No breach of the charter.',
            diff: { status: ['in_review', 'dismissed'] },
            withheld: false,
          },
        ],
        next_cursor: null,
      });
    }
    if (name === 'admin_list_staff') return ok([]);
    if (name === 'admin_list_fuel_prices') return ok(FUEL);
    if (name === 'admin_list_electricity_prices') return ok({ rows: [ELECTRICITY] });
    if (name === 'admin_list_fx_rates') return ok({ rows: [FX] });
    if (name === 'admin_get_pricing_settings') return ok({ current: RULES, history: [RULES] });
    if (name === 'admin_list_settings') {
      const window = { start: '05:00', end: '22:59' };
      return ok(
        [...SETTING_KEYS, 'trip.local_time_window'].map((key) => ({
          key,
          value: key === 'trip.local_time_window' ? window : 30,
          value_schema: { type: key === 'trip.local_time_window' ? 'object' : 'integer' },
          editable: true,
          group: key.split('.')[0],
          phase: 'v1',
          description_key: null,
          version: 1,
          updated_at: '2026-12-23T08:00:00+00:00',
          reason: null,
        })),
      );
    }
    return refuse('not_found', 404);
  });

/** What shows that the page asked for, with its data, is the one on screen: its heading and one loaded thing. */
type Ready = (page: Page) => [heading: string, loaded: Locator | null];

const table =
  (heading: string, name: string): Ready =>
  (page) => [en(heading), page.getByRole('table', { name: en(name) })];

/** The search flag list, as a moderator reads it (08 V-10). */
const searches = (page: Page) =>
  serveRpc(page, (name) => {
    const boot = bootAnswer(name, {
      user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b',
      display_name: 'Joseph Chahine',
      roles: ['moderator'],
    });
    if (boot !== undefined) return boot;
    if (name !== 'admin_list_search_flags') return refuse('not_found', 404);
    const row = { user_id: '00000000-0000-4000-8000-0000000000a1', searches: 412 };
    return ok({
      day: '2026-12-31',
      threshold: 150,
      total: 1,
      rows: [{ ...row, display_name: 'Maya Khoury' }],
    });
  });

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
    'Unusual searching',
    '/search-flags',
    searches,
    table('console.searchFlags.title', 'console.searchFlags.caption'),
  ],
  ['Audit log', '/audit', registry, table('console.auditLog.title', 'console.auditLog.title')],
  [
    'Rules',
    '/rules',
    registry,
    (page) => [en('console.rules.title'), page.getByLabel(CONTEST_KEY)],
  ],
  [
    'Rules, read only',
    '/rules',
    (page) => registry(page, 'moderator'),
    (page) => [en('console.rules.title'), page.getByText(CONTEST_KEY)],
  ],
  [
    'App settings',
    '/settings',
    registry,
    (page) => [en('console.settings.title'), page.getByLabel(VISIBILITY_KEY)],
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
  ['Fuel price', '/pricing', registry, table('console.fuel.title', 'console.fuel.history.caption')],
  ['Stats', '/stats', stats, table('console.stats.title', 'console.stats.byCampus.title')],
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
    // A date input has several tab stops. The first is judged here; on its last one, the calendar button, Chromium
    // draws its own ring inside the control, which the element's style does not report.
    if (!focus.visible && !reached.has(focus.id)) unmarked.push(focus.what);
    reached.add(focus.id);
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
  if ((await menu.count()) > 0) {
    await menu.click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
        message: 'no sideways scrolling at 320 px with the menu open',
      })
      .toBeLessThanOrEqual(320);
  }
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

for (const [tab, caption, rows] of [
  ['console.pricing.tab.electricity', 'console.pricing.electricity.caption', null],
  ['console.pricing.tab.fx', 'console.pricing.fx.caption', null],
  ['console.pricing.tab.rules', 'console.pricing.rules.caption', 'console.pricing.rules.versions'],
] as const) {
  test(`the ${caption} tab is accessible with a keyboard, also at 320 px`, async ({ page }) => {
    await registry(page);
    await openSignedIn(page, '/pricing');
    await page.getByRole('tab', { name: en(tab) }).click();
    await check(page, table(caption, rows ?? caption)(page));
  });
}

// A select cuts a long choice without scrolling anything, so no other check sees it (design 07 §5: no lost words).
test('no report filter cuts one of its choices at 1280 px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await reports(page);
  await openSignedIn(page, '/reports');
  await expect(page.getByRole('table', { name: en('console.reports.title') })).toBeVisible();
  const cut = await page.getByRole('combobox').evaluateAll((boxes) =>
    boxes.flatMap((box) => {
      const select = box as HTMLSelectElement;
      // Only the filters have the drawn chevron; "Rows per page" is the browser's own.
      if (select.closest('form') === null) return [];
      const style = getComputedStyle(select);
      const pen = document.createElement('canvas').getContext('2d');
      if (pen === null) return ['no canvas'];
      pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const room =
        select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return [...select.options]
        .filter((option) => pen.measureText(option.text).width > room)
        .map((option) => `${option.text} (${String(room)} px)`);
    }),
  );
  expect(cut).toEqual([]);
});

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
