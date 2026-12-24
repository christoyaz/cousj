-- B44 (design 06 §9.8, §10; 03 §3.2, §4.12; 02 §6.2.3; 08 §13): the calendar calls of the console,
-- admin_list_holidays, admin_upsert_holiday (dry run and p_cancel_booked) and admin_delete_holiday. Who may execute
-- them is the generated matrix; this file proves what they do. Every date is relative to today in Asia/Beirut: T1
-- is U-DRV's trip to CST tomorrow (U-ACC booked, U-REQ waiting), T2 their trip to CSM the day after (nobody
-- booked), S1 their series. Fictitious personas; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(63);
set local search_path = "$user", public, extensions;
-- The fixtures below are written by hand as the owner, past the triggers; the calls run with them on again.
set local session_replication_role = replica;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.campus(p_code text) returns uuid
language sql stable as $$ select c.id from public.campuses as c where c.code = p_code $$;
-- Today in Beirut, and n days from it.
create function pg_temp.d(p_days int) returns date
language sql stable as $$ select (now() at time zone 'Asia/Beirut')::date + p_days $$;
-- One call as a persona (aal2 for staff): its result as jsonb, or {state, message, detail} when it raises.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code, false, false);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
    v := jsonb_build_object('state', v_state, 'message', v_message, 'detail', v_detail);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.save(p jsonb, p_cancel boolean default false, p_dry boolean default false,
  p_reason text default 'A reason of ten characters', p_as text default 'ADM') returns jsonb
language sql as $$
  select pg_temp.run_as(p_as, format('select public.admin_upsert_holiday(%L::jsonb, %L::boolean, %L, %L::boolean)',
    p, p_cancel, p_reason, p_dry))
$$;
create function pg_temp.del(p_id uuid, p_reason text default 'A reason of ten characters') returns jsonb
language sql as $$
  select pg_temp.run_as('ADM', format('select to_jsonb(public.admin_delete_holiday(%L::uuid, %L))', p_id, p_reason))
$$;
create function pg_temp.day(p_days int, p_over jsonb default '{}') returns jsonb
language sql stable as $$
  select jsonb_build_object('local_date', pg_temp.d(p_days), 'campus_id', null, 'name', 'Matrix holiday',
    'kind', 'public') || p_over
$$;
create function pg_temp.why(p_answer jsonb) returns text
language sql immutable as $$
  select coalesce(p_answer ->> 'message', '?') || ':' || coalesce(nullif(p_answer ->> 'detail', '')::jsonb ->> 'field', '')
    || ':' || coalesce(nullif(p_answer ->> 'detail', '')::jsonb ->> 'rule', '')
$$;
create function pg_temp.trip(p_n int) returns text
language sql stable as $$
  select concat_ws(' ', t.status, t.cancelled_by, t.cancel_reason_code, t.late_cancel)
  from public.trips as t where t.id = format('a2800000-0000-4000-8000-00000000000%s', p_n)::uuid
$$;
create function pg_temp.notes(p_user text, p_type text) returns int
language sql stable as $$
  select count(*)::int from public.notifications as n where n.user_id = pg_temp.uid(p_user) and n.type = p_type
$$;

delete from public.holidays; -- the seeded calendar and the fixture days: this file names its own dates
insert into public.holidays (id, local_date, campus_id, name, kind)
values ('a4400000-0000-4000-8000-000000000001', pg_temp.d(-30), null, 'A day already past', 'public');
set local session_replication_role = origin;
select coalesce(max(id), 0) as audit_before from private.audit_log \gset

-- 1. A dry run counts and writes nothing
create temp table dry as select pg_temp.save(pg_temp.day(1), false, true, null) as dto;
select is((select dto ->> 'existing_occurrences' || ' ' || (dto ->> 'booked_passengers') from dry), '1 1',
  'the dry run counts the trip and its booked passenger, and needs no reason');
select is((select count(*)::int from public.holidays), 1, 'and saves no row');
select is(pg_temp.trip(1), 'scheduled', 'and touches no trip');
select is((select count(*)::int from private.audit_log where id > :audit_before), 0, 'and writes no audit row');

-- 2. The refusals
select is(pg_temp.why(pg_temp.save(pg_temp.day(-1))), 'past_date::', 'a day before today is refused');
select is(pg_temp.save(pg_temp.day(-1), false, true) ->> 'state', 'PT409', 'by the dry run too');
select is(pg_temp.why(pg_temp.save(pg_temp.day(5, '{"extra": 1}'))), 'invalid_input:holiday:unknown_key', 'no other key');
select is(pg_temp.why(pg_temp.save(pg_temp.day(5) - 'name')), 'invalid_input:holiday:required_fields', 'a name is needed');
select is(pg_temp.why(pg_temp.save(pg_temp.day(5, '{"local_date": "2027-02-30"}'))), 'invalid_input:local_date:date',
  'the date must exist');
select is(pg_temp.why(pg_temp.save(pg_temp.day(5, '{"kind": "strike"}'))), 'invalid_input:kind:one_of_the_list', 'a kind of the list');
select is(pg_temp.why(pg_temp.save(pg_temp.day(5, '{"name": "ab"}'))), 'invalid_input:name:text_3_to_120', 'a name of 3 to 120');
select is(pg_temp.why(pg_temp.save(pg_temp.day(5, '{"source_url": "javascript:alert(1)"}'))), 'invalid_input:source_url:https_url',
  'a source is a web address');
select is(pg_temp.why(pg_temp.save(pg_temp.day(5, '{"source_url": "http://example.test/cal.pdf"}'))), 'invalid_input:source_url:https_url',
  'a source is https only (06 R-6)');
select is(pg_temp.save(pg_temp.day(5, jsonb_build_object('campus_id', gen_random_uuid()))) ->> 'message', 'not_found',
  'an unknown campus is not_found');
select is(pg_temp.save(pg_temp.day(5), false, false, 'short') ->> 'message', 'reason_required', 'a save needs a reason');
select is(pg_temp.save(pg_temp.day(5), false, false, 'A reason of ten characters', 'MOD') ->> 'message', 'forbidden',
  'a moderator saves nothing');
select is((select count(*)::int from public.holidays), 1, 'no refusal left a row');

-- 3. A holiday on T2's day: the empty trip is cancelled, no mark
create temp table made as select pg_temp.save(pg_temp.day(2)) as dto;
select is((select dto ->> 'name' || ' ' || (dto ->> 'kind') || ' ' || (dto ->> 'existing_occurrences') || ' '
  || (dto ->> 'booked_passengers') from made), 'Matrix holiday public 1 0', 'the answer is the row and the counts');
select is(pg_temp.trip(2), 'cancelled system holiday f', 'a trip with no booking is cancelled for the holiday, never late');
select is(pg_temp.notes('U-DRV', 'trip.cancelled'), 1, 'and its driver is told');
select is(pg_temp.trip(1), 'scheduled', 'a trip of another day is untouched');
select is((select count(*)::int from public.reliability_events where trip_id = 'a2800000-0000-4000-8000-000000000002'), 0,
  'no reliability mark');
select is((select string_agg(a.action || ':' || a.entity, ',' order by a.id) from private.audit_log as a
  where a.id > :audit_before), 'calendar.create:holiday,calendar.cancel_day:holiday',
  'audited as a create and, for the cancelled trip, a cancelled day');
select is((select count(*)::int from public.holidays where created_by is not null), 0,
  'the row members read names no staff member');
select is(pg_temp.why(pg_temp.save(pg_temp.day(2))), 'duplicate_holiday::', 'the same date and scope twice is refused');

-- 4. A closure of another campus on T1's day touches nothing
select is(pg_temp.save(pg_temp.day(1, jsonb_build_object('campus_id', pg_temp.campus('CSM'), 'kind', 'closure')), true)
  ->> 'existing_occurrences', '0', 'another campus''s closure finds no trip');
select is(pg_temp.trip(1), 'scheduled', 'T1, to CST, stays (T-CAMP-4)');

-- 5. A holiday on T1's day without the box: the booked trip stays and its driver is asked
select is(pg_temp.save(pg_temp.day(1)) ->> 'booked_passengers', '1', 'the booked passenger is counted');
select is(pg_temp.trip(1), 'scheduled', 'the booked trip is left to its driver');
select is(pg_temp.notes('U-DRV', 'trip.holiday_prompt'), 1, 'who gets trip.holiday_prompt');
select is((select n.ctx ->> 'local_date' from public.notifications as n where n.type = 'trip.holiday_prompt'), pg_temp.d(1)::text,
  'naming the date');
select is((select status::text from public.bookings where id = 'a3300000-0000-4000-8000-000000000001'), 'confirmed', 'the seat stays');
select is((select status::text from public.ride_requests where id = 'a3100000-0000-4000-8000-000000000001'), 'pending',
  'and the waiting request');

-- 6. The same row saved again with the box: the booked trip goes too, as a system cancellation
select (select h.id from public.holidays as h where h.local_date = pg_temp.d(1) and h.campus_id is null) as day1 \gset
select coalesce(max(id), 0) as audit_mid from private.audit_log \gset
select is(pg_temp.save(jsonb_build_object('id', :'day1'), true) ->> 'booked_passengers', '1', 'cancelling the booked ones');
select is(pg_temp.trip(1), 'cancelled system holiday f', 'T1 is cancelled by the system, never late');
select is((select concat_ws(' ', status, cancel_reason_code, late_cancel) from public.bookings
  where id = 'a3300000-0000-4000-8000-000000000001'), 'cancelled_by_system holiday f', 'the seat too');
select is((select status::text from public.ride_requests where id = 'a3100000-0000-4000-8000-000000000001'), 'cancelled',
  'and the request');
select is(pg_temp.notes('U-ACC', 'booking.cancelled_by_system') + pg_temp.notes('U-REQ', 'request.cancelled')
  + pg_temp.notes('U-DRV', 'trip.cancelled'), 4, 'passenger, requester and driver are told');
select is((select count(*)::int from public.reliability_events where trip_id = 'a2800000-0000-4000-8000-000000000001'
  and created_at >= now()), 0, 'no reliability mark');
select is((select a.action || ':' || (a.diff #>> '{trips_cancelled}') || ':' || (a.diff #>> '{bookings_cancelled}')
  from private.audit_log as a where a.id > :audit_mid order by a.id desc limit 1), 'calendar.cancel_day:1:1',
  'one calendar.cancel_day audit row with the counts');

select is((select count(distinct o.dedupe_key)::int from private.notification_outbox as o
  where o.recipient_id = pg_temp.uid('U-DRV') and o.dedupe_key like 'holiday:%') >= 2, true,
  'a later save pushes its driver again (one push per save)');

-- 7. An edit
-- An edit of the text touches no trip: T2's day again has one, published after the holiday was announced.
set local session_replication_role = replica;
update public.trips set status = 'scheduled', cancelled_at = null, cancelled_by = null, cancel_reason_code = null,
  late_cancel = null where id = 'a2800000-0000-4000-8000-000000000002';
set local session_replication_role = origin;
select (select h.id from public.holidays as h where h.local_date = pg_temp.d(2) and h.campus_id is null) as day2 \gset
select is(pg_temp.save(jsonb_build_object('id', :'day2', 'note', 'Typo fixed')) ->> 'note', 'Typo fixed', 'a note changes');
select is(pg_temp.trip(2), 'scheduled', 'and the trip stays');
select is(pg_temp.why(pg_temp.save(jsonb_build_object('id', :'day1', 'local_date', pg_temp.d(4)))),
  'invalid_input:local_date:immutable', 'a row does not move to another day');
select is(pg_temp.why(pg_temp.save(jsonb_build_object('id', :'day1'))), 'invalid_input:holiday:no_change', 'nothing to save');
select is(pg_temp.save(jsonb_build_object('id', :'day1', 'confirmed', false, 'note', 'Depends on the moon')) ->> 'confirmed',
  'false', 'confirmed and the note change');
select is((select a.action from private.audit_log as a order by a.id desc limit 1), 'calendar.update', 'audited');
select is(pg_temp.save('{"id": "a4400000-0000-4000-8000-000000000001", "name": "Renamed"}') ->> 'message', 'past_date',
  'a past row is not edited');

-- 8. The list
select is((select jsonb_array_length(pg_temp.run_as('MOD', 'select public.admin_list_holidays()'))), 4,
  'a moderator reads every row');
select is((select jsonb_array_length(pg_temp.run_as('ADM', format('select public.admin_list_holidays(%L::uuid)', pg_temp.campus('CST'))))),
  3, 'a campus filter keeps its own rows and the all-campus ones');

-- 8b. A series that drives on holidays keeps its trip on a public day, and loses it to a closure.
set local session_replication_role = replica;
update public.trips set series_id = 'a2900000-0000-4000-8000-000000000001', occurrence_date = pg_temp.d(2)
  where id = 'a2800000-0000-4000-8000-000000000002';
update public.trip_series set skip_holidays = false where id = 'a2900000-0000-4000-8000-000000000001';
delete from public.holidays where local_date = pg_temp.d(2);
set local session_replication_role = origin;
select is(pg_temp.save(pg_temp.day(2)) ->> 'existing_occurrences', '1', 'the trip is on the day');
select is(pg_temp.trip(2), 'scheduled', 'and stays: its driver drives on holidays');
select is(pg_temp.save(pg_temp.day(2, jsonb_build_object('campus_id', pg_temp.campus('CSM'), 'kind', 'closure')))
  ->> 'kind', 'closure', 'a closure of its campus');
select is(pg_temp.trip(2), 'cancelled system holiday f', 'cancels it (T-CAMP-4)');
set local session_replication_role = replica;
update public.trips set series_id = null, occurrence_date = pg_temp.d(2) where id = 'a2800000-0000-4000-8000-000000000002';
update public.trip_series set skip_holidays = true where id = 'a2900000-0000-4000-8000-000000000001';
set local session_replication_role = origin;

-- 9. Delete: a past row stays; a deleted day lets the series make its date again
select is(pg_temp.del('a4400000-0000-4000-8000-000000000001') ->> 'message', 'past_date', 'a past row is not deleted');
select is(pg_temp.del(gen_random_uuid()) ->> 'message', 'not_found', 'an unknown row');
set local session_replication_role = replica;
update public.trip_series set weekdays = '{1,2,3,4,5,6,7}', starts_on = pg_temp.d(0), materialised_through = null
  where id = 'a2900000-0000-4000-8000-000000000001';
delete from public.trip_series_exceptions where series_id = 'a2900000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
create temp table day3 as select pg_temp.save(pg_temp.day(3)) as dto;
insert into public.trip_series_exceptions (series_id, local_date, kind)
  values ('a2900000-0000-4000-8000-000000000001', pg_temp.d(3), 'holiday_skip');
select is((select pg_temp.del((dto ->> 'id')::uuid, 'short') ->> 'message' from day3), 'reason_required', 'a delete needs a reason');
select lives_ok(format('select pg_temp.del(%L::uuid)', (select dto ->> 'id' from day3)), 'the admin deletes it');
select is((select count(*)::int from public.holidays where local_date = pg_temp.d(3)), 0, 'the row is gone');
select is((select count(*)::int from public.trip_series_exceptions where series_id = 'a2900000-0000-4000-8000-000000000001'
  and local_date = pg_temp.d(3)), 0, 'the holiday skip is removed');
select is((select count(*)::int from public.trips where series_id = 'a2900000-0000-4000-8000-000000000001'
  and occurrence_date = pg_temp.d(3)), 1, 'and the date is made now');
select is((select a.action || ':' || a.entity from private.audit_log as a order by a.id desc limit 1), 'calendar.delete:holiday',
  'audited');

-- The catalogue is appended to, never replaced: actions that landed before this step stay.
select ok(private.audit_catalogue() ?& array['report.conversation_view', 'moderation.remove_message',
  'account.deletion_requested', 'calendar.create', 'calendar.update', 'calendar.cancel_day', 'calendar.delete'],
  'the audit catalogue keeps the actions of earlier steps beside the calendar ones');

select * from finish();
rollback;
