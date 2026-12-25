-- B38a part 1, live sessions and sharing, metadata only (design 02 §6.10.1; 03 §3.16, §4.7; 08 L-1, L-2; T-LIVE-SCHEMA,
-- T-GEO-1, T-START-2): the table, who reads it, start_live_session and stop_live_session. T1 is moved in time as the
-- owner so that now() falls where each case needs it. Positions are never stored, so the table has no coordinate
-- column. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(98);
set local search_path = "$user", public, extensions;

-- Runs one statement as a persona and keeps its effects. Returns the jsonb it gives, or '<SQLSTATE>:<message>' with
-- nothing kept when it raises.
create function pg_temp.call_as(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    perform pg_catalog.set_config('role', 'postgres', true);
    return v::text;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v_state || ':' || v_message;
end;
$$;
-- The detail of the error a persona's statement raises (nothing kept).
create function pg_temp.detail_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql;
  exception when others then
    get stacked diagnostics v_detail = pg_exception_detail;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v_detail::jsonb;
end;
$$;
-- How many rows of live_sessions a persona reads.
create function pg_temp.reads_as(p_code text) returns integer
language plpgsql as $$
declare
  n integer;
begin
  perform tests.authenticate_as(p_code);
  select count(*)::int into n from public.live_sessions;
  perform pg_catalog.set_config('role', 'postgres', true);
  return n;
end;
$$;
-- Puts rows back by hand (as the owner, with the status triggers off: no transition writes this).
create function pg_temp.reset(p_sql text) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- T1 running: started by the driver's tap, departed 30 minutes ago, arriving in p_in (to_campus, so a promise).
create function pg_temp.t1_running(p_in interval, p_driver_started boolean default true) returns void
language plpgsql as $$
begin
  perform pg_temp.reset(format($q$ update public.trips set status = 'in_progress', started_at = now(),
      driver_started_at = %s, departure_at = now() - interval '30 minutes', latest_arrival_at = now() + %L::interval,
      planned_arrival_at = now() + %L::interval - interval '5 minutes', window_end_at = now() + %L::interval + interval '1 hour'
    where id = 'a2800000-0000-4000-8000-000000000001' $q$,
    case when p_driver_started then 'now()' else 'null' end, p_in, p_in, p_in));
end;
$$;
create function pg_temp.sessions() returns bigint
language sql stable as $$ select count(*) from public.live_sessions where trip_id = 'a2800000-0000-4000-8000-000000000001' $$;
create function pg_temp.active() returns bigint
language sql stable as $$
  select count(*) from public.live_sessions where trip_id = 'a2800000-0000-4000-8000-000000000001' and ended_at is null $$;

-- 1. The shape (02 §6.10.1, 03 §1.1).
select has_table('public', 'live_sessions', 'live_sessions exists');
select is((select c.relrowsecurity from pg_catalog.pg_class as c where c.oid = 'public.live_sessions'::regclass), true,
  'RLS is on');
select has_function('public', f, f || ' exists') from unnest(array['start_live_session', 'stop_live_session']) as f;
select has_function('private', 'rls_can_watch_live', 'rls_can_watch_live exists');
select is((select bool_and(p.prosecdef and p.proconfig = array['search_path=""']) from pg_catalog.pg_proc as p
    where p.oid in ('public.start_live_session(uuid)'::regprocedure, 'public.stop_live_session(uuid, text)'::regprocedure,
      'private.rls_can_watch_live(uuid)'::regprocedure)), true, 'all security definer with an empty search_path');
select is(has_function_privilege(r, f, 'execute'), false, r || ' may not execute ' || f)
from unnest(array['anon', 'service_role']) as r,
  unnest(array['public.start_live_session(uuid)', 'public.stop_live_session(uuid, text)']) as f;
select is(has_function_privilege('authenticated', f, 'execute'), true, 'authenticated may execute ' || f)
from unnest(array['public.start_live_session(uuid)', 'public.stop_live_session(uuid, text)']) as f;
select is(has_function_privilege('anon', 'private.rls_can_watch_live(uuid)', 'execute'), false,
  'anon may not execute rls_can_watch_live');
select is((select count(*)::int from unnest(array['insert', 'update', 'delete', 'truncate']) as p
    where has_table_privilege('authenticated', 'public.live_sessions', p)
       or has_table_privilege('anon', 'public.live_sessions', p)), 0, 'no client writes (CLAUDE.md, 02 DM-2)');
select is(has_table_privilege('anon', 'public.live_sessions', 'select'), false, 'anon reads nothing');
select policies_are('public', 'live_sessions', array['live_sessions_select'], 'one policy, the read');

-- 2. T-LIVE-SCHEMA and T-GEO-1: no coordinate can be stored (02 DM-10, 08 L-1).
select is((select count(*)::int from information_schema.columns as c
    where c.table_schema = 'public' and c.table_name = 'live_sessions'
      and (c.udt_name in ('geography', 'geometry') or c.column_name ~ '^(lat|lng|lon|coord)')), 0,
  'T-GEO-1: no geography or geometry column, no lat, lng, lon or coord column');
select is((select array_agg(c.column_name::text order by c.ordinal_position) from information_schema.columns as c
    where c.table_schema = 'public' and c.table_name = 'live_sessions'),
  array['id', 'trip_id', 'driver_id', 'consent_version', 'started_at', 'expires_at', 'ended_at', 'end_reason'],
  'T-LIVE-SCHEMA: the columns are exactly 02 §6.10.1''s');
select is(enum_range(null::public.live_end_reason)::text[],
  array['driver_stop', 'trip_completed', 'trip_cancelled', 'campus_reached', 'last_dropoff', 'cap', 'app_closed',
    'roster_changed', 'switched_off'], 'live_end_reason holds the nine values of 02 §4');
select is((select count(*)::int from pg_catalog.pg_attribute as a
    where a.attrelid = 'public.trips'::regclass and a.attname = 'driver_started_at' and not a.attisdropped), 1,
  'trips.driver_started_at exists');
select is((select driver_started_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), null,
  'and is null until the driver''s Start trip');
select is(has_column_privilege('authenticated', 'public.trips', 'driver_started_at', 'select'), true,
  'authenticated reads it (the per-column grant)');
select is(has_column_privilege('authenticated', 'public.trips', 'driver_started_at', 'update'), false,
  'but cannot write it');

-- 3. The keys and the check (02 §6.10.1).
select throws_ok($$ insert into public.live_sessions (trip_id, driver_id, consent_version, started_at, expires_at)
    select trip_id, driver_id, consent_version, now(), now() + interval '1 hour' from public.live_sessions $$,
  '23505', null, 'one active session per trip');
select throws_ok($$ update public.live_sessions set ended_at = now() $$, '23514', null,
  'an ended session needs its reason');
select throws_ok($$ update public.live_sessions set end_reason = 'cap' $$, '23514', null,
  'and a reason needs the end');
select lives_ok($$ insert into public.live_sessions (trip_id, driver_id, consent_version, started_at, expires_at, ended_at, end_reason)
    select trip_id, driver_id, consent_version, now() - interval '3 hours', now() - interval '1 hour', now() - interval '2 hours', 'cap'
    from public.live_sessions $$, 'any number of ended sessions may share a trip');
select is(pg_temp.sessions(), 2::bigint, 'the fixture session and that one');

-- 4. Who reads which session (02 §6.10.1): the driver, and a confirmed or boarded passenger while it is active.
select is(pg_temp.reads_as('U-DRV'), 2, 'U-DRV reads both sessions of their trip');
select is(pg_temp.reads_as('U-ACC'), 1, 'U-ACC (B1 confirmed) reads the active one only');
select is(pg_temp.reads_as('U-CXL'), 0, 'U-CXL (a cancelled seat) reads none');
select is(pg_temp.reads_as('U-REQ'), 0, 'U-REQ (a request, no seat) reads none');
select is(pg_temp.reads_as('MOD'), 0, 'staff read none (DM-9)');
select pg_temp.reset($$ update public.live_sessions set started_at = now() - interval '3 hours', expires_at = now() - interval '1 minute'
  where id = 'a3a00000-0000-4000-8000-000000000001' $$);
select is(pg_temp.reads_as('U-ACC'), 0, 'a session past its expires_at is no longer watched');
select is(pg_temp.reads_as('U-DRV'), 2, 'but the driver still reads it');
select pg_temp.reset($$ update public.live_sessions set started_at = now(), expires_at = now() + interval '2 hours'
  where id = 'a3a00000-0000-4000-8000-000000000001' $$);
select pg_temp.reset($$ update public.live_sessions set ended_at = now(), end_reason = 'trip_completed'
  where id = 'a3a00000-0000-4000-8000-000000000001' $$);
select is(pg_temp.reads_as('U-ACC'), 0, 'an ended session is not watched');
select pg_temp.reset($$ delete from public.live_sessions where ended_at is not null and end_reason = 'cap' $$);

-- 5. start_live_session (03 §3.16): the flag, the driver, the consent, the trip's state. The flag is on as shipped
-- (74-live-switch-on): the first cases turn it off as the owner.
select pg_temp.reset($$ update public.app_settings set value = 'false'::jsonb where key = 'features.live_location' $$);
select matches(tests.call_as('anon', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  '^42501:', 'anon is refused');
select is(pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  'PT400:invalid_input', 'the kill switch off: invalid_input');
select is(pg_temp.detail_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$)->>'rule',
  'not_available', 'with the rule not_available');
select pg_temp.reset($$ update public.app_settings set value = 'true'::jsonb where key = 'features.live_location' $$);
select is(pg_temp.call_as('U-ACC', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  'PT404:not_found', 'a passenger never learns the trip is there');
select is(pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-0000000000ff')$$),
  'PT404:not_found', 'an unknown trip');
select is(pg_temp.call_as('U-SUS', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  'PT403:account_inactive', 'a suspended member');
select is(pg_temp.call_as('U-DRV', $$select public.start_live_session(null)$$), 'PT404:not_found', 'a null trip');

-- T-START-2: a published trip not yet started, the consent withdrawn: live_consent_required, the trip still runs.
insert into public.consents (user_id, purpose, action, text_version)
values (pg_temp.uid('U-DRV'), 'live_location', 'withdraw', 'live_location@v2');
select is(pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  'PT409:live_consent_required', 'T-START-2: a withdrawn consent on a published trip not yet started');
select is(pg_temp.detail_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$)->>'purpose',
  'live_location', 'with detail.purpose live_location');
select is((select status::text from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), 'scheduled',
  'the trip itself is untouched');
select is(pg_temp.sessions(), 1::bigint, 'and no session was written');
insert into public.consents (user_id, purpose, action, text_version)
values (pg_temp.uid('U-DRV'), 'live_location', 'grant', 'live_location@v2');
select pg_temp.reset($$ delete from public.live_sessions $$);

-- The trip must be running and started by the driver's tap.
select is(pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  'PT409:invalid_state', 'a scheduled trip: invalid_state');
select pg_temp.t1_running(interval '40 minutes', false);
select is(pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  'PT409:invalid_state', 'in progress without the driver''s Start trip tap (the clock started it): invalid_state');
select is(pg_temp.sessions(), 0::bigint, 'still no session');

-- The first session: expires_at is the arrival + 30 min, capped at 2 h after the start.
select pg_temp.t1_running(interval '40 minutes');
create temp table started as select pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$)::jsonb as r;
select is((select r->>'session_id' from started) is not null, true, 'a started trip gets a session');
select is((select r->>'topic' from started), 'live:' || (select r->>'session_id' from started), 'its topic is live:<uuid>');
select is((select (r->>'expires_at')::timestamptz from started), now() + interval '70 minutes',
  'expires_at: the latest arrival (in 40 min) + 30 min');
select is((select count(*)::int from jsonb_object_keys((select r from started))), 3, 'and nothing else is returned');
select is((select (s.trip_id, s.driver_id, s.consent_version, s.started_at, s.expires_at, s.ended_at, s.end_reason)::text
    from public.live_sessions as s where s.id = (select (r->>'session_id')::uuid from started)),
  ('a2800000-0000-4000-8000-000000000001', pg_temp.uid('U-DRV'), 'live_location@v2', now(), now() + interval '70 minutes', null, null)::text,
  'the row: this trip, its driver, the consent text, started now, active');
select is(pg_temp.reads_as('U-ACC'), 1, 'the booked passenger reads the new session');
select is(pg_temp.reads_as('U-CXL'), 0, 'and the cancelled seat does not');

-- A repeat while it is active returns it and adds none (03 §1.4, natural).
select is(pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$)::jsonb,
  (select r from started), 'a repeat returns the same session');
select is(pg_temp.sessions(), 1::bigint, 'and adds none');

-- A trip already sharing keeps sharing after a withdrawal; a new start is asked again.
insert into public.consents (user_id, purpose, action, text_version)
values (pg_temp.uid('U-DRV'), 'live_location', 'withdraw', 'live_location@v2');
select is(pg_temp.active(), 1::bigint, 'T-START-2: after a withdrawal the running session stays active');
select is(pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  'PT409:live_consent_required', 'but a start is asked again');
insert into public.consents (user_id, purpose, action, text_version)
values (pg_temp.uid('U-DRV'), 'live_location', 'grant', 'live_location@v2');

-- A session left active past its expires_at is ended with the cap and a new one starts (the job is part 2's).
select pg_temp.reset($$ update public.live_sessions set started_at = now() - interval '3 hours', expires_at = now() - interval '1 hour' $$);
create temp table restarted as select pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$)::jsonb as r;
select isnt((select r->>'session_id' from restarted), (select r->>'session_id' from started), 'a stale active session is replaced');
select is((select s.end_reason::text from public.live_sessions as s where s.id = (select (r->>'session_id')::uuid from started)), 'cap',
  'the old one ended with the cap');
select is(pg_temp.active(), 1::bigint, 'one active session');

-- expires_at is capped at 2 h after the start when the arrival is further away.
select pg_temp.reset($$ update public.live_sessions set ended_at = now(), end_reason = 'trip_completed' where ended_at is null $$);
select pg_temp.t1_running(interval '2 hours');
select is((select (pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$)::jsonb)->>'expires_at')::timestamptz,
  now() + interval '2 hours', 'expires_at: capped at 2 h (arrival + 30 min is 2.5 h)');

-- Once the sharing window (the arrival + 30 min) has passed there is nothing to start.
select pg_temp.reset($$ update public.live_sessions set ended_at = now(), end_reason = 'trip_completed' where ended_at is null $$);
select pg_temp.reset($$ update public.trips set departure_at = now() - interval '100 minutes', latest_arrival_at = now() - interval '40 minutes',
  planned_arrival_at = now() - interval '45 minutes', window_end_at = now() - interval '10 minutes'
  where id = 'a2800000-0000-4000-8000-000000000001' $$);
select is(pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  'PT409:invalid_state', 'past the arrival + 30 min: invalid_state');
select is(pg_temp.active(), 0::bigint, 'and nothing is left active');
-- A trip with no latest arrival (from a campus) uses its planned one.
select pg_temp.reset($$ update public.trips set direction = 'from_campus', latest_arrival_at = null, departure_at = now() - interval '30 minutes',
  planned_arrival_at = now() + interval '20 minutes', window_end_at = now() + interval '2 hours'
  where id = 'a2800000-0000-4000-8000-000000000001' $$);
select is((select (pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$)::jsonb)->>'expires_at')::timestamptz,
  now() + interval '50 minutes', 'from a campus: the planned arrival + 30 min');

-- 6. stop_live_session (03 §3.16): last_dropoff only, by the session's driver, once every seat is over.
create temp table cur as select s.id from public.live_sessions as s where s.ended_at is null;
select is(pg_temp.call_as('U-DRV', format($$select public.stop_live_session(%L, 'last_dropoff')$$, (select id from cur))),
  'PT409:invalid_state', 'a live seat (B1 confirmed) remains: invalid_state');
select is(pg_temp.detail_as('U-DRV', format($$select public.stop_live_session(%L, 'last_dropoff')$$, (select id from cur)))->>'field',
  'seats', 'naming the seats');
select is(pg_temp.call_as(c, format($$select public.stop_live_session(%L, %L)$$, (select id from cur), r)),
  'PT400:invalid_input', r || ' is refused (' || c || ')')
from (values ('U-DRV', 'driver_stop'), ('U-DRV', 'app_closed'), ('U-DRV', 'cap'), ('U-DRV', 'trip_completed'),
  ('U-DRV', 'roster_changed'), ('U-DRV', 'campus_reached'), ('U-DRV', 'nonsense'), ('U-DRV', null)) as v (c, r);
select is(pg_temp.detail_as('U-DRV', format($$select public.stop_live_session(%L, 'driver_stop')$$, (select id from cur)))->>'field',
  'reason', 'the field is reason');
select is(pg_temp.call_as('U-ACC', format($$select public.stop_live_session(%L, 'last_dropoff')$$, (select id from cur))),
  'PT404:not_found', 'a passenger cannot stop it');
select is(pg_temp.call_as('U-DRV', $$select public.stop_live_session('a3a00000-0000-4000-8000-0000000000ff', 'last_dropoff')$$),
  'PT404:not_found', 'an unknown session');
select is(pg_temp.call_as('U-SUS', format($$select public.stop_live_session(%L, 'last_dropoff')$$, (select id from cur))),
  'PT403:account_inactive', 'a suspended member');
select matches(tests.call_as('anon', $$select public.stop_live_session('a3a00000-0000-4000-8000-000000000001', 'last_dropoff')$$),
  '^42501:', 'anon is refused');
select is(pg_temp.active(), 1::bigint, 'none of that ended it');
-- A boarded seat is a live seat too: the driver cannot end the share, and the passenger still reads it.
select pg_temp.reset($$ update public.bookings set status = 'boarded' where id = 'a3300000-0000-4000-8000-000000000001' $$);
select is(pg_temp.call_as('U-DRV', format($$select public.stop_live_session(%L, 'last_dropoff')$$, (select id from cur))),
  'PT409:invalid_state', 'a boarded seat blocks the stop too');
select is(pg_temp.reads_as('U-ACC'), 1, 'and the boarded passenger reads the session');
select pg_temp.reset($$ update public.bookings set status = 'completed' where id = 'a3300000-0000-4000-8000-000000000001' $$);
select is(pg_temp.call_as('U-DRV', format($$select public.stop_live_session(%L, 'last_dropoff')$$, (select id from cur)))::jsonb ->> 'end_reason',
  'last_dropoff', 'with every seat over, the last drop-off ends it');
select is((select (s.ended_at, s.end_reason)::text from public.live_sessions as s where s.id = (select id from cur)),
  (now(), 'last_dropoff')::text, 'ended now, with the reason');
select is(pg_temp.reads_as('U-ACC'), 0, 'the passenger no longer reads it');
select pg_temp.reset(format($$ update public.live_sessions set ended_at = now() - interval '1 minute' where id = %L $$, (select id from cur)));
select is(pg_temp.call_as('U-DRV', format($$select public.stop_live_session(%L, 'last_dropoff')$$, (select id from cur)))::jsonb ->> 'end_reason',
  'last_dropoff', 'a repeat is a no-op');
select is((select s.ended_at from public.live_sessions as s where s.id = (select id from cur)), now() - interval '1 minute',
  'and does not move the end');


-- limits.live_starts_per_trip (08 §14.2; B47): at most 5 sessions of one trip; an open one is still returned.
select pg_temp.reset($$ delete from public.live_sessions $$);
insert into public.consents (user_id, purpose, action, text_version)
values (pg_temp.uid('U-DRV'), 'live_location', 'grant', 'live_location@v2');
select pg_temp.reset($$ update public.trips set direction = 'to_campus', latest_arrival_at = now() + interval '40 minutes'
  where id = 'a2800000-0000-4000-8000-000000000001' $$);
select pg_temp.t1_running(interval '40 minutes');
insert into public.live_sessions (trip_id, driver_id, consent_version, started_at, expires_at, ended_at, end_reason)
select 'a2800000-0000-4000-8000-000000000001', pg_temp.uid('U-DRV'), 'live_location@v2', now() - interval '1 hour',
  now() + interval '1 hour', now() - interval '30 minutes', 'driver_stop'
from generate_series(1, 4);
create temp table fifth as select pg_temp.call_as('U-DRV',
  $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$) as r;
select matches((select r from fifth), '"session_id"', 'the fifth start of a trip is allowed');
select matches(pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  '"session_id"', 'at the cap, the open session is still returned (not a new start)');
select pg_temp.reset($$ update public.live_sessions set ended_at = now(), end_reason = 'driver_stop' where ended_at is null $$);
select is(pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  'PT429:rate_limited', 'the sixth start of the trip: rate_limited');
select is(pg_temp.detail_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  '{"limit": "limits.live_starts_per_trip", "max": 5}'::jsonb, 'naming the setting and its value');
select is(pg_temp.sessions(), 5::bigint, 'and no sixth session is written');
-- A session the server ended is not the driver's start: after a roster change (08 L-6) or the kill switch the app must
-- start again, and a passenger blocking and unblocking could otherwise use up the trip's five.
select pg_temp.reset($$ update public.live_sessions set end_reason = 'roster_changed' $$);
select matches(pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  '"session_id"', 'after five sessions ended by roster changes the driver still starts again');
select pg_temp.reset($$ update public.live_sessions set ended_at = now(), end_reason = 'switched_off' $$);
select matches(pg_temp.call_as('U-DRV', $$select public.start_live_session('a2800000-0000-4000-8000-000000000001')$$),
  '"session_id"', 'and after the kill switch ended them');

select * from finish();
rollback;
