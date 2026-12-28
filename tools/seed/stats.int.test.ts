// B95 ("aggregates match the seed"; G-X7): the numbers the console's Stats page reads, asked as the demo admin with
// a second factor over the demo seed, against a count of the seeded rows. The page itself is checked in the console's
// browser tests. Loads the demo over the local database and wipes it again. Local stack only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, demo } from '../pentest/lib/demo.ts';
import { fresh, layer, ok, one, STAFF, useLayer } from '../pentest/lib/inj-state.ts';

const DAY_MS = 86_400_000;
const beirutDate = (at: number): string =>
  new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Beirut' });
const FROM = beirutDate(Date.now() - 182 * DAY_MS);
const TO = beirutDate(Date.now() + 182 * DAY_MS);
/** The period as moments: Beirut dates, both ends included. */
const within = (column: string): string =>
  `${column} >= '${FROM}'::timestamp at time zone 'Asia/Beirut'
   and ${column} < ('${TO}'::date + 1)::timestamp at time zone 'Asia/Beirut'`;
const count = (query: string): number => Number(one(query));
const trips = (where = 'true'): number =>
  count(`select count(*) from public.trips where ${within('departure_at')} and ${where}`);
const seats = (column: 'seats_total' | 'seats_booked'): number =>
  count(`select coalesce(sum(${column}), 0) from public.trips
    where ${within('departure_at')} and status not in ('cancelled', 'lapsed')`);
const requests = (where = 'true'): number =>
  count(`select count(*) from public.ride_requests
    where kind = 'request' and ${within('created_at')} and ${where}`);

interface Stats {
  members: { total: number; by_role: Record<string, number | string> | null };
  trips: { published: number; completed: number; cancelled_by_driver: number };
  seats: { offered: number; booked: number; fill_rate: number };
  requests: { created: number; accepted: number };
}

let stats: Stats;

beforeAll(async () => {
  useLayer(demo('admin statistics over the demo seed'));
  fresh();
  // The demo's restore puts the settings back.
  admin(`update public.app_settings set value = 'true'::jsonb where key = 'features.admin_stats';`);
  stats = await ok<Stats>(STAFF, 'admin_stats', { p_from: FROM, p_to: TO });
}, 120_000);

afterAll(() => layer?.restore());

describe('admin_stats over the demo seed', () => {
  it('counts the members, each role cell true or kept back', () => {
    const members = `from public.profiles as p join public.profile_private as pp on pp.user_id = p.id
      where pp.account_status <> 'deleting'`;
    expect(stats.members.total).toBe(count(`select count(*) ${members}`));
    const cells = Object.entries(stats.members.by_role ?? {});
    expect(cells.length).toBeGreaterThan(0);
    for (const [role, shown] of cells) {
      const real = count(
        `select count(*) ${members} and coalesce(p.badge::text, 'unset') = '${role}'`,
      );
      if (typeof shown === 'number') expect(shown, role).toBe(real);
      else if (shown === '<5') expect(real >= 1 && real <= 4, role).toBe(true);
      else expect(shown, role).toBe('hidden');
    }
  });

  it('counts the trips and seats that depart in the period', () => {
    expect(trips()).toBeGreaterThan(0);
    expect(seats('seats_booked')).toBeGreaterThan(0);
    expect(stats.trips.published).toBe(trips());
    expect(stats.trips.completed).toBe(trips(`status = 'completed'`));
    expect(stats.trips.cancelled_by_driver).toBe(
      trips(`status = 'cancelled' and cancelled_by = 'member'`),
    );
    expect(stats.seats.offered).toBe(seats('seats_total'));
    expect(stats.seats.booked).toBe(seats('seats_booked'));
    expect(stats.seats.fill_rate).toBe(
      Math.round((100 * seats('seats_booked')) / seats('seats_total')),
    );
  });

  it('counts the requests made in the period', () => {
    expect(stats.requests.created).toBe(requests());
    expect(stats.requests.accepted).toBe(requests(`status = 'accepted'`));
  });
});
