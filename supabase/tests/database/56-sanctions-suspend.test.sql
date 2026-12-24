-- B40 part 3, second half (FC1b): what a suspension does and how it ends (design 03 §3.17, 06 §9.3;
-- 02 §6.7.3): admin_apply_sanction's suspend_7d and suspend_30d (the trips, seats, requests, pins, series and live
-- sharing they end, who is told, the audit row) and admin_lift_sanction. Who may
-- execute them is the generated matrix (supabase/tests/rpc/admin_lift_sanction); the preview, the warning, the reports
-- and the refusals are 55-sanctions. Ban is a later part. Fictitious people only; everything rolls back.
-- T1 is U-DRV's trip tomorrow, T2 the day after, B1 U-ACC's seat on T1, RQ1 U-REQ's request, R1 U-INV's pin, LS1 T1's
-- live session, S1 U-DRV's series, C-1 the fixture report on U-DRV.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(65);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- Runs one statement as a persona (aal2 for staff), keeping its effects: its jsonb result, or {state, message} when
-- it raises.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.preview(p_code text, p_user text, p_action text) returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_preview_sanction(%L::uuid, %L)',
    pg_temp.uid(p_user), p_action)) $$;
create function pg_temp.apply(p_code text, p_user text, p_action text, p_reason text default 'Repeated rude messages.',
  p_message text default null, p_reports text default '{}', p_key text default null) returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_apply_sanction(%L::uuid, %L, %L, %L, %L::uuid[], %L::uuid, %L)',
    pg_temp.uid(p_user), p_action, p_reason, p_message, p_reports, p_key,
    case when p_action <> 'warn' then 'other' end)) $$;
create function pg_temp.lift(p_code text, p_action text, p_reason text default 'The appeal was upheld.')
returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_lift_sanction(%L::uuid, %L)', p_action, p_reason)) $$;
-- Fires the deferred live-end triggers as the commit would.
create function pg_temp.settle() returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
end;
$$;
-- Puts rows back by hand (as the owner, with the status triggers off: no transition writes this).
create function pg_temp.reset(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.notes(p_user text, p_type text) returns bigint language sql as $$
  select count(*) from public.notifications as n where n.user_id = pg_temp.uid(p_user) and n.type = p_type $$;
create function pg_temp.audits(p_action text, p_user text) returns bigint language sql as $$
  select count(*) from private.audit_log as a where a.action = p_action and a.entity = 'user'
    and a.entity_id = pg_temp.uid(p_user)::text $$;
create function pg_temp.acct(p_user text) returns jsonb language sql as $$
  select jsonb_build_object('status', pp.account_status, 'until', pp.suspended_until)
  from public.profile_private as pp where pp.user_id = pg_temp.uid(p_user) $$;
-- The persona's action row of a kind (and of a length, for the suspensions; one row matches at each use).
create function pg_temp.act(p_user text, p_kind text, p_days int default null) returns public.moderation_actions
language sql as $$
  select m from public.moderation_actions as m where m.target_user_id = pg_temp.uid(p_user) and m.action::text = p_kind
    and (p_days is null or m.suspend_days = p_days) limit 1 $$;
-- A report of its own (the reporter U-REQ and the target U-UNR unless told otherwise).
create function pg_temp.rep(p_n int, p_status text, p_reporter text default 'U-REQ', p_target text default 'U-UNR')
returns text language plpgsql as $$
declare
  v_id constant text := format('a3900000-0000-4000-8000-0000000003%s', lpad(p_n::text, 2, '0'));
begin
  insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence, status, assigned_to)
  values (v_id::uuid, pg_temp.uid(p_reporter), 'member', pg_temp.uid(p_target), 'harassment', 'chat',
    jsonb_build_object('schema', 1), p_status::public.report_status, pg_temp.uid('MOD'));
  return v_id;
end;
$$;

-- The staff of this file: MOD and ADM (personas), U-PAST a second moderator, U-PIN a second admin.
insert into public.user_roles (user_id, role, granted_by, reason) values
  (pg_temp.uid('U-PAST'), 'moderator', pg_temp.uid('ADM'), 'a second moderator for the sanction tests'),
  (pg_temp.uid('U-PIN'), 'admin', pg_temp.uid('ADM'), 'a second admin for the sanction tests');
create temp table pre_verified as select p.id, p.verified_at from public.profiles as p;
grant select on pre_verified to public;


-- A warning to lift later (a warning cannot be lifted).
select pg_temp.apply('MOD', 'U-UNR', 'warn');

-- ================================================================================================================
-- 4. suspend_7d on a driver: what it ends, who is told, which reports close
-- ================================================================================================================
select is(pg_temp.apply('MOD', 'U-DRV', 'suspend_7d', p_reports => '{a3900000-0000-4000-8000-000000000001}',
    p_message => 'Your account is paused for 7 days.')
    - 'action_id' - 'ends_at' - 'status',
  jsonb_build_object('action', 'suspend_7d', 'trips_cancelled', 2, 'bookings_cancelled', 1, 'reports_actioned', 1),
  'a moderator suspends the driver for 7 days, closing the report');
select pg_temp.settle();
select is((select jsonb_build_object('action', m.action, 'days', m.suspend_days, 'hours', extract(epoch from m.ends_at - m.starts_at) / 3600,
      'reports', m.report_ids, 'message', m.user_message)
    from public.moderation_actions as m where m.id = (pg_temp.act('U-DRV', 'suspend', 7)).id),
  jsonb_build_object('action', 'suspend', 'days', 7, 'hours', 168, 'reports', jsonb_build_array('a3900000-0000-4000-8000-000000000001'),
    'message', 'Your account is paused for 7 days.'), 'one suspend row: 7 days to the hour, with the report');
select is(pg_temp.acct('U-DRV'), jsonb_build_object('status', 'suspended', 'until', (pg_temp.act('U-DRV', 'suspend', 7)).ends_at),
  'the account is suspended until the end');
select is((select count(*) from public.trips as t where t.id in ('a2800000-0000-4000-8000-000000000001', 'a2800000-0000-4000-8000-000000000002')
    and t.status = 'cancelled' and t.cancelled_by = 'system' and t.cancel_reason_code = 'moderation' and t.late_cancel is false),
  2::bigint, 'both trips are cancelled by the system for moderation, never late');
select is((select jsonb_build_object('status', b.status, 'reason', b.cancel_reason_code, 'late', b.late_cancel)
    from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'),
  jsonb_build_object('status', 'cancelled_by_system', 'reason', null, 'late', false),
  'the seat is cancelled by the system, with no reason code the other member could read');
select is((select t.seats_booked from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), 0::smallint, 'and its seat given back');
select is((select jsonb_build_object('status', r.status, 'reason', r.closed_reason)
    from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001'),
  jsonb_build_object('status', 'cancelled', 'reason', 'trip_cancelled'), 'the pending request on the trip is cancelled');
select is((select count(*) from public.reliability_events as e where e.user_id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'))),
  0::bigint, 'no reliability mark is written');
select is((select jsonb_build_object('status', s.status, 'until', s.paused_until)
    from public.trip_series as s where s.id = 'a2900000-0000-4000-8000-000000000001'),
  jsonb_build_object('status', 'paused',
    'until', (((pg_temp.act('U-DRV', 'suspend', 7)).ends_at at time zone 'Asia/Beirut')::date + 1)::text),
  'the series is paused until the day after the end');
select is((select jsonb_build_object('reason', s.end_reason, 'ended', s.ended_at is not null)
    from public.live_sessions as s where s.id = 'a3a00000-0000-4000-8000-000000000001'),
  jsonb_build_object('reason', 'trip_cancelled', 'ended', true), 'the driver''s live session ended with the cancel');
select is((select jsonb_build_object('status', r.status, 'by', r.closed_by, 'closed', r.closed_at is not null,
      'reason', r.resolution_reason) from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000001'),
  jsonb_build_object('status', 'actioned', 'by', pg_temp.uid('MOD'), 'closed', true, 'reason', 'Repeated rude messages.'),
  'the report is actioned');
select is(pg_temp.notes('U-ACC', 'booking.cancelled_by_system') + pg_temp.notes('U-ACC', 'report.closed')
    + pg_temp.notes('U-REQ', 'request.cancelled') + pg_temp.notes('U-DRV', 'moderation.suspended'), 4::bigint,
  'the passenger, the requester, the reporter and the driver are each told once');
select is((select n.ctx ->> 'user_message' from public.notifications as n
    where n.user_id = pg_temp.uid('U-DRV') and n.type = 'moderation.suspended'), 'Your account is paused for 7 days.',
  'the driver''s notice carries the message');
select is((select a.diff from private.audit_log as a where a.action = 'moderation.suspend' and a.entity_id = pg_temp.uid('U-DRV')::text),
  jsonb_build_object('suggested', 'warn', 'ends_at', (pg_temp.act('U-DRV', 'suspend', 7)).ends_at, 'trips_cancelled', 2,
    'bookings_cancelled', 1, 'reports', 1), 'one moderation.suspend audit row with the counts');
select is(pg_temp.notes('U-UNR', 'moderation.suspended'), 0::bigint, 'nobody else is told');
select is(pg_temp.run_as('MOD', 'select public.admin_apply_sanction(''a3900000-0000-4000-8000-000000000001''::uuid, ''warn'', ''A reason of length.'')')
    ->> 'message', 'not_found', 'a report id is no member id');

-- ================================================================================================================
-- 5. Overlaps and the lift
-- ================================================================================================================
select is(pg_temp.apply('MOD', 'U-DRV', 'suspend_30d') - 'action_id' - 'ends_at' - 'status',
  jsonb_build_object('action', 'suspend_30d', 'trips_cancelled', 0, 'bookings_cancelled', 0, 'reports_actioned', 0),
  'a 30-day suspension while suspended finds nothing more to cancel');
select is(pg_temp.acct('U-DRV'), jsonb_build_object('status', 'suspended', 'until', (pg_temp.act('U-DRV', 'suspend', 30)).ends_at),
  'the account follows the later end');
select is((select (a.diff ->> 'suggested') from private.audit_log as a where a.action = 'moderation.suspend'
    and a.entity_id = pg_temp.uid('U-DRV')::text order by a.id desc limit 1), 'suspend_30d', 'the ladder: 7 days is followed by 30');
select is((select s.paused_until from public.trip_series as s where s.id = 'a2900000-0000-4000-8000-000000000001'),
  ((pg_temp.act('U-DRV', 'suspend', 7)).ends_at at time zone 'Asia/Beirut')::date + 1, 'a paused series keeps its date when a longer suspension follows');
select is(pg_temp.lift('MOD', (pg_temp.act('U-DRV', 'suspend', 30)).id::text, 'short') ->> 'message', 'reason_required', 'a lift needs a reason');
select is(pg_temp.lift('MOD', (pg_temp.act('U-UNR', 'warn')).id::text) ->> 'message', 'invalid_state', 'a warning cannot be lifted');
select is(pg_temp.lift('MOD', gen_random_uuid()::text) ->> 'message', 'not_found', 'an unknown action is not_found');
select is(pg_temp.lift('MOD', 'a4000000-0000-4000-8000-000000000002') ->> 'message', 'forbidden', 'a moderator cannot lift a ban');
select is(pg_temp.lift('U-UNR', (pg_temp.act('U-DRV', 'suspend', 30)).id::text) ->> 'message', 'forbidden', 'a member is no staff');
select is(pg_temp.lift('MOD', (pg_temp.act('U-DRV', 'suspend', 30)).id::text) - 'action_id' - 'lifts_action_id' - 'suspended_until',
  jsonb_build_object('status', 'suspended'), 'a moderator lifts the 30-day suspension');
select is((select jsonb_build_object('action', m.action, 'by', m.moderator_id, 'reason', m.reason, 'ends', m.ends_at)
    from public.moderation_actions as m where m.lifts_action_id is not null and m.target_user_id = pg_temp.uid('U-DRV')),
  jsonb_build_object('action', 'lift', 'by', pg_temp.uid('MOD'), 'reason', 'The appeal was upheld.', 'ends', null),
  'a lift is a new row that points at the first');
select is(pg_temp.acct('U-DRV') ->> 'status', 'suspended', 'the 7-day suspension still stands');
select is((select jsonb_build_object('status', s.status, 'until', s.paused_until) from public.trip_series as s
    where s.id = 'a2900000-0000-4000-8000-000000000001'),
  jsonb_build_object('status', 'paused', 'until', ((pg_temp.act('U-DRV', 'suspend', 7)).ends_at at time zone 'Asia/Beirut')::date + 1),
  'the series pause falls back to the remaining suspension''s end');
select is(pg_temp.acct('U-DRV'), jsonb_build_object('status', 'suspended', 'until', (pg_temp.act('U-DRV', 'suspend', 7)).ends_at),
  'until its own end');
select is(pg_temp.notes('U-DRV', 'moderation.lifted') + pg_temp.audits('moderation.lift', 'U-DRV'), 1::bigint,
  'one moderation.lift audit row is written and the member is not told while still suspended');
select is(pg_temp.lift('MOD', (select m.lifts_action_id::text from public.moderation_actions as m
    where m.target_user_id = pg_temp.uid('U-DRV') and m.action = 'lift')) ->> 'message', 'invalid_state', 'a lifted suspension is not lifted twice');
select is(pg_temp.lift('MOD', (pg_temp.act('U-DRV', 'suspend', 7)).id::text) ->> 'status', 'active', 'lifting the last one returns the account to active');
select is(pg_temp.acct('U-DRV'), jsonb_build_object('status', 'active', 'until', null), 'with no end date');
select is(pg_temp.notes('U-DRV', 'moderation.lifted'), 1::bigint, 'the member is told once the account is active again');
select is((select jsonb_build_object('status', s.status, 'until', s.paused_until) from public.trip_series as s
    where s.id = 'a2900000-0000-4000-8000-000000000001'),
  jsonb_build_object('status', 'active', 'until', null), 'the lift resumes the series its suspension paused');
select is((select t.status::text from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), 'cancelled',
  'cancelled trips are not restored');
select is((select count(*) from public.moderation_actions as m where m.target_user_id = pg_temp.uid('U-DRV')),
  4::bigint, 'the table keeps all four rows');

-- ================================================================================================================
-- 6. A passenger's suspension: their seat, their request, their pin
-- ================================================================================================================
create function pg_temp.revive() returns void language plpgsql as $$
begin
  delete from public.notifications where type in ('booking.cancelled_by_system', 'request.cancelled');
  perform pg_temp.reset($q$ update public.trips set status = 'scheduled', cancelled_at = null, cancelled_by = null,
      cancel_reason_code = null, late_cancel = null where id::text like 'a2800000-%' $q$);
  perform pg_temp.reset($q$ update public.trips set seats_booked = 1 where id = 'a2800000-0000-4000-8000-000000000001' $q$);
  perform pg_temp.reset($q$ update public.bookings set status = 'confirmed', cancelled_at = null, cancel_reason_code = null,
      late_cancel = null, cancel_lead_s = null where id = 'a3300000-0000-4000-8000-000000000001' $q$);
  perform pg_temp.reset($q$ update public.ride_requests set status = 'pending', closed_reason = null, decided_at = null
    where id = 'a3100000-0000-4000-8000-000000000001' $q$);
  perform pg_temp.reset($q$ update public.live_sessions set ended_at = null, end_reason = null
    where id = 'a3a00000-0000-4000-8000-000000000001' $q$);
end;
$$;
select pg_temp.revive();
select is(pg_temp.apply('MOD', 'U-ACC', 'suspend_7d') - 'action_id' - 'ends_at' - 'status',
  jsonb_build_object('action', 'suspend_7d', 'trips_cancelled', 0, 'bookings_cancelled', 1, 'reports_actioned', 0),
  'a moderator suspends a passenger');
select is((select jsonb_build_object('status', b.status, 'reason', b.cancel_reason_code)
    from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'),
  jsonb_build_object('status', 'cancelled_by_system', 'reason', null), 'their seat is cancelled, with no reason code the driver could read');
select is((select count(*) from public.bookings as b where b.cancel_reason_code::text = 'moderation'), 0::bigint,
  'no booking ever tells the other party that moderation ended it (08 AZ-9)');
select is((select t.status::text from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), 'scheduled',
  'the trip goes on');
select is(pg_temp.notes('U-DRV', 'booking.cancelled_by_system'), 1::bigint, 'the driver is told, neutrally');
select is(pg_temp.apply('MOD', 'U-REQ', 'suspend_7d') ->> 'bookings_cancelled', '0', 'a requester has no seat');
select is((select jsonb_build_object('status', r.status, 'reason', r.closed_reason)
    from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001'),
  jsonb_build_object('status', 'cancelled', 'reason', 'party_inactive'), 'their pending request is cancelled');
select is(pg_temp.apply('MOD', 'U-INV', 'suspend_7d') ->> 'action', 'suspend_7d', 'a member with a pin is suspended');
select is((select p.status::text from public.passenger_requests as p where p.id = 'a3200000-0000-4000-8000-000000000001'),
  'cancelled', 'their pin is cancelled');
select is((select count(*) from public.passenger_requests as p where p.status = 'open' and p.passenger_id <> pg_temp.uid('U-INV')), 2::bigint,
  'other members'' pins stay open');

-- ================================================================================================================
-- 7. A trip in progress goes on; only its live sharing ends
-- ================================================================================================================
select pg_temp.revive();
select pg_temp.reset($q$ update public.trips set status = 'in_progress', started_at = now(), driver_started_at = now(),
    departure_at = now() - interval '30 minutes', latest_arrival_at = now() + interval '40 minutes',
    planned_arrival_at = now() + interval '35 minutes', window_end_at = now() + interval '100 minutes'
  where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.apply('MOD', 'U-DRV', 'suspend_7d') ->> 'trips_cancelled', '1', 'only the trip not yet started is cancelled');
select pg_temp.settle();
select is((select t.status::text from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), 'in_progress',
  'the trip in progress may finish');
select is((select s.end_reason::text from public.live_sessions as s where s.id = 'a3a00000-0000-4000-8000-000000000001'),
  'switched_off', 'its live sharing ends, as switched_off');
select is((select t.status::text from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002'), 'cancelled', 'and T2 is cancelled');

-- ================================================================================================================
-- 7b. A passenger's boarded seat: the trip goes on, the live sharing they watch ends
-- ================================================================================================================
select pg_temp.revive();
select pg_temp.reset($q$ update public.trips set status = 'in_progress', started_at = now(), driver_started_at = now(),
    departure_at = now() - interval '30 minutes', latest_arrival_at = now() + interval '40 minutes',
    planned_arrival_at = now() + interval '35 minutes', window_end_at = now() + interval '100 minutes'
  where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select pg_temp.reset($q$ update public.bookings set status = 'boarded' where id = 'a3300000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.apply('MOD', 'U-ACC', 'suspend_7d') ->> 'bookings_cancelled', '0', 'a boarded seat is not cancelled');
select pg_temp.settle();
select is((select s.end_reason::text from public.live_sessions as s where s.id = 'a3a00000-0000-4000-8000-000000000001'),
  'roster_changed', 'but the live sharing it watches ends, as roster_changed');
select is((select jsonb_build_object('trip', t.status, 'seat', b.status) from public.trips as t join public.bookings as b on b.trip_id = t.id
    where b.id = 'a3300000-0000-4000-8000-000000000001'), jsonb_build_object('trip', 'in_progress', 'seat', 'boarded'),
  'the trip goes on and the seat stays boarded');

-- ================================================================================================================
-- 7c. The end bound (L4a): a trip departing exactly at the end is kept, one just before it is cancelled
-- ================================================================================================================
select pg_temp.revive();
create function pg_temp.depart(p_trip text, p_at timestamptz) returns void language plpgsql as $$
begin
  perform pg_temp.reset(format($q$ update public.trips set departure_at = %1$L::timestamptz,
      latest_arrival_at = %1$L::timestamptz + (latest_arrival_at - departure_at),
      planned_arrival_at = %1$L::timestamptz + (planned_arrival_at - departure_at),
      window_end_at = %1$L::timestamptz + (window_end_at - departure_at)
    where id = %2$L $q$, p_at, p_trip));
end;
$$;
select pg_temp.depart('a2800000-0000-4000-8000-000000000001', now() + interval '168 hours');
select pg_temp.depart('a2800000-0000-4000-8000-000000000002', now() + interval '168 hours' - interval '3 hours');
select is(pg_temp.apply('MOD', 'U-DRV', 'suspend_7d') ->> 'trips_cancelled', '1', 'only the trip before the end is cancelled');
select is((select t.status::text from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), 'scheduled',
  'a trip departing exactly at the end is kept');
select is((select t.status::text from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002'), 'cancelled',
  'and one departing a few hours earlier is cancelled');

-- ================================================================================================================
-- 7d. A staff member is lifted by an admin only (06 R-11, #458)
-- ================================================================================================================
select pg_temp.apply('ADM', 'U-PAST', 'suspend_7d');
select pg_temp.apply('ADM', 'U-PIN', 'suspend_7d');
select is(pg_temp.lift('MOD', (pg_temp.act('U-PAST', 'suspend', 7)).id::text) ->> 'message', 'forbidden',
  'a moderator cannot lift a moderator''s suspension');
select is(pg_temp.lift('MOD', (pg_temp.act('U-PIN', 'suspend', 7)).id::text) ->> 'message', 'forbidden',
  'nor an admin''s');
select is(pg_temp.lift('ADM', (pg_temp.act('U-PAST', 'suspend', 7)).id::text) ->> 'status', 'active',
  'an admin lifts a moderator''s suspension');

-- ================================================================================================================
-- 9. The ladder (L4b): 7 days, then 30, then a ban (60-sanction-ban)
-- ================================================================================================================
select is(pg_temp.apply('MOD', 'U-CXL', 'suspend_30d') ->> 'action', 'suspend_30d', 'a first suspension may be the 30-day one');
select is(pg_temp.preview('MOD', 'U-CXL', 'warn') ->> 'suggested', 'ban', 'after a 30-day suspension the ladder suggests a ban');
select is(pg_temp.apply('ADM', 'U-CXL', 'ban') ->> 'message', 'ban_hash_key_missing', 'and a ban without the key in Vault is refused (60-sanction-ban has the ban)');


-- ================================================================================================================
-- 8. T-VER-6: no sanction touches the Verified mark
-- ================================================================================================================
select is((select count(*) from public.profiles as p join pre_verified as v on v.id = p.id
    where p.verified_at is distinct from v.verified_at), 0::bigint, 'no profile''s verified_at changed');

select * from finish();
