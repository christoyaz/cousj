-- B29 series management part a (design 03 §3.2 SE-2 to SE-4, §4.2 "Series management", DL-17, §1.4): the driver
-- pauses, resumes and ends a weekly series. Who may call each RPC is the generated matrix
-- (supabase/tests/rpc/<name>.test.sql); this file proves the rules. Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(40);
set local search_path = "$user", public, extensions;
-- The trips sit days ahead and are dated in Beirut: count the days there too, across a clock change.
set local timezone = 'Asia/Beirut';

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Beirut')::date $$;

-- Runs p_setup as the owner, p_sql as a persona, then p_probe as the owner; returns {"ok", "probe"} or
-- {state, message, detail}. Always rolled back.
create function pg_temp.call(p_code text, p_sql text, p_probe text default 'select null::jsonb',
  p_setup text default null) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_probe jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    if p_setup is not null then
      execute p_setup;
    end if;
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    execute p_probe into v_probe;
    raise exception using errcode = 'P0099', message = 'rollback',
      detail = jsonb_build_object('ok', v, 'probe', v_probe)::text;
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
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$ select case when p ? 'ok' then 'ok' else p ->> 'message' end $$;

-- U-DRV's series S9 (active, every day) with four trips: one in 90 minutes with a booking (late to cancel), then
-- in 4, 5 and 6 days, the 4-day one booked by the same passenger. S9P is a second series, paused. The offsets keep
-- clear of the fixture trips T1 (tomorrow 07:30) and T2 (in two days) at any hour of the run.
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on, status, route_distance_m, route_duration_s,
  skip_holidays)
select v.id::uuid, pg_temp.uid('U-DRV'), c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik',
  '{1,2,3,4,5,6,7}', v.dep::time, v.dep::time + interval '40 minutes', 3, pg_temp.today(),
  v.status::public.series_status, 20300, 1320,
  false -- every date: the run may fall in a holiday week
from (values ('a8000000-0000-4000-8000-000000000001', '14:00', 'active'),
             ('a8000000-0000-4000-8000-000000000002', '17:00', 'paused')) as v (id, dep, status)
join public.campuses as c on c.code = 'CST';
insert into public.trips (id, series_id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
  departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_distance_m,
  route_duration_s, route_version)
select v.id::uuid, 'a8000000-0000-4000-8000-000000000001', ((now() + v.lead) at time zone 'Asia/Beirut')::date,
  pg_temp.uid('U-DRV'), c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', now() + v.lead,
  now() + v.lead + interval '25 minutes', now() + v.lead + interval '22 minutes',
  now() + v.lead + interval '55 minutes', 3, 20300, 1320, 1
from (values ('a8000000-0000-4000-8000-000000000011', interval '90 minutes'),
             ('a8000000-0000-4000-8000-000000000012', interval '4 days'),
             ('a8000000-0000-4000-8000-000000000013', interval '5 days'),
             ('a8000000-0000-4000-8000-000000000014', interval '6 days')) as v (id, lead)
join public.campuses as c on c.code = 'CST';
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
select t.id, 0, 'origin'::public.stop_kind, t.driver_id, t.home_pin, t.home_label, t.departure_at
from public.trips as t where t.series_id::text like 'a8000000-%'
union all
select t.id, 3, 'destination', null, c.location, c.short_name, t.planned_arrival_at
from public.trips as t join public.campuses as c on c.id = t.campus_id where t.series_id::text like 'a8000000-%';
insert into public.bookings (id, trip_id, passenger_id, driver_id, pickup_label, pickup_offset_s, window_start_at,
  window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, rules_snapshot)
select v.id::uuid, t.id, pg_temp.uid('U-ACC'), t.driver_id, 'Zouk Mosbeh roundabout', 660, t.departure_at,
  t.window_end_at, now() - interval '1 day', t.edit_seq, 660, private.rules_snapshot()
from (values ('a8000000-0000-4000-8000-0000000000b1', 'a8000000-0000-4000-8000-000000000011'),
             ('a8000000-0000-4000-8000-0000000000b2', 'a8000000-0000-4000-8000-000000000012')) as v (id, trip)
join public.trips as t on t.id = v.trip::uuid;
insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at,
  leg_distance_m, leg_duration_s)
select b.trip_id, 1, 'pickup', b.passenger_id, b.id, 'SRID=4326;POINT(35.6106 33.9532)', b.pickup_label,
  t.departure_at + interval '11 minutes', t.departure_at + interval '11 minutes', 7200, 660
from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id::text like 'a8000000-%';
update public.bookings as b set pickup_stop_id = s.id
from public.trip_stops as s where s.booking_id = b.id and b.id::text like 'a8000000-%';
update public.trips as t set seats_booked = 1, route_version = 2
where t.id in ('a8000000-0000-4000-8000-000000000011', 'a8000000-0000-4000-8000-000000000012');
insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-ACC'), 'ExponentPushToken[series-test]', 'android', '1.0.0');

-- The series' state and its trips' statuses in departure order.
create function pg_temp.state() returns text
language sql immutable as $$ select $q$
  select jsonb_build_object(
    'series', (select concat_ws(' ', s.status, s.paused_until, case when s.ended_at is not null then 'ended_at' end)
      from public.trip_series as s where s.id = 'a8000000-0000-4000-8000-000000000001'),
    'trips', (select jsonb_agg(t.status order by t.departure_at) from public.trips as t
      where t.series_id = 'a8000000-0000-4000-8000-000000000001'),
    'marks', (select count(*) from public.reliability_events as e
      where e.trip_id = 'a8000000-0000-4000-8000-000000000011'),
    'inbox', (select count(*) from public.notifications as n
      where n.user_id = pg_temp.uid('U-ACC') and n.type = 'trip.cancelled'),
    'push', (select count(*) from private.notification_outbox as o
      where o.recipient_id = pg_temp.uid('U-ACC') and o.event_type = 'trip.cancelled'))
$q$ $$;

create function pg_temp.pause(p_args text default '') returns text
language sql immutable as $$
  select 'select public.pause_trip_series(''a8000000-0000-4000-8000-000000000001''' || p_args || ')'
$$;
create function pg_temp.fin(p_args text default '') returns text
language sql immutable as $$
  select 'select public.end_trip_series(''a8000000-0000-4000-8000-000000000001''' || p_args || ')'
$$;
create function pg_temp.resume(p_series text default 'a8000000-0000-4000-8000-000000000002') returns text
language sql immutable as $$ select format('select public.resume_trip_series(%L)', p_series) $$;

-- Pause.
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.pause())), 'not_found', 'another member''s series is not_found');
select is(pg_temp.call('U-DRV', pg_temp.pause(', ((now() at time zone ''Asia/Beirut'')::date)')) -> 'detail' ->> 'field',
  'until', 'a pause date of today is refused');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.pause(', p_reason_code => ''moderation'''))), 'invalid_input',
  'a reason code outside the driver''s list is refused even with nothing to cancel');
create temp table r as select pg_temp.call('U-DRV', pg_temp.pause(), pg_temp.state()) as v;
select is((select v -> 'ok' ->> 'status' from r), 'paused', 'a pause pauses');
select is((select v -> 'probe' ->> 'series' from r), 'paused', 'until resumed');
select is((select v -> 'probe' -> 'trips' from r), '["scheduled","scheduled","scheduled","scheduled"]'::jsonb,
  'the trips already made stay');
select is((select v -> 'ok' -> 'cancelled_trip_ids' from r), '[]'::jsonb, 'and none is listed as cancelled');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.pause(), p_setup =>
  'update public.trip_series set status = ''paused'' where id = ''a8000000-0000-4000-8000-000000000001''')),
  'invalid_state', 'a paused series cannot be paused again');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.pause(', p_cancel_materialised => true'))),
  'late_fee_not_acknowledged', 'a late occurrence with a passenger needs the ack');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.pause(', p_cancel_materialised => true, p_ack_late => true'))),
  'invalid_input', 'and a reason code');
drop table r;
create temp table r as select pg_temp.call('U-DRV', pg_temp.pause(
  ', p_until => (now() + interval ''5 days'')::timestamptz::date, p_cancel_materialised => true, p_ack_late => true,'
  || ' p_reason_code => ''illness'''), pg_temp.state(),
  p_setup => 'set local timezone = ''Asia/Beirut''') as v;
select is((select v -> 'probe' -> 'trips' from r), '["cancelled","cancelled","scheduled","scheduled"]'::jsonb,
  'a pause with an end date cancels only the dates before it');
select is((select jsonb_array_length(v -> 'ok' -> 'cancelled_trip_ids') from r), 2, 'and lists them');
select is((select v -> 'ok' ->> 'late' from r), 'true', 'late');
select is((select v -> 'ok' ->> 'refunded_bookings' from r), '2', 'both seats');
select is((select v -> 'probe' ->> 'marks' from r), '1', 'one late mark, on the late trip');
select is((select v -> 'probe' ->> 'inbox' from r), '2', 'the passenger has an inbox row per cancelled trip');
select is((select v -> 'probe' ->> 'push' from r), '1', 'and one push for the whole operation (DL-17)');

-- A replay is the stored answer; the same key with other arguments is refused.
select is(pg_temp.call('U-DRV',
  'select jsonb_build_object(''a'', public.pause_trip_series(''a8000000-0000-4000-8000-000000000001'', p_client_request_id => ''a8000000-0000-4000-8000-0000000000e1''),'
  || ' ''b'', public.pause_trip_series(''a8000000-0000-4000-8000-000000000001'', p_client_request_id => ''a8000000-0000-4000-8000-0000000000e1''))')
  #>> '{ok,b,status}', 'paused', 'a replay returns the stored answer, not invalid_state');
select is(pg_temp.out(pg_temp.call('U-DRV',
  'select jsonb_build_object(''a'', public.pause_trip_series(''a8000000-0000-4000-8000-000000000001'', p_client_request_id => ''a8000000-0000-4000-8000-0000000000e2''),'
  || ' ''b'', public.pause_trip_series(''a8000000-0000-4000-8000-000000000001'', p_cancel_materialised => true, p_client_request_id => ''a8000000-0000-4000-8000-0000000000e2''))')),
  'idempotency_key_reused', 'the same key with other arguments');

select is(pg_temp.call('U-DRV', pg_temp.pause(', p_until => ''infinity''')) -> 'detail' ->> 'field', 'until',
  'a pause date must be a real date');

-- Resume.
drop table r;
create temp table r as select pg_temp.call('U-DRV', pg_temp.resume(), $q$
  select jsonb_build_object('series', concat_ws(' ', s.status, s.paused_until),
    'made', (select count(*) from public.trips as t where t.series_id = s.id))
  from public.trip_series as s where s.id = 'a8000000-0000-4000-8000-000000000002' $q$) as v;
select is((select v -> 'probe' ->> 'series' from r), 'active', 'a resume makes the series active');
-- S9's own trips may fill today and the days 4 to 6 ahead (conflict_skip), never the three days between.
select ok((select (v -> 'probe' ->> 'made')::int >= 3 from r), 'and makes the dates inside the horizon at once');
select is((select jsonb_array_length(v -> 'ok' -> 'trip_ids') from r), (select (v -> 'probe' ->> 'made')::int from r),
  'returning their ids');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.resume('a8000000-0000-4000-8000-000000000001'))),
  'invalid_state', 'an active series cannot be resumed');
select is(pg_temp.call('U-DRV', pg_temp.resume(), p_setup => format(
  'update public.profile_private set account_status = ''suspended'', suspended_until = now() + interval ''1 day'' where user_id = %L',
  pg_temp.uid('U-DRV'))) ->> 'message', 'account_inactive', 'a suspended driver cannot resume');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.resume(), p_setup => format(
  'update public.attestations set withdrawn_at = now() where user_id = %L and kind = ''driver_licence_insurance''',
  pg_temp.uid('U-DRV')))), 'driver_attestation_required', 'nor one without the driver attestation');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.resume())), 'not_found', 'another member''s series is not_found');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.resume(), p_setup => format(
  'insert into public.consents (user_id, purpose, action, text_version, created_at)
   values (%L, ''live_location'', ''withdraw'', ''live_location@v2'', now() + interval ''1 second'')', pg_temp.uid('U-DRV')))),
  'live_consent_required', 'nor one who withdrew the live-location consent');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.resume(), p_setup =>
  'update public.trip_series set starts_on = starts_on - 30, ends_on = starts_on - 20
   where id = ''a8000000-0000-4000-8000-000000000002''')), 'invalid_state', 'a series past its end date stays paused');

-- End.
drop table r;
create temp table r as select pg_temp.call('U-DRV', pg_temp.fin(), pg_temp.state()) as v;
select is((select v -> 'probe' ->> 'series' from r), 'ended ended_at', 'an end ends the series');
select is((select v -> 'probe' -> 'trips' from r), '["scheduled","scheduled","scheduled","scheduled"]'::jsonb,
  'and keeps its trips unless asked');
drop table r;
create temp table r as select pg_temp.call('U-DRV', pg_temp.fin(
  ', true, p_ack_late => true, p_reason_code => ''car_problem'''), pg_temp.state()) as v;
select is((select v -> 'probe' -> 'trips' from r), '["cancelled","cancelled","cancelled","cancelled"]'::jsonb,
  'with the trips: every one not yet departed');
select is((select v -> 'probe' ->> 'push' from r), '1', 'one push (DL-17)');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.fin(', true'))), 'late_fee_not_acknowledged', 'late needs the ack');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.fin(), p_setup =>
  'update public.trip_series set status = ''paused'' where id = ''a8000000-0000-4000-8000-000000000001''')),
  'ok', 'a paused series may be ended');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.fin(), p_setup =>
  'update public.trip_series set status = ''ended'', ended_at = now() where id = ''a8000000-0000-4000-8000-000000000001''')),
  'invalid_state', 'an ended series cannot be ended again');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.fin(), p_setup => format(
  'update public.profile_private set account_status = ''suspended'', suspended_until = now() + interval ''1 day'' where user_id = %L',
  pg_temp.uid('U-DRV')))), 'ok', 'a suspended driver may still end');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.fin())), 'not_found', 'another member''s series is not_found');
select is(pg_temp.out(pg_temp.call('U-DRV', 'select public.end_trip_series(null)')), 'not_found', 'a null id');
select is(pg_temp.call('U-DRV', pg_temp.fin(', true, p_reason_code => ''holiday'''), pg_temp.state(), p_setup =>
  'delete from public.holidays where local_date = (select (t.departure_at at time zone ''Asia/Beirut'')::date
     from public.trips as t where t.id = ''a8000000-0000-4000-8000-000000000011'');
   insert into public.holidays (local_date, name, kind) select (t.departure_at at time zone ''Asia/Beirut'')::date,
     ''Fixture holiday'', ''public'' from public.trips as t where t.id = ''a8000000-0000-4000-8000-000000000011''')
  #>> '{probe,marks}', '0', 'a bulk cancel for a holiday on that date leaves no late mark');

select * from finish();
rollback;
