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
select plan(52);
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
  p_valid interval default interval '10 minutes', p_mode text default 'invite', p_drop_first boolean default false) returns uuid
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
    (select jsonb_agg(x.s order by x.o) from (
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
           'eta_at', v_trip.departure_at + interval '9 minutes')) as x),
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
-- The invite: U-DRV invites U-PIN (R2) to T1 on its invite quote. A fixture place near R2 gives its area a locality.
insert into public.places (name, kind, location, locality, district, active)
values ('Fixture corner, Dbayeh', 'landmark', 'SRID=4326;POINT(35.5990 33.9240)', 'Dbayeh', 'Metn', true);
insert into k select 'qa', pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV', p_detour_s => 150);
insert into k values ('key', gen_random_uuid());
create temp table res (v jsonb) on commit drop;
insert into res select pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qa'), false,
  e'  Room for one,\u0007 see you  ', pg_temp.k('key'), true);
insert into k select 'ia', (v ->> 'request_id')::uuid from res;
select is((select array_agg(x order by x) from res, jsonb_object_keys(res.v) as x),
  array['expires_at', 'price_seen_minor', 'request_id'], 'create_invite returns {request_id, expires_at, price_seen_minor}');
select ok((select r.kind = 'invite' and r.status = 'pending' and r.trip_id = pg_temp.k('t1')
    and r.passenger_id = pg_temp.uid('U-PIN') and r.driver_id = pg_temp.uid('U-DRV') and r.scope = 'occurrence'
    and r.passenger_request_id = pg_temp.k('r2') and r.invite_quote_id = pg_temp.k('qa')
  from public.ride_requests as r where r.id = pg_temp.k('ia')), 'the row: a pending invite from R2, on its quote');
select is((select note from public.ride_requests where id = pg_temp.k('ia')), 'Room for one, see you',
  'the note is cleaned (08 §15.2)');
select ok((select r.pickup_point is null from public.ride_requests as r where r.id = pg_temp.k('ia')),
  'the invite holds no point before it is accepted (S0-96)');
select is((select r.pickup_label from public.ride_requests as r where r.id = pg_temp.k('ia')),
  private.point_area((select p.pin from public.passenger_requests as p where p.id = pg_temp.k('r2'))) ->> 'locality',
  'its label is the pin''s area locality, never the passenger''s own label');
select is((select r.pickup_label from public.ride_requests as r where r.id = pg_temp.k('ia')), 'Dbayeh',
  'and the area has one (the fixture place), so it is not the placeholder');
select isnt((select r.pickup_label from public.ride_requests as r where r.id = pg_temp.k('ia')),
  (select p.pin_label from public.passenger_requests as p where p.id = pg_temp.k('r2')),
  'and not the label the passenger typed');
select is((select (r.expires_at, r.detour_s, r.detour_m, r.breaks_promise, r.latest_quote_id)::text
           from public.ride_requests as r where r.id = pg_temp.k('ia')),
  (select (least(t.departure_at - interval '15 minutes', now() + interval '12 hours', p.expires_at), 150, 600, false,
     pg_temp.k('qa'))::text
   from public.trips as t, public.passenger_requests as p where t.id = pg_temp.k('t1') and p.id = pg_temp.k('r2')),
  'expires at least(departure − 15 min, now + 12 h, the pin''s expiry) (DL-11); the quote''s numbers are kept');
select is((select (v ->> 'expires_at')::timestamptz from res),
  (select expires_at from public.ride_requests where id = pg_temp.k('ia')), 'the answer names that expiry');
select ok((select count(*) = 1 from public.notifications as n where n.user_id = pg_temp.uid('U-PIN')
    and n.type = 'invite.created' and n.dedupe_key = 'invite.created:' || pg_temp.k('ia')::text
    and n.ctx = jsonb_build_object('request_id', pg_temp.k('ia'), 'trip_id', pg_temp.k('t1'),
      'campus_id', (select campus_id from public.trips where id = pg_temp.k('t1')), 'direction', 'to_campus',
      'departure_at', (select to_char(t.departure_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') from public.trips as t
      where t.id = pg_temp.k('t1')))),
  'invite.created to the passenger, with the trip, campus and direction (03 §3.20)');
select is((select count(*)::int from public.notifications as n where n.user_id = pg_temp.uid('U-DRV')
    and n.type like 'invite.%'), 0, 'nothing to the driver');
-- Idempotency: the same key and arguments replay the answer; other arguments are refused.
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qa'), false,
  e'  Room for one,\u0007 see you  ', pg_temp.k('key')) -> 'ok', (select v from res), 'a replay returns the same answer');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qa'), true,
  null, pg_temp.k('key')) ->> 'message', 'idempotency_key_reused', 'the same key with other arguments is refused');

-- ---------------------------------------------------------------------------------------------------------------
-- What the driver now reads (02 §6.4.1, S0-96): the pin row, without its point and label, and no coordinate anywhere.
select is(pg_temp.call('U-DRV', format($q$select jsonb_agg(to_jsonb(x)) from (select id, status, needed_at, note
    from public.passenger_requests where id = %L) as x$q$, pg_temp.k('r2'))) #>> '{ok,0,id}', pg_temp.k('r2')::text,
  'the inviting driver reads the pin it invited from');
select is(pg_temp.call('U-DRV', format('select to_jsonb(p.pin) from public.passenger_requests as p where p.id = %L',
  pg_temp.k('r2'))) ->> 'state', '42501', 'but not its point');
select is(pg_temp.call('U-DRV', format('select to_jsonb(p.pin_label) from public.passenger_requests as p where p.id = %L',
  pg_temp.k('r2'))) ->> 'state', '42501', 'nor its label');
select ok(position('35.5951' in pg_temp.call('U-DRV', format($q$select jsonb_agg(to_jsonb(x)) from (select id, kind,
    trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, note, status, closed_reason, expires_at,
    decided_at, created_at, updated_at, booking_id, passenger_request_id from public.ride_requests where id = %L) as x$q$,
    pg_temp.k('ia')))::text) = 0
  and position('Jal el Dib' in pg_temp.call('U-DRV', format($q$select jsonb_agg(to_jsonb(r)) from (select pickup_label,
    note from public.ride_requests where id = %L) as r$q$, pg_temp.k('ia')))::text) = 0
  and position('35.5951' in (select v::text from res)) = 0,
  'neither the invite row the driver reads nor the answer holds the pin''s coordinate or label (B32 card, S0-96)');
select is(pg_temp.call('U-PIN', format('select to_jsonb(p.passenger_request_id) from public.ride_requests as p where p.id = %L',
  pg_temp.k('ia'))) -> 'ok', to_jsonb(pg_temp.k('r2')::text), 'the passenger reads which pin it was invited from');
select is(pg_temp.call('U-UNR', format('select count(*)::int from public.passenger_requests where id = %L',
  pg_temp.k('r2'))) -> 'ok', '0'::jsonb, 'a member who did not invite reads no pin');
-- A block either way hides the pin from the inviting driver again (V-5); a closed invite ends its view.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-PIN'), pg_temp.uid('U-DRV'));
select is(pg_temp.call('U-DRV', format('select count(*)::int from public.passenger_requests where id = %L',
  pg_temp.k('r2'))) -> 'ok', '0'::jsonb, 'a block by the passenger hides the pin from the inviting driver');
delete from public.blocks where blocker_id = pg_temp.uid('U-PIN');
update public.ride_requests set status = 'declined', decided_at = now() where id = pg_temp.k('ia');
select is(pg_temp.call('U-DRV', format('select count(*)::int from public.passenger_requests where id = %L',
  pg_temp.k('r2'))) -> 'ok', '0'::jsonb, 'a declined invite no longer shows the pin');
-- The decline's 7-day cool-down is 58-invites-limits': age it out so the checks below meet the pin as before.
update public.ride_requests set decided_at = now() - interval '30 days' where id = pg_temp.k('ia');
-- ---------------------------------------------------------------------------------------------------------------
-- Who may invite (03 §4.5 Auth): the trip's driver, an active member with a valid driver attestation.
insert into k select 'qb', pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV');
select is(pg_temp.invite('U-SUS', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ->> 'message', 'account_inactive',
  'a suspended member: account_inactive');
select is(pg_temp.invite('U-REQ', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ->> 'message',
  'driver_attestation_required', 'a member without the driver attestation: driver_attestation_required');
select is(pg_temp.invite('U-DRV', gen_random_uuid(), pg_temp.k('r2'), pg_temp.k('qb')) ->> 'detail',
  '{"field": "trip_id"}', 'an unknown trip: not_found (trip_id)');
insert into public.attestations (user_id, kind, text_version, valid_until)
values (pg_temp.uid('U-ACC'), 'driver_licence_insurance', 'driver_licence_insurance@v1', now() + interval '1 year');
select is(pg_temp.invite('U-ACC', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ->> 'detail',
  '{"field": "trip_id"}', 'another driver''s trip: not_found (trip_id), as an unknown one');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb'), false, repeat('x', 201)) -> 'detail',
  '{"field": "note", "rule": "max_length"}', 'a note over 200 characters: invalid_input');

-- The pin must be visible to an invite: unknown, the driver's own, across a block either way, an inactive or
-- uninvitable passenger, or a closed pin are all not_found (08 §9.2: no arbitrary member id).
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), gen_random_uuid(), pg_temp.k('qb')) ->> 'detail',
  '{"field": "passenger_request_id"}', 'an unknown pin: not_found (passenger_request_id)');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r3'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r3'), 'U-DRV')) ->> 'detail',
  '{"field": "passenger_request_id"}', 'R3, across U-DRV''s block of U-BLK: not_found');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-PIN'), pg_temp.uid('U-DRV'));
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ->> 'message', 'not_found',
  'a block by the passenger: not_found (V-5)');
delete from public.blocks where blocker_id = pg_temp.uid('U-PIN');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '3 days'
where user_id = pg_temp.uid('U-PIN');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ->> 'message', 'not_found',
  'a suspended passenger: not_found (V-6)');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-PIN');
update public.profile_private set accept_invites = false where user_id = pg_temp.uid('U-PIN');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ->> 'message', 'not_found',
  '"Drivers may invite me" off: not_found (08 §9.1)');
update public.profile_private set accept_invites = true where user_id = pg_temp.uid('U-PIN');
update public.passenger_requests set status = 'cancelled' where id = pg_temp.k('r2');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ->> 'message', 'not_found',
  'a cancelled pin: not_found');
update public.passenger_requests set status = 'open' where id = pg_temp.k('r2');
insert into public.passenger_requests (id, passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, expires_at)
select 'a3200000-0000-4000-8000-0000000000d1', pg_temp.uid('U-DRV'), p.campus_id, p.direction, p.pin, 'Jal el Dib roundabout',
  p.time_kind, p.local_date, p.local_time, p.needed_at, p.expires_at
from public.passenger_requests as p where p.id = pg_temp.k('r2');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d1',
    pg_temp.quote(pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d1', 'U-DRV')) ->> 'message', 'not_found',
  'the driver''s own pin: not_found');
delete from public.passenger_requests where id = 'a3200000-0000-4000-8000-0000000000d1';

-- The pin must match the trip (08 §9.2: direction, time, detour; T-CAMP-5): invalid_input, no_match.
select is(pg_temp.invite('U-DRV', pg_temp.k('t2'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t2'), pg_temp.k('r2'), 'U-DRV'), p_keep => true) -> 'detail',
  '{"field": "passenger_request_id", "rule": "no_match"}', 'a CST pin invited to the CSM trip T2: no_match (T-CAMP-5)');
select is((select count(*)::int from public.ride_requests where trip_id = pg_temp.k('t2') and kind = 'invite'), 0,
  'and no invite is made (the refused call kept its effects)');
update public.passenger_requests set direction = 'from_campus', time_kind = 'depart_at' where id = pg_temp.k('r2');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) #>> '{detail,rule}', 'no_match',
  'another direction: no_match');
update public.passenger_requests set direction = 'to_campus', time_kind = 'arrive_by' where id = pg_temp.k('r2');
update public.passenger_requests set local_date = local_date + 1, needed_at = needed_at + interval '1 day',
  expires_at = expires_at + interval '1 day' where id = pg_temp.k('r2');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) #>> '{detail,rule}', 'no_match',
  'another day: no_match');
update public.passenger_requests set local_date = local_date - 1, needed_at = needed_at - interval '1 day',
  expires_at = expires_at - interval '1 day' where id = pg_temp.k('r2');
-- T1 promises 07:55: 08:25 is in (inclusive), 08:26 out.
update public.passenger_requests set local_time = '08:25', needed_at = needed_at + interval '25 minutes',
  expires_at = expires_at + interval '25 minutes' where id = pg_temp.k('r2');
select ok(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ? 'ok',
  'a pin needed exactly 30 min after the promise matches');
update public.passenger_requests set local_time = '08:26', needed_at = needed_at + interval '1 minute',
  expires_at = expires_at + interval '1 minute' where id = pg_temp.k('r2');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) #>> '{detail,rule}', 'no_match',
  'one needed 31 min after it does not');
update public.passenger_requests set local_time = '08:00', needed_at = needed_at - interval '26 minutes',
  expires_at = expires_at - interval '26 minutes' where id = pg_temp.k('r2');
-- The corridor: 3 km from T1's line (Broummana, inland), with a quote at that point.
update public.passenger_requests set pin = 'SRID=4326;POINT(35.6400 33.8850)' where id = pg_temp.k('r2');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV')) #>> '{detail,rule}', 'no_match',
  'a pin outside the 3 km corridor: no_match');
update public.passenger_requests set pin = 'SRID=4326;POINT(35.5951 33.9235)' where id = pg_temp.k('r2');
-- The detour: over match.max_detour_s (1,200 s) on the quote.
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV', p_detour_s => 1201)) #>> '{detail,rule}', 'no_match',
  'a detour over match.max_detour_s: no_match');
select ok(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'), 'U-DRV', p_detour_s => 1200)) ? 'ok',
  'and one of exactly 1,200 s is in');

-- DL-11: the invite would expire at once: the pin's own expiry has passed (before the tick).
update public.passenger_requests set expires_at = now() - interval '1 second' where id = pg_temp.k('r2');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ->> 'message', 'too_late',
  'a pin past its own expiry: too_late');
select is((pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) #>> '{detail,closed_at}')::timestamptz,
  now() - interval '1 second', 'closed_at is the pin''s expiry');
update public.passenger_requests set expires_at = needed_at - interval '15 minutes' where id = pg_temp.k('r2');

-- A free seat.
update public.trips set seats_total = 1 where id = pg_temp.k('t1');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ->> 'message', 'trip_full',
  'a full trip: trip_full');
update public.trips set seats_total = 3 where id = pg_temp.k('t1');

-- One pending or accepted link per passenger and trip.
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r1'),
    pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r1'), 'U-DRV')) ->> 'message', 'duplicate_request',
  'R1 again while IV1 is pending: duplicate_request');
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, status, expires_at)
select 'request', t.id, pg_temp.uid('U-PIN'), t.driver_id, 'occurrence', 'SRID=4326;POINT(35.5951 33.9235)',
  'Jal el Dib roundabout', 'pending', least(t.departure_at - interval '15 minutes', now() + interval '12 hours')
from public.trips as t where t.id = pg_temp.k('t1');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qb')) ->> 'message', 'duplicate_request',
  'the passenger''s own pending request on the trip: duplicate_request');
delete from public.ride_requests where passenger_id = pg_temp.uid('U-PIN') and trip_id = pg_temp.k('t1')
  and kind = 'request';

-- ---------------------------------------------------------------------------------------------------------------
-- The table: an invite's quote never reaches a member (02 §6.4.3); the CHECK, the cancel and the expiry are 58-invite-links'.
select is(pg_temp.call('U-DRV', format('select to_jsonb(r.invite_quote_id) from public.ride_requests as r where r.id = %L',
  pg_temp.k('ia'))) ->> 'state', '42501', 'invite_quote_id is not granted');
select ok(exists (select 1 from public.ride_requests as r join private.route_quotes as q on q.id = r.invite_quote_id
    where r.id = pg_temp.k('ia') and q.mode = 'invite' and q.trip_id = r.trip_id
      and q.subject_passenger_request_id = r.passenger_request_id and q.requested_by = r.driver_id),
  'an invite names a quote the driver asked for, of its own trip and pin');

-- ---------------------------------------------------------------------------------------------------------------
-- The trip leaves scheduled (kept last: a trip never goes back): invalid_state.
update public.trips set status = 'boarding' where id = pg_temp.k('t1');
select is(pg_temp.invite('U-DRV', pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.quote(pg_temp.k('t1'), pg_temp.k('r2'),
    'U-DRV')) -> 'detail', '{"status": "boarding"}', 'a boarding trip: invalid_state');

-- The function's privileges (T-FN-2).
select ok(has_function_privilege('authenticated', 'public.create_invite(uuid, uuid, text, uuid, boolean, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.create_invite(uuid, uuid, text, uuid, boolean, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.create_invite(uuid, uuid, text, uuid, boolean, uuid)', 'execute'),
  'create_invite: authenticated only');

select * from finish();
rollback;
