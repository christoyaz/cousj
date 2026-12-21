-- B32 parts 1a and 1b (02 §6.4.1, §4; 03 §3.3, §1.5, DL-11; 08 V-3): the passenger_requests table, its keys, CHECKs,
-- RLS and grants (1a), then posting a pin (1b, below); the per-persona reads are the generated rls and rpc tests. Fictitious
-- people, public corners; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(71);
set local search_path = "$user", public, extensions;

-- An insert of one pin as the table owner, U-PIN's to CST in three days at 08:00, with one column's text replaced.
create function pg_temp.pin_sql(p_column text default null, p_value text default null) returns text
language sql stable as $$
  select format($s$insert into public.passenger_requests (passenger_id, campus_id, direction, pin, pin_label,
      time_kind, local_date, local_time, needed_at, expires_at, status, matched_booking_id, note)
    select p.user_id, c.id, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
    from tests.personas as p, public.campuses as c where p.code = 'U-PIN' and c.code = 'CST'$s$,
    case when p_column = 'direction' then p_value else $v$'to_campus'$v$ end,
    case when p_column = 'pin' then p_value else $v$'SRID=4326;POINT(35.5951 33.9235)'$v$ end,
    case when p_column = 'pin_label' then p_value else $v$'Jal el Dib roundabout'$v$ end,
    case when p_column = 'time_kind' then p_value else $v$'arrive_by'$v$ end,
    case when p_column = 'local_date' then p_value else $v$(now() at time zone 'Asia/Beirut')::date + 3$v$ end,
    t.v,
    case when p_column = 'needed_at' then p_value
      else format($v$((now() at time zone 'Asia/Beirut')::date + 3 + %s) at time zone 'Asia/Beirut'$v$, t.v) end,
    case when p_column = 'expires_at' then p_value else format($v$((now() at time zone 'Asia/Beirut')::date + 3 + %s)
      at time zone 'Asia/Beirut' - interval '15 minutes'$v$, t.v) end,
    case when p_column = 'status' then p_value else $v$'open'$v$ end,
    case when p_column = 'matched_booking_id' then p_value else 'null' end,
    case when p_column = 'note' then p_value else 'null' end)
  from (select case when p_column = 'local_time' then p_value else $v$time '08:00'$v$ end as v) as t
$$;

-- The schema: the table, its enums and columns (02 §6.4.1, §4).
select has_table('public', 'passenger_requests', 'passenger_requests exists (02 §6.4.1)');
select enum_has_labels('public', 'passenger_request_status', array['open', 'matched', 'cancelled', 'expired'],
  'passenger_request_status has 03 §3.3''s four states');
select enum_has_labels('public', 'time_kind', array['arrive_by', 'depart_at'], 'time_kind has its two labels');
select columns_are('public', 'passenger_requests', array['id', 'passenger_id', 'campus_id', 'direction', 'pin',
  'pin_label', 'time_kind', 'local_date', 'local_time', 'needed_at', 'note', 'status', 'matched_booking_id',
  'expires_at', 'created_at', 'updated_at'], 'its columns are 02 §6.4.1''s, no more');
select col_type_is('public', 'passenger_requests', 'pin', 'extensions', 'geography(Point,4326)',
  'the pin is a geography point (02 §1.2)');
select col_default_is('public', 'passenger_requests', 'status', 'open'::public.passenger_request_status,
  'a pin starts open (03 §3.3)');
select is((select array_agg(format('%s>%s:%s', a.attname, c.confrelid::regclass, c.confdeltype) order by a.attname)
           from pg_constraint as c join pg_attribute as a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
           where c.conrelid = 'public.passenger_requests'::regclass and c.contype = 'f'),
  array['campus_id>campuses:r', 'matched_booking_id>bookings:n', 'passenger_id>profiles:c'],
  'its keys: a campus (restrict), a matched booking (set null), its owner (cascade)');

-- 02 §6.4.1's keys: the owner's open pins (the cap), the pin, the match prefilter, the expiry job; and the owner's list.
select indexes_are('public', 'passenger_requests', array['passenger_requests_pkey',
  'passenger_requests_open_owner_idx', 'passenger_requests_open_pin_idx', 'passenger_requests_open_match_idx',
  'passenger_requests_open_expiry_idx', 'passenger_requests_owner_created_idx'], 'its keys are 02 §6.4.1''s');
select is((select indexdef ~ 'USING gist \(pin\) WHERE \(status = ''open''' from pg_indexes
           where schemaname = 'public' and indexname = 'passenger_requests_open_pin_idx'), true,
  'the pin key is a GiST on the open pins only');
select has_trigger('public', 'passenger_requests', 'passenger_requests_touch', 'updated_at follows each change');

-- RLS on, the owner's policy alone, and no client write (02 DM-1, DM-2; 08 V-3).
select is((select relrowsecurity from pg_class where oid = 'public.passenger_requests'::regclass), true,
  'RLS is on (02 DM-1)');
select policies_are('public', 'passenger_requests', array['passenger_requests_select'],
  'one policy: the owner''s SELECT and the inviting driver''s branch (B32 part 3a)');
select is((select qual from pg_policies where schemaname = 'public' and tablename = 'passenger_requests'),
  '((passenger_id = ( SELECT auth.uid() AS uid)) OR private.rls_pin_inviter(id))',
  'the policy reads the caller from auth.uid() only (the inviting driver''s branch is part 3a)');
select is((select count(*)::int from information_schema.column_privileges where table_schema = 'public'
             and table_name = 'passenger_requests' and grantee in ('authenticated', 'anon', 'PUBLIC')
             and privilege_type in ('INSERT', 'UPDATE')) + (select count(*)::int from information_schema.role_table_grants
           where table_schema = 'public' and table_name = 'passenger_requests' and grantee in ('authenticated', 'anon')
             and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')), 0, 'no client writes a pin, any column');
select is((select count(*)::int from information_schema.role_table_grants
           where table_schema = 'public' and table_name = 'passenger_requests' and grantee = 'anon'), 0,
  'anon has no grant on pins (02 DM-2)');
select ok(not has_table_privilege('service_role', 'public.passenger_requests', 'insert,update,delete'),
  'service_role writes no pin directly');

-- The CHECKs, as the table owner (the RPCs of part 1b check first and answer with 03 §1.3's codes).
select lives_ok(pg_temp.pin_sql('local_time', $v$time '05:00'$v$) || '; ' || pg_temp.pin_sql('local_time', $v$time '22:59'$v$)
  || '; ' || pg_temp.pin_sql(), 'a well-formed pin is stored, at 08:00 and at the window''s ends');
select lives_ok(replace(replace(pg_temp.pin_sql(), $v$'to_campus'$v$, $v$'from_campus'$v$), $v$'arrive_by'$v$,
  $v$'depart_at'$v$), 'a from-campus pin departs at its time');
select throws_ok(pg_temp.pin_sql('time_kind', $v$'depart_at'$v$), '23514',
  'new row for relation "passenger_requests" violates check constraint "passenger_requests_time_kind_chk"',
  'a to-campus pin is arrive_by, never depart_at (02 §6.4.1 CHECK)');
select throws_ok(pg_temp.pin_sql('direction', $v$'from_campus'$v$), '23514',
  'new row for relation "passenger_requests" violates check constraint "passenger_requests_time_kind_chk"',
  'a from-campus pin is depart_at, never arrive_by');
select throws_ok(pg_temp.pin_sql('local_time', $v$time '04:59'$v$), '23514',
  'new row for relation "passenger_requests" violates check constraint "passenger_requests_local_time_chk"',
  'a time before 05:00 is refused (02 §6.4.1 CHECK)');
select throws_ok(pg_temp.pin_sql('local_time', $v$time '23:00'$v$), '23514',
  'new row for relation "passenger_requests" violates check constraint "passenger_requests_local_time_chk"', 'a time after 22:59 is refused');
select throws_ok(pg_temp.pin_sql('needed_at',
    $v$((now() at time zone 'Asia/Beirut')::date + 3 + time '08:00') at time zone 'UTC'$v$), '23514',
  'new row for relation "passenger_requests" violates check constraint "passenger_requests_needed_chk"',
  'needed_at is the Beirut wall clock of its date and time, never another zone''s (03 §1.5)');
select throws_ok(pg_temp.pin_sql('expires_at',
    $v$((now() at time zone 'Asia/Beirut')::date + 3 + time '08:00') at time zone 'Asia/Beirut'$v$), '23514',
  'new row for relation "passenger_requests" violates check constraint "passenger_requests_expiry_chk"',
  'a pin expires before its needed time (DL-11)');
select throws_ok(pg_temp.pin_sql('status', $v$'matched'$v$), '23514',
  'new row for relation "passenger_requests" violates check constraint "passenger_requests_matched_chk"', 'a matched pin names its booking');
select throws_ok(pg_temp.pin_sql('pin_label', quote_literal(repeat('a', 121))), '23514',
  'new row for relation "passenger_requests" violates check constraint "passenger_requests_pin_label_chk"',
  'a label over 120 is refused (is_clean_text)');
select throws_ok(pg_temp.pin_sql('note', quote_literal(repeat('n', 201))), '23514',
  'new row for relation "passenger_requests" violates check constraint "passenger_requests_note_chk"',
  'a note over 200 is refused (is_clean_text)');


-- ===============================================================================================================
-- B32 part 1b, B (03 §3.3 PR-1, §4.4's create row, DL-11, DL-18; 08 §9.1, §14.2): a passenger posts a pin through
-- create_passenger_request (a removed pin is set cancelled directly here: cancel_passenger_request is part 1b, A, with
-- the owner's reads). PR-4's expiry is part 1c. The cases start from the fixtures alone: the CHECK cases' rows go.
delete from public.passenger_requests
where passenger_id = (select p.user_id from tests.personas as p where p.code = 'U-PIN')
  and id <> 'a3200000-0000-4000-8000-000000000002';

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

create function pg_temp.campus(p_code text) returns uuid
language sql stable as $$
  select c.id from public.campuses as c where c.code = p_code
$$;

-- The Beirut date p_days from today (03 §1.5).
create function pg_temp.day(p_days int) returns date
language sql stable as $$
  select (now() at time zone 'Asia/Beirut')::date + p_days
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

-- Runs a statement as a persona and keeps what it did (no rollback); the session goes back to postgres.
create function pg_temp.run(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  execute p_sql into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- 'ok', or the error's message, then its field or limit or rule when it names one.
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok'
    else concat_ws(' ', p ->> 'message', p #>> '{detail,field}', p #>> '{detail,rule}', p #>> '{detail,limit}') end
$$;

-- The call of create_passenger_request with every argument named; a null leaves the default.
create function pg_temp.post_sql(p_direction text default 'to_campus', p_campus text default 'CST',
  p_lat double precision default 33.9235, p_lng double precision default 35.5951,
  p_label text default 'Jal el Dib roundabout', p_days int default 2, p_time text default '08:00',
  p_note text default null, p_key uuid default null) returns text
language sql stable as $$
  select format($s$select public.create_passenger_request(p_direction => %L, p_campus_id => %L, p_pin_lat => %s,
    p_pin_lng => %s, p_pin_label => %L, p_local_date => %L::date, p_local_time => %L::time, p_note => %L,
    p_client_request_id => %L::uuid)$s$,
    p_direction, coalesce(pg_temp.campus(p_campus), '00000000-0000-4000-8000-000000000000'::uuid),
    coalesce(p_lat::text, 'null'), coalesce(p_lng::text, 'null'), p_label, pg_temp.day(p_days), p_time, p_note, p_key)
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- create_passenger_request: the happy path. U-PIN posts a pin to CST, arrive by 08:00 in two days.
create temp table posted on commit drop as
  select pg_temp.run('U-PIN', pg_temp.post_sql(p_note => '  Near the  bakery ', p_key => 'b3200000-0000-4000-8000-0000000000a1')) as r;
grant select on posted to public;
select ok((select r ? 'passenger_request_id' and r ? 'expires_at' from posted), 'it returns the pin''s id and expiry');
select is((select p.status::text from public.passenger_requests as p
           where p.id = (select (r ->> 'passenger_request_id')::uuid from posted)), 'open', 'the pin is open (PR-1)');
select is((select (p.campus_id = pg_temp.campus('CST') and p.direction = 'to_campus' and p.time_kind = 'arrive_by'
                   and p.passenger_id = pg_temp.uid('U-PIN'))
           from public.passenger_requests as p where p.id = (select (r ->> 'passenger_request_id')::uuid from posted)),
  true, 'one campus, one direction, arrive_by to a campus, the caller its owner (DL-18)');
select is((select p.needed_at from public.passenger_requests as p
           where p.id = (select (r ->> 'passenger_request_id')::uuid from posted)),
  (pg_temp.day(2) + time '08:00') at time zone 'Asia/Beirut', 'needed_at is the Beirut wall clock (03 §1.5)');
select is((select p.expires_at from public.passenger_requests as p
           where p.id = (select (r ->> 'passenger_request_id')::uuid from posted)),
  (pg_temp.day(2) + time '07:45') at time zone 'Asia/Beirut', 'it expires 15 min before its time (DL-11)');
select is((select p.note from public.passenger_requests as p
           where p.id = (select (r ->> 'passenger_request_id')::uuid from posted)),
  'Near the  bakery', 'the note is trimmed as a multi-line text (08 §15.2)');
select is((select st_astext(p.pin::geometry) from public.passenger_requests as p
           where p.id = (select (r ->> 'passenger_request_id')::uuid from posted)),
  'POINT(35.5951 33.9235)', 'the pin is kept as given, rounded to 5 decimals');
select is(pg_temp.run('U-PIN', pg_temp.post_sql(p_note => '  Near the  bakery ', p_key => 'b3200000-0000-4000-8000-0000000000a1')),
  (select r from posted), 'the same client request id returns the same answer (idempotent)');
select is((select count(*)::int from public.passenger_requests where passenger_id = pg_temp.uid('U-PIN')), 2,
  'and makes no second pin (R2, its fixture pin, and this one)');
select is(pg_temp.out(pg_temp.call('U-PIN', pg_temp.post_sql(p_lat => 33.9300, p_note => '  Near the  bakery ',
    p_key => 'b3200000-0000-4000-8000-0000000000a1'))), 'idempotency_key_reused',
  'the same id with another pin is refused, never answered with the first pin (03 §1, idempotency)');

-- From a campus: depart_at.
select is((pg_temp.call('U-PIN', pg_temp.post_sql(p_direction => 'from_campus', p_time => '17:30')) #>> '{ok,passenger_request_id}') is not null,
  true, 'a from-campus pin is accepted');

-- ---------------------------------------------------------------------------------------------------------------
-- create_passenger_request: the refusals, in order (the first failure wins).
select is(pg_temp.out(pg_temp.call('U-NEW', pg_temp.post_sql())), 'account_inactive', 'not onboarded: account_inactive');
select is(pg_temp.out(pg_temp.call('U-SUS', pg_temp.post_sql())), 'account_inactive', 'suspended: account_inactive');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_campus => 'NOPE'))), 'not_found campus_id',
  'a missing campus is not_found (campus)');
update public.campuses set active = false where code = 'CLN';
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_campus => 'CLN', p_lat => 34.30, p_lng => 35.80))),
  'not_found campus_id', 'an inactive campus is refused (02 §6.1 active rule)');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_direction => 'sideways'))), 'invalid_input direction one_of',
  'a direction outside the two');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_lat => null))), 'invalid_input pin lat_lng',
  'a pin without numbers');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_lat => 33.8660, p_lng => 35.5640))),
  'pin_out_of_area pin too_close', 'a pin under 1 km from the campus (04 E11)');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_lat => 48.85, p_lng => 2.35))),
  'pin_out_of_area pin outside_lebanon', 'a pin outside Lebanon');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_label => '   '))), 'invalid_input pin_label required',
  'a blank label');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_label => repeat('a', 81)))),
  'invalid_input pin_label max_length', 'a label over 80');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_note => repeat('n', 201)))),
  'invalid_input note max_length', 'a note over 200');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_time => '04:30'))),
  'invalid_input local_time local_time_window', 'a time outside the local window (DL-6)');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_days => -2))), 'horizon_exceeded local_date past',
  'a day in the past');
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_days => 60))), 'horizon_exceeded local_date horizon',
  'a day past the publish horizon');
-- A needed time whose expiry (request.expiry_before_departure before it) has passed is born expired: too_late,
-- with closed_at (DL-11). Built at any hour by raising the setting past two days (this file never commits, so the
-- registry's deferred cross-key rule never runs); the default case at the boundary is the time window's above.
update public.app_settings set value = '5760' where key = 'request.expiry_before_departure';
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql())), 'too_late',
  'a pin whose expiry has already passed is too_late (DL-11)');
select is((pg_temp.call('U-UNR', pg_temp.post_sql()) #>> '{detail,closed_at}')::timestamptz,
  (pg_temp.day(2) + time '08:00') at time zone 'Asia/Beirut' - interval '5760 minutes', 'closed_at is that expiry');
update public.app_settings set value = '15' where key = 'request.expiry_before_departure';
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_time => '22:59:59.9'))), 'ok',
  'the minute counts, not the seconds: 22:59:59.9 is 22:59');

-- DL-18: a live seat for the same need (same direction, same Beirut date, time within ±30 min, any campus).
-- U-ACC holds a confirmed seat on T1, to CST tomorrow, promised 07:55.
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.post_sql(p_days => 1, p_time => '08:20'))), 'booking_conflict',
  'a seat to a campus that day within 30 min of the need is a conflict');
select is(pg_temp.call('U-ACC', pg_temp.post_sql(p_days => 1, p_time => '08:20')) #>> '{detail,trip_id}',
  'a2800000-0000-4000-8000-000000000001', 'and names the seat''s trip, the caller''s own');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.post_sql(p_campus => 'CSM', p_lat => 33.9235, p_lng => 35.5951,
    p_days => 1, p_time => '07:30'))), 'booking_conflict', 'at any campus (DL-18)');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.post_sql(p_days => 1, p_time => '08:26'))), 'ok',
  'more than 30 min after the promise is another need');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.post_sql(p_direction => 'from_campus', p_days => 1, p_time => '08:00'))),
  'ok', 'the other direction is another need');
select is(pg_temp.out(pg_temp.call('U-CXL', pg_temp.post_sql(p_days => 1, p_time => '08:00'))), 'ok',
  'a cancelled seat holds nothing');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.post_sql(p_days => 1, p_time => '08:25'))), 'booking_conflict',
  'exactly 30 min after the promise is still the same need (the bound is inclusive)');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.post_sql(p_days => 2, p_time => '07:55'))), 'ok',
  'the same time on another Beirut date is another need');
-- From a campus the seat's departure counts: U-ACC also holds a seat on U-DRV's trip leaving CST tomorrow at 17:30.
insert into public.trips (occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  planned_arrival_at, window_end_at, seats_total)
values (pg_temp.day(1), pg_temp.uid('U-DRV'), pg_temp.campus('CST'), 'from_campus', 'SRID=4326;POINT(35.6267 33.9817)',
  'Kaslik', (pg_temp.day(1) + time '17:30') at time zone 'Asia/Beirut', (pg_temp.day(1) + time '17:55') at time zone 'Asia/Beirut',
  (pg_temp.day(1) + time '18:30') at time zone 'Asia/Beirut', 3);
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  edit_seq_seen)
select t.id, pg_temp.uid('U-ACC'), t.driver_id, 'confirmed', 'Jal el Dib roundabout', t.departure_at, t.window_end_at, 1
from public.trips as t where t.direction = 'from_campus' and t.occurrence_date = pg_temp.day(1)
  and t.driver_id = pg_temp.uid('U-DRV');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.post_sql(p_direction => 'from_campus', p_days => 1, p_time => '17:55'))),
  'booking_conflict', 'from a campus, a seat leaving within 30 min of the need is a conflict (its departure, not its arrival)');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.post_sql(p_direction => 'from_campus', p_days => 1, p_time => '18:05'))),
  'ok', 'and 35 min after its departure is another need, though the seat''s drive ends at 17:55');

-- The caps: 5 open (pin.max_open_per_passenger), then 10 created a day (pin.max_created_per_day).
do $$
begin
  for i in 1..4 loop
    perform pg_temp.run('U-UNR', pg_temp.post_sql(p_days => 1 + i));
  end loop;
end;
$$;
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_days => 6))), 'ok', 'the fifth open pin is allowed');
select pg_temp.run('U-UNR', pg_temp.post_sql(p_days => 6));
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_days => 6, p_time => '09:00'))), 'rate_limited pin.max_open_per_passenger',
  'the sixth open pin is refused, naming the setting (08 §9.1)');
update public.passenger_requests set status = 'cancelled'
where id = (select id from public.passenger_requests where passenger_id = pg_temp.uid('U-UNR') and status = 'open'
            order by created_at limit 1);
select is(pg_temp.out(pg_temp.call('U-UNR', pg_temp.post_sql(p_days => 6, p_time => '09:00'))), 'ok',
  'a removed pin frees its slot: only open pins count');
update public.app_settings set value = '3' where key = 'pin.max_created_per_day';
select is(pg_temp.out(pg_temp.call('U-PAST', pg_temp.post_sql(p_days => 2))), 'ok', 'the daily cap counts creations');
select pg_temp.run('U-PAST', pg_temp.post_sql(p_days => 2));
select pg_temp.run('U-PAST', pg_temp.post_sql(p_days => 3));
update public.passenger_requests set status = 'cancelled'
where id = (select id from public.passenger_requests where passenger_id = pg_temp.uid('U-PAST') order by created_at limit 1);
select pg_temp.run('U-PAST', pg_temp.post_sql(p_days => 4));
select is(pg_temp.call('U-PAST', pg_temp.post_sql(p_days => 5)) ->> 'message', 'rate_limited',
  'past pin.max_created_per_day a Beirut day, even with pins removed (08 §14.2)');

-- Last, since a trip never goes back to scheduled: T1 boards and U-ACC's seat with it.
update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set status = 'boarded' where id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.post_sql(p_days => 1, p_time => '08:00'))), 'booking_conflict',
  'a boarded seat on a boarding trip still holds the need');

select * from finish();
rollback;
