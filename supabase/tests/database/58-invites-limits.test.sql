-- B32 part 3a (design 03 §4.5 create_invite, §3.4 RQ-1, §3.7; 02 §6.4.1, §6.4.2, §6.4.3, §12.1 IV1,
-- §12.2; 08 V-3 as amended by S0-96, V-5, V-6, §9.1, §9.2, AC-04, PT-BIZ-05, PT-BIZ-06; T-CAMP-5): the driver of a
-- scheduled trip invites the owner of a matching open pin, on an invite quote it asked for. The invite holds no
-- exact point until it is accepted; the inviting driver reads the pin row without its point and label; a decline
-- keeps the pair apart for 7 days; the caps. The links (the CHECK, the pin's removal, the expiry) are
-- 58-invite-links'. Fictitious people and public corners only; everything rolls back.
-- covers: public.create_invite
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(40);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs a statement as a persona: {"ok": result}, or {state, message, detail}. Always rolled back.
create function pg_temp.call(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v)::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- Runs a statement as a persona and keeps its effects: the result, or {state, message, detail}.
create function pg_temp.run(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create temp table k (name text primary key, v uuid) on commit drop;
grant all on k to public;
insert into k values ('t1', 'a2800000-0000-4000-8000-000000000001'), ('t2', 'a2800000-0000-4000-8000-000000000002'),
  ('r1', 'a3200000-0000-4000-8000-000000000001'), ('r2', 'a3200000-0000-4000-8000-000000000002'),
  ('r3', 'a3200000-0000-4000-8000-000000000003'), ('iv1', 'a3100000-0000-4000-8000-000000000002'),
  ('q1', 'a1500000-0000-4000-8000-000000000002');
create function pg_temp.k(p text) returns uuid language sql stable as $$ select v from k where name = p $$;

-- An invite quote, as trip-quote's invite mode will store it (part 4): the trip's live stops with their ids, the
-- pin's new stop (no stop_id) before the campus, at p_point (the pin's own point by default). Written as the owner.
create function pg_temp.quote(p_trip uuid, p_pin uuid, p_asker text, p_point text default null,
  p_breaks boolean default false, p_detour_s integer default 120, p_version integer default null,
  p_valid interval default interval '10 minutes', p_mode text default 'invite', p_drop_first boolean default false, p_stops jsonb default null) returns uuid
language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
  v_trip public.trips;
  v_pt extensions.geography;
begin
  select * into v_trip from public.trips as t where t.id = p_trip;
  v_pt := coalesce(p_point::extensions.geography, (select p.pin from public.passenger_requests as p where p.id = p_pin));
  insert into private.route_quotes (id, trip_id, route_version, mode, subject_passenger_request_id, requested_by,
    inputs_hash, stops, route_line, distance_m, duration_s, detour_m, detour_s, campus_eta_at, breaks_promise, late_by_s,
    provider, base_distance_m, base_duration_s, expires_at, created_at)
  select v_id, p_trip, coalesce(p_version, v_trip.route_version), p_mode, p_pin, pg_temp.uid(p_asker), repeat('2', 64),
    coalesce(p_stops, (select jsonb_agg(x.s order by x.o) from (
       select (row_number() over (order by s.seq))::int * 2 as o,
         jsonb_build_object('seq', s.seq, 'kind', s.kind, 'stop_id', s.id,
           'point', jsonb_build_array(st_x(s.point::geometry), st_y(s.point::geometry)), 'label', s.label,
           'eta_at', s.planned_eta_at) as s
       from public.trip_stops as s where s.trip_id = p_trip and s.status <> 'removed'
         and not (p_drop_first and s.seq = (select min(m.seq) from public.trip_stops as m where m.trip_id = p_trip and m.status <> 'removed'))
       union all
       select (select count(*) from public.trip_stops as s where s.trip_id = p_trip and s.status <> 'removed')::int * 2 - 1,
         jsonb_build_object('kind', case when v_trip.direction = 'to_campus' then 'pickup' else 'dropoff' end,
           'point', jsonb_build_array(st_x(v_pt::geometry), st_y(v_pt::geometry)), 'label', 'new stop',
           'eta_at', v_trip.departure_at + interval '9 minutes')) as x)),
    v_trip.route_line, 20900, 1320 + p_detour_s, 600, p_detour_s,
    v_trip.latest_arrival_at + case when p_breaks then interval '4 minutes' else interval '-3 minutes' end,
    p_breaks, case when p_breaks then 240 end, 'osrm', 20300, 1320, now() + p_valid, now() - interval '1 hour';
  return v_id;
end;
$$;

-- create_invite as p_code, rolled back (call) or kept (run).
create function pg_temp.invite(p_code text, p_trip uuid, p_pin uuid, p_quote uuid, p_ack boolean default false,
  p_note text default null, p_key uuid default null, p_keep boolean default false) returns jsonb
language sql as $$
  select case when p_keep then pg_temp.run(p_code, q) else pg_temp.call(p_code, q) end
  from (select format('select public.create_invite(%L, %L, %L, %L, %L, %L)', p_trip, p_pin, p_note, p_quote, p_ack,
    p_key) as q) as x
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 02 §12.1: IV1, U-DRV's pending invite to U-INV on T1, from R1. Built here, not in the shared fixtures (part B2
-- moves it there): until it is accepted it holds no point, and its label is R1's area locality, never the
-- passenger's own label (S0-96); it expires at least(departure − 15 min, now + 12 h, R1's expiry) (03 DL-11).
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_point,
  pickup_label, status, expires_at)
select 'a3100000-0000-4000-8000-000000000002', 'invite', t.id, p.passenger_id, t.driver_id, 'occurrence', p.id, null,
  coalesce(private.point_area(p.pin) ->> 'locality', '—'), 'pending',
  least(t.departure_at - interval '15 minutes', now() + interval '12 hours', p.expires_at)
from public.trips as t join public.passenger_requests as p on p.id = 'a3200000-0000-4000-8000-000000000001'
where t.id = 'a2800000-0000-4000-8000-000000000001';
select ok(exists (select 1 from public.ride_requests as r where r.id = pg_temp.k('iv1') and r.kind = 'invite'
    and r.status = 'pending' and r.passenger_request_id = pg_temp.k('r1') and r.driver_id = pg_temp.uid('U-DRV')
    and r.passenger_id = pg_temp.uid('U-INV') and r.pickup_point is null),
  'IV1 is U-DRV''s pending invite to U-INV on T1, from R1, with no point');

-- ---------------------------------------------------------------------------------------------------------------
-- The invite: U-DRV invites U-PIN (R2) to T1 on its invite quote.
insert into k select 'qa', pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV', p_detour_s => 150);
insert into k values ('key', gen_random_uuid());
create temp table res (v jsonb) on commit drop;
insert into res select pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qa'), false,
  e'  Room for one,\u0007 see you  ', pg_temp.k('key'), true);
insert into k select 'ia', (v ->> 'request_id')::uuid from res;
-- (The answer, the row, the note, the notification and the idempotency are 58-invites'.)
update public.ride_requests set status = 'declined', decided_at = now() where id = pg_temp.k('ia');
insert into k select 'qb', pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV');
-- The cool-down (08 §9.2, AC-04, PT-BIZ-05): after a decline, no new invite between the two for 7 days.
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV')) #>> '{detail,limit}',
  'request.decline_cooldown_days', 'a new invite right after a decline: rate_limited (the cool-down)');
select ok((pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV')) #>> '{detail,retry_after_s}')::int
    between 7 * 86400 - 60 and 7 * 86400,
  'retry_after_s counts to the end of the 7 days');
update public.ride_requests set decided_at = now() - interval '6 days 23 hours' where id = pg_temp.k('ia');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV')) ->> 'message', 'rate_limited', 'still within 7 days');
update public.ride_requests set decided_at = now() - interval '7 days 1 minute' where id = pg_temp.k('ia');
select ok(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV')) ? 'ok', 'and allowed once the 7 days are over');
-- Either member's decline counts, whichever kind: the driver declining the passenger's request on T2.
-- The invite just sent is withdrawn, and the old decline is out of reach (a closed row cannot reopen: 02 §9).
update public.ride_requests set status = 'withdrawn' where kind = 'invite' and status = 'pending' and passenger_id = pg_temp.uid('U-PIN');
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, status,
  expires_at, decided_at)
select 'request', t.id, pg_temp.uid('U-PIN'), t.driver_id, 'occurrence', 'SRID=4326;POINT(35.5951 33.9235)',
  'Jal el Dib roundabout', 'declined', t.departure_at - interval '15 minutes', now() - interval '1 day'
from public.trips as t where t.id = pg_temp.k('t2');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV')) #>> '{detail,limit}', 'request.decline_cooldown_days',
  'the driver''s decline of the passenger''s request on another trip counts too');
update public.ride_requests set decided_at = now() - interval '30 days' where passenger_id = pg_temp.uid('U-PIN') and trip_id = pg_temp.k('t2');
select ok(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV')) ? 'ok', 'a decline older than 7 days does not');
-- The cool-down is symmetric: the passenger's decline of the driver's own request (the roles swapped) counts too.
update public.ride_requests set driver_id = passenger_id, passenger_id = driver_id, decided_at = now() - interval '1 day'
where passenger_id = pg_temp.uid('U-PIN') and trip_id = pg_temp.k('t2');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV')) #>> '{detail,limit}', 'request.decline_cooldown_days',
  'a decline in the other direction counts as well');
update public.ride_requests set decided_at = now() - interval '30 days' where driver_id = pg_temp.uid('U-PIN') and trip_id = pg_temp.k('t2');
-- create_ride_request keeps the same cool-down (part 3b re-creates it): not tested here.

delete from public.ride_requests where passenger_id = pg_temp.uid('U-PIN') and trip_id = pg_temp.k('t1')
  and kind = 'request';

-- The caps (08 §9.2): invite.max_pending_per_trip pending invites on the trip (IV1 is one), then
-- invite.max_created_per_day a day.
update public.app_settings set value = '1' where key = 'invite.max_pending_per_trip';
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) -> 'detail',
  '{"limit": "invite.max_pending_per_trip", "max": 1}', 'the trip''s pending invites at the cap: rate_limited');
update public.app_settings set value = '8' where key = 'invite.max_pending_per_trip';
delete from private.rate_limit_counters where subject = pg_temp.uid('U-DRV')::text; -- the earlier calls of this file counted
update public.app_settings set value = '1' where key = 'invite.max_created_per_day';
select ok(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb'), p_keep => true) ? 'request_id',
  'the day''s first invite goes');
update public.ride_requests set status = 'withdrawn' where passenger_id = pg_temp.uid('U-PIN') and kind = 'invite'
  and status = 'pending';
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'),
    'U-DRV')) -> 'detail' ->> 'limit', '1', 'the second, past invite.max_created_per_day (1): rate_limited');
update public.app_settings set value = '20' where key = 'invite.max_created_per_day';
delete from private.rate_limit_counters where subject = pg_temp.uid('U-DRV')::text;

-- The passenger's own cap (invite.max_pending_per_passenger, 08 AC-05): its pending invites, an expired one not counting.
update public.app_settings set value = '1' where key = 'invite.max_pending_per_passenger';
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_point,
  pickup_label, status, expires_at)
select 'a3100000-0000-4000-8000-0000000000e1', 'invite', t.id, pg_temp.uid('U-PIN'), t.driver_id, 'occurrence', pg_temp.k('r2'),
  null, '—', 'pending', now() + interval '1 hour'
from public.trips as t where t.id = pg_temp.k('t2');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) -> 'detail',
  '{"limit": "invite.max_pending_per_passenger", "max": 1}',
  'a passenger holding invites at the cap (1): rate_limited, naming the setting');
update public.app_settings set value = '2' where key = 'invite.max_pending_per_passenger';
select ok(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ? 'ok',
  'one under the cap (2 held, 1 allowed more): the invite goes');
update public.app_settings set value = '1' where key = 'invite.max_pending_per_passenger';
update public.ride_requests set expires_at = now() - interval '1 second' where id = 'a3100000-0000-4000-8000-0000000000e1';
select ok(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ? 'ok',
  'a pending invite past its expiry (not yet swept) does not count against the cap');
delete from public.ride_requests where id = 'a3100000-0000-4000-8000-0000000000e1';
update public.app_settings set value = '5' where key = 'invite.max_pending_per_passenger';

-- 03 §4.5 step 8, DL-18: an invitee who already holds a seat for the same need (U-ACC on T1) is not_found, with no
-- detail naming where else the member rides (08 §9.2, V-3).
insert into public.passenger_requests (id, passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, expires_at)
select 'a3200000-0000-4000-8000-0000000000d2', pg_temp.uid('U-ACC'), p.campus_id, p.direction, p.pin, 'Jal el Dib roundabout',
  p.time_kind, p.local_date, p.local_time, p.needed_at, p.expires_at
from public.passenger_requests as p where p.id = pg_temp.k('r2');
update public.profile_private set accept_invites = true where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d2',
    pg_temp.quote(pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d2', 'U-DRV')) -> 'detail',
  '{"field": "passenger_request_id"}', 'an invitee with a confirmed seat on the same day and direction: not_found, no detail');
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
select ok(pg_temp.invite('U-DRV', pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d2',
    pg_temp.quote(pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d2', 'U-DRV')) ? 'ok',
  'and once that seat is cancelled the invite goes');

-- Other trips (a copy of T1 by p_driver, shifted, the other way when p_back; its two stops) and a seat on one.
create temp table tt on commit drop as select * from public.trips where false;
create function pg_temp.mktrip(p_id uuid, p_driver text, p_shift interval, p_back boolean default false) returns void
language plpgsql as $$
declare
  v_cols text := (select string_agg(quote_ident(c.column_name), ', ') from information_schema.columns as c
    where c.table_schema = 'public' and c.table_name = 'trips' and c.is_generated = 'NEVER');
begin
  insert into tt select * from public.trips where id = pg_temp.k('t1');
  update tt set id = p_id, driver_id = pg_temp.uid(p_driver), seats_booked = 0, departure_at = departure_at + p_shift,
    window_end_at = window_end_at + p_shift, planned_arrival_at = planned_arrival_at + p_shift,
    latest_arrival_at = case when p_back then null else latest_arrival_at + p_shift end,
    direction = case when p_back then 'from_campus' else direction end::public.trip_direction,
    occurrence_date = ((departure_at + p_shift) at time zone 'Asia/Beirut')::date;
  execute format('insert into public.trips (%s) select %s from tt', v_cols, v_cols);
  delete from tt;
  insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
  select t.id, 0, 'origin'::public.stop_kind, t.driver_id, t.home_pin, t.home_label, t.departure_at from public.trips as t where t.id = p_id
  union all
  select t.id, 1, 'destination'::public.stop_kind, null, c.location, c.short_name, t.planned_arrival_at
  from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id = p_id;
end;
$$;
create function pg_temp.seat(p_trip uuid, p_code text, p_status text) returns void
language sql as $$
  insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
    confirmed_at, edit_seq_seen, boarded_at)
  select t.id, pg_temp.uid(p_code), t.driver_id, p_status::public.booking_status, 'Zouk Mosbeh roundabout',
    t.departure_at, t.window_end_at, now(), t.edit_seq, case when p_status = 'boarded' then now() end
  from public.trips as t where t.id = p_trip
$$;

-- No route line: nothing to match against (no_match).
create temp table keep on commit drop as select id, route_line from public.trips where id = pg_temp.k('t1');
update public.trips set route_line = null where id = pg_temp.k('t1');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) #>> '{detail,rule}', 'no_match',
  'a trip with no route line: no_match');
update public.trips set route_line = (select route_line from keep) where id = pg_temp.k('t1');

-- An accepted link counts as a seat in the making: duplicate_request (the pending one is above).
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, status,
  expires_at, booking_id, decided_at)
select 'request', t.id, pg_temp.uid('U-ACC'), t.driver_id, 'occurrence', 'SRID=4326;POINT(35.6106 33.9532)',
  'Zouk Mosbeh roundabout', 'accepted', t.departure_at, 'a3300000-0000-4000-8000-000000000001', now()
from public.trips as t where t.id = pg_temp.k('t1');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d2',
    pg_temp.quote(pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d2', 'U-DRV')) ->> 'message', 'duplicate_request',
  'an accepted request of the invitee on the trip: duplicate_request');
delete from public.ride_requests where passenger_id = pg_temp.uid('U-ACC') and kind = 'request' and status = 'accepted';

-- DL-11: the invite's window closes at the least of the departure cut-off, the request.ttl and the pin's expiry.
update public.app_settings set value = '100000' where key = 'request.expiry_before_departure';
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ->> 'message', 'too_late',
  'past the departure cut-off: too_late');
update public.app_settings set value = '15' where key = 'request.expiry_before_departure';
create temp table pinexp on commit drop as select id, expires_at from public.passenger_requests where id = pg_temp.k('r2');
update public.passenger_requests set expires_at = now() - interval '1 second' where id = pg_temp.k('r2');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ->> 'message', 'too_late',
  'the pin''s own expiry has passed: too_late');
update public.passenger_requests set expires_at = (select expires_at from pinexp) where id = pg_temp.k('r2');

-- The invitee's live seat on another trip (step 8): a boarded seat the same day and direction, or a return seat
-- whose window meets T1's; a return seat clear of the window is not one (a round trip is allowed).
select pg_temp.mktrip('a2800000-0000-4000-8000-0000000000e1', 'U-DRV', interval '5 hours');
select pg_temp.seat('a2800000-0000-4000-8000-0000000000e1', 'U-ACC', 'boarded');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d2',
    pg_temp.quote(pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d2', 'U-DRV')) -> 'detail',
  '{"field": "passenger_request_id"}', 'a boarded seat on another trip, same day and direction: not_found');
delete from public.bookings where trip_id = 'a2800000-0000-4000-8000-0000000000e1';
select pg_temp.mktrip('a2800000-0000-4000-8000-0000000000e2', 'U-REQ', interval '10 hours', true);
select pg_temp.seat('a2800000-0000-4000-8000-0000000000e2', 'U-ACC', 'confirmed');
select ok(pg_temp.invite('U-DRV', pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d2',
    pg_temp.quote(pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d2', 'U-DRV')) ? 'ok',
  'a return seat the same day, clear of the window: the invite goes');
delete from public.bookings where trip_id = 'a2800000-0000-4000-8000-0000000000e2';
select pg_temp.mktrip('a2800000-0000-4000-8000-0000000000e3', 'U-REQ', interval '10 minutes', true);
select pg_temp.seat('a2800000-0000-4000-8000-0000000000e3', 'U-ACC', 'confirmed');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d2',
    pg_temp.quote(pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d2', 'U-DRV')) -> 'detail',
  '{"field": "passenger_request_id"}', 'a return seat whose window meets T1''s: not_found');
delete from public.bookings where trip_id = 'a2800000-0000-4000-8000-0000000000e3';

-- From the campus, end to end: a return trip of U-DRV and U-PIN's depart-at pin; the new stop is a drop-off, and a late
-- stop needs no acknowledgement (S0-104 is to the campus only).
select pg_temp.mktrip('a2800000-0000-4000-8000-0000000000e4', 'U-DRV', interval '10 hours', true);
insert into public.passenger_requests (id, passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, expires_at)
select 'a3200000-0000-4000-8000-0000000000f1', pg_temp.uid('U-PIN'), t.campus_id, 'from_campus', p.pin, p.pin_label,
  'depart_at', t.occurrence_date, (t.departure_at at time zone 'Asia/Beirut')::time, t.departure_at,
  t.departure_at - interval '30 minutes'
from public.trips as t, public.passenger_requests as p where t.id = 'a2800000-0000-4000-8000-0000000000e4' and p.id = pg_temp.k('r2');
insert into k select 'qf', pg_temp.quote('a2800000-0000-4000-8000-0000000000e4', 'a3200000-0000-4000-8000-0000000000f1', 'U-DRV',
  p_breaks => true);
insert into res select pg_temp.invite('U-DRV', 'a2800000-0000-4000-8000-0000000000e4',
  'a3200000-0000-4000-8000-0000000000f1', pg_temp.k('qf'), false, null, null, true);
select is((select r.kind || ':' || r.status || ':' || r.breaks_promise::text from public.ride_requests as r
  where r.trip_id = 'a2800000-0000-4000-8000-0000000000e4' and r.passenger_id = pg_temp.uid('U-PIN')), 'invite:pending:true',
  'from the campus: the invite goes with a late stop and no acknowledgement');
select is((select s.x ->> 'kind' from private.route_quotes as q, jsonb_array_elements(q.stops) as s (x)
  where q.id = pg_temp.k('qf') and s.x ->> 'stop_id' is null), 'dropoff', 'and its new stop is a dropoff');
-- An acknowledgement on a stop that breaks nothing changes nothing.
select ok(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb'), true) ? 'ok',
  'ack_late_risk on a quote that keeps the promise: the invite goes');

-- A stored quote whose stop list is malformed fails closed (quote_mismatch): bare strings; the new stop's point missing.
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV', p_stops => '["x"]')) #>> '{detail,rule}', 'quote_mismatch',
  'a quote whose stops are not stop objects: quote_mismatch');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV',
    p_stops => (select jsonb_agg(jsonb_build_object('stop_id', t.id) order by t.seq) from public.trip_stops as t
      where t.trip_id = pg_temp.k('t1') and t.status <> 'removed') || '[{"kind": "pickup"}]'::jsonb)) #>> '{detail,rule}',
  'quote_mismatch', 'a new stop with no point: quote_mismatch');

-- The quote (03 §3.7 step 3): an invite quote the driver asked for, for this trip and pin, at the trip's route
-- version, its new stop at the pin, not expired.
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), null) -> 'detail',
  '{"field": "p_route_quote_id", "rule": "quote_unknown"}', 'no quote: quote_unknown');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('q1')) #>> '{detail,rule}', 'quote_unknown',
  'an insert quote (Q1, for RQ1): quote_unknown');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r1'), 'U-DRV')) #>> '{detail,rule}', 'quote_unknown',
  'a quote for another pin: quote_unknown');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-PIN')) #>> '{detail,rule}', 'quote_unknown',
  'a quote the passenger asked for: quote_unknown');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t2'), pg_temp.k('r2'), 'U-DRV')) #>> '{detail,rule}', 'quote_unknown',
  'a quote for another trip: quote_unknown');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV', p_mode => 'insert')) #>> '{detail,rule}', 'quote_unknown',
  'an insert-mode quote naming the pin: quote_unknown');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV', p_version => 1)) ->> 'message', 'route_changed',
  'a quote at an older route version: route_changed');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV', 'SRID=4326;POINT(35.5960 33.9235)')) #>> '{detail,rule}',
  'quote_mismatch', 'a new stop 80 m off the pin: quote_mismatch');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV', p_valid => interval '-1 second')) ->> 'message',
  'quote_expired', 'an expired quote: quote_expired');
-- A stop list that misses a live stop.
insert into k select 'qc', pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV', p_drop_first => true);
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qc')) #>> '{detail,rule}',
  'quote_mismatch', 'a quote that drops a live stop: quote_mismatch');
-- A to-campus stop that breaks the promise needs the driver's acknowledgement (S0-104's "Invite anyway?").
insert into k select 'ql', pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV', p_breaks => true);
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('ql')) -> 'detail',
  (select jsonb_build_object('campus_eta_at', q.campus_eta_at, 'latest_arrival_at', t.latest_arrival_at, 'late_by_s', 240)
   from private.route_quotes as q, public.trips as t where q.id = pg_temp.k('ql') and t.id = pg_temp.k('t1')),
  'a late stop without ack: late_risk_not_acknowledged, with the numbers');
select ok((pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('ql'), true) #>> '{ok,request_id}') is not null,
  'with ack_late_risk the invite goes');
