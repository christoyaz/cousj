-- B42 part 1 (design 06 §9.4, §10; 03 §3.12; 08 §12.2): the contests' two reads. admin_list_disputes: the queue
-- (moderator or admin with MFA; filters subject, status, decision; keyset pages of 1 to 50; not audited).
-- admin_get_dispute: one contest with its timeline (audited dispute.view, once per call; « I'm here » before
-- « Absent »; evidence buckets only). No e-mail and no coordinate in either DTO. Who may execute what is the
-- generated matrix (supabase/tests/rpc/); this file proves what each answers. Fictitious personas; rolled back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(99);
set local search_path = "$user", public, extensions;
-- The fixtures are written by hand below (as the owner), past the triggers; the reads run with them on again.
set local session_replication_role = replica;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement as a persona (aal2 for MOD and ADM by default, p_aal1 for a session before MFA): its result
-- as jsonb, or {state, message} when it raises. The caller is the owner again afterwards.
create function pg_temp.run_as(p_code text, p_sql text, p_aal1 boolean default false) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code, false, p_aal1);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.list(p_filter text default '{}', p_cursor text default 'null', p_limit text default 'null',
  p_code text default 'MOD') returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_list_disputes(%L::jsonb, %L::jsonb, %s)', p_filter,
    p_cursor, p_limit))
$$;
create function pg_temp.get(p_id uuid, p_code text default 'MOD') returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_get_dispute(%L)', p_id))
$$;
create function pg_temp.audits(p_actor uuid) returns bigint
language sql as $$
  select count(*) from private.audit_log as a where a.action = 'dispute.view' and a.actor_id = p_actor
$$;
create function pg_temp.kinds(p_dto jsonb) returns text
language sql as $$
  select string_agg(e ->> 'kind', ',' order by o) from jsonb_array_elements(p_dto -> 'timeline') with ordinality as t (e, o)
$$;

-- The persona fixtures already plant a dispute (DP1), a mark and arrival events on T1; the cases below set their own.
delete from public.disputes;
delete from public.reliability_events;
delete from public.arrival_events;
-- Fixtures: T1's seat B1 (U-ACC rides with U-DRV). D1: U-ACC contests the « Absent » (open, 130 h old, so
-- overdue); D2: its withdrawn twin on the same booking; D3: the system's trip-level interruption (open, 1 h old);
-- D4: an old decided contest of U-ACC against U-DRV (void).
insert into public.reliability_events (id, user_id, role, kind, trip_id, booking_id, status, contest_until)
overriding system value
select 9001, pg_temp.uid('U-ACC'), 'passenger', 'no_show', 'a2800000-0000-4000-8000-000000000001',
  'a3300000-0000-4000-8000-000000000001', 'disputed', now() + interval '1 day';
insert into public.disputes (id, subject, trip_id, booking_id, reliability_event_id, opened_by, opened_role,
  against_user_id, reason_code, note, window_ends_at, status, decision, resolved_by, resolved_at, resolution_reason,
  opened_at)
values
  ('d4200000-0000-4000-8000-000000000001', 'passenger_no_show', 'a2800000-0000-4000-8000-000000000001',
   'a3300000-0000-4000-8000-000000000001', 9001, pg_temp.uid('U-ACC'), 'passenger', pg_temp.uid('U-DRV'),
   'i_was_there', 'I was at the corner.', now() + interval '1 day', 'open', null, null, null, null,
   now() - interval '130 hours'),
  ('d4200000-0000-4000-8000-000000000002', 'passenger_no_show', 'a2800000-0000-4000-8000-000000000001',
   'a3300000-0000-4000-8000-000000000001', null, pg_temp.uid('U-ACC'), 'passenger', pg_temp.uid('U-DRV'),
   'other_side_absent', null, now() + interval '1 day', 'withdrawn', null, null, null, null,
   now() - interval '300 hours'),
  ('d4200000-0000-4000-8000-000000000003', 'interrupted_trip', 'a2800000-0000-4000-8000-000000000001',
   null, null, null, 'system', null, null, null, now() + interval '1 day', 'open', null, null, null, null,
   now() - interval '1 hour'),
  ('d4200000-0000-4000-8000-000000000004', 'driver_no_show', 'a2800000-0000-4000-8000-000000000001',
   null, null, pg_temp.uid('U-ACC'), 'passenger', pg_temp.uid('U-DRV'), 'trip_did_not_happen', null,
   now() - interval '9 days', 'decided', 'void', pg_temp.uid('MOD'), now() - interval '8 days', 'The mark was wrong.',
   now() - interval '10 days');
-- B1's events: « I'm here » 50 min ago, « Absent » 40 min ago, the trip's own « arrived » 20 min ago with its
-- evidence (three buckets, and two keys the DTO must drop); another trip's event must not show.
insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, received_at, flags, evidence)
values
  ('a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 'at_pickup', 'driver_tap',
   pg_temp.uid('U-DRV'), now() - interval '50 minutes', '{}', '{}'),
  ('a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 'absent_marked', 'driver_tap',
   pg_temp.uid('U-DRV'), now() - interval '40 minutes', '{}', '{}'),
  ('a2800000-0000-4000-8000-000000000001', null, 'arrived', 'geofence', pg_temp.uid('U-DRV'),
   now() - interval '20 minutes', array['too_early']::public.arrival_flag[],
   '{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 30, "live_share": true, "app_version": "1.0.0"}'),
  ('a2800000-0000-4000-8000-000000000002', null, 'interrupted', 'driver_tap', pg_temp.uid('U-DRV'),
   now() - interval '10 minutes', '{}', '{}'),
  -- U-CXL's seat B2 on the same trip: its « I'm here » must show in neither contest's timeline.
  ('a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000002', 'at_pickup', 'driver_tap',
   pg_temp.uid('U-DRV'), now() - interval '45 minutes', '{}', '{}');

set local session_replication_role = origin;

-- 1. The shape and the grants (03 §1.1).
select has_function('public', 'admin_list_disputes', array['jsonb', 'jsonb', 'integer'], 'admin_list_disputes exists');
select has_function('public', 'admin_get_dispute', array['uuid'], 'admin_get_dispute exists');
select ok(has_function_privilege('authenticated', 'public.admin_list_disputes(jsonb, jsonb, integer)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_get_dispute(uuid)', 'execute'),
  'authenticated may execute both');
select ok(not has_function_privilege('anon', 'public.admin_list_disputes(jsonb, jsonb, integer)', 'execute')
  and not has_function_privilege('anon', 'public.admin_get_dispute(uuid)', 'execute'), 'anon may execute neither');
select ok(not has_function_privilege('service_role', 'public.admin_list_disputes(jsonb, jsonb, integer)', 'execute')
  and not has_function_privilege('service_role', 'public.admin_get_dispute(uuid)', 'execute'),
  'service_role may execute neither');
select ok(not has_function_privilege('authenticated', 'private.console_user_chip(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.console_dispute_history(uuid, uuid)', 'execute'),
  'the two helpers are owner-only');
select ok((select p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc as p
  where p.oid = 'public.admin_get_dispute(uuid)'::regprocedure), 'admin_get_dispute is SECURITY DEFINER with an empty search_path');
select ok((select p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc as p
  where p.oid = 'public.admin_list_disputes(jsonb, jsonb, integer)'::regprocedure),
  'admin_list_disputes is SECURITY DEFINER with an empty search_path');

-- The catalogue is replaced whole by this migration: it must still hold every earlier entry, B41's included.
select ok(private.audit_catalogue() ?& array['role.grant', 'role.revoke', 'role.bootstrap', 'consent.grant',
  'consent.withdraw', 'trip.publish', 'trip.edit', 'booking.create', 'report.create', 'block.system_cancel',
  'console.access_denied', 'console.session_start', 'user.search', 'user.view', 'dispute.view'],
  'the audit catalogue keeps every earlier action and adds dispute.view');

-- 2. Who may call (06 §5.2): staff with MFA only.
select is(pg_temp.list(p_code => 'U-UNR') ->> 'message', 'forbidden', 'a member may not list the contests');
select is(pg_temp.get('d4200000-0000-4000-8000-000000000001', 'U-ACC') ->> 'message', 'forbidden',
  'the contester may not read the staff view');
select is(pg_temp.run_as('MOD', 'select public.admin_list_disputes()', true) ->> 'message', 'mfa_required',
  'a moderator before MFA may not list');
select is(pg_temp.run_as('ADM', $q$select public.admin_get_dispute('d4200000-0000-4000-8000-000000000001')$q$, true) ->> 'message',
  'mfa_required', 'an admin before MFA may not read a contest');
select is(pg_temp.run_as('U-SUS', 'select public.admin_list_disputes()') ->> 'message', 'forbidden',
  'a suspended member holds no staff power');
select ok(jsonb_array_length(pg_temp.list(p_code => 'ADM') -> 'rows') = 2, 'an admin lists the queue');
select ok(pg_temp.get('d4200000-0000-4000-8000-000000000001', 'ADM') ->> 'id' is not null, 'an admin reads a contest');

-- 3. The queue: open by default, oldest first, overdue after 120 h.
create temp table q as select pg_temp.list() as dto;
select is(jsonb_array_length((select dto from q) -> 'rows'), 2, 'the default queue holds the two open contests');
select is((select dto from q) #>> '{rows,0,id}', 'd4200000-0000-4000-8000-000000000001', 'the oldest comes first');
select is((select dto from q) #>> '{rows,1,id}', 'd4200000-0000-4000-8000-000000000003', 'then the newer one');
select is((select dto from q) #>> '{rows,0,overdue}', 'true', 'a 130-hour-old contest is overdue');
select is((select dto from q) #>> '{rows,1,overdue}', 'false', 'a 1-hour-old one is not');
select is((select dto from q) #>> '{rows,0,contester,display_name}', 'Maya Khoury', 'the contester is a name chip');
select is((select dto from q) #>> '{rows,0,other_party,display_name}', 'Karim Haddad', 'the other party is a name chip');
select is((select dto from q) #>> '{rows,1,contester}', null, 'a system contest has no contester');
select is((select dto from q) #>> '{rows,0,trip_date}', (select to_jsonb(departure_at) #>> '{}'
  from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), 'the trip date is the departure');
select is((select dto from q) #>> '{next_cursor}', null, 'one page holds them all: no cursor');
select ok(not exists (select 1 from jsonb_object_keys((select dto from q) #> '{rows,0}') as k
  where k in ('email', 'badge', 'faculty_code', 'lat', 'lng', 'point')), 'a row carries no e-mail, role or coordinate key');
select ok((select dto::text from q) !~ '@' and (select dto::text from q) !~* 'email',
  'the queue holds no e-mail address');
select is(pg_temp.audits(pg_temp.uid('MOD')), 0::bigint, 'listing the queue is not audited');

-- 4. The filters.
select is(jsonb_array_length(pg_temp.list('{"status": "decided"}') -> 'rows'), 1, 'status decided');
select is(pg_temp.list('{"status": "decided"}') #>> '{rows,0,decision}', 'void', 'its decision is shown');
select is(pg_temp.list('{"status": "decided"}') #>> '{rows,0,overdue}', 'false', 'a decided contest is never overdue');
select is(jsonb_array_length(pg_temp.list('{"status": "withdrawn"}') -> 'rows'), 1, 'status withdrawn');
select is(jsonb_array_length(pg_temp.list('{"status": null}') -> 'rows'), 4, 'a null status lists every status');
select is(jsonb_array_length(pg_temp.list('{"subject": "interrupted_trip"}') -> 'rows'), 1, 'subject interrupted_trip');
select is(jsonb_array_length(pg_temp.list('{"status": "decided", "decision": "void"}') -> 'rows'), 1, 'decision void');
select is(jsonb_array_length(pg_temp.list('{"status": "decided", "decision": "uphold"}') -> 'rows'), 0, 'decision uphold');
select is(pg_temp.list('{"nope": 1}') ->> 'message', 'invalid_input', 'an unknown filter key is refused');
select is(pg_temp.list('{"money_held": true}') ->> 'message', 'invalid_input', 'money held waits for X6');
select is(pg_temp.list('{"subject": "nonsense"}') ->> 'message', 'invalid_input', 'a bad subject is refused');
select is(pg_temp.list('[]') ->> 'message', 'invalid_input', 'a filter that is not an object is refused');

-- 5. The keyset pages.
create temp table page1 as select pg_temp.list(p_limit => '1') as dto;
select is(jsonb_array_length((select dto from page1) -> 'rows'), 1, 'a limit of 1 gives one row');
select is((select dto from page1) #>> '{rows,0,id}', 'd4200000-0000-4000-8000-000000000001', 'the first page starts at the oldest');
select is((select dto from page1) #>> '{next_cursor,id}', 'd4200000-0000-4000-8000-000000000001',
  'the cursor names the last row sent');
create temp table page2 as select pg_temp.list(p_cursor => (select (dto -> 'next_cursor')::text from page1), p_limit => '1') as dto;
select is((select dto from page2) #>> '{rows,0,id}', 'd4200000-0000-4000-8000-000000000003', 'the second page continues after it');
select is((select dto from page2) #>> '{next_cursor}', null, 'and is the last');
select is(jsonb_array_length(pg_temp.list(p_limit => '0') -> 'rows'), 1, 'a limit of 0 is moved to 1');
select is(jsonb_array_length(pg_temp.list(p_limit => '-5') -> 'rows'), 1, 'a negative limit is moved to 1');
select is(pg_temp.list(p_cursor => '{"id": "d4200000-0000-4000-8000-000000000001"}') ->> 'message', 'invalid_input',
  'a cursor without its time is refused');
select is(pg_temp.list(p_cursor => '{"opened_at": "x", "id": "y"}') ->> 'message', 'invalid_input', 'a malformed cursor is refused');
select is(pg_temp.list(p_cursor => '"x"') ->> 'message', 'invalid_input', 'a cursor that is not an object is refused');
-- Two contests opened in the same instant: the id breaks the tie, so each shows once across the page boundary.
insert into public.disputes (id, subject, trip_id, opened_role, window_ends_at, status, opened_at)
values ('d4200000-0000-4000-8000-0000000000a1', 'passenger_no_show', 'a2800000-0000-4000-8000-000000000002', 'passenger',
    now(), 'withdrawn', now() - interval '2000 hours'),
  ('d4200000-0000-4000-8000-0000000000a2', 'passenger_no_show', 'a2800000-0000-4000-8000-000000000002', 'passenger',
    now(), 'withdrawn', now() - interval '2000 hours');
create temp table tie1 as select pg_temp.list('{"status": "withdrawn"}', p_limit => '1') as dto;
create temp table tie2 as select pg_temp.list('{"status": "withdrawn"}',
  p_cursor => (select (dto -> 'next_cursor')::text from tie1), p_limit => '1') as dto;
select is((select dto from tie1) #>> '{rows,0,id}', 'd4200000-0000-4000-8000-0000000000a1', 'a tie: the first page holds the lower id');
select is((select dto from tie2) #>> '{rows,0,id}', 'd4200000-0000-4000-8000-0000000000a2', 'the next page holds the other, not a skip');
select is((select dto from tie2) #>> '{rows,0,opened_at}', (select dto from tie1) #>> '{rows,0,opened_at}', 'at the same instant');
insert into public.disputes (subject, trip_id, opened_role, window_ends_at, status, opened_at)
select 'passenger_no_show', 'a2800000-0000-4000-8000-000000000002', 'passenger', now(), 'withdrawn',
  now() - interval '1 day' + g * interval '1 minute'
from generate_series(1, 60) as g;
select is(jsonb_array_length(pg_temp.list('{"status": "withdrawn"}', p_limit => '1000') -> 'rows'), 50,
  'the page is capped at 50 rows');
select isnt(pg_temp.list('{"status": "withdrawn"}', p_limit => '1000') #>> '{next_cursor,id}', null,
  'and a cursor is given when more remain');
select is(jsonb_array_length(pg_temp.list('{"status": "withdrawn"}') -> 'rows'), 20, 'the default page is 20 rows');

-- 6. The detail: one audit row per call, only for a contest that exists.
select is(pg_temp.get('d4200000-0000-4000-8000-0000000000ff') ->> 'message', 'not_found', 'an unknown contest is not_found');
select is(pg_temp.audits(pg_temp.uid('MOD')), 0::bigint, 'a refused read is not audited');
create temp table d1 as select pg_temp.get('d4200000-0000-4000-8000-000000000001') as dto;
select is(pg_temp.audits(pg_temp.uid('MOD')), 1::bigint, 'one read, one dispute.view row');
select is((select entity_id from private.audit_log where action = 'dispute.view' and actor_id = pg_temp.uid('MOD')),
  'd4200000-0000-4000-8000-000000000001', 'the row names the contest');
select is((select diff ->> 'subject' from private.audit_log where action = 'dispute.view' and actor_id = pg_temp.uid('MOD')),
  'passenger_no_show', 'and only its subject');
select is(pg_temp.get('d4200000-0000-4000-8000-000000000001') ->> 'id', 'd4200000-0000-4000-8000-000000000001', 'a second read works');
select is(pg_temp.audits(pg_temp.uid('MOD')), 2::bigint, 'and is audited again');
select is((select dto from d1) ->> 'reason_code', 'i_was_there', 'the contester''s reason');
select is((select dto from d1) ->> 'note', 'I was at the corner.', 'and note');
select is((select dto from d1) #>> '{contester,display_name}', 'Maya Khoury', 'the contester');
select is((select dto from d1) #>> '{other_party,display_name}', 'Karim Haddad', 'the other party');
select is((select dto from d1) #>> '{trip,campus_code}', 'CST', 'the campus comes from its table');
select is((select dto from d1) #>> '{booking,status}', 'confirmed', 'the booking is shown');
select ok(not ((select dto from d1) -> 'booking' ?| array['pickup_label', 'status_before_dispute', 'passenger_id', 'driver_id']),
  'with its times and status only: no pickup place, no ids');
select is((select dto from d1) #>> '{reliability_event,kind}', 'no_show', 'the contested mark is shown');
select is((select dto from d1) #>> '{contester_history}', '{"opened": 2, "received": 0, "decided_for": 1, "decided_against": 0}',
  'the contester''s 12-month history leaves the contest out');
select is((select dto from d1) #>> '{other_party_history}', '{"opened": 0, "received": 2, "decided_for": 0, "decided_against": 1}',
  'the other party''s history');
select is(jsonb_array_length((select dto from d1) -> 'related'), 1, 'the other contest on the booking is related');
select is((select dto from d1) #>> '{related,0,id}', 'd4200000-0000-4000-8000-000000000002', 'the withdrawn twin');

-- 7. The timeline: server times, sources, buckets only, nothing from another trip.
select is(pg_temp.kinds((select dto from d1)), 'accepted,at_pickup,absent_marked,arrived,promised_pickup,promised_arrival',
  'the timeline is in time order, the booking''s and the trip''s own events');
select is((select dto from d1) #>> '{timeline,1,source}', 'driver', 'the source of a tap is the side that tapped');
select is((select dto from d1) #>> '{timeline,0,source}', 'system', 'the acceptance is the system''s');
select is((select dto from d1) #> '{timeline,3,evidence}', '{"dwell_s": 30, "acc_bucket": "le20", "dist_bucket": "le150"}'::jsonb,
  'the evidence keeps its three buckets and drops the rest');
select is((select dto from d1) #>> '{timeline,3,flags}', '["too_early"]', 'the flags are shown');
select is((select dto from d1) #>> '{timeline,3,source}', 'driver',
  'a geofence event is the driver''s phone''s: its source reads driver, not system (B38c part 2a)');
select is((select dto from d1) #>> '{at_pickup_before_absent}', 'true', '« I''m here » came before « Absent »');
select ok((select dto::text from d1) !~ '@' and (select dto::text from d1) !~* '(email|actor|lat"|lng"|point|badge)',
  'the detail holds no e-mail, actor id, coordinate or role');
set local session_replication_role = replica;
delete from public.arrival_events where kind = 'at_pickup' and booking_id = 'a3300000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select is(pg_temp.get('d4200000-0000-4000-8000-000000000001') #>> '{at_pickup_before_absent}', 'false',
  'without « I''m here », it did not come before « Absent »');
set local session_replication_role = replica;
delete from public.arrival_events where kind = 'absent_marked' and booking_id = 'a3300000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select is(pg_temp.get('d4200000-0000-4000-8000-000000000001') #>> '{at_pickup_before_absent}', null,
  'with no « Absent » there is nothing to compare');
create temp table d3 as select pg_temp.get('d4200000-0000-4000-8000-000000000003') as dto;
select is((select dto from d3) #>> '{booking}', null, 'a trip-level contest has no booking');
select is(pg_temp.kinds((select dto from d3)), 'arrived,promised_arrival', 'and only the trip''s own events');
select is((select dto from d3) -> 'related', '[]'::jsonb, 'and nothing related');
select is((select dto from d3) #>> '{contester_history}', null, 'a system contest has no contester history');

-- 8. pending_marks: the booking's disputed no-show marks as {event_id, role}, in event order: what admin_resolve_dispute's
-- p_marks must list (06 §9.4 Decision). One mark; two conflicting marks; none; only this booking's disputed ones.
select is(pg_temp.get('d4200000-0000-4000-8000-000000000001') -> 'pending_marks',
  '[{"event_id": 9001, "role": "passenger"}]'::jsonb, 'one mark: the passenger''s, as {event_id, role}');
select is(pg_temp.get('d4200000-0000-4000-8000-000000000002') -> 'pending_marks',
  '[{"event_id": 9001, "role": "passenger"}]'::jsonb, 'the marks belong to the booking: a twin contest on it shows the same');
set local session_replication_role = replica;
insert into public.reliability_events (id, user_id, role, kind, trip_id, booking_id, status, contest_until)
overriding system value
values
  (9002, pg_temp.uid('U-DRV'), 'driver', 'no_show', 'a2800000-0000-4000-8000-000000000001',
   'a3300000-0000-4000-8000-000000000001', 'disputed', now() + interval '1 day'),
  -- another seat's disputed mark (U-CXL's B2) and a confirmed mark of the same booking: neither is pending on B1.
  (9003, pg_temp.uid('U-CXL'), 'passenger', 'no_show', 'a2800000-0000-4000-8000-000000000001',
   'a3300000-0000-4000-8000-000000000002', 'disputed', now() + interval '1 day'),
  (9004, pg_temp.uid('U-ACC'), 'passenger', 'late_cancel', 'a2800000-0000-4000-8000-000000000001',
   'a3300000-0000-4000-8000-000000000001', 'disputed', now() + interval '1 day');
set local session_replication_role = origin;
select is(pg_temp.get('d4200000-0000-4000-8000-000000000001') -> 'pending_marks',
  '[{"event_id": 9001, "role": "passenger"}, {"event_id": 9002, "role": "driver"}]'::jsonb,
  'two conflicting marks: both sides, in event order; another booking''s mark and a late_cancel mark are left out');
set local session_replication_role = replica;
update public.reliability_events set status = 'voided' where id = 9002;
set local session_replication_role = origin;
select is(pg_temp.get('d4200000-0000-4000-8000-000000000001') -> 'pending_marks',
  '[{"event_id": 9001, "role": "passenger"}]'::jsonb, 'a mark that is no longer disputed is not pending');
select is(pg_temp.get('d4200000-0000-4000-8000-000000000003') -> 'pending_marks', '[]'::jsonb,
  'a trip-level contest has no booking and no pending mark');
select is(pg_temp.get('d4200000-0000-4000-8000-000000000001', 'U-DRV') -> 'pending_marks', null,
  'the other party gets forbidden, with no marks');
select is(pg_temp.get('d4200000-0000-4000-8000-000000000001', 'U-DRV') ->> 'message', 'forbidden',
  'the other party may not read the staff view');
select is(pg_temp.run_as('MOD', $q$select public.admin_get_dispute('d4200000-0000-4000-8000-000000000001')$q$, true) -> 'pending_marks',
  null, 'a moderator before MFA gets no marks');
select ok((select dto::text from d1) !~ '"role": "(student|teacher|staff)',
  'pending_marks carries the trip role only, never the member role');

select * from finish();
rollback;
