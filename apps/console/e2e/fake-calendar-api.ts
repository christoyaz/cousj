// A stand-in for the staff API behind the console's Calendar page (design 06 §9.8): one campus and two dates, and a
// save that answers the dry run's counts. Fictitious data only (09 §4.6).
import type { Page } from '@playwright/test';
import { bootAnswer, ok, refuse, serveRpc, type Call } from './rpc-stub';

const STAFF = { user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b', display_name: 'Lina Fares' };
const AT = '2026-12-22T08:00:00+00:00';
const CST = '00000000-0000-4000-8000-0000000000c1';

const campus = {
  id: CST,
  code: 'CST',
  name: 'Science and Technology Campus',
  short_name: 'CST Mar Roukoz',
  aliases: [],
  address: 'A fictitious street',
  location: { type: 'Point', coordinates: [35.56, 33.86] },
  geofence: null,
  geofence_kind: 'fallback',
  active: true,
  sort: 1,
  updated_at: AT,
  trips_next_7d: 0,
  active_series: 0,
  open_pins: 0,
  active_gates: 0,
};

const day = (n: number, over: Record<string, unknown>) => ({
  id: `00000000-0000-4000-8000-0000000000d${String(n)}`,
  campus_id: null,
  campus_code: null,
  campus_short_name: null,
  kind: 'public',
  confirmed: true,
  source_url: null,
  note: null,
  updated_at: AT,
  ...over,
});

/** Days from today, as the server's YYYY-MM-DD: the page offers no action on a past date. */
const ahead = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export async function fakeCalendarApi(
  page: Page,
  roles: ('moderator' | 'admin')[],
): Promise<Call[]> {
  const rows = [
    day(1, { local_date: ahead(10), name: 'Matrix day' }),
    day(2, {
      local_date: ahead(12),
      name: 'Campus closed: works',
      kind: 'closure',
      campus_id: CST,
      campus_code: 'CST',
      campus_short_name: 'CST Mar Roukoz',
      confirmed: false,
    }),
  ];
  return serveRpc(page, (name, args) => {
    const boot = bootAnswer(name, { ...STAFF, roles });
    if (boot !== undefined) return boot;
    if (name === 'admin_list_campuses') return ok([campus]);
    if (name === 'admin_list_holidays') return ok(rows);
    if (name === 'admin_upsert_holiday') {
      const holiday = args['p_holiday'] as Record<string, unknown>;
      const dry = args['p_dry_run'] === true;
      return ok({
        ...day(3, holiday),
        ...(dry ? { id: null, updated_at: null } : {}),
        existing_occurrences: 3,
        booked_passengers: 2,
      });
    }
    return refuse('not_found', 404);
  });
}
