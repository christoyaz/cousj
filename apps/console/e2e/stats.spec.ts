// The Stats page in a real browser (design 06 §9.14, §13.3): small numbers stay hidden, the period and the campus go
// to the server, and neither is kept in the address. The staff API is a stand-in. Fictitious data only.
import { en, expect, expectAccessible, test } from './fixtures';
import { bootAnswer, ok, openSignedIn, refuse, serveRpc } from './rpc-stub';

const ADMIN = {
  user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b',
  display_name: 'Joseph Chahine',
  roles: ['admin'],
};
const CST = '00000000-0000-4000-8000-0000000000c9';

const STATS = {
  from: '2027-03-01',
  to: '2027-03-07',
  campus_id: null,
  members: {
    total: 41,
    new: 3,
    active: 12,
    active_drivers: 6,
    by_role: { student: 30, teacher: 11, psg: 0, unset: 0 },
  },
  trips: { published: 9, completed: 8, cancelled_by_driver: 1, cancelled_late: 0 },
  seats: { offered: 30, booked: 11, fill_rate: 37 },
  requests: { created: 6, accepted: 5, declined: 0, expired: 0, withdrawn: 0 },
  reliability: { late_cancel: '<5', no_show: 0, late_arrival: 0 },
  reports: { opened: 2, closed: 0, median_first_action_h: null },
  sanctions: { warn: 0, suspend: 0, ban: 0 },
  impact: {
    since: '2026-09-01',
    through: '2027-03-06',
    totals: { rides: 42, on_board_m: 610_000, co2_g: 96_000, litres_ml: 40_900, money_minor: null },
  },
  by_campus: [
    {
      campus_id: CST,
      code: 'CST',
      short_name: 'CST',
      active: true,
      active_members: 'hidden',
      active_drivers: 'hidden',
      published: 'hidden',
      completed: 'hidden',
      cancelled_by_driver: 'hidden',
      cancelled_late: 'hidden',
      seats_offered: 'hidden',
      seats_booked: 'hidden',
      requests_created: 'hidden',
      reports_opened: 'hidden',
    },
  ],
};

test('the period and the campus are asked of the server, never put in the address', async ({
  page,
}) => {
  const calls = await serveRpc(page, (name) => {
    const boot = bootAnswer(name, ADMIN);
    if (boot !== undefined) {
      return name === 'admin_whoami'
        ? ok({ ...(boot.body as object), flags: { admin_stats: true } })
        : boot;
    }
    return name === 'admin_stats' ? ok(STATS) : refuse('not_found', 404);
  });
  await openSignedIn(page, '/stats');
  const byCampus = page.getByRole('table', { name: en('console.stats.byCampus.title') });
  await expect(byCampus.getByText(en('console.stats.hidden')).first()).toBeVisible();
  await expectAccessible(page);

  await page
    .getByRole('combobox', { name: en('console.stats.period.label') })
    .selectOption({ label: en('console.stats.period.month') });
  await page.getByRole('combobox', { name: en('console.campus.label') }).selectOption(CST);
  await expect
    .poll(() => calls.filter((call) => call.name === 'admin_stats').at(-1)?.args)
    .toMatchObject({ p_campus_id: CST });
  const asked = calls.filter((call) => call.name === 'admin_stats');
  const last = asked.at(-1)?.args as { p_from: string; p_to: string };
  expect(Date.parse(last.p_to) - Date.parse(last.p_from)).toBe(29 * 86_400_000);
  expect(new URL(page.url()).search).toBe('');
});
