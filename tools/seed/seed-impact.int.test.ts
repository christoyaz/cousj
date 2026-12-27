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
    expect(
      seeded(`select json_build_object(
        'totals', (private.impact_community(now()) ->> 'money_minor')::bigint > 0,
        'pricing_on', private.setting('features.pricing')::text)`),
    ).toEqual({ totals: true, pricing_on: 'false' });
  });
});
