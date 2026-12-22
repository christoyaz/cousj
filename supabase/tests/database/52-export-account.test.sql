-- B43 part 2 (03 §4.10, §4.13; 08 §20.10; 02 §6.1.10): what the data export holds (private.export_data) and the
-- service call that reads it (svc.export_account). Who may execute them is the generated matrix (supabase/tests/rpc/);
-- this file proves the contents (the member's own data and nobody else's), the staff-access list, and the `rules`
-- rows of security/rpc-matrix.yaml. Fictitious people only (the personas of 08 §7.1); everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(47);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;
create function pg_temp.keys(p jsonb) returns text[]
language sql immutable as $$
  select array_agg(k order by k) from jsonb_object_keys(p) as k
$$;
-- The export of one persona, as the build reads it (the clock field left out).
create function pg_temp.data(p_code text) returns jsonb
language sql stable as $$
  select private.export_data(pg_temp.uid(p_code)) - 'generated_at'
$$;
-- A call as the service role: its result as jsonb, or {state, message, detail} when it raises.
create function pg_temp.svc(p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as('svc');
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
    v := jsonb_build_object('state', v_state, 'message', v_message,
      'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- The sections of 08 §20.10, as built on main: no more, no fewer.
select is(pg_temp.keys(pg_temp.data('U-ACC')),
  array['account', 'arrival_events', 'attestations', 'blocks', 'bookings', 'consents', 'conversations', 'disputes',
    'format', 'live_sessions', 'moderation_actions', 'notifications', 'pins', 'reliability_events', 'reports_filed',
    'requests', 'staff_access', 'staff_roles', 'trip_series', 'trips'],
  'the export has the sections of 08 §20.10 that exist, and nothing else');
select is(private.export_data(pg_temp.uid('U-ACC')) ->> 'format', 'cousj-export/1', 'the format is versioned');

-- The member's own account (02 §6.1.1, §6.1.2): name, the sign-in e-mail, status; never the badge or its source,
-- the identity provider's ids or the member's id.
select is(pg_temp.data('U-ACC') -> 'account',
  (select jsonb_build_object('first_name', 'Maya', 'last_name', 'Khoury', 'email', 'maya.khoury@net.demo.usj.test',
     'faculty_code', null, 'home_campus_code', null, 'verified_at', null, 'account_status', 'active',
     'suspended_until', null, 'status_changed_at', pp.status_changed_at, 'onboarded_at', pp.onboarded_at,
     'locale', pp.locale, 'accept_invites', pp.accept_invites, 'deletion_requested_at', null,
     'created_at', pp.created_at, 'updated_at', pp.updated_at)
   from public.profile_private as pp where pp.user_id = pg_temp.uid('U-ACC')),
  'the account part is the member''s profile and private profile, with the sign-in e-mail');
select is((select count(*)::int from jsonb_object_keys(pg_temp.data('U-ACC') -> 'account') as k
  where k in ('badge', 'badge_source', 'id', 'user_id', 'oid', 'tid', 'provider', 'issuer', 'is_demo')),
  0, 'and never the role badge, its source, the member id or the identity provider''s ids');
update public.profiles set verified_at = '2026-11-01T10:00:00Z', faculty_code = null where id = pg_temp.uid('U-ACC');
select is(pg_temp.data('U-ACC') -> 'account' ->> 'verified_at', '2026-11-01T10:00:00+00:00',
  'the date of the Verified mark is in the member''s own export (OQ-ST-24)');

-- Isolation, for every account: nobody else's account id or sign-in e-mail appears anywhere in an export.
select is(
  (select count(*)::int
   from tests.personas as me, tests.personas as other
   where me.user_id is not null and other.user_id is not null and me.code <> other.code
     and (private.export_data(me.user_id)::text like '%' || other.user_id::text || '%'
       or private.export_data(me.user_id)::text like '%' || other.email || '%'
       or private.export_data(me.user_id)::text like '%' || other.oid::text || '%')),
  0, 'no export holds another account''s id, e-mail or identity id');

-- The driver (U-DRV): trips with the campus and the driver's own stops; the passengers' pick-ups stay out.
select is(jsonb_array_length(pg_temp.data('U-DRV') -> 'trips'), 2, 'the driver''s two trips');
select is(
  (select array_agg(distinct s ->> 'kind' order by s ->> 'kind')
   from jsonb_array_elements(pg_temp.data('U-DRV') -> 'trips') as t, jsonb_array_elements(t -> 'stops') as s),
  array['destination', 'origin'], 'a trip''s stops are the driver''s own start and the campus, not a passenger''s pick-up');
select cmp_ok(
  (select count(*)::int from public.trip_stops as s join public.trips as t on t.id = s.trip_id
   where t.driver_id = pg_temp.uid('U-DRV') and s.kind = 'pickup'),
  '>', 0, 'the fixtures do have passengers'' pick-up stops on the driver''s trips (so the test above means something)');
select is(
  (select count(*)::int from jsonb_array_elements(pg_temp.data('U-DRV') -> 'trips') as t
   where t ? 'driver_id' or t ? 'route_line' or t ? 'home_pin'),
  0, 'a trip names no driver id, route line or raw pin column');
select is(
  (select (t -> 'start_point' -> 0)::numeric from jsonb_array_elements(pg_temp.data('U-DRV') -> 'trips') as t
   order by t ->> 'departure_at', t ->> 'trip_id' limit 1),
  35.6267, 'coordinates are [longitude, latitude]');
select is(jsonb_array_length(pg_temp.data('U-DRV') -> 'trip_series'), 1, 'the driver''s repeating commute');
select is(jsonb_array_length(pg_temp.data('U-DRV') -> 'live_sessions'), 1, 'the driver''s sharing session, without any position');
select is(
  (select pg_temp.keys(l) from jsonb_array_elements(pg_temp.data('U-DRV') -> 'live_sessions') as l limit 1),
  array['consent_version', 'end_reason', 'ended_at', 'expires_at', 'started_at', 'trip_id'],
  'the sharing session is when, under which notice and how it ended');
select is(jsonb_array_length(pg_temp.data('U-DRV') -> 'arrival_events'), 3, 'the driver''s own arrival taps');
select is(
  (select count(*)::int from jsonb_array_elements(pg_temp.data('U-ACC') -> 'arrival_events')),
  0, 'a passenger does not get the driver''s taps');
select is(jsonb_array_length(pg_temp.data('U-DRV') -> 'blocks'), 1, 'the driver''s block');
select is(pg_temp.keys(pg_temp.data('U-DRV') -> 'blocks' -> 0), array['at'],
  'a block shows its date, not who is blocked');
select is(jsonb_array_length(pg_temp.data('U-DRV') -> 'bookings'), 0,
  'bookings on the driver''s trips are the passengers'' (only the member''s own as a passenger are exported)');

-- The passenger (U-ACC): the booking without the driver; the conversation with both sides' texts and no names.
select is(pg_temp.keys(pg_temp.data('U-ACC') -> 'bookings' -> 0 -> 'trip'),
  array['campus_code', 'departure_at', 'direction', 'trip_id'], 'a booking''s trip shows its campus, direction and time');
select is(
  (select count(*)::int from jsonb_object_keys(pg_temp.data('U-ACC') -> 'bookings' -> 0) as k
   where k in ('driver_id', 'passenger_id', 'rules_snapshot', 'pickup_stop_id', 'payment_mode', 'currency')),
  0, 'a booking names no driver and shows no internal columns');
select is(jsonb_array_length(pg_temp.data('U-ACC') -> 'conversations' -> 0 -> 'messages'), 3,
  'the conversation holds the three messages of both sides');
select is(
  (select array_agg(m ->> 'mine' order by m ->> 'at') from jsonb_array_elements(pg_temp.data('U-ACC') -> 'conversations' -> 0 -> 'messages') as m),
  array['false', 'true', 'true'], 'each is marked mine or not, with no sender id');
select is(pg_temp.keys(pg_temp.data('U-ACC') -> 'conversations' -> 0),
  array['as', 'booking_id', 'conversation_id', 'messages', 'opened_at', 'purge_after', 'read_only_at', 'trip_id'],
  'a conversation names its trip and booking, not the other member, the close reason or a legal hold');
-- A message the other member sent and a moderator hid stays out; the member's own hidden message stays in.
insert into public.messages (conversation_id, sender_id, kind, body, hidden_at)
values ('a3500000-0000-4000-8000-000000000001', pg_temp.uid('U-DRV'), 'text', 'hidden-from-the-other-side', now()),
  ('a3500000-0000-4000-8000-000000000001', pg_temp.uid('U-ACC'), 'text', 'my-own-hidden-text', now());
select is(
  (select array_agg(m ->> 'body' order by m ->> 'body') filter (where m ->> 'body' like '%hidden%')
   from jsonb_array_elements(pg_temp.data('U-ACC') -> 'conversations' -> 0 -> 'messages') as m),
  array['my-own-hidden-text'], 'a hidden message of the other member stays out, the member''s own stays in');
select is(
  (select count(*)::int from jsonb_array_elements(pg_temp.data('U-ACC') -> 'conversations' -> 0 -> 'messages') as m
   where m ->> 'body' = 'hidden-from-the-other-side'),
  0, 'the other member''s hidden text is not in the export');
select is(jsonb_array_length(pg_temp.data('U-PAST') -> 'conversations'), 0, 'a member with no conversation has none');

-- Disputes: the opener's note is the opener's; the member it is against does not get it.
select is(pg_temp.data('U-ACC') -> 'disputes' -> 0 ->> 'as', 'opener', 'the opener of a contest');
update public.disputes set note = 'only-the-opener-wrote-this' where id = 'a3800000-0000-4000-8000-0000000000d1';
select is(pg_temp.data('U-ACC') -> 'disputes' -> 0 ->> 'note', 'only-the-opener-wrote-this', 'sees their own note');
select is(
  (select count(*)::int from tests.personas as p, jsonb_array_elements(private.export_data(p.user_id) -> 'disputes') as d
   where p.user_id is not null and d ->> 'as' = 'against' and d ->> 'note' is not null),
  0, 'a member a contest is against does not get the opener''s note');
select is(pg_temp.data('U-ACC') -> 'disputes' -> 0 ? 'resolved_by', false, 'nor who resolved it');

-- Reports filed: status only (08 §20.10).
select is(pg_temp.keys(pg_temp.data('U-ACC') -> 'reports_filed' -> 0),
  array['at', 'category', 'closed_at', 'report_id', 'status', 'target_kind'],
  'a report filed shows its kind, category and status, never who it is about, the note, the evidence or the staff');

-- Moderation actions against the member: the target's columns of 02 §6.7.3, without the reason or the moderator.
select is(pg_temp.keys(pg_temp.data('U-SUS') -> 'moderation_actions' -> 0),
  array['action', 'at', 'content_kind', 'ends_at', 'starts_at', 'suspend_days', 'user_message'],
  'an action against the member shows what the target sees, without the reason or the moderator');
select is(pg_temp.keys(pg_temp.data('U-CXL') -> 'reliability_events' -> 0),
  array['at', 'booking_id', 'contest_until', 'kind', 'lead_s', 'minutes_late', 'reason_text', 'resolved_at', 'role',
    'status', 'trip_id'], 'a mark shows what the subject sees, without who resolved it');

-- Notifications: the last 90 days only.
insert into public.notifications (user_id, type, created_at, dedupe_key)
values (pg_temp.uid('U-ACC'), 'request.accepted', now() - interval '100 days', 'old-one-b43');
select is(jsonb_array_length(pg_temp.data('U-ACC') -> 'notifications'), 1, 'a notification of 100 days ago is not in the export');

-- Staff roles: the role and the date, not who granted it or why.
select is(pg_temp.keys(pg_temp.data('ADM') -> 'staff_roles' -> 0), array['granted_at', 'role'],
  'a staff role shows the role and its date, not who granted it or the reason');

-- "Who accessed my data" (Law 81 Art. 99): staff reads with the time, the role and the reason; never the staff member.
select private.audit(pg_temp.uid('MOD'), 'user.view', 'user', pg_temp.uid('U-ACC')::text);
select private.audit(pg_temp.uid('ADM'), 'user.view', 'user', pg_temp.uid('U-ACC')::text);
select private.audit(pg_temp.uid('ADM'), 'user.view', 'user', pg_temp.uid('U-REQ')::text);
select private.audit(pg_temp.uid('ADM'), 'user.search', 'search', pg_temp.uid('ADM')::text,
  jsonb_build_object('mode', 'name', 'query_length', 4, 'result_ids', jsonb_build_array(pg_temp.uid('U-ACC'), pg_temp.uid('U-REQ'))));
select private.audit(pg_temp.uid('MOD'), 'dispute.view', 'dispute', 'a3800000-0000-4000-8000-0000000000d1');
select private.audit(pg_temp.uid('MOD'), 'report.view', 'report', 'a3900000-0000-4000-8000-000000000001');
select private.audit(pg_temp.uid('MOD'), 'report.view', 'report', gen_random_uuid()::text);
select private.audit(pg_temp.uid('MOD'), 'moderation.warn', 'user', pg_temp.uid('U-ACC')::text,
  '{"suggested": "warn", "reports": []}', 'a warning for the test');
select is(
  (select array_agg(a ->> 'action' || ':' || (a ->> 'role') order by a ->> 'action', a ->> 'role')
   from jsonb_array_elements(pg_temp.data('U-ACC') -> 'staff_access') as a),
  array['dispute.view:moderator', 'report.view:moderator', 'user.search:admin', 'user.view:admin', 'user.view:moderator'],
  'each staff read of the member, of their contest, of their report and each search that listed them, with the staff role');
select is(pg_temp.keys(pg_temp.data('U-ACC') -> 'staff_access' -> 0), array['action', 'at', 'reason', 'role'],
  'an entry has the time, the role, the action and the reason');
select is(
  (select count(*)::int from tests.personas as p
   where p.code in ('MOD', 'ADM')
     and pg_temp.data('U-ACC')::text like '%' || p.user_id::text || '%'),
  0, 'the staff member''s id appears nowhere in the export');
select is(jsonb_array_length(pg_temp.data('U-REQ') -> 'staff_access'), 2,
  'another member''s export lists only the reads of their own data (a view and a search)');
select is(jsonb_array_length(pg_temp.data('U-PAST') -> 'staff_access'), 0, 'a member nobody read has none');

-- svc.export_account: the build's read. U-DRV's second fixture export was requested a minute ago.
select is(pg_temp.svc($$select svc.export_account('e4300000-0000-4000-8000-000000000099')$$) ->> 'message', 'not_found',
  'rule unknown_export: not_found');
select pg_temp.svc($$select svc.export_account('e4300000-0000-4000-8000-000000000004')$$) as v \gset taken_
select is(pg_temp.keys(:'taken_v'::jsonb), array['data', 'export_id', 'user_id'],
  'the answer is the export, its member and the data');
select is(
  jsonb_build_object('user', (:'taken_v'::jsonb ->> 'user_id')::uuid = pg_temp.uid('U-DRV'),
    'data', (:'taken_v'::jsonb -> 'data') - 'generated_at' = pg_temp.data('U-DRV')),
  '{"user": true, "data": true}'::jsonb, 'the data is that member''s export');
select is((select e.status::text from public.data_exports as e where e.id = 'e4300000-0000-4000-8000-000000000004'),
  'building', 'the export goes from requested to building');
select is(pg_temp.svc($$select svc.export_account('e4300000-0000-4000-8000-000000000004')$$) -> 'detail' ->> 'state',
  'building', 'rule not_requested_or_asked_before_the_build_window: a second call finds it building (invalid_state)');
select is(pg_temp.svc($$select svc.export_account('e4300000-0000-4000-8000-000000000002')$$) -> 'detail' ->> 'state',
  'failed', 'an export asked 2 days ago, never built, reads failed (invalid_state)');

select * from finish();
rollback;
