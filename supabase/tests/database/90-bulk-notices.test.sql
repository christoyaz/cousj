-- DL-17, T-OUT-5 (03 §3.20): a suspension, a ban and a deletion request each give one recipient at most ONE push,
-- however many seats and requests of theirs it ends; every seat keeps its own inbox row. Fictitious people; rolled back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(9);
set local search_path = "$user", public, extensions;
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- p_sql as a persona, then (as the owner) the probe query: {"ok": result, "probe": …} or {state, message, detail}.
-- Always rolled back unless p_keep.
-- The test trips, written as the owner as accept would leave them (02 §12.1's shape), to CST: U-DRV drives TA in 3 h
-- (BA, U-ACC, confirmed), TB started 10 min ago (BB, U-ACC, boarded), TC whose departure passed 2 h ago and has not
-- lapsed yet (BC, U-ACC, confirmed) and TE in 5 h (BE, U-PAST, and U-ACC's pending request RQE); U-INV drives TF in
-- 4 h (BF, U-ACC); U-ACC drives TG in 6 h (BG, U-DRV). The windows meet neither each other nor T1 (tomorrow 07:30,
-- at least 7 h 30 min away) for any driver or passenger.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_distance_m, route_duration_s, route_version,
  status)
select v.id::uuid, (now() at time zone 'Asia/Beirut')::date, p.user_id, c.id, 'to_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', now() + v.lead, now() + v.lead + interval '25 minutes',
  now() + v.lead + interval '22 minutes', now() + v.lead + interval '55 minutes', 3, 20300, 1320, 1,
  v.status::public.trip_status
from (values ('a3900000-0000-4000-8000-0000000000a1', 'U-DRV', interval '3 hours', 'scheduled'),
             ('a3900000-0000-4000-8000-0000000000a2', 'U-DRV', interval '-10 minutes', 'in_progress'),
             ('a3900000-0000-4000-8000-0000000000a3', 'U-DRV', interval '-2 hours', 'scheduled'),
             ('a3900000-0000-4000-8000-0000000000a4', 'U-DRV', interval '5 hours', 'scheduled'),
             ('a3900000-0000-4000-8000-0000000000a5', 'U-INV', interval '4 hours', 'scheduled'),
             ('a3900000-0000-4000-8000-0000000000a6', 'U-ACC', interval '6 hours', 'scheduled')) as v (id, code, lead, status)
join public.campuses as c on c.code = 'CST'
join tests.personas as p on p.code = v.code;
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
select t.id, 0, 'origin'::public.stop_kind, t.driver_id, t.home_pin, t.home_label, t.departure_at
from public.trips as t where t.id::text like 'a3900000-%'
union all
select t.id, 2, 'destination', null, c.location, c.short_name, t.planned_arrival_at
from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id::text like 'a3900000-%';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s,
  window_start_at, window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, rules_snapshot)
select v.id::uuid, t.id, p.user_id, t.driver_id, v.status::public.booking_status, 'Zouk Mosbeh roundabout', 660,
  t.departure_at, t.window_end_at, now() - interval '1 day', t.edit_seq, 660, private.rules_snapshot()
from (values ('a3900000-0000-4000-8000-0000000000b1', 'a3900000-0000-4000-8000-0000000000a1', 'U-ACC', 'confirmed'),
             ('a3900000-0000-4000-8000-0000000000b2', 'a3900000-0000-4000-8000-0000000000a2', 'U-ACC', 'boarded'),
             ('a3900000-0000-4000-8000-0000000000b3', 'a3900000-0000-4000-8000-0000000000a3', 'U-ACC', 'confirmed'),
             ('a3900000-0000-4000-8000-0000000000b4', 'a3900000-0000-4000-8000-0000000000a4', 'U-PAST', 'confirmed'),
             ('a3900000-0000-4000-8000-0000000000b5', 'a3900000-0000-4000-8000-0000000000a5', 'U-ACC', 'confirmed'),
             ('a3900000-0000-4000-8000-0000000000b6', 'a3900000-0000-4000-8000-0000000000a6', 'U-DRV', 'confirmed'))
  as v (id, trip, code, status)
join public.trips as t on t.id = v.trip::uuid
join tests.personas as p on p.code = v.code;
insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at,
  leg_distance_m, leg_duration_s)
select b.trip_id, 1, 'pickup', b.passenger_id, b.id, 'SRID=4326;POINT(35.6106 33.9532)', b.pickup_label,
  t.departure_at + interval '11 minutes', t.departure_at + interval '11 minutes', 7200, 660
from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id::text like 'a3900000-%';
update public.bookings as b set pickup_stop_id = s.id
from public.trip_stops as s where s.booking_id = b.id and b.id::text like 'a3900000-%';
update public.trips as t set seats_booked = 1, route_version = 2 where t.id::text like 'a3900000-%';
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label,
  status, expires_at)
select 'a3900000-0000-4000-8000-0000000000c4', 'request', t.id, p.user_id, t.driver_id, 'occurrence',
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'pending', t.departure_at - interval '15 minutes'
from public.trips as t join tests.personas as p on p.code = 'U-ACC'
where t.id = 'a3900000-0000-4000-8000-0000000000a4';


insert into public.push_tokens (user_id, token, platform, app_version)
select pg_temp.uid(c), 'ExponentPushToken[zzz' || replace(c, '-', '') || ']', 'android', '1.0.0' from unnest(array['U-ACC']) as c;

-- U-DRV's future trips seat U-ACC more than once: each operation ends several of their seats.
create function pg_temp.tell(p_types text[]) returns jsonb language sql as $$
  select jsonb_build_object('inbox', (select count(*) from public.notifications n where n.user_id = pg_temp.uid('U-ACC') and n.type = any (p_types)),
   'push', (select count(*) from private.notification_outbox o where o.recipient_id = pg_temp.uid('U-ACC') and o.event_type = any (p_types)))
$$;
create function pg_temp.run(p_sql text, p_types text[], p_actor text default null) returns jsonb language plpgsql as $$
declare v jsonb; begin
  begin
    if p_actor is not null then perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_actor), 'role','authenticated')::text, true); end if;
    execute p_sql;
    perform set_config('request.jwt.claims', '', true);
    v := pg_temp.tell(p_types);
    raise exception using errcode = 'P0099', detail = v::text;
  exception when sqlstate 'P0099' then get stacked diagnostics p_sql = pg_exception_detail; end;
  perform set_config('request.jwt.claims', '', true);
  return p_sql::jsonb;
end $$;
create function pg_temp.ban_seat_rows() returns int language sql as $$
  select (pg_temp.run(format('select private.suspend_effects(%L, ''infinity'', now())', pg_temp.uid('U-DRV')),
    array['series_booking.ended']) ->> 'inbox')::int
$$;
create temp table r as select
  pg_temp.run(format('select private.suspend_effects(%L, now() + interval ''7 days'', now())', pg_temp.uid('U-DRV')),
    array['booking.cancelled_by_system', 'request.cancelled']) as sus,
  pg_temp.run(format('select private.suspend_effects(%L, ''infinity'', now())', pg_temp.uid('U-DRV')),
    array['booking.cancelled_by_system', 'request.cancelled', 'series_booking.ended']) as ban,
  pg_temp.run(format('select private.deletion_effects(%L, now())', pg_temp.uid('U-DRV')),
    array['trip.cancelled', 'booking.cancelled_by_passenger', 'series_booking.ended'], 'U-DRV') as del;
select cmp_ok((sus ->> 'inbox')::int, '>=', 2, 'a suspension writes one inbox row per seat') from r;
select is((sus ->> 'push')::int, 1, 'and one push for the passenger') from r;
select cmp_ok((ban ->> 'inbox')::int, '>=', 2, 'a ban writes one inbox row per seat') from r;
select is((ban ->> 'push')::int, 1, 'and one push for the passenger') from r;
-- The ban ends the driver's series, so the passenger's weekly seat ends in the same operation.
select is(pg_temp.ban_seat_rows(), 1, 'and an inbox row for the weekly seat that ended');
select cmp_ok((del ->> 'inbox')::int, '>=', 2, 'a deletion request writes one inbox row per seat') from r;
select is((del ->> 'push')::int, 1, 'and one push for the passenger') from r;
-- The deletion job completes several members in one transaction: each member's deletion is an operation of its own.
select is((pg_temp.run(format('select private.deletion_effects(%L, now()), private.deletion_effects(%L, now())',
    pg_temp.uid('U-DRV'), pg_temp.uid('U-INV')), array['trip.cancelled', 'booking.cancelled_by_passenger'])
    ->> 'push')::int, 2, 'two members leaving in one transaction give two pushes');
-- A passenger with a weekly seat and booked trips: the driver hears once.
insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-DRV'), 'ExponentPushToken[zzzbulkdriver]', 'android', '1.0.0');
create function pg_temp.driver_pushes() returns int language plpgsql as $$
declare v int; begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('U-ACC'), 'role','authenticated')::text, true);
    perform private.deletion_effects(pg_temp.uid('U-ACC'), now());
    select count(*) into v from private.notification_outbox as o where o.recipient_id = pg_temp.uid('U-DRV')
      and o.event_type in ('trip.cancelled', 'booking.cancelled_by_passenger', 'series_booking.ended');
    -- A trip of the leaver's, a booked seat and a weekly seat must all be told, or one push proves nothing.
    if (select count(distinct n.type) from public.notifications as n where n.user_id = pg_temp.uid('U-DRV')
        and n.type in ('trip.cancelled', 'booking.cancelled_by_passenger', 'series_booking.ended')) <> 3 then
      v := -1;
    end if;
    raise exception using errcode = 'P0099', detail = v::text;
  exception when sqlstate 'P0099' then get stacked diagnostics v = pg_exception_detail; end;
  perform set_config('request.jwt.claims', '', true);
  return v;
end $$;
select is(pg_temp.driver_pushes(), 1, 'a passenger leaving gives the driver one push');
select * from finish();
rollback;
