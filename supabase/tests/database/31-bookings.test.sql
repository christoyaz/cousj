-- B33 part 1a, the bookings table (design 02 §4, §6.3.4, §6.4.2, §6.4.3, §6.4.5, §9, §12.1, §12.3 T-TRANS-*; 03
-- §3.5): public.bookings with this part's Core columns, its CHECKs, the live-booking key and the passenger's
-- overlap exclusion, the status edges of 02 §9 (without X6's awaiting_funds); trip_stops.booking_id and the
-- pickup ⇔ booking rule; ride_requests' booking and quote columns; route_quotes.subject_request_id; and the
-- fixtures B1, U-CXL's cancelled booking and Q1. Who reads which row is the generated matrix
-- (supabase/tests/rls/public.bookings.test.sql); the links and get_trip's passenger come with part 1b. Fictitious
-- people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(72);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement in a subtransaction that is always rolled back: 'ok', or the SQLSTATE.
create function pg_temp.state(p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
begin
  begin
    execute p_sql;
    raise exception using errcode = 'P0U01', message = 'undo';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  return case when v_state = 'P0U01' then 'ok' else v_state end;
end;
$$;

-- Runs two statements in one subtransaction that is always rolled back: 'ok', or the SQLSTATE of the first
-- that raises.
create function pg_temp.state2(p_a text, p_b text) returns text
language plpgsql as $$
declare
  v_state text;
begin
  begin
    execute p_a;
    execute p_b;
    raise exception using errcode = 'P0U01', message = 'undo';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  return case when v_state = 'P0U01' then 'ok' else v_state end;
end;
$$;

-- An insert into bookings as the owner: U-PIN's confirmed seat on T2, its window T2's, with the named columns
-- replaced by the given SQL expressions.
create function pg_temp.bk(p_over jsonb default '{}') returns text
language sql stable as $$
  select format(
    'insert into public.bookings (trip_id, passenger_id, driver_id, ride_request_id, status, status_before_dispute, '
    || 'pickup_label, window_start_at, window_end_at, edit_seq_seen, cancelled_at) values '
    || '(%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)',
    coalesce(p_over ->> 'trip_id', '''a2800000-0000-4000-8000-000000000002'''),
    coalesce(p_over ->> 'passenger_id', quote_literal(pg_temp.uid('U-PIN'))),
    coalesce(p_over ->> 'driver_id', quote_literal(pg_temp.uid('U-DRV'))),
    coalesce(p_over ->> 'ride_request_id', 'null'),
    coalesce(p_over ->> 'status', '''confirmed'''),
    coalesce(p_over ->> 'status_before_dispute', 'null'),
    coalesce(p_over ->> 'pickup_label', '''Zouk Mosbeh roundabout'''),
    coalesce(p_over ->> 'window_start_at', '(select departure_at from public.trips where id = ''a2800000-0000-4000-8000-000000000002'')'),
    coalesce(p_over ->> 'window_end_at', '(select window_end_at from public.trips where id = ''a2800000-0000-4000-8000-000000000002'')'),
    coalesce(p_over ->> 'edit_seq_seen', '1'),
    coalesce(p_over ->> 'cancelled_at', 'null'))
$$;

-- 1. The table (02 §6.4.5): its columns, RLS, the one select policy and grant, no client write.
select has_table('public', 'bookings', 'public.bookings exists');
select enum_has_labels('public', 'booking_status', array['confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show',
  'disputed', 'cancelled_by_passenger', 'cancelled_by_driver', 'cancelled_by_system'],
  'booking_status (02 §4), without X6''s awaiting_funds');
select columns_are('public', 'bookings', array['id', 'trip_id', 'passenger_id', 'driver_id', 'ride_request_id', 'status',
  'status_before_dispute', 'pickup_stop_id', 'pickup_label', 'pickup_offset_s', 'window_start_at', 'window_end_at',
  'confirmed_at', 'edit_seq_seen', 'free_cancel_until', 'cancelled_at', 'leg_duration_s', 'payment_mode', 'currency',
  'rules_snapshot', 'created_at', 'updated_at', 'at_pickup_at', 'boarded_at', 'completed_at', 'arrival_source',
  'absent_marked_at', 'driver_no_show_reported_at', 'cancel_reason_code', 'cancel_reason_text', 'cancel_lead_s',
  'late_cancel', 'pickup_code_at', 'late_by_s', 'series_booking_id', 'direct_distance_m', 'price_locked_minor',
  'pricing_settings_version', 'fuel_price_id', 'electricity_price_id', 'fx_rate_id', 'price_final_minor', 'price_counted'],
  'this part''s Core columns, B38 part 1a''s trip-day ones (34-trip-day-columns), B36''s cancellation ones (36-cancel), B38''s pickup_code_at (41-pickup-code), B38c''s late_by_s (57-late-marks), B37''s series_booking_id (83-series-bookings), X3''s direct_distance_m (82-impact-records) and price columns (98-seat-price-triggers, 101-seat-settlement)');
select col_type_is('public', 'bookings', 'status', 'booking_status', 'status is a booking_status');
select col_default_is('public', 'bookings', 'status', 'confirmed', 'a booking starts confirmed');
select col_type_is('public', 'bookings', 'currency', 'character(3)', 'currency is char(3)');
select is((select row(b.payment_mode, b.currency, b.rules_snapshot)::text
    from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'), '(none,USD,{})',
  'B1 takes the defaults: no payment, USD, an empty rules snapshot');
select col_default_is('public', 'bookings', 'confirmed_at', 'now()', 'confirmed_at defaults to now() (the fixture sets its own)');
select is((select relrowsecurity from pg_catalog.pg_class where oid = 'public.bookings'::regclass), true, 'RLS is on');
select policies_are('public', 'bookings', array['bookings_select'], 'one policy, bookings_select');
select is((select count(*)::int from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'bookings'
    and cmd = 'SELECT' and roles = '{authenticated}'), 1, 'for SELECT, to authenticated');
select is((select bool_and(has_column_privilege('authenticated', 'public.bookings', c.attname, 'select'))
    from pg_catalog.pg_attribute as c where c.attrelid = 'public.bookings'::regclass and c.attnum > 0 and not c.attisdropped),
  true, 'every column is granted to authenticated for select (02 §6.4.5)');
select is((select bool_or(has_table_privilege(r, 'public.bookings', p)) from unnest(array['anon', 'authenticated']) as r,
    unnest(array['insert', 'update', 'delete', 'truncate']) as p), false, 'no client write, for anon or authenticated');
select is(has_table_privilege('anon', 'public.bookings', 'select'), false, 'anon reads nothing');

-- The CHECKs (02 §6.4.5).
select is(pg_temp.state(pg_temp.bk()), 'ok', 'a confirmed booking is accepted');
select is((select array_agg(pg_temp.state(pg_temp.bk(jsonb_build_object('passenger_id', 'null', 'status', quote_literal(s),
      'status_before_dispute', case when s = 'disputed' then '''completed''' else 'null' end,
      'cancelled_at', case when s like 'cancelled%' then 'now()' else 'null' end))) order by s)
    from unnest(enum_range(null::public.booking_status)::text[]) as s),
  (select array_agg(case when s in ('confirmed', 'boarded', 'disputed') then '23514' else 'ok' end order by s)
    from unnest(enum_range(null::public.booking_status)::text[]) as s),
  'the passenger may be null only once the seat is over: completed, a no-show either way or cancelled (02 §6.4.5)');
select is(pg_temp.state(pg_temp.bk('{"status": "''disputed''"}')), '23514', 'a dispute keeps the state it came from');
select is(pg_temp.state(pg_temp.bk('{"status": "''disputed''", "status_before_dispute": "''completed''"}')), 'ok',
  'with it, accepted');
select is(pg_temp.state(pg_temp.bk('{"status_before_dispute": "''completed''"}')), '23514',
  'and no other state carries one');
select is(pg_temp.state(pg_temp.bk('{"status": "''cancelled_by_driver''"}')), '23514', 'a cancellation has its instant');
select is(pg_temp.state(pg_temp.bk('{"cancelled_at": "now()"}')), '23514', 'and only a cancellation');
select is(pg_temp.state(pg_temp.bk('{"status": "''cancelled_by_system''", "cancelled_at": "now()"}')), 'ok',
  'a system cancellation with its instant');
select is(pg_temp.state(pg_temp.bk('{"window_end_at": "now() - interval ''1 day''", "window_start_at": "now()"}')), '23514',
  'a window ends after it starts (the exclusion''s range)');
select is(pg_temp.state(pg_temp.bk('{"pickup_label": "''''"}')), '23514', 'an empty pickup label is refused');
select is(pg_temp.state(pg_temp.bk('{"trip_id": "gen_random_uuid()"}')), '23503', 'a booking is on a real trip');

-- The keys (02 §6.4.5): one live seat per member and trip; no two live bookings of one member that overlap.
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, edit_seq_seen)
select t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed', 'Zouk Mosbeh roundabout', t.departure_at, t.window_end_at, 1
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
select is(pg_temp.state(pg_temp.bk('{"window_start_at": "now() + interval ''20 days''", "window_end_at": "now() + interval ''20 days 1 hour''"}')),
  '23505', 'a second live seat on the same trip, even in another window, is refused');
select is(pg_temp.state(pg_temp.bk('{"status": "''cancelled_by_passenger''", "cancelled_at": "now()"}')), 'ok',
  'a cancelled one beside it is not');
select is(pg_temp.state(pg_temp.bk(jsonb_build_object('trip_id', '''a2800000-0000-4000-8000-000000000001''',
    'window_start_at', '(select departure_at from public.trips where id = ''a2800000-0000-4000-8000-000000000001'')',
    'window_end_at', '(select window_end_at from public.trips where id = ''a2800000-0000-4000-8000-000000000001'')'))), 'ok',
  'a live seat on another trip whose window does not meet it is');
select is(pg_temp.state(pg_temp.bk(jsonb_build_object('trip_id', '''a2800000-0000-4000-8000-000000000001''',
    'window_start_at', '(select departure_at + interval ''10 minutes'' from public.trips where id = ''a2800000-0000-4000-8000-000000000002'')',
    'window_end_at', '(select window_end_at + interval ''10 minutes'' from public.trips where id = ''a2800000-0000-4000-8000-000000000002'')'))),
  '23P01', 'one whose window meets it is the exclusion''s (no double booking)');
select is(pg_temp.state(pg_temp.bk(jsonb_build_object('trip_id', '''a2800000-0000-4000-8000-000000000001''',
    'status', '''cancelled_by_passenger''', 'cancelled_at', 'now()',
    'window_start_at', '(select departure_at from public.trips where id = ''a2800000-0000-4000-8000-000000000002'')'))),
  'ok', 'a cancelled booking never takes part in the exclusion');
select is(pg_temp.state2(
    pg_temp.bk(jsonb_build_object('passenger_id', quote_literal(pg_temp.uid('U-UNR')),
      'ride_request_id', '''a3100000-0000-4000-8000-000000000001''')),
    pg_temp.bk(jsonb_build_object('passenger_id', quote_literal(pg_temp.uid('U-PAST')),
      'ride_request_id', '''a3100000-0000-4000-8000-000000000001'''))),
  '23505', 'one booking per ride request');
select is(pg_temp.state('delete from public.trips where id = ''a2800000-0000-4000-8000-000000000001'''), '23503',
  'a trip with bookings cannot be deleted (restrict; the 12-month pseudonymisation keeps it)');
select is((select jsonb_object_agg(indexname, regexp_replace(indexdef, '^.* USING btree ', '')) from pg_catalog.pg_indexes
    where schemaname = 'public' and tablename = 'bookings' and indexname <> 'bookings_pkey' and indexname not like '%no_overlap'
      and indexname <> 'bookings_ride_request_key'),
  jsonb_build_object(
    'bookings_live_key', '(trip_id, passenger_id) WHERE (status = ANY (ARRAY[''confirmed''::booking_status, ''boarded''::booking_status]))',
    'bookings_passenger_idx', '(passenger_id, status, window_start_at)',
    'bookings_driver_idx', '(driver_id, status, window_start_at)',
    'bookings_trip_status_idx', '(trip_id, status)',
    'bookings_trip_passenger_idx', '(trip_id, passenger_id)',
    'bookings_passenger_trip_idx', '(passenger_id, trip_id)',
    'bookings_clock_idx', '(status, window_start_at) WHERE (status = ANY (ARRAY[''confirmed''::booking_status, ''boarded''::booking_status]))',
    'bookings_series_booking_idx', '(series_booking_id)',
    'bookings_pricing_settings_idx', '(pricing_settings_version)', 'bookings_fuel_price_idx', '(fuel_price_id)',
    'bookings_electricity_price_idx', '(electricity_price_id)', 'bookings_fx_rate_idx', '(fx_rate_id)'),
  'the live-seat key, the indexes of 02 §6.4.5 and of X3''s price rows, with their columns and the live predicate (series_booking_id is B37''s)');
select is((select indexdef ~ '^CREATE UNIQUE' from pg_catalog.pg_indexes where indexname = 'bookings_live_key'), true,
  'the live-seat key is unique');
-- Round 1: a boarded seat is live too, for the key and the exclusion; a completed or a no-show one for neither.
delete from public.bookings where passenger_id = pg_temp.uid('U-PIN');
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, edit_seq_seen)
select t.id, pg_temp.uid('U-PIN'), t.driver_id, 'boarded', 'Zouk Mosbeh roundabout', t.departure_at, t.window_end_at, 1
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
select is(pg_temp.state(pg_temp.bk('{"window_start_at": "now() + interval ''20 days''", "window_end_at": "now() + interval ''20 days 1 hour''"}')),
  '23505', 'beside a boarded seat, a second live seat on the same trip is refused');
select is(pg_temp.state(pg_temp.bk(jsonb_build_object('trip_id', '''a2800000-0000-4000-8000-000000000001''',
    'window_start_at', '(select departure_at + interval ''10 minutes'' from public.trips where id = ''a2800000-0000-4000-8000-000000000002'')',
    'window_end_at', '(select window_end_at + interval ''10 minutes'' from public.trips where id = ''a2800000-0000-4000-8000-000000000002'')'))),
  '23P01', 'and one on another trip whose window meets it');
select is(array[pg_temp.state(pg_temp.bk('{"status": "''completed''"}')), pg_temp.state(pg_temp.bk('{"status": "''no_show''"}')),
    pg_temp.state(pg_temp.bk(jsonb_build_object('trip_id', '''a2800000-0000-4000-8000-000000000001''', 'status', '''completed''',
      'window_start_at', '(select departure_at from public.trips where id = ''a2800000-0000-4000-8000-000000000002'')')))],
  array['ok', 'ok', 'ok'], 'a completed or no-show seat beside it is neither (outside both predicates)');
delete from public.bookings where passenger_id = pg_temp.uid('U-PIN');
-- Round 1: the foreign keys' actions (02 §6.4.5, §6.4.3, §6.3.4): restrict for the trip, set null for the people,
-- the request and the stop, cascade for a stop's booking.
select is((select jsonb_object_agg(c.conrelid::regclass::text || '.' || a.attname, c.confdeltype::text)
    from pg_catalog.pg_constraint as c
    join pg_catalog.pg_attribute as a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and ((c.conrelid = 'public.bookings'::regclass)
      or (c.conrelid in ('public.ride_requests'::regclass, 'public.trip_stops'::regclass) and a.attname = 'booking_id'))),
  '{"bookings.trip_id": "r", "bookings.passenger_id": "n", "bookings.driver_id": "n", "bookings.ride_request_id": "n",
    "bookings.pickup_stop_id": "n", "ride_requests.booking_id": "n", "trip_stops.booking_id": "c", "bookings.series_booking_id": "n",
    "bookings.pricing_settings_version": "r", "bookings.fuel_price_id": "r", "bookings.electricity_price_id": "r",
    "bookings.fx_rate_id": "r"}'::jsonb,
  'restrict to the trip, set null for the people, the request, the stop and the standing booking, cascade for a stop''s booking');

-- 2. The related columns and CHECKs (02 §6.3.4, §6.4.2, §6.4.3).
select col_type_is('public', 'trip_stops', 'booking_id', 'uuid', 'trip_stops.booking_id');
select is(has_column_privilege('authenticated', 'public.trip_stops', 'booking_id', 'select'), false,
  'trip_stops.booking_id is not granted to members (02 §6.3.4)');
create temp table spare as
  select gen_random_uuid() as id;
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  edit_seq_seen, cancelled_at)
select s.id, 'a2800000-0000-4000-8000-000000000002', pg_temp.uid('U-UNR'), pg_temp.uid('U-DRV'), 'cancelled_by_passenger',
  'Zouk Mosbeh roundabout', now(), now() + interval '1 hour', 1, now() from spare as s;
select is(pg_temp.state('insert into public.trip_stops (trip_id, seq, kind, label) values '
  || '(''a2800000-0000-4000-8000-000000000002'', 2, ''pickup'', ''Zouk'')'), '23514', 'a pickup without its booking is refused');
select is(pg_temp.state('insert into public.trip_stops (trip_id, seq, kind, label) values '
  || '(''a2800000-0000-4000-8000-000000000002'', 2, ''dropoff'', ''Zouk'')'), '23514', 'so is a drop-off without one');
select is(pg_temp.state(format('insert into public.trip_stops (trip_id, seq, kind, label, booking_id) values '
  || '(''a2800000-0000-4000-8000-000000000002'', 2, ''dropoff'', ''Zouk'', %L)', (select id from spare))), 'ok',
  'a drop-off with its booking is accepted');
select is(pg_temp.state(format('insert into public.trip_stops (trip_id, seq, kind, label, booking_id) values '
  || '(''a2800000-0000-4000-8000-000000000002'', 2, ''origin'', ''Again'', %L)', (select id from spare))), '23514',
  'an end never carries a booking');
select is(pg_temp.state(format('insert into public.trip_stops (trip_id, seq, kind, label, booking_id) values '
  || '(''a2800000-0000-4000-8000-000000000002'', 2, ''pickup'', ''Zouk'', %L), '
  || '(''a2800000-0000-4000-8000-000000000002'', 3, ''pickup'', ''Zouk'', %L)', (select id from spare), (select id from spare))),
  '23505', 'one stop per booking');
-- B38 part 1c: B1's timeline row (AE2) holds the booking (append-only, so purged as the retention job does).
select set_config('cousj.retention_job', 'on', true);
delete from public.arrival_events where booking_id = 'a3300000-0000-4000-8000-000000000001';
select set_config('cousj.retention_job', '', true);
-- B72: and B1's Impact USJ figure (IR1, restrict too).
delete from public.impact_records where booking_id = 'a3300000-0000-4000-8000-000000000001';
-- B38 part 1d: and B1's dispute (DP1, restrict too).
delete from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001';
-- B75: and RA1, its planted rating (restrict too).
delete from public.ratings where booking_id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.state2('delete from public.bookings where id = ''a3300000-0000-4000-8000-000000000001''',
  'do $d$ begin if exists (select 1 from public.trip_stops where booking_id = ''a3300000-0000-4000-8000-000000000001'') '
  || 'then raise exception using errcode = ''P0002''; end if; end $d$'), 'ok', 'a booking''s stop goes with it (cascade)');
select columns_are('public', 'ride_requests', array['id', 'kind', 'trip_id', 'passenger_id', 'driver_id', 'scope',
  'pickup_point', 'pickup_label', 'note', 'status', 'closed_reason', 'expires_at', 'decided_at', 'created_at', 'updated_at',
  'booking_id', 'latest_quote_id', 'detour_m', 'detour_s', 'pickup_eta_at', 'campus_eta_at', 'breaks_promise',
  'passenger_request_id', 'invite_quote_id', 'weekly_weekday', 'price_seen_minor'],
  'ride_requests gains the booking, the latest quote''s numbers and B32''s pin and invite quote (02 §6.4.3)');
select col_not_null('public', 'ride_requests', 'breaks_promise', 'breaks_promise is not null');
select col_default_is('public', 'ride_requests', 'breaks_promise', 'false', 'and false by default');
select is(pg_temp.state('update public.ride_requests set status = ''accepted'' where id = ''a3100000-0000-4000-8000-000000000001'''),
  '23514', 'an accepted request names its booking');
select is(pg_temp.state(format('update public.ride_requests set status = ''accepted'', booking_id = %L '
  || 'where id = ''a3100000-0000-4000-8000-000000000001''', (select id from spare))), 'ok', 'with it, accepted');
select is(pg_temp.state('update public.ride_requests set booking_id = ''a3300000-0000-4000-8000-000000000001'' '
  || 'where id = ''a3100000-0000-4000-8000-000000000001'''), 'ok', 'a pending one may name one too (the accept writes both)');
select is(pg_temp.state2(format('update public.ride_requests set booking_id = %L where id = ''a3100000-0000-4000-8000-000000000001''',
    (select id from spare)),
  format('insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, pickup_label, expires_at, booking_id) '
    || 'select ''request'', t.id, %L, t.driver_id, ''Zouk'', t.departure_at - interval ''15 minutes'', %L from public.trips as t '
    || 'where t.id = ''a2800000-0000-4000-8000-000000000002''', pg_temp.uid('U-PAST'), (select id from spare))),
  '23505', 'two requests never name one booking (ride_requests_booking_key)');
select col_type_is('private', 'route_quotes', 'subject_request_id', 'uuid', 'route_quotes.subject_request_id (no FK, 02 §6.4.2)');
select is((select count(*)::int from pg_catalog.pg_constraint where conrelid = 'private.route_quotes'::regclass and contype = 'f'
    and conkey = array[(select attnum from pg_catalog.pg_attribute where attrelid = 'private.route_quotes'::regclass
      and attname = 'subject_request_id')]), 0, 'quotes are purged daily, so no FK');

-- 3. T-TRANS (02 §9): every bookings edge allowed, and a sample of the others refused. Each case is a fresh booking of U-PIN on
-- T2 in its from state, moved as the owner.
create function pg_temp.move(p_from text, p_to text) returns text
language sql as $$
  select pg_temp.state2(pg_temp.bk(jsonb_build_object('status', quote_literal(p_from),
      'status_before_dispute', case when p_from = 'disputed' then '''completed''' else 'null' end,
      'cancelled_at', case when p_from like 'cancelled%' then 'now()' else 'null' end)),
    format('update public.bookings set status = %L, status_before_dispute = %s, cancelled_at = %s '
      || 'where passenger_id = %L and trip_id = ''a2800000-0000-4000-8000-000000000002'' and status = %L',
      p_to, case when p_to = 'disputed' then quote_literal(p_from) else 'null' end,
      case when p_to like 'cancelled%' then 'now()' else 'null' end, pg_temp.uid('U-PIN'), p_from))
$$;
delete from public.bookings where passenger_id = pg_temp.uid('U-PIN');
select is(array[pg_temp.move('confirmed', 'boarded'), pg_temp.move('confirmed', 'completed'), pg_temp.move('confirmed', 'no_show'),
    pg_temp.move('confirmed', 'driver_no_show'), pg_temp.move('confirmed', 'disputed'),
    pg_temp.move('confirmed', 'cancelled_by_passenger'), pg_temp.move('confirmed', 'cancelled_by_driver'),
    pg_temp.move('confirmed', 'cancelled_by_system')],
  array['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok'], 'confirmed → each of its eight states');
select is(array[pg_temp.move('boarded', 'completed'), pg_temp.move('boarded', 'disputed'),
    pg_temp.move('boarded', 'cancelled_by_driver'), pg_temp.move('boarded', 'cancelled_by_system')],
  array['ok', 'ok', 'ok', 'ok'], 'boarded → completed, disputed, cancelled by the driver or the system');
select is(array[pg_temp.move('completed', 'disputed'), pg_temp.move('no_show', 'disputed'), pg_temp.move('driver_no_show', 'disputed')],
  array['ok', 'ok', 'ok'], 'completed, no_show and driver_no_show → disputed');
select is(array[pg_temp.move('disputed', 'completed'), pg_temp.move('disputed', 'no_show'), pg_temp.move('disputed', 'driver_no_show'),
    pg_temp.move('disputed', 'cancelled_by_system')],
  array['ok', 'ok', 'ok', 'ok'], 'disputed → completed, no_show, driver_no_show, cancelled by the system');
select is(pg_temp.move('boarded', 'cancelled_by_passenger'), 'PT409', 'boarded → cancelled by the passenger is refused');
select is(pg_temp.move('boarded', 'no_show'), 'PT409', 'boarded → no_show is refused');
select is(pg_temp.move('boarded', 'confirmed'), 'PT409', 'boarded → confirmed is refused');
select is(pg_temp.move('completed', 'confirmed'), 'PT409', 'completed → confirmed is refused');
select is(pg_temp.move('no_show', 'completed'), 'PT409', 'no_show → completed is refused (only through a dispute)');
select is(pg_temp.move('disputed', 'boarded'), 'PT409', 'disputed → boarded is refused');
select is(array[pg_temp.move('cancelled_by_passenger', 'confirmed'), pg_temp.move('cancelled_by_driver', 'disputed'),
    pg_temp.move('cancelled_by_system', 'completed')], array['PT409', 'PT409', 'PT409'], 'a cancellation is terminal');
select is(pg_temp.state2('update public.bookings set updated_at = now() - interval ''1 day'' '
  || 'where id = ''a3300000-0000-4000-8000-000000000001''',
  'do $d$ begin if (select updated_at < now() - interval ''1 hour'' from public.bookings '
  || 'where id = ''a3300000-0000-4000-8000-000000000001'') then raise exception using errcode = ''P0002''; end if; end $d$'), 'ok',
  'updated_at is touched on every update');

-- 4. The fixtures (02 §12.1): B1, U-ACC's confirmed seat on T1 with its live pickup at seq 1 and the campus at
-- seq 2; U-CXL's booking cancelled 1 h ago with its removed pickup; T1 with one seat booked at route version 2;
-- Q1, an insert quote for RQ1.
select is((select row(b.trip_id, b.passenger_id = pg_temp.uid('U-ACC'), b.driver_id = pg_temp.uid('U-DRV'), b.status,
    b.ride_request_id is null, s.seq, s.kind, s.status, s.owner_id = pg_temp.uid('U-ACC'), s.booking_id = b.id,
    s.promised_at is not null, b.pickup_label = s.label, b.window_start_at = t.departure_at, b.window_end_at = t.window_end_at)::text
  from public.bookings as b join public.trip_stops as s on s.id = b.pickup_stop_id join public.trips as t on t.id = b.trip_id
  where b.id = 'a3300000-0000-4000-8000-000000000001'),
  '(a2800000-0000-4000-8000-000000000001,t,t,confirmed,t,1,pickup,pending,t,t,t,t,t,t)',
  'B1: U-ACC''s confirmed seat on T1, its live pickup at seq 1 with a promised time, the window T1''s');
select is((select string_agg(s.seq || ' ' || s.kind || ' ' || s.status, ', ' order by s.status, s.seq)
    from public.trip_stops as s where s.trip_id = 'a2800000-0000-4000-8000-000000000001'),
  '0 origin pending, 1 pickup pending, 2 destination pending, 1 pickup removed', 'T1''s stops: start, B1''s pickup, campus; and the removed one');
select is((select row(t.seats_booked, t.route_version, t.edit_seq)::text from public.trips as t
    where t.id = 'a2800000-0000-4000-8000-000000000001'), '(1,2,1)', 'T1: one seat booked, route version 2, no edit');
select is((select row(b.passenger_id = pg_temp.uid('U-CXL'), b.status, b.cancelled_at between now() - interval '61 minutes'
      and now() - interval '59 minutes', s.status, s.owner_id = pg_temp.uid('U-CXL'))::text
    from public.bookings as b join public.trip_stops as s on s.booking_id = b.id
    where b.id = 'a3300000-0000-4000-8000-000000000002'), '(t,cancelled_by_passenger,t,removed,t)',
  'U-CXL''s booking, cancelled by the passenger 1 h ago, with its removed pickup');
select is((select row(q.mode, q.trip_id, q.route_version, q.subject_request_id, q.requested_by = pg_temp.uid('U-DRV'), q.expires_at > now())::text
    from private.route_quotes as q where q.id = 'a1500000-0000-4000-8000-000000000002'),
  '(insert,a2800000-0000-4000-8000-000000000001,2,a3100000-0000-4000-8000-000000000001,t,t)',
  'Q1: U-DRV''s insert quote for RQ1 on T1 at route version 2, still valid');

select * from finish();
rollback;
