-- B43 part 2 (03 §4.10, §4.13; 08 §20.10; 02 §6.1.10): what the data export holds (private.export_data) and the
-- service call that reads it (svc.export_account). Who may execute them is the generated matrix (supabase/tests/rpc/);
-- this file proves the contents (the member's own data and nobody else's), the staff-access list, and the `rules`
-- rows of security/rpc-matrix.yaml. Fictitious people only (the personas of 08 §7.1); everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(66);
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
    'format', 'group_chats', 'home_point', 'impact', 'live_sessions', 'moderation_actions', 'notification_preferences', 'notifications', 'pins', 'ratings', 'reliability_events', 'reports_filed', 'requests', 'saved_searches', 'staff_access', 'staff_roles', 'standing_seats', 'trip_series', 'trips', 'vehicles', 'wallet'],
  'the export has the sections of 08 §20.10 that exist, and nothing else');
select is(private.export_data(pg_temp.uid('U-ACC')) ->> 'format', 'cousj-export/1', 'the format is versioned');

-- The member's own account (02 §6.1.1, §6.1.2): name, the sign-in e-mail, status; never the badge or its source,
-- the identity provider's ids or the member's id.
select is(pg_temp.data('U-ACC') -> 'account',
  (select jsonb_build_object('first_name', 'Maya', 'last_name', 'Khoury', 'email', 'maya.khoury@net.demo.usj.test',
     'faculty_code', null, 'home_campus_code', null, 'verified_at', null, 'account_status', 'active',
     'suspended_until', null, 'status_changed_at', pp.status_changed_at, 'onboarded_at', pp.onboarded_at,
     'locale', pp.locale, 'accept_invites', pp.accept_invites, 'commute_counterfactual', 'not_answered', 'deletion_requested_at', null,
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
       or private.export_data(me.user_id)::text like '%' || other.oid::text || '%'
       or private.export_data(me.user_id)::text like '%' || other.first_name || ' ' || other.last_name || '%')),
  0, 'no export holds another account''s id, e-mail, identity id or full name');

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

-- X3: the member's own cost share figures, as kept.
update public.trips set price_mode = 'lowered', price_cap_minor = 150 where driver_id = pg_temp.uid('U-DRV');
update public.trip_series set price_mode = 'free', price_cap_minor = null where driver_id = pg_temp.uid('U-DRV');
update public.ride_requests set price_seen_minor = 175 where passenger_id = pg_temp.uid('U-REQ');
update public.bookings set price_locked_minor = 165, price_final_minor = 110 where passenger_id = pg_temp.uid('U-ACC');
select is((select jsonb_agg(distinct jsonb_build_array(t -> 'price_mode', t -> 'price_cap_minor'))
  from jsonb_array_elements(pg_temp.data('U-DRV') -> 'trips') as t), '[["lowered", 150]]'::jsonb,
  'the driver''s trips carry their seat price choice');
select is((select jsonb_build_array(t -> 'price_mode', t -> 'price_cap_minor')
  from jsonb_array_elements(pg_temp.data('U-DRV') -> 'trip_series') as t), '["free", null]'::jsonb,
  'and so does the repeating commute');
select is((select jsonb_agg(distinct r -> 'price_seen_minor') from jsonb_array_elements(pg_temp.data('U-REQ') -> 'requests') as r),
  '[175]'::jsonb, 'a request carries the amount the passenger was shown');
select is((select jsonb_agg(distinct jsonb_build_array(b -> 'price_locked_minor', b -> 'price_final_minor'))
  from jsonb_array_elements(pg_temp.data('U-ACC') -> 'bookings') as b), '[[165, 110]]'::jsonb,
  'a booking carries the locked and the final amount');
select is((select count(*)::int from jsonb_array_elements(pg_temp.data('U-DRV') -> 'trips') as t
  where t ?| array['price_locked_minor', 'price_final_minor', 'price_seen_minor']), 0,
  'the driver''s export carries no passenger''s amounts');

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
  array['as', 'booking_id', 'conversation_id', 'messages', 'opened_at', 'trip_id'],
  'a conversation names its trip and booking, not the other member, the close reason, a legal hold or the read-only and purge dates');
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

-- A contest the system opened names no member (opened_by and against_user_id null): both sides of the booking
-- are parties, as the policy of 02 section 6.8.2 says, and neither gets the note.
update public.disputes set opened_by = null, against_user_id = null, opened_role = 'system', note = 'driver-wrote-this'
where id = 'a3800000-0000-4000-8000-0000000000d1';
select is(
  (select array_agg(pg_temp.uid(c) is not null and d ->> 'as' = 'party' and d ->> 'note' is null)
   from unnest(array['U-ACC', 'U-DRV']) as c,
     lateral jsonb_array_elements(pg_temp.data(c) -> 'disputes') as d
   where d ->> 'dispute_id' = 'a3800000-0000-4000-8000-0000000000d1'),
  array[true, true], 'a system-opened contest is in the export of the booking''s passenger and driver, as a party, without a note');
select is(jsonb_array_length(pg_temp.data('U-PAST') -> 'disputes'), 0, 'and not in a stranger''s');

-- A trip-level contest (booking_id null; here an interrupted trip's) follows 02 section 6.8.2's trip-participant branch:
-- the driver and the passengers still in the trip, not one who cancelled and not one blocked with the driver. A
-- late-arrival contest is out of that branch (B38c part 4: it holds the driver's own text, so a passenger's export
-- has none; 76-late-contest-privacy covers it).
insert into public.disputes (id, subject, trip_id, booking_id, opened_by, opened_role, against_user_id, reason_code,
  note, window_ends_at, status)
values ('a3800000-0000-4000-8000-0000000000d2', 'interrupted_trip', 'a2800000-0000-4000-8000-000000000001', null,
  pg_temp.uid('U-DRV'), 'driver', null, 'accident_or_emergency', 'my private words', now() + interval '1 day', 'open');
select is(
  (select array_agg(c || ':' || (exists (select 1 from jsonb_array_elements(pg_temp.data(c) -> 'disputes') as d
      where d ->> 'dispute_id' = 'a3800000-0000-4000-8000-0000000000d2'))::text order by c)
   from unnest(array['U-ACC', 'U-CXL', 'U-DRV', 'U-PAST']) as c),
  array['U-ACC:true', 'U-CXL:false', 'U-DRV:true', 'U-PAST:false'],
  'a trip-level contest is in the driver''s and a passenger''s export, not a cancelled or unrelated member''s');
select is(
  (select d ->> 'note' from jsonb_array_elements(pg_temp.data('U-ACC') -> 'disputes') as d
   where d ->> 'dispute_id' = 'a3800000-0000-4000-8000-0000000000d2'),
  null, 'and the passenger does not get the driver''s note');

-- Reports filed: status only (08 §20.10).
select is(pg_temp.keys(pg_temp.data('U-ACC') -> 'reports_filed' -> 0),
  array['at', 'category', 'closed_at', 'report_id', 'status', 'target_kind'],
  'a report filed shows its kind, category and status, never who it is about, the note, the evidence or the staff');

-- Moderation actions against the member: the target's columns of 02 §6.7.3 (the reason category included, S0-82),
-- without the moderator's own reason or name.
select is(pg_temp.keys(pg_temp.data('U-SUS') -> 'moderation_actions' -> 0),
  array['action', 'at', 'content_kind', 'ends_at', 'reason_code', 'starts_at', 'suspend_days', 'user_message'],
  'an action against the member shows what the target sees, without the moderator or their words');
insert into public.moderation_actions (target_user_id, moderator_id, action, suspend_days, starts_at, ends_at, reason, reason_code)
values (pg_temp.uid('U-SUS'), pg_temp.uid('ADM'), 'suspend', 7, now(), now() + interval '7 days',
  'Fictitious note with a category.', 'harassment');
select ok(private.export_data(pg_temp.uid('U-SUS')) -> 'moderation_actions' @> '[{"reason_code": "harassment"}]',
  'the category the member was shown is in their export');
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
select private.audit(pg_temp.uid('MOD'), 'search_flag.view', 'search_flag', pg_temp.uid('MOD')::text,
  jsonb_build_object('day', '2026-12-24', 'result_ids', jsonb_build_array(pg_temp.uid('U-ACC'))));
select private.audit(pg_temp.uid('MOD'), 'dispute.view', 'dispute', 'a3800000-0000-4000-8000-0000000000d1');
select private.audit(pg_temp.uid('MOD'), 'report.view', 'report', 'a3900000-0000-4000-8000-000000000001');
select private.audit(pg_temp.uid('MOD'), 'report.view', 'report', gen_random_uuid()::text);
select private.audit(pg_temp.uid('MOD'), 'moderation.warn', 'user', pg_temp.uid('U-ACC')::text,
  '{"suggested": "warn", "reports": []}', 'a warning for the test');
select is(
  (select array_agg(a ->> 'action' || ':' || (a ->> 'role') order by a ->> 'action', a ->> 'role')
   from jsonb_array_elements(pg_temp.data('U-ACC') -> 'staff_access') as a),
  array['dispute.view:moderator', 'report.view:moderator', 'search_flag.view:moderator', 'user.search:admin', 'user.view:admin', 'user.view:moderator'],
  'each staff read of the member, of their contest, of their report, each search and each search flag list that named them, with the staff role');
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

-- A passenger the driver blocked no longer sees the trip's contest, in the app or in the export.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is(
  (select count(*)::int from jsonb_array_elements(pg_temp.data('U-ACC') -> 'disputes') as d
   where d ->> 'dispute_id' = 'a3800000-0000-4000-8000-0000000000d2'),
  0, 'a trip-level contest is not in the export of a passenger the driver blocked');
delete from public.blocks where blocker_id = pg_temp.uid('U-DRV') and blocked_id = pg_temp.uid('U-ACC');

-- The staff read of the trip-level contest: listed for a party, not for a member who left the trip.
select private.audit(pg_temp.uid('MOD'), 'dispute.view', 'dispute', 'a3800000-0000-4000-8000-0000000000d2');
select is(
  (select array_agg(c || ':' || (select count(*) from jsonb_array_elements(pg_temp.data(c) -> 'staff_access') as a
      where a ->> 'action' = 'dispute.view')::text order by c)
   from unnest(array['U-CXL', 'U-DRV']) as c),
  array['U-CXL:0', 'U-DRV:2'], 'and the staff read of it is listed for a party only (the driver is a party to both contests, the member who left to none)');

-- A notification's context is cut to the member's own ids, instants and codes: another member's name or id, and a
-- text another member wrote, stay out (a reminder's driver name, a staff notice's user id, a removal's reason).
insert into public.notifications (user_id, type, ctx, dedupe_key)
values (pg_temp.uid('U-ACC'), 'reminder.t60',
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001', 'driver_name', 'Karim Haddad',
    'user_id', pg_temp.uid('U-REQ')::text, 'reason_text', 'drivers-own-words', 'late', true,
    'departure_at', '2026-12-23T05:30:00Z'), 'ctx-cut-b43');
select is(
  (select n -> 'ctx' from jsonb_array_elements(pg_temp.data('U-ACC') -> 'notifications') as n where n ->> 'type' = 'reminder.t60'),
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001', 'late', true, 'departure_at', '2026-12-23T05:30:00Z'),
  'a notification keeps its trip, instants and codes, and loses a name, a user id and another member''s text');

-- A conversation past its purge date is gone, held or not (as in the app: a held one would show that a report exists).
update public.conversations set opened_at = now() - interval '4 days', read_only_at = now() - interval '2 days',
  purge_after = now() - interval '1 day', last_message_at = now() - interval '3 days' where id = 'a3500000-0000-4000-8000-000000000001';
select is(
  (select count(*)::int from jsonb_array_elements(pg_temp.data('U-ACC') -> 'conversations') as c
   where c ->> 'conversation_id' = 'a3500000-0000-4000-8000-000000000001'),
  0, 'a conversation past its purge date is not in the export');

-- An invite has no pick-up point of the passenger yet: null, not [null, null].
update public.ride_requests set pickup_point = null where passenger_id = pg_temp.uid('U-REQ');
select is(pg_temp.data('U-REQ') -> 'requests' -> 0 -> 'pickup_point', 'null'::jsonb,
  'a request with no pick-up point shows null, not [null, null]');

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

-- rule account_deleting: account_inactive. A suspended or banned member is exported (03 section 1.2).
insert into public.data_exports (id, user_id, status, requested_at, next_allowed_at)
select x.id::uuid, pg_temp.uid(x.code), 'requested', now(), now() - interval '1 second'
from (values ('e4300000-0000-4000-8000-000000000011', 'U-SUS'), ('e4300000-0000-4000-8000-000000000012', 'U-BAN'),
  ('e4300000-0000-4000-8000-000000000013', 'U-NEW')) as x (id, code);
select is(pg_temp.svc($$select svc.export_account('e4300000-0000-4000-8000-000000000011')$$) ->> 'export_id',
  'e4300000-0000-4000-8000-000000000011', 'a suspended member''s export is built');
select is(pg_temp.svc($$select svc.export_account('e4300000-0000-4000-8000-000000000012')$$) ->> 'export_id',
  'e4300000-0000-4000-8000-000000000012', 'a banned member''s export is built');
update public.profile_private set account_status = 'deleting' where user_id = pg_temp.uid('U-NEW');
select is(pg_temp.svc($$select svc.export_account('e4300000-0000-4000-8000-000000000013')$$) ->> 'message', 'account_inactive',
  'rule account_deleting: an account being deleted is not exported');
select is((select e.status::text from public.data_exports as e where e.id = 'e4300000-0000-4000-8000-000000000013'),
  'requested', 'and its export stays requested');

select * from finish();
rollback;
