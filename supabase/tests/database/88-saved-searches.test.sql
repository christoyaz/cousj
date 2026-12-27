-- B91 (X7; review-log X7-2; 05 M69; 08 §23 X7): saved rides. save_search, list_saved_searches and
-- delete_saved_search are the member's own, the first two behind features.saved_searches (off as shipped);
-- private.job_saved_search_match tells the member about a new trip that search_trips would show them, at most once
-- per saved ride and trip and once per saved ride per Beirut day. Who may call the three is the generated matrix.
-- Fictitious people and places only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(51);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- What a persona's call returns, kept within the test's transaction, or the error's message.
create function pg_temp.run(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_message text;
  v_claims text := current_setting('request.jwt.claims', true);
  v_role text := current_setting('role');
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    perform set_config('role', v_role, true);
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    return v;
  exception when others then
    get stacked diagnostics v_message = message_text;
    return jsonb_build_object('error', v_message);
  end;
end;
$$;

-- T1 is U-DRV's scheduled trip to CST in the fixtures; the saved ride is U-PIN's, made from T1's own start, on
-- every day, all day, so only the search rules and the limits decide.
create function pg_temp.t1() returns public.trips
language sql stable as $$
  select t.* from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
$$;
create function pg_temp.save(p_code text, p_weekdays int default 127, p_start time default '00:00',
  p_end time default '23:59', p_offset double precision default 0) returns jsonb
language plpgsql as $$
declare
  v_t public.trips := pg_temp.t1();
begin
  return pg_temp.run(p_code, format(
    'select public.save_search(%L, %L, %s, %s, %L, %s, %L, %L)', v_t.campus_id, v_t.direction,
    extensions.st_y(v_t.home_pin::extensions.geometry) + p_offset,
    extensions.st_x(v_t.home_pin::extensions.geometry), 'Antelias', p_weekdays, p_start, p_end));
end;
$$;
create function pg_temp.matches(p_code text) returns bigint
language sql stable as $$
  select count(*) from public.notifications as n
  where n.user_id = pg_temp.uid(p_code) and n.type = 'saved_search.match'
$$;

-- 1. As shipped: the flag is off, saving and listing refuse, and the job does nothing.
select is(private.feature('saved_searches'), false, 'the flag ships off');
select is(pg_temp.save('U-PIN') ->> 'error', 'invalid_input', 'flag off: save refuses');
select is(pg_temp.run('U-PIN', 'select public.list_saved_searches()') ->> 'error', 'invalid_input',
  'flag off: list refuses');
select is(private.job_saved_search_match(now()), 0, 'flag off: the job matches nothing');

update public.app_settings set value = 'true' where key = 'features.saved_searches';
-- The job reads every saved ride: the fixture's own (U-ACC's, Monday to Friday) matches T1 when tomorrow is one of
-- those days, and another run may have left rows. All are cleared; this file rolls back.
delete from public.saved_searches;

-- 2. Saving, listing, the rules.
select ok(pg_temp.save('U-PIN') ? 'id', 'a saved ride is stored');
select is((select count(*)::int from public.saved_searches where member_id = pg_temp.uid('U-PIN')), 1, 'one row');
select ok(pg_temp.save('U-PIN') ? 'id', 'saving the same ride again answers it');
select is((select count(*)::int from public.saved_searches where member_id = pg_temp.uid('U-PIN')), 1,
  'and adds no row');
select is(jsonb_array_length(pg_temp.run('U-PIN', 'select public.list_saved_searches()')), 1, 'the list has it');
select is(jsonb_array_length(pg_temp.run('U-REQ', 'select public.list_saved_searches()')), 0,
  'another member sees none of it');
select is(pg_temp.save('U-PIN', 0) ->> 'error', 'invalid_input', 'no weekday is refused');
select is(pg_temp.save('U-PIN', 1, '09:00', '08:00') ->> 'error', 'invalid_input',
  'a window that ends before it starts is refused');
select pg_temp.save('U-PIN', 1);
select pg_temp.save('U-PIN', 2);
select pg_temp.save('U-PIN', 3);
select pg_temp.save('U-PIN', 4);
select is(pg_temp.save('U-PIN', 5) ->> 'error', 'limit_reached', 'the sixth is refused');
delete from public.saved_searches where member_id = pg_temp.uid('U-PIN') and weekdays <> 127;

-- 3. Matching: the trip must be new for the saved ride.
update public.saved_searches set created_at = now() + interval '1 hour' where member_id = pg_temp.uid('U-PIN');
select is(private.job_saved_search_match(now()), 0, 'a trip made before the ride was saved does not match');
update public.saved_searches set created_at = now() - interval '2 hours' where member_id = pg_temp.uid('U-PIN');
update public.trips set created_at = now() - interval '1 hour'
where id = 'a2800000-0000-4000-8000-000000000001';
-- The fixture's planted removed pickup makes search leave T1 out (it fails closed); it is taken off here.
update public.bookings set pickup_stop_id = null where pickup_stop_id in (select r.id from public.trip_stops as r
  where r.trip_id = 'a2800000-0000-4000-8000-000000000001' and r.status = 'removed');
delete from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'removed';
insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-PIN'), 'ExponentPushToken[b91-pin]', 'android', '1.0.0');
select is(private.job_saved_search_match(now()), 1, 'a new trip the member''s search would show matches');
select is(pg_temp.matches('U-PIN'), 1::bigint, 'one inbox row');
select is((select n.ctx ->> 'trip_id' from public.notifications as n where n.user_id = pg_temp.uid('U-PIN')
  and n.type = 'saved_search.match'), 'a2800000-0000-4000-8000-000000000001', 'naming the trip');
select is((select o.generic_key from private.notification_outbox as o where o.recipient_id = pg_temp.uid('U-PIN')
  and o.event_type = 'saved_search.match'), 'push.saved_search', 'and a generic push of its own kind');
select is((select (n.ctx ? 'campus_id') and (n.ctx ? 'direction') and (n.ctx ? 'departure_at')
  from public.notifications as n where n.user_id = pg_temp.uid('U-PIN') and n.type = 'saved_search.match'), true,
  'the inbox row has the trip line (review-log X7-2)');
select is((select count(*)::int from private.rate_limit_counters as c where c.action like 'search_trips@%'), 0,
  'the job spends none of the member''s searches');
select is(private.job_saved_search_match(now()), 0, 'the same trip never twice');
select ok((select s.last_match_at is not null from public.saved_searches as s where s.member_id = pg_temp.uid('U-PIN')),
  'the day''s match is remembered');

-- 4. What search hides, the alert hides: a block, a full trip, the wrong day, one's own trip.
update public.saved_searches set last_match_at = null where member_id = pg_temp.uid('U-PIN');
delete from public.notifications where user_id = pg_temp.uid('U-PIN');
savepoint clean;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-PIN'));
select is(private.job_saved_search_match(now()), 0, 'a block either way: no alert');
rollback to savepoint clean;
update public.trips set seats_booked = seats_total where id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_saved_search_match(now()), 0, 'a full trip: no alert');
rollback to savepoint clean;
update public.saved_searches set weekdays = 127 - (1 << (extract(isodow from (pg_temp.t1()).departure_at
  at time zone 'Asia/Beirut')::int - 1));
select is(private.job_saved_search_match(now()), 0, 'another weekday: no alert');
rollback to savepoint clean;
update public.saved_searches set member_id = pg_temp.uid('U-DRV');
select is(private.job_saved_search_match(now()), 0, 'the driver''s own trip: no alert');
rollback to savepoint clean;

update public.saved_searches set last_match_at = now() where member_id = pg_temp.uid('U-PIN');
select is(private.job_saved_search_match(now()), 0, 'already told today: no second alert that day');
rollback to savepoint clean;
update public.saved_searches set window_start = '00:00', window_end = '00:30';
select is(private.job_saved_search_match(now()), 0, 'outside the time window: no alert');
rollback to savepoint clean;
update public.saved_searches set member_id = pg_temp.uid('U-SUS');
select is(private.job_saved_search_match(now()), 0, 'a suspended member is told nothing');
rollback to savepoint clean;
-- A search the member could not make now is no match, not a failed run.
update public.app_settings set value = '{"start": "22:00", "end": "22:59"}' where key = 'trip.local_time_window';
select is(private.job_saved_search_match(now()), 0, 'a refusal of search is no alert');
select is((select count(*)::int from private.job_runs as j where j.job = 'saved-search-match' and j.error is not null),
  0, 'and no error in the run');
rollback to savepoint clean;
-- A member with no searches left is still told, and their counter stays as it was.
insert into private.rate_limit_counters (action, subject, window_start, hits)
select 'search_trips@600', pg_temp.uid('U-PIN')::text, to_timestamp(floor(extract(epoch from now()) / 600) * 600),
  100000;
select is(private.job_saved_search_match(now()), 1, 'used-up searches do not stop the alert');
select is((select c.hits from private.rate_limit_counters as c where c.action = 'search_trips@600'
  and c.subject = pg_temp.uid('U-PIN')::text), 100000, 'and the counter is left as it was');
rollback to savepoint clean;
-- A second alert for a trip already told, on a later day, is not sent.
select private.job_saved_search_match(now());
update public.saved_searches set last_match_at = now() - interval '2 days';
select is(private.job_saved_search_match(now()), 0, 'a trip once told is never told again');
rollback to savepoint clean;
-- One saved ride that cannot be told does not stop the next one.
update public.saved_searches set id = 'a9100000-0000-4000-8000-000000000000' where member_id = pg_temp.uid('U-PIN');
insert into public.saved_searches (id, member_id, campus_id, direction, pin, point_label, weekdays, window_start,
  window_end, created_at)
select 'a9100000-0000-4000-8000-0000000000fe', pg_temp.uid('U-UNR'), s.campus_id, s.direction, s.pin, s.point_label,
  s.weekdays, s.window_start, s.window_end, s.created_at
from public.saved_searches as s where s.member_id = pg_temp.uid('U-PIN');
create function pg_temp.refuse() returns trigger language plpgsql as $$
begin
  raise exception 'planted';
end;
$$;
create trigger b91_planted before insert on public.notifications for each row
  when (new.dedupe_key like 'saved_search.match:a9100000-0000-4000-8000-000000000000:%')
  execute function pg_temp.refuse();
select is(private.job_saved_search_match(now()), 1, 'the next member is still told');
select is((select j.error from private.job_runs as j where j.job = 'saved-search-match' and j.error is not null),
  'tell: P0001', 'and the run notes the failure by its code');
rollback to savepoint clean;

-- A run makes no more searches than it is given: the ride left out is served by the next run, and which ride goes
-- first changes with the run's time, so none waits behind the same others every five minutes.
insert into public.saved_searches (id, member_id, campus_id, direction, pin, point_label, weekdays, window_start,
  window_end, created_at)
select 'a9100000-0000-4000-8000-0000000000fe', pg_temp.uid('U-UNR'), s.campus_id, s.direction, s.pin, s.point_label,
  s.weekdays, s.window_start, s.window_end, s.created_at
from public.saved_searches as s where s.member_id = pg_temp.uid('U-PIN');
create temp table firsts (member uuid);
do $$
declare
  v uuid;
begin
  for i in 1..20 loop
    begin
      perform private.job_saved_search_match(now() + make_interval(secs => i), 1);
      select n.user_id into v from public.notifications as n where n.type = 'saved_search.match';
      raise exception 'undo';
    exception when others then
      insert into firsts values (v);
    end;
  end loop;
end;
$$;
select is((select count(distinct member)::int from firsts), 2, 'either ride may go first');
select is(private.job_saved_search_match(now(), 1), 1, 'one search, one member told');
select is(private.job_saved_search_match(now(), 1), 1, 'the other is told by the next run');
rollback to savepoint clean;

-- The window is read on the latest arrival to a campus (T1 leaves 07:30 and arrives by 07:55).
update public.saved_searches set window_start = '07:54', window_end = '07:56';
select is(private.job_saved_search_match(now()), 1, 'to a campus, the window is on the arrival');
rollback to savepoint clean;
-- Twenty earlier trips that search hides (a blocked driver's) do not crowd T1 out of the job's twenty.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-PIN'), pg_temp.uid('U-UNR'));
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
  departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m,
  route_duration_s, route_version, created_at)
select gen_random_uuid(), t.occurrence_date, pg_temp.uid('U-UNR'), t.campus_id, t.direction, t.home_pin, t.home_label,
  t.departure_at - make_interval(mins => 3 * n), t.departure_at - make_interval(mins => 3 * n - 2),
  t.departure_at - make_interval(mins => 3 * n - 2), t.departure_at - make_interval(mins => 3 * n - 2), t.seats_total, t.route_line, t.route_distance_m, t.route_duration_s, 1, now() - interval '1 hour'
from public.trips as t, generate_series(1, 20) as n where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_saved_search_match(now()), 1, 'hidden trips do not use up the limit');
rollback to savepoint clean;

-- A stale stored line decides nothing, as in search (20261223400000): the straight line is looked along.
update public.trips set route_status = 'stale',
  route_line = extensions.st_translate(route_line::extensions.geometry, 0.2, 0)::extensions.geography
where id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_saved_search_match(now()), 1, 'a trip with a stale route that search shows is told');
rollback to savepoint clean;

-- Twenty earlier stale trips whose straight line is out of reach do not crowd T1 out either.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
  departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m,
  route_duration_s, route_version, route_status, created_at)
select gen_random_uuid(), t.occurrence_date, pg_temp.uid('U-UNR'), t.campus_id, t.direction,
  extensions.st_setsrid(extensions.st_makepoint(35.52, 33.40), 4326)::extensions.geography, t.home_label,
  t.departure_at - make_interval(mins => 3 * n), t.departure_at - make_interval(mins => 3 * n - 2),
  t.departure_at - make_interval(mins => 3 * n - 2), t.departure_at - make_interval(mins => 3 * n - 2), t.seats_total,
  t.route_line, t.route_distance_m, t.route_duration_s, 1, 'stale', now() - interval '1 hour'
from public.trips as t, generate_series(1, 20) as n where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_saved_search_match(now()), 1, 'stale trips out of reach do not use up the limit');
rollback to savepoint clean;

-- Each of those refusals was the only thing changed: without it the same trip matches.
select is(private.job_saved_search_match(now()), 1, 'and with nothing hiding it, it matches');
select is((select count(*)::int from private.job_runs as j where j.job = 'saved-search-match' and j.error is not null),
  0, 'no run recorded an error');

-- 5. The export holds them, and they go with the profile.
select is(jsonb_array_length(private.export_data(pg_temp.uid('U-PIN')) -> 'saved_searches'), 1,
  'the data export holds the saved rides');
select is((select c.confdeltype::text from pg_catalog.pg_constraint as c
  where c.conrelid = 'public.saved_searches'::regclass and c.contype = 'f'
    and c.confrelid = 'public.profiles'::regclass), 'c', 'a deleted profile takes its saved rides with it');

-- 6. Deleting works with the flag off again, and only one's own.
update public.app_settings set value = 'false' where key = 'features.saved_searches';
select is(pg_temp.run('U-REQ', format('select public.delete_saved_search(%L)',
  (select s.id from public.saved_searches as s where s.member_id = pg_temp.uid('U-PIN')))) ->> 'error', 'not_found',
  'another member''s saved ride is not found');

-- 7. 08 §20.11: a saved ride holds a place, so like the home point it goes when the deletion is asked.
update public.app_settings set value = 'true' where key = 'features.saved_searches';
select ok(pg_temp.save('U-REQ') ? 'id', 'another member saves a ride');
update public.profile_private set deletion_requested_at = now() where user_id = pg_temp.uid('U-REQ');
select is((select count(*)::int from public.saved_searches where member_id = pg_temp.uid('U-REQ')), 0,
  'asking for the deletion removes the saved rides');
select is(pg_temp.save('U-REQ') ->> 'error', 'account_inactive', 'and none can be saved while it is scheduled');

select * from finish();
rollback;
