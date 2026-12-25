-- B40 part 3 (FC2), the ban (design 06 §9.3, 03 §3.17; 02 §6.1.11; 08 §5.9): admin_apply_sanction's 'ban' and the preview's
-- count. An admin with a fresh sign-in bans; a moderator or a stale sign-in is refused; without ban_hash_key (Vault) nothing
-- is written; with it the member's trips, seats, requests, pins and series end, the account is banned, staff roles go, the
-- identity's keyed hash is kept, and the member and the reports' reporters are told. The lift of a ban is part 5 (62), the sign-in
-- hook's rule B8 a later part. Fictitious people only; everything rolls back.
-- T1, T2 are U-DRV's trips, B1 U-ACC's seat on T1, RQ1 U-REQ's request, R1 U-INV's pin, S1 U-DRV's series.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(36);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- Runs one statement as a persona (aal2 for staff), keeping its effects: its jsonb result, or {state, message} when
-- it raises.
create function pg_temp.run_as(p_code text, p_sql text, p_stale boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code, p_stale);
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

-- The report C-1 on U-DRV, as 56 files it (in review, so a sanction may close it).
select pg_temp.rep(1, 'in_review', 'U-REQ', 'U-DRV');

-- ================================================================================================================
-- 1. Who may ban, and what fails closed
-- ================================================================================================================
select is(pg_temp.apply('MOD', 'U-DRV', 'ban') ->> 'message', 'forbidden', 'a moderator cannot ban');
select is(pg_temp.run_as('ADM', format('select public.admin_apply_sanction(%L::uuid, ''ban'', ''Repeated unsafe driving.'', p_reason_code => ''other'')',
    pg_temp.uid('U-DRV')), true) ->> 'message', 'reauth_required', 'an admin with a stale sign-in cannot ban');
select is(pg_temp.apply('ADM', 'ADM', 'ban') ->> 'message', 'self_action_forbidden', 'an admin cannot ban themselves');
select is(pg_temp.apply('ADM', 'U-DRV', 'ban') ->> 'message', 'ban_hash_key_missing', 'without the key in Vault a ban is refused');
select is(pg_temp.acct('U-DRV') ->> 'status', 'active', 'and nothing was written');
select is((select count(*) from public.moderation_actions as m where m.target_user_id = pg_temp.uid('U-DRV')), 0::bigint, 'not even the action row');
select vault.create_secret('fictitious-test-key-fc2', 'ban_hash_key', 'FC2 pgTAP only; rolled back');

-- ================================================================================================================
-- 2. A driver's ban
-- ================================================================================================================
-- S1 is the driver's own pause (a series a suspension paused is the same to a ban): the ban ends it, and the preview counts it.
select pg_temp.reset($q$ update public.trip_series set status = 'paused', paused_until = current_date + 30
  where id = 'a2900000-0000-4000-8000-000000000001' $q$);
select cmp_ok((pg_temp.preview('MOD', 'U-DRV', 'ban') ->> 'trips_cancelled')::int, '>=', 2,
  'the preview shows a moderator the trips a ban would cancel, all of them');
select is((pg_temp.preview('MOD', 'U-DRV', 'ban') ->> 'series_affected')::int, 1, 'and the series it ends, a paused one too');
select is(pg_temp.apply('ADM', 'U-DRV', 'ban', p_message => 'Your account is closed.',
    p_reports => '{a3900000-0000-4000-8000-000000000301}') ->> 'status', 'banned', 'an admin bans the driver');
select pg_temp.settle();
select is((select jsonb_build_object('action', m.action, 'days', m.suspend_days, 'ends_at', m.ends_at, 'reports', m.report_ids)
    from public.moderation_actions as m where m.target_user_id = pg_temp.uid('U-DRV') and m.action = 'ban'),
  jsonb_build_object('action', 'ban', 'days', null, 'ends_at', null, 'reports', jsonb_build_array('a3900000-0000-4000-8000-000000000301')),
  'one ban row, with no days and no end, naming the report');
select is(pg_temp.acct('U-DRV'), jsonb_build_object('status', 'banned', 'until', null), 'the account is banned, with no end');
select is((select count(*) from public.trips as t where t.id in ('a2800000-0000-4000-8000-000000000001', 'a2800000-0000-4000-8000-000000000002')
    and t.status = 'cancelled' and t.cancelled_by = 'system' and t.cancel_reason_code = 'moderation'), 2::bigint,
  'their future trips are cancelled by the system for moderation');
select is((select jsonb_build_object('status', s.status, 'ended', s.ended_at is not null, 'paused', s.paused_until)
    from public.trip_series as s where s.id = 'a2900000-0000-4000-8000-000000000001'),
  jsonb_build_object('status', 'ended', 'ended', true, 'paused', null), 'their series end for good');
select is((select b.status::text from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'), 'cancelled_by_system',
  'a passenger on their trip is cancelled by the system');
select is((select r.status::text from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000301'), 'actioned',
  'the report is closed as actioned');
select is((select count(*) from private.banned_subjects as b join private.identity_links as l on l.user_id = pg_temp.uid('U-DRV')
    where b.subject_hash = private.subject_hash(l.tid, l.oid) and b.action_id = (pg_temp.act('U-DRV', 'ban')).id), 1::bigint,
  'the identity''s keyed hash is kept, with the ban''s action');
select is(pg_temp.notes('U-DRV', 'moderation.banned'), 1::bigint, 'the member is told');
select is((select n.ctx ->> 'user_message' from public.notifications as n
    where n.user_id = pg_temp.uid('U-DRV') and n.type = 'moderation.banned'), 'Your account is closed.', 'with the staff''s message, never the reason');
select is(pg_temp.audits('moderation.ban', 'U-DRV'), 1::bigint, 'one audit row');
select is(pg_temp.apply('ADM', 'U-DRV', 'ban', p_key => 'a4400000-0000-4000-8000-000000000001') ->> 'message', 'invalid_state',
  'a banned member is refused again, whatever the retry key');

select is(pg_temp.apply('ADM', 'U-DRV', 'ban') ->> 'message', 'invalid_state', 'a banned member cannot be banned again');
select is(pg_temp.lift('MOD', (pg_temp.act('U-DRV', 'ban')).id::text) ->> 'message', 'forbidden',
  'lifting a ban is an admin''s (62 lifts one)');
select private.recompute_account_status(pg_temp.uid('U-DRV'), now() + interval '60 days');
select is(pg_temp.acct('U-DRV') ->> 'status', 'banned', 'a recompute leaves a banned account alone');

-- A retry with the same key answers the same, and an admin banned by another admin is no admin any more (the order a
-- mutual ban runs in, one after the other: the second finds itself refused).
select pg_temp.apply('ADM', 'U-CXL', 'ban', p_key => 'a4400000-0000-4000-8000-000000000002');
select is(pg_temp.apply('ADM', 'U-CXL', 'ban', p_key => 'a4400000-0000-4000-8000-000000000002') ->> 'action', 'ban',
  'a retry with the same key answers the same');
select is((select count(*) from public.moderation_actions as m where m.target_user_id = pg_temp.uid('U-CXL') and m.action = 'ban'), 1::bigint,
  'and there is still one ban row');
select is(pg_temp.apply('ADM', 'U-PIN', 'ban') ->> 'status', 'banned', 'an admin bans another admin');
select is(pg_temp.apply('U-PIN', 'U-ACC', 'ban') ->> 'message', 'forbidden', 'who can then ban nobody');

-- ================================================================================================================
-- 3. A passenger, a requester and a member with a pin; staff; the retry key
-- ================================================================================================================
select is(pg_temp.apply('ADM', 'U-REQ', 'ban') ->> 'bookings_cancelled', '0', 'a requester has no seat');
select is((select r.status::text from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001'), 'cancelled',
  'their pending request is cancelled');
select is(pg_temp.apply('ADM', 'U-INV', 'ban') ->> 'action', 'ban', 'a member with a pin is banned');
select is((select p.status::text from public.passenger_requests as p where p.id = 'a3200000-0000-4000-8000-000000000001'), 'cancelled',
  'their pin is cancelled');
select is(pg_temp.apply('ADM', 'U-PAST', 'ban') ->> 'status', 'banned', 'an admin bans a moderator');
select is((select count(*) from public.user_roles as r where r.user_id = pg_temp.uid('U-PAST')), 0::bigint, 'their staff role is gone');
select is(pg_temp.audits('role.revoke', 'U-PAST'), 1::bigint, 'audited as role.revoke');
select is(private.job_moderation_expiry(now() + interval '90 days'), (select count(*)::int from public.profile_private as pp
    where pp.account_status = 'suspended' and pp.suspended_until <= now() + interval '90 days'),
  'the expiry job never touches a banned account');
select is((select count(*) from public.profiles as p join pre_verified as v on v.id = p.id
    where p.verified_at is distinct from v.verified_at), 0::bigint, 'no ban touches the Verified mark (T-VER-6)');

select * from finish();
rollback;
