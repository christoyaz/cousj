// The Impact records of the demo seed (x3-pricing-impact §7.1; 02 §14.5 X3) against the local stack
// (pnpm dev:up; pnpm int:test): the demo's past rides give figures, money included, and a published step of USJ's
// totals. Everything runs in a transaction that is rolled back.
import { describe, expect, it } from 'vitest';
import { psql } from '../security/db.ts';
import { demoSql } from './seed.ts';

function seeded(query: string, now = new Date()): unknown {
  const out = psql(`begin;
delete from public.ride_requests;
delete from public.bookings;
delete from public.trips;
delete from auth.users;
${demoSql(now)}
${query};
rollback;
`);
  return JSON.parse(out.trim().split('\n').at(-1) ?? 'null');
}

const DAY_MS = 86_400_000;
/**
 * A day of the middle of a semester, after today: the demo's past rides all fall in it, and the database's rates and
 * rules, dated at its creation, are in force.
 */
function midSemester(from = new Date()): Date {
  for (let year = from.getUTCFullYear(); ; year += 1) {
    for (const day of [`${String(year)}-03-28`, `${String(year)}-10-31`]) {
      const at = new Date(`${day}T09:00:00Z`);
      if (at.getTime() > from.getTime() + DAY_MS) return at;
    }
  }
}
const instant = (at: Date): string => `'${at.toISOString()}'::timestamptz`;

describe('the demo seed’s Impact records', () => {
  it('writes v2 records with money for past rides of at least two drivers and ten passengers', () => {
    expect(
      seeded(`select json_build_object(
        'drivers', count(distinct t.driver_id) >= 2,
        'passengers', count(distinct b.passenger_id) >= 10,
        'every_completed_seat', count(*) = (select count(*) from public.bookings where status = 'completed'),
        'methods', json_agg(distinct r.method_version),
        'without_money', count(*) filter (where r.money_saved_minor is null),
        'saved', sum(r.money_saved_minor) > 0 and sum(r.co2_avoided_g) > 0,
        'before_yesterday', count(*) filter (where r.created_at < now() - interval '1 day') >= 10)
      from public.impact_records as r
      join public.bookings as b on b.id = r.booking_id
      join public.trips as t on t.id = r.trip_id`),
    ).toEqual({
      drivers: true,
      passengers: true,
      every_completed_seat: true,
      methods: ['v2'],
      without_money: 0,
      saved: true,
      before_yesterday: true,
    });
  });

  it('publishes a step of USJ’s totals, and turns no feature on', () => {
    const now = midSemester();
    expect(
      seeded(
        `select json_build_object(
        'totals', (private.impact_community(${instant(now)}) ->> 'money_minor')::bigint > 0,
        'pricing_on', private.setting('features.pricing')::text,
        'impact_on', private.setting('features.impact')::text)`,
        now,
      ),
    ).toEqual({ totals: true, pricing_on: 'false', impact_on: 'false' });
  });

  // Too few rides are in a semester on its first day: the floor of 5 keeps USJ's totals hidden.
  it('loads on a semester’s first day, with members’ records and no total yet', () => {
    const now = new Date(`${String(midSemester().getUTCFullYear() + 1)}-02-01T09:00:00Z`);
    expect(
      seeded(
        `select json_build_object(
        'records', (select count(*) > 0 from public.impact_records),
        'totals', private.impact_community(${instant(now)}))`,
        now,
      ),
    ).toEqual({ records: true, totals: null });
  });
});
