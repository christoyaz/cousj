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

/** Whether the point is inside the outline's first ring (ray casting; the fixtures' outlines are simple). */
function covers(outline: unknown, point: unknown): boolean {
  const ring = (outline as { coordinates: [number, number][][] }).coordinates[0] ?? [];
  const [x, y] = (point as { coordinates: [number, number] }).coordinates;
  let inside = false;
  ring.forEach(([ax, ay], i) => {
    const [bx, by] = ring[(i + ring.length - 1) % ring.length] ?? [ax, ay];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}

export type FakeCampusApi = Call[] & {
  /** Another admin's save: the stored campus changes, so a version read before it is stale. */
  otherSave(id: string, fields: Record<string, unknown>): void;
};

/**
 * Keeps the server's rules these specs meet: admins write, the version named must be the stored one, only the keys
 * sent change, and a stored outline must cover the point. The server has more rules than this.
 */
export async function fakeCampusApi(
  page: Page,
  roles: ('moderator' | 'admin')[] | null,
): Promise<FakeCampusApi> {
  const rows: Record<string, unknown>[] = CAMPUSES.map((row) => ({ ...row }));
  let version = 0;
  const stamp = () => {
    version += 1;
    return `2026-12-23T00:00:${String(version).padStart(2, '0')}+00:00`;
  };
  const calls = await serveRpc(page, (name, args) => {
    const boot = bootAnswer(name, { ...STAFF, roles: roles ?? ['moderator'] });
    if (boot !== undefined) return boot;
    if (roles === null) return refuse('forbidden', 403);
    if (name === 'admin_list_campuses') return ok(rows);
    if (name !== 'admin_upsert_campus') return refuse('not_found', 404);
    if (!roles.includes('admin')) return refuse('forbidden', 403);
    const fields = args['p_campus'] as Record<string, unknown>;
    const stored = rows.find((row) => row['id'] === fields['id']);
    if (fields['id'] !== undefined && stored === undefined) return refuse('not_found', 404);
    if (args['p_expected_updated_at'] !== (stored?.['updated_at'] ?? null)) {
      return refuse('version_conflict', 409);
    }
    const saved: Record<string, unknown> = {
      ...(stored ?? campus(9, { id: NEW_ID, active: false })),
      ...fields,
      updated_at: stamp(),
    };
    if (saved['geofence'] !== null && !covers(saved['geofence'], saved['location'])) {
      return refuse('invalid_input', 400);
    }
    saved['geofence_kind'] = saved['geofence'] === null ? 'fallback' : 'outline';
    if (stored === undefined) rows.push(saved);
    else Object.assign(stored, saved);
    return ok(saved);
  });
  return Object.assign(calls, {
    otherSave: (id: string, fields: Record<string, unknown>) => {
      const row = rows.find((other) => other['id'] === id);
      if (row !== undefined) Object.assign(row, fields, { updated_at: stamp() });
    },
  });
}
