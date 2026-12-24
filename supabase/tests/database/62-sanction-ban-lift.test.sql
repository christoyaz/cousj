-- B40 part 5 (FC2c), the lift of a ban (design 06 §9.3, 02 §6.1.11 and §6.7, 03 §3.17; 08 §5.9): admin_lift_sanction on a 'ban'
-- row. An admin with a fresh sign-in lifts it; a moderator or a stale sign-in is refused. The account is recomputed from what
-- stands (active, or the older suspension that is still running), the keyed hash is deleted at once, nothing the ban ended
-- comes back (trips, series, staff roles), and the member is told. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(35);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- Runs one statement as a persona (aal2 for staff), keeping its effects: its jsonb result, or {state, message} when it raises.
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
create function pg_temp.ban(p_user text) returns jsonb language sql as $$
  select pg_temp.run_as('ADM', format('select public.admin_apply_sanction(%L::uuid, ''ban'', ''Repeated unsafe driving.'', p_reason_code => ''other'')',
    pg_temp.uid(p_user))) $$;
create function pg_temp.lift(p_code text, p_action uuid, p_stale boolean default false, p_key text default null)
returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_lift_sanction(%L::uuid, ''The appeal was upheld.'', %L::uuid)',
    p_action, p_key), p_stale) $$;
create function pg_temp.banrow(p_user text) returns uuid language sql as $$
  select m.id from public.moderation_actions as m where m.target_user_id = pg_temp.uid(p_user) and m.action = 'ban' limit 1 $$;
create function pg_temp.notes(p_user text, p_type text) returns bigint language sql as $$
  select count(*) from public.notifications as n where n.user_id = pg_temp.uid(p_user) and n.type = p_type $$;
create function pg_temp.acct(p_user text) returns jsonb language sql as $$
  select jsonb_build_object('status', pp.account_status, 'until', pp.suspended_until is not null)
  from public.profile_private as pp where pp.user_id = pg_temp.uid(p_user) $$;
create function pg_temp.pushes(p_user text, p_status text) returns bigint language sql as $$
  select count(*) from realtime.messages as r where r.topic = 'user:' || pg_temp.uid(p_user)::text and r.event = 'account.changed'
    and r.payload ->> 'status' = p_status $$;
create function pg_temp.hashes(p_action uuid) returns bigint language sql as $$
  select count(*) from private.banned_subjects as b where b.action_id = p_action $$;
-- Fires the deferred live-end triggers as the commit would.
create function pg_temp.settle() returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
end;
$$;

-- The staff of this file: U-PAST a moderator (banned below, to see that a lift gives no role back).
insert into public.user_roles (user_id, role, granted_by, reason) values
  (pg_temp.uid('U-PAST'), 'moderator', pg_temp.uid('ADM'), 'a second moderator for the sanction tests');
select vault.create_secret('fictitious-test-key-fc2c', 'ban_hash_key', 'FC2c pgTAP only; rolled back');

-- ================================================================================================================
-- 1. Who may lift a ban
-- ================================================================================================================
-- U-DRV is banned (their trips and series end); MA2 is the fixture's ban of U-BAN, with its hash.
select is(pg_temp.ban('U-DRV') ->> 'status', 'banned', 'an admin bans the driver');
select pg_temp.settle();
select is(pg_temp.lift('MOD', pg_temp.banrow('U-DRV')) ->> 'message', 'forbidden', 'a moderator cannot lift a ban');
select is(pg_temp.lift('ADM', pg_temp.banrow('U-DRV'), true) ->> 'message', 'reauth_required',
  'an admin with a stale sign-in cannot lift a ban');
select is(pg_temp.lift('ADM', 'a4000000-0000-4000-8000-0000000000ff') ->> 'message', 'not_found', 'a ban that does not exist is not found');
select is(pg_temp.acct('U-DRV'), jsonb_build_object('status', 'banned', 'until', false), 'and the refusals changed nothing');
select is(pg_temp.hashes(pg_temp.banrow('U-DRV')), 1::bigint, 'the hash is still there');

-- ================================================================================================================
-- 2. The lift
-- ================================================================================================================
create temp table before_push as select pg_temp.pushes('U-DRV', 'active') as n;
grant select on before_push to public;
create temp table before_lift as select
  (select count(*) from public.trips as t where t.driver_id = pg_temp.uid('U-DRV') and t.status = 'cancelled') as cancelled,
  (select count(*) from public.trip_series as s where s.driver_id = pg_temp.uid('U-DRV') and s.status = 'ended') as ended;
grant select on before_lift to public;
select is(pg_temp.lift('ADM', pg_temp.banrow('U-DRV'), false, 'a4400000-0000-4000-8000-0000000000a1') ->> 'status', 'active',
  'an admin lifts the ban, and the account is active');
select is(pg_temp.acct('U-DRV'), jsonb_build_object('status', 'active', 'until', false), 'with no end date');
select is(pg_temp.pushes('U-DRV', 'active') - (select b.n from before_push as b), 1::bigint, 'the member''s client is told over the user topic');
select is(pg_temp.hashes(pg_temp.banrow('U-DRV')), 0::bigint, 'the identity''s hash is deleted at once');
select is((select count(*) from public.moderation_actions as m where m.action = 'lift' and m.target_user_id = pg_temp.uid('U-DRV')
    and m.lifts_action_id = pg_temp.banrow('U-DRV') and m.moderator_id = pg_temp.uid('ADM')), 1::bigint, 'a lift row names the ban');
select is((select count(*) from public.moderation_actions as m where m.id = pg_temp.banrow('U-DRV') and m.action = 'ban'), 1::bigint,
  'and the ban row stays (the table is append-only)');
select is(pg_temp.notes('U-DRV', 'moderation.lifted'), 1::bigint, 'the member is told');
select is((select count(*) from private.audit_log as a where a.action = 'moderation.lift' and a.entity_id = pg_temp.uid('U-DRV')::text), 1::bigint,
  'one audit row');
select is((select count(*) from public.trips as t where t.driver_id = pg_temp.uid('U-DRV') and t.status = 'cancelled'),
  (select b.cancelled from before_lift as b), 'their cancelled trips stay cancelled');
select is((select count(*) from public.trip_series as s where s.driver_id = pg_temp.uid('U-DRV') and s.status = 'ended'),
  (select b.ended from before_lift as b), 'and their ended series stay ended');
select is(pg_temp.lift('ADM', pg_temp.banrow('U-DRV')) ->> 'message', 'invalid_state', 'a ban cannot be lifted twice');
select is(pg_temp.lift('ADM', pg_temp.banrow('U-DRV'), false, 'a4400000-0000-4000-8000-0000000000a1') ->> 'status', 'active',
  'a retry with the same key gets the same answer');
select is(pg_temp.lift('ADM', pg_temp.banrow('U-DRV'), true, 'a4400000-0000-4000-8000-0000000000a1') ->> 'message', 'reauth_required',
  'a retry after the sign-in has gone stale is refused, whatever the key');
select is(pg_temp.notes('U-DRV', 'moderation.lifted'), 1::bigint, 'and the member is not told twice');
select is(pg_temp.ban('U-DRV') ->> 'status', 'banned', 'a lifted member can be banned again');

-- ================================================================================================================
-- 3. Staff roles do not come back, and an older suspension that still runs does
-- ================================================================================================================
select is(pg_temp.ban('U-PAST') ->> 'status', 'banned', 'a moderator is banned (the role goes)');
select is(pg_temp.lift('ADM', pg_temp.banrow('U-PAST')) ->> 'status', 'active', 'and the ban is lifted');
select is((select count(*) from public.user_roles as ur where ur.user_id = pg_temp.uid('U-PAST')), 0::bigint, 'the role stays gone');
-- U-SUS is under MA1, a 7-day suspension that is still running: the ban hides it, the lift shows it again.
select is(pg_temp.ban('U-SUS') ->> 'status', 'banned', 'a suspended member is banned');
select is(pg_temp.lift('ADM', pg_temp.banrow('U-SUS')) ->> 'status', 'suspended', 'lifting the ban leaves the account suspended');
select is(pg_temp.acct('U-SUS'), jsonb_build_object('status', 'suspended', 'until', true), 'until the older suspension ends');
select is(pg_temp.notes('U-SUS', 'moderation.lifted'), 0::bigint, 'and the member is told nothing new (still suspended)');

-- ================================================================================================================
-- 4. The fixture ban, and the rules around it
-- ================================================================================================================
select is(pg_temp.hashes('a4000000-0000-4000-8000-000000000002'), 1::bigint, 'U-BAN has a hash');
insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence, status)
values ('a3900000-0000-4000-8000-000000000901', pg_temp.uid('ADM'), 'member', pg_temp.uid('U-BAN'), 'harassment', 'chat',
  '{"schema": 1}', 'open');
select is(pg_temp.lift('ADM', 'a4000000-0000-4000-8000-000000000002') ->> 'message', 'involved_party',
  'an admin who filed a report about the banned member is an involved party');
delete from public.reports where id = 'a3900000-0000-4000-8000-000000000901';
-- The account is gone (deletion cascades from auth.users; the ban row and the hash stay): the ban is still lifted, so the
-- person can sign in again, and nothing else is written.
delete from auth.users where id = pg_temp.uid('U-BAN');
select is((select count(*) from public.profile_private as pp where pp.user_id = pg_temp.uid('U-BAN')), 0::bigint, 'the banned account is deleted');
select is(pg_temp.lift('ADM', 'a4000000-0000-4000-8000-000000000002') ? 'action_id', true, 'an admin still lifts its ban');
select is(pg_temp.hashes('a4000000-0000-4000-8000-000000000002'), 0::bigint, 'and its hash goes');
select is(pg_temp.notes('U-BAN', 'moderation.lifted'), 0::bigint, 'with nobody to tell');
select is(pg_temp.lift('ADM', 'a4000000-0000-4000-8000-000000000002') ->> 'message', 'invalid_state', 'and the ban cannot be lifted twice');

select * from finish();
rollback;
