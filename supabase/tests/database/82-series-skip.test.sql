-- B29 series management part b (design 03 §4.2 "Series management", skip_series_date and restore_series_date;
-- §3.2 materialisation; §1.4): the driver skips one date of a weekly series or brings it back. Who may call each RPC
-- is the generated matrix (supabase/tests/rpc/<name>.test.sql); this file proves the rules. Fictitious rows only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(33);
set local search_path = "$user", public, extensions;
set local timezone = 'Asia/Beirut';

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.day(p_ahead int) returns date
language sql stable as $$ select (now() at time zone 'Asia/Beirut')::date + p_ahead $$;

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

-- S: U-DRV's active series, every day at 17:00 (no fixture trip is at that hour), holidays not skipped unless a test
-- turns it on. Its trip T in 90 minutes has one booked seat (late to cancel).
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on, route_distance_m, route_duration_s,
  skip_holidays)
select 'a8200000-0000-4000-8000-000000000001', pg_temp.uid('U-DRV'), c.id, 'to_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', '{1,2,3,4,5,6,7}', '17:00', '17:40', 3, pg_temp.day(0), 20300, 1320,
  false
from public.campuses as c where c.code = 'CST';
insert into public.trips (id, series_id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
  departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_distance_m,
  route_duration_s, route_version, seats_booked)
select 'a8200000-0000-4000-8000-000000000011', 'a8200000-0000-4000-8000-000000000001',
  ((now() + interval '90 minutes') at time zone 'Asia/Beirut')::date, pg_temp.uid('U-DRV'), c.id, 'to_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', now() + interval '90 minutes', now() + interval '115 minutes',
  now() + interval '112 minutes', now() + interval '145 minutes', 3, 20300, 1320, 1, 1
from public.campuses as c where c.code = 'CST';
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
select t.id, 0, 'origin'::public.stop_kind, t.driver_id, t.home_pin, t.home_label, t.departure_at
from public.trips as t where t.id = 'a8200000-0000-4000-8000-000000000011'
union all
select t.id, 3, 'destination', null, c.location, c.short_name, t.planned_arrival_at
from public.trips as t join public.campuses as c on c.id = t.campus_id
where t.id = 'a8200000-0000-4000-8000-000000000011';
insert into public.bookings (id, trip_id, passenger_id, driver_id, pickup_label, pickup_offset_s, window_start_at,
  window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, rules_snapshot)
select 'a8200000-0000-4000-8000-0000000000b1', t.id, pg_temp.uid('U-ACC'), t.driver_id, 'Zouk Mosbeh roundabout', 660,
  t.departure_at, t.window_end_at, now() - interval '1 day', t.edit_seq, 660, private.rules_snapshot()
from public.trips as t where t.id = 'a8200000-0000-4000-8000-000000000011';
insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at,
  leg_distance_m, leg_duration_s)
select b.trip_id, 1, 'pickup', b.passenger_id, b.id, 'SRID=4326;POINT(35.6106 33.9532)', b.pickup_label,
  t.departure_at + interval '11 minutes', t.departure_at + interval '11 minutes', 7200, 660
from public.bookings as b join public.trips as t on t.id = b.trip_id
where b.id = 'a8200000-0000-4000-8000-0000000000b1';
update public.bookings as b set pickup_stop_id = s.id
from public.trip_stops as s where s.booking_id = b.id and b.id = 'a8200000-0000-4000-8000-0000000000b1';

create function pg_temp.skip_call(p_date date, p_args text default '') returns text
language sql immutable as $$
  select format('select public.skip_series_date(''a8200000-0000-4000-8000-000000000001'', %L%s)', p_date, p_args)
$$;
create function pg_temp.restore(p_date date) returns text
language sql immutable as $$
  select format('select public.restore_series_date(''a8200000-0000-4000-8000-000000000001'', %L)', p_date)
$$;
-- The series' exceptions, its trips' statuses on one date and the late marks on its trips.
create function pg_temp.at(p_date date) returns text
language sql immutable as $$
  select format($q$
    select jsonb_build_object(
      'kinds', (select coalesce(jsonb_agg(x.kind order by x.kind), '[]') from public.trip_series_exceptions as x
        where x.series_id = 'a8200000-0000-4000-8000-000000000001' and x.local_date = %1$L),
      'trips', (select coalesce(jsonb_agg(t.status), '[]') from public.trips as t
        where t.series_id = 'a8200000-0000-4000-8000-000000000001' and t.occurrence_date = %1$L),
      'marks', (select count(*) from public.reliability_events as e join public.trips as t on t.id = e.trip_id
        where t.series_id = 'a8200000-0000-4000-8000-000000000001'))
  $q$, p_date)
$$;
create function pg_temp.first() returns date
language sql stable as $$
  select t.occurrence_date from public.trips as t where t.id = 'a8200000-0000-4000-8000-000000000011'
$$;
-- A skip of p_date already recorded.
create function pg_temp.skipped(p_date date) returns text
language sql immutable as $$
  select format('insert into public.trip_series_exceptions (series_id, local_date, kind) values
    (''a8200000-0000-4000-8000-000000000001'', %L, ''skip'');', p_date)
$$;

-- Skip.
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.skip_call(pg_temp.day(20)))), 'not_found', 'another member''s series');
select is(pg_temp.call('U-DRV', pg_temp.skip_call(pg_temp.day(-1))) -> 'detail' ->> 'field', 'local_date', 'a past date');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.skip_call(pg_temp.day(400)))), 'invalid_input', 'a date over a year ahead');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.skip_call(pg_temp.day(20)), p_setup =>
  $x$update public.trip_series set weekdays = array[(extract(isodow from (now() at time zone 'Asia/Beirut')::date + 21))::smallint]
    where id = 'a8200000-0000-4000-8000-000000000001'$x$)), 'invalid_input', 'a date on a day the series does not run');
create temp table r as select pg_temp.call('U-DRV', pg_temp.skip_call(pg_temp.day(20)), pg_temp.at(pg_temp.day(20))) as v;
select is((select v -> 'probe' -> 'kinds' from r), '["skip"]'::jsonb, 'a date not yet made gets a skip');
select is((select v -> 'ok' ->> 'cancelled_trip_id' from r), null, 'and cancels nothing');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.skip_call(pg_temp.first()))), 'late_fee_not_acknowledged',
  'a late date with a passenger needs the ack');
drop table r;
create temp table r as select pg_temp.call('U-DRV',
  pg_temp.skip_call(pg_temp.first(), $x$, p_ack_late => true, p_reason_code => 'illness'$x$), pg_temp.at(pg_temp.first())) as v;
select is((select v -> 'probe' from r), '{"kinds": ["skip"], "trips": ["cancelled"], "marks": 1}'::jsonb,
  'acknowledged: the trip is cancelled, marked late and the date skipped');
select is((select v -> 'ok' ->> 'refunded_bookings' from r), '1', 'its seat is given back');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.skip_call(pg_temp.day(20)), p_setup => pg_temp.skipped(pg_temp.day(20)))),
  'ok', 'skipping a skipped date changes nothing');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.skip_call(pg_temp.day(20)), p_setup =>
  $x$update public.trip_series set status = 'ended', ended_at = now() where id = 'a8200000-0000-4000-8000-000000000001'$x$)),
  'invalid_state', 'an ended series takes no skip');

-- Restore.
drop table r;
create temp table r as select pg_temp.call('U-DRV', pg_temp.restore(pg_temp.day(3)), pg_temp.at(pg_temp.day(3)),
  pg_temp.skipped(pg_temp.day(3))) as v;
select is((select v -> 'probe' from r), '{"kinds": [], "trips": ["scheduled"], "marks": 0}'::jsonb,
  'a restore drops the skip and makes the date at once');
select ok((select jsonb_array_length(v -> 'ok' -> 'trip_ids') >= 1 from r), 'returning the ids it made');
select is(pg_temp.call('U-DRV', pg_temp.restore(pg_temp.day(3))) -> 'detail' ->> 'field', 'local_date',
  'a date that was not skipped has nothing to restore');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.restore(pg_temp.day(3)), p_setup => pg_temp.skipped(pg_temp.day(3))
  || format($x$insert into public.trips (series_id, occurrence_date, status, cancelled_at, cancelled_by, driver_id,
      campus_id, direction, home_pin, home_label, departure_at, latest_arrival_at, planned_arrival_at, window_end_at,
      seats_total, route_distance_m, route_duration_s, route_version)
    select 'a8200000-0000-4000-8000-000000000001', %L::date, 'cancelled', now(), 'member', %L, c.id, 'to_campus',
      'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', d.at, d.at + interval '25 minutes', d.at + interval '22 minutes',
      d.at + interval '55 minutes', 3, 20300, 1320, 1
    from public.campuses as c, (select (%L::date + time '17:00') at time zone 'Asia/Beirut' as at) as d
    where c.code = 'CST'$x$, pg_temp.day(3), pg_temp.uid('U-DRV'), pg_temp.day(3)))), 'invalid_state',
  'a cancelled trip is not brought back');
drop table r;
create temp table r as select pg_temp.call('U-DRV', pg_temp.restore(pg_temp.day(3)), pg_temp.at(pg_temp.day(3)),
  format($x$update public.trip_series set skip_holidays = true where id = 'a8200000-0000-4000-8000-000000000001';
    delete from public.holidays where local_date = %1$L;
    insert into public.holidays (local_date, name, kind) values (%1$L, 'Fixture holiday', 'public');
    insert into public.trip_series_exceptions (series_id, local_date, kind)
    values ('a8200000-0000-4000-8000-000000000001', %1$L, 'holiday_skip')$x$, pg_temp.day(3))) as v;
select is((select v -> 'probe' from r), '{"kinds": ["holiday_override"], "trips": ["scheduled"], "marks": 0}'::jsonb,
  'restoring a holiday records that the driver drives anyway');
select is(pg_temp.call('U-DRV', pg_temp.restore(pg_temp.day(3)), p_setup => pg_temp.skipped(pg_temp.day(3)) || format(
  $x$update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day' where user_id = %L$x$,
  pg_temp.uid('U-DRV'))) ->> 'message', 'account_inactive', 'a suspended driver cannot restore');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.restore(pg_temp.day(3)), p_setup => pg_temp.skipped(pg_temp.day(3))
  || format($x$insert into public.consents (user_id, purpose, action, text_version, created_at)
     values (%L, 'live_location', 'withdraw', 'live_location@v2', now() + interval '1 second')$x$, pg_temp.uid('U-DRV')))),
  'live_consent_required', 'nor one who withdrew the live-location consent');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.restore(pg_temp.day(3)))), 'not_found', 'another member''s series');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.skip_call(pg_temp.day(20), $x$, p_reason_code => 'moderation'$x$))),
  'invalid_input', 'a reason code outside the driver''s list');
select is(pg_temp.out(pg_temp.call('U-DRV', $x$select public.skip_series_date('a8200000-0000-4000-8000-000000000001', null)$x$)),
  'invalid_input', 'no date');
select is(pg_temp.call('U-DRV', format(
  $x$select jsonb_build_object('a', public.skip_series_date('a8200000-0000-4000-8000-000000000001', %1$L, p_client_request_id => 'a8200000-0000-4000-8000-0000000000e1'),
   'b', public.skip_series_date('a8200000-0000-4000-8000-000000000001', %1$L, p_client_request_id => 'a8200000-0000-4000-8000-0000000000e1'))$x$,
  pg_temp.day(20))) #>> '{ok,b,local_date}', pg_temp.day(20)::text, 'a replay returns the stored answer');

-- Retries (§1.4).
create function pg_temp.twice(p_first text, p_second text) returns text
language sql immutable as $$ select format('select jsonb_build_object(''a'', (%s), ''b'', (%s))', p_first, p_second) $$;
create function pg_temp.keyed(p_call text) returns text
language sql immutable as $$
  select regexp_replace(p_call, '\)$', ', p_client_request_id => ''a8200000-0000-4000-8000-0000000000e2'')')
$$;
drop table r;
create temp table r as select pg_temp.call('U-DRV', pg_temp.twice(
  pg_temp.keyed(pg_temp.skip_call(pg_temp.first(), $x$, p_ack_late => true, p_reason_code => 'illness'$x$)),
  pg_temp.keyed(pg_temp.skip_call(pg_temp.first(), $x$, p_ack_late => true, p_reason_code => 'illness'$x$)))) as v;
select ok((select v -> 'ok' -> 'b' = v -> 'ok' -> 'a' and v -> 'ok' -> 'a' ->> 'cancelled_trip_id' is not null from r),
  'a retried skip of a made date answers the same, the cancelled trip included');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.twice(pg_temp.keyed(pg_temp.skip_call(pg_temp.day(20))),
  pg_temp.keyed(pg_temp.skip_call(pg_temp.day(21)))))), 'idempotency_key_reused', 'the same key for another date (skip)');
drop table r;
create temp table r as select pg_temp.call('U-DRV', pg_temp.twice(pg_temp.keyed(pg_temp.restore(pg_temp.day(3))),
  pg_temp.keyed(pg_temp.restore(pg_temp.day(3)))), p_setup => pg_temp.skipped(pg_temp.day(3))) as v;
select ok((select v -> 'ok' -> 'b' = v -> 'ok' -> 'a' and v -> 'ok' -> 'a' ->> 'trip_id' is not null from r),
  'a retried restore answers the same');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.twice(pg_temp.keyed(pg_temp.restore(pg_temp.day(3))),
  pg_temp.keyed(pg_temp.restore(pg_temp.day(4)))), p_setup => pg_temp.skipped(pg_temp.day(3)))),
  'idempotency_key_reused', 'the same key for another date (restore)');

-- What restore asks, and what it says it made.
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.restore(pg_temp.day(3)), p_setup => pg_temp.skipped(pg_temp.day(3))
  || format($x$update public.attestations set withdrawn_at = now() where user_id = %L$x$, pg_temp.uid('U-DRV')))),
  'driver_attestation_required', 'nor one without the licence and insurance attestation');
drop table r;
create temp table r as select pg_temp.call('U-DRV', pg_temp.restore(pg_temp.day(3)), pg_temp.at(pg_temp.day(3)),
  pg_temp.skipped(pg_temp.day(3))) as v;
select ok((select v -> 'ok' ->> 'trip_id' is not null from r), 'trip_id names the restored date''s trip');
drop table r;
create temp table r as select pg_temp.call('U-DRV', pg_temp.restore(pg_temp.day(3)), pg_temp.at(pg_temp.day(3)),
  pg_temp.skipped(pg_temp.day(3)) || format($x$insert into public.trips (occurrence_date, driver_id, campus_id,
      direction, home_pin, home_label, departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_distance_m,
      route_duration_s, route_version)
    select (d.at at time zone 'Asia/Beirut')::date, %L, c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', d.at, d.at + interval '25 minutes',
      d.at + interval '22 minutes', d.at + interval '55 minutes', 3, 20300, 1320, 1
    from public.campuses as c, (select (%L::date + time '17:00') at time zone 'Asia/Beirut' as at) as d
    where c.code = 'CST'$x$, pg_temp.uid('U-DRV'), pg_temp.day(3))) as v;
select is((select jsonb_build_object('trip_id', v -> 'ok' -> 'trip_id', 'kinds', v -> 'probe' -> 'kinds') from r),
  '{"trip_id": null, "kinds": ["conflict_skip"]}'::jsonb, 'an overlapped date is answered with no trip');

-- A date that has left, and a paused series. T is taken off the series so that today has no trip. A series leaves
-- between 05:00 and 22:59, so the CHECK is dropped here (rolled back with the file) and today leaves at midnight: the
-- departed time exists at any hour the file runs.
create function pg_temp.left() returns text
language sql immutable as $$
  select $x$update public.trips set series_id = null where id = 'a8200000-0000-4000-8000-000000000011';
    alter table public.trip_series drop constraint trip_series_departure_chk;
    update public.trip_series set local_departure_time = '00:00', local_latest_arrival_time = '00:40'
      where id = 'a8200000-0000-4000-8000-000000000001';$x$
$$;
select is(pg_temp.call('U-DRV', pg_temp.skip_call(pg_temp.day(0)), p_setup => pg_temp.left()) -> 'detail' ->> 'rule', 'past',
  'today after its departure cannot be skipped');
-- With a publish lead of two days, tomorrow is already too close.
select is(pg_temp.call('U-DRV', pg_temp.restore(pg_temp.day(1)), p_setup => pg_temp.skipped(pg_temp.day(1))
  || $x$update public.app_settings set value = '2880' where key = 'trip.publish_min_lead';$x$) -> 'detail' ->> 'rule',
  'past', 'a date inside the publish lead cannot be restored');
create function pg_temp.paused() returns text
language sql immutable as $$
  select $x$update public.trip_series set status = 'paused' where id = 'a8200000-0000-4000-8000-000000000001';$x$
$$;
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.skip_call(pg_temp.day(20)), p_setup => pg_temp.paused())), 'ok',
  'a paused series takes a skip');
drop table r;
create temp table r as select pg_temp.call('U-DRV', pg_temp.restore(pg_temp.day(3)), pg_temp.at(pg_temp.day(3)),
  pg_temp.paused() || pg_temp.skipped(pg_temp.day(3))) as v;
select is((select jsonb_build_object('trip_id', v -> 'ok' -> 'trip_id', 'probe', v -> 'probe') from r),
  '{"trip_id": null, "probe": {"kinds": [], "trips": [], "marks": 0}}'::jsonb,
  'and a restore, which drops the skip and makes no trip yet');

select * from finish();
rollback;
