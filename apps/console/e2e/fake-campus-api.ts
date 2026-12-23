// A stand-in for the staff API behind the console's Campuses page (design 06 §9.7): two campuses in the server's
// order, one of them closed. Fictitious data only (09 §4.6).
import type { Page } from '@playwright/test';
import { bootAnswer, ok, refuse, serveRpc, type Call } from './rpc-stub';

const STAFF = { user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b', display_name: 'Lina Fares' };

const campus = (n: number, over: Record<string, unknown>) => ({
  id: `00000000-0000-4000-8000-0000000000c${String(n)}`,
  aliases: [],
  address: 'A fictitious street',
  location: { type: 'Point', coordinates: [35.56, 33.86] },
  geofence: null,
  geofence_kind: 'fallback',
  active: true,
  sort: n,
  updated_at: '2026-12-22T08:00:00+00:00',
  trips_next_7d: 0,
  active_series: 0,
  open_pins: 0,
  active_gates: 0,
  ...over,
});

// The server's order (sort, then code) is not the alphabetical one, and the closed, empty campus comes first, so an open-first, busiest-first or alphabetical sort would show.
const CAMPUSES = [
  campus(1, {
    code: 'CST',
    name: 'Science and Technology Campus',
    short_name: 'CST Mar Roukoz',
    active: false,
  }),
  campus(2, {
    code: 'CFDSS',
    name: 'Law and Social Sciences Campus',
    short_name: 'Abed Huvelin',
    geofence: {
      type: 'Polygon',
      coordinates: [
        [
          [35.55, 33.85],
          [35.57, 33.85],
          [35.57, 33.87],
          [35.55, 33.85],
        ],
      ],
    },
    geofence_kind: 'outline',
    trips_next_7d: 12,
    active_series: 3,
    open_pins: 2,
    active_gates: 4,
  }),
];

const NEW_ID = '00000000-0000-4000-8000-0000000000c9';

/** Saves like the server: the version named must be the stored one, and only the keys sent change. */
export async function fakeCampusApi(
  page: Page,
  roles: ('moderator' | 'admin')[] | null,
): Promise<Call[]> {
  const rows: Record<string, unknown>[] = CAMPUSES.map((row) => ({ ...row }));
  return serveRpc(page, (name, args) => {
    const boot = bootAnswer(name, { ...STAFF, roles: roles ?? ['moderator'] });
    if (boot !== undefined) return boot;
    if (roles === null) return refuse('forbidden', 403);
    if (name === 'admin_list_campuses') return ok(rows);
    if (name !== 'admin_upsert_campus') return refuse('not_found', 404);
    if (!roles.includes('admin')) return refuse('forbidden', 403);
    const fields = args['p_campus'] as Record<string, unknown>;
    const stored = rows.find((row) => row['id'] === fields['id']);
    if (args['p_expected_updated_at'] !== (stored?.['updated_at'] ?? null)) {
      return refuse('version_conflict', 409);
    }
    const saved = {
      ...(stored ?? campus(9, { id: NEW_ID, active: false })),
      ...fields,
      updated_at: `2026-12-23T0${String(rows.length)}:00:00+00:00`,
    };
    if ('geofence' in fields) {
      Object.assign(saved, { geofence_kind: fields['geofence'] === null ? 'fallback' : 'outline' });
    }
    if (stored === undefined) rows.push(saved);
    else Object.assign(stored, saved);
    return ok(saved);
  });
}
