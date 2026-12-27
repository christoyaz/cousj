// The Impact records of the demo seed (x3-pricing-impact §7.1; 02 §14.5 X3; B72): the demo's past rides get the
// figures the trip clock would have frozen, written by private.freeze_impact itself, and USJ's totals get their
// first step from private.job_close_impact_steps. No feature flag is touched. Fictitious data only.
import { lit, type DemoPlan } from './seed.ts';

// 04 §7.7.1: the price of 25 Sep 2026, entered as an admin would, only where no approved price exists yet.
const PRICE_PAGE = 'https://www.iptgroup.com.lb/ipt/en/our-stations/fuel-prices';

export function impactSql(plan: DemoPlan, now: Date): string {
  const at = `${lit(now.toISOString())}::timestamptz`;
  const done = plan.trips
    .filter((t) => t.status === 'completed')
    .map((t) => `${lit(t.id)}::uuid`)
    .join(', ');
  return `-- Impact records (x3-pricing-impact §7.1).
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
select 'ron95', 2845000, date '2026-09-25', 'admin', ${lit(PRICE_PAGE)},
  -- No page was read: the hash is that of the entry's own text, as admin_enter_fuel_price writes it.
  pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
    pg_catalog.concat_ws('|', 'ron95', 2845000, date '2026-09-25', ${lit(PRICE_PAGE)}), 'UTF8')), 'hex'),
  'approved', ${at},
  'Demo data: the price of 25 Sep 2026 (design 04 §7.7.1).'
where not exists (select 1 from public.fuel_prices as f where f.grade = 'ron95' and f.status = 'approved')
on conflict do nothing;
-- The past rides get legs that add up to their route, as a computed route has.
with hops as (
  select s.id, s.trip_id,
    extensions.st_distance(s.point, lag(s.point) over (partition by s.trip_id order by s.seq)) as m
  from public.trip_stops as s where s.trip_id in (${done})
), legs as (
  select h.id, pg_catalog.round(t.route_distance_m * h.m / sum(h.m) over (partition by h.trip_id))::integer as leg_m
  from hops as h join public.trips as t on t.id = h.trip_id
)
update public.trip_stops as s set leg_distance_m = l.leg_m from legs as l where l.id = s.id and l.leg_m is not null;
update public.trips set route_status = 'ready' where id in (${done});
update public.bookings as b set direct_distance_m = (
  select sum(l.leg_distance_m) from public.trip_stops as l
  where l.trip_id = t.id and l.seq > 0 and case when t.direction = 'to_campus' then l.seq > x.seq else l.seq <= x.seq end)
from public.trips as t, public.trip_stops as x
where t.id = b.trip_id and x.id = b.pickup_stop_id and b.status = 'completed' and t.id in (${done});
-- freeze_impact reads the price, rate and rules in force at arrival. The demo's past rides are older than the rows
-- this database was given, so the arrival is set aside while they are written: today's rows price them.
create temporary table demo_arrivals on commit drop as
  select id, arrived_at from public.trips where id in (${done});
update public.trips set arrived_at = null where id in (${done});
do $impact$
begin
  perform private.freeze_impact(d.id, ${at}) from demo_arrivals as d;
end
$impact$;
update public.trips as t set arrived_at = d.arrived_at from demo_arrivals as d where d.id = t.id;
-- A record is dated when its seat was completed, so a day already over holds it.
update public.impact_records as r set created_at = b.completed_at from public.bookings as b where b.id = r.booking_id;
do $steps$
begin
  perform private.job_close_impact_steps(${at});
end
$steps$;
`;
}
