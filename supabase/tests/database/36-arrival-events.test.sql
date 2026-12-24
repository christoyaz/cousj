-- B38 part 1c, the trip-day timeline (design 02 §4 arrival_flag, §5.3 rls_trip_passenger, §6.10.2; 03 §3.9; 08 L-2,
-- T-EVID-1, T-GEO-1): the append-only events of a trip day, with coarse evidence buckets and never a position.
-- Who reads them: the driver, the trip's live passengers for trip-level events, a booking's passenger for theirs.
-- The writers come with B38's RPCs. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(44);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;
create function pg_temp.ev(p_kind text, p_source text, p_booking uuid default null, p_evidence jsonb default '{}',
  p_client_id uuid default null, p_client_ts timestamptz default null) returns bigint
language sql as $$
  insert into public.arrival_events (trip_id, booking_id, kind, source, client_event_id, client_ts, evidence)
  values ('a2800000-0000-4000-8000-000000000001', p_booking, p_kind, p_source, p_client_id, p_client_ts, p_evidence)
  returning id
$$;

-- 1. The enum (02 §4) and the helper (02 §5.3).
select enum_has_labels('public', 'arrival_flag', array['too_early', 'far', 'mocked', 'teleport', 'offline_late'],
  'arrival_flag: the full 02 §4 list (report_arrival stores too_early in B38)');
select is_definer('private', 'rls_trip_passenger', array['uuid'], 'rls_trip_passenger is SECURITY DEFINER');
select volatility_is('private', 'rls_trip_passenger', array['uuid'], 'stable', 'and STABLE');
select is((select p.proconfig from pg_catalog.pg_proc as p where p.oid = 'private.rls_trip_passenger(uuid)'::regprocedure),
  array['search_path=""'], 'with an empty search_path');
select is(has_function_privilege(r, 'private.rls_trip_passenger(uuid)', 'execute'), r = 'authenticated',
  r || (case when r = 'authenticated' then ' may' else ' may not' end) || ' execute it')
from unnest(array['anon', 'authenticated', 'service_role']) as r;
select tests.authenticate_as('U-ACC');
select is(private.rls_trip_passenger('a2800000-0000-4000-8000-000000000001'), true, 'U-ACC, confirmed on T1: true');
reset role;
select tests.authenticate_as('U-CXL');
select is(private.rls_trip_passenger('a2800000-0000-4000-8000-000000000001'), false,
  'U-CXL, whose seat on T1 is cancelled: false (a live seat only)');
reset role;
select tests.authenticate_as('U-DRV');
select is(private.rls_trip_passenger('a2800000-0000-4000-8000-000000000001'), false,
  'U-DRV drives T1 and holds no seat: false');
reset role;
select tests.authenticate_as('U-REQ');
select is(private.rls_trip_passenger('a2800000-0000-4000-8000-000000000001'), false,
  'U-REQ, a pending requester: false');
reset role;

-- 2. The table (02 §6.10.2); late_by_s since B38c part 2a.
select columns_are('public', 'arrival_events', array['id', 'trip_id', 'booking_id', 'kind', 'source', 'actor_id',
  'client_event_id', 'client_ts', 'received_at', 'effective_ts', 'flags', 'evidence', 'late_by_s'],
  'the columns of 02 §6.10.2');
select is((select string_agg(a.attname || '=' || c.confdeltype::text, ',' order by a.attname)
    from pg_catalog.pg_constraint as c
    join pg_catalog.pg_attribute as a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.conrelid = 'public.arrival_events'::regclass and c.contype = 'f'), 'booking_id=r,trip_id=r',
  'trip_id and booking_id restrict; actor_id has no FK');
select col_default_is('public', 'arrival_events', 'flags', '{}'::text, 'flags default to none');

-- 3. T-GEO-1: no coordinate can be stored.
select is((select count(*)::int from information_schema.columns as c
    where c.table_schema = 'public' and c.table_name = 'arrival_events'
      and (c.udt_name in ('geography', 'geometry')
        -- late_by_s (B38c part 2a) is seconds late, not a latitude: the one name the pattern's lat prefix catches
        or (c.column_name ~ '^(lat|lng|lon|coord)' and c.column_name <> 'late_by_s'))), 0,
  'T-GEO-1: no geography or geometry column, no lat, lng, lon or coord column');

-- 4. T-EVID-1: the evidence keeps to its buckets, so no key can carry a coordinate.
select throws_ok($$ select pg_temp.ev('arrived', 'driver_tap', null, '{"lat": 33.86}') $$, '23514', null,
  'T-EVID-1, PT-ARR-01: an unknown key (lat) is refused');
select throws_ok($$ select pg_temp.ev('arrived', 'driver_tap', null, '{"app_version": "33.8612,35.5621"}') $$, '23514',
  null, 'T-EVID-1, PT-ARR-01: a coordinate in app_version is refused');
select throws_ok($$ select pg_temp.ev('arrived', 'driver_tap', null, '{"dwell_s": 33.8612}') $$, '23514', null,
  'T-EVID-1, PT-ARR-01: a coordinate in dwell_s is refused');
select lives_ok($$ select pg_temp.ev('arrived', 'passenger_tap', null,
    '{"dist_bucket": "le500", "acc_bucket": "le50", "dwell_s": 30, "mocked_seen": false, "app_version": "1.0.0"}') $$,
  'a bucket object is accepted');

-- 5. The kind and source lists, narrowed to B38's writers; auto_closed comes from cron and only from cron.
select throws_ok(format($$ select pg_temp.ev(%L, %L) $$, v.kind, v.source), '23514', null, v.why)
from (values ('admin_resolved', 'driver_tap',
    'admin_resolved waits for B42'), ('arrived', 'admin', 'the admin source waits for B42'), ('auto_closed', 'driver_tap', 'auto_closed only from cron'),
    ('at_pickup', 'cron', 'and cron writes only auto_closed')) as v (kind, source, why);
select lives_ok($$ select pg_temp.ev('auto_closed', 'cron', 'a3300000-0000-4000-8000-000000000001') $$,
  'an auto-close from cron is accepted');

select lives_ok($$ select pg_temp.ev('arrived', 'geofence', null) $$, 'the geofence source is accepted since B38c');
select lives_ok($$ select pg_temp.ev('departed', 'driver_tap', null) $$, 'the departed kind is accepted since B38c part 2a');

-- 6. effective_ts: a device clock ahead of the server is not trusted; one behind it is.
select pg_temp.ev('boarded', 'driver_tap', 'a3300000-0000-4000-8000-000000000001', '{}', null, now() + interval '1 hour');
select pg_temp.ev('passenger_confirmed', 'passenger_tap', 'a3300000-0000-4000-8000-000000000001', '{}', null,
  timestamptz '2026-12-01 08:00+02');
select is((select e.effective_ts = e.received_at from public.arrival_events as e where e.kind = 'boarded'), true,
  'a client_ts after received_at gives received_at');
select is((select e.effective_ts from public.arrival_events as e where e.kind = 'passenger_confirmed'),
  timestamptz '2026-12-01 08:00+02', 'an earlier client_ts is kept');

-- 7. The offline replay key: one row per (trip, booking, client id), the trip-level one included.
select lives_ok($$ select pg_temp.ev('arrived', 'driver_tap', null, '{}', 'a3800000-0000-4000-8000-000000000001') $$,
  'a trip-level tap with a client id');
select lives_ok($$ select pg_temp.ev('arrived', 'driver_tap', 'a3300000-0000-4000-8000-000000000001', '{}',
    'a3800000-0000-4000-8000-000000000001') $$, 'the same tap''s row for a booking');
select throws_ok($$ select pg_temp.ev('arrived', 'driver_tap', null, '{}', 'a3800000-0000-4000-8000-000000000001') $$,
  '23505', null, 'a replayed trip-level tap is a duplicate (nulls not distinct)');
select throws_ok($$ select pg_temp.ev('arrived', 'driver_tap', 'a3300000-0000-4000-8000-000000000001', '{}',
    'a3800000-0000-4000-8000-000000000001') $$, '23505', null, 'and so is a replayed booking row');
select lives_ok($$ select pg_temp.ev('arrived', 'driver_tap', null) $$, 'rows without a client id never clash');

-- 8. Append-only, even for the owner; no client writes.
select throws_ok($$ update public.arrival_events set kind = 'boarded' where kind = 'arrived' $$, 'PT403', null,
  'an update is refused, even for the owner');
select throws_ok($$ delete from public.arrival_events where kind = 'arrived' $$, 'PT403', null, 'and so is a delete');
select throws_ok($$ truncate public.arrival_events $$, 'PT403', null, 'and a truncate');
select is((select count(*)::int from unnest(array['insert', 'update', 'delete', 'truncate']) as p
    where has_table_privilege('authenticated', 'public.arrival_events', p)
       or has_table_privilege('anon', 'public.arrival_events', p)), 0, 'no client writes (CLAUDE.md, 02 DM-2)');
select is(has_table_privilege('anon', 'public.arrival_events', 'select'), false, 'anon reads nothing');
select policies_are('public', 'arrival_events', array['arrival_events_select'], 'one policy, the read');

-- 9. Who reads which events (02 §6.10.2), on the fixtures AE1..AE3 and the rows above.
select tests.authenticate_as('U-ACC');
select is((select count(*)::int from public.arrival_events where booking_id = 'a3300000-0000-4000-8000-000000000002'),
  0, 'U-ACC reads nothing of a co-passenger''s booking (bx)');
select ok((select count(*) from public.arrival_events where booking_id is null) > 0,
  'U-ACC reads T1''s trip-level events');
reset role;
select tests.authenticate_as('U-CXL');
select is((select count(*)::int from public.arrival_events where booking_id is null), 0,
  'U-CXL, cancelled, reads no trip-level event');
select is((select count(*)::int from public.arrival_events where booking_id = 'a3300000-0000-4000-8000-000000000002'),
  1, 'but still their own booking''s');
reset role;
select tests.authenticate_as('U-REQ');
select is((select count(*)::int from public.arrival_events), 0, 'U-REQ, a requester, reads nothing');
reset role;

select * from finish();
rollback;
