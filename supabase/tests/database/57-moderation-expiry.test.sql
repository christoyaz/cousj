-- B40 part 3, last piece (FC1c): the moderation-expiry job (design 03 §3.17, §6; 03 §1.5). A suspension whose end has
-- passed returns the account to active, its member is told once, a second run finds nothing, the account stays suspended
-- when a suspension still stands, and the job is scheduled every five minutes. Who may execute it is the generated matrix
-- (rpc/private-helpers). Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(27);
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
create function pg_temp.apply(p_code text, p_user text, p_action text, p_reason text default 'Repeated rude messages.',
  p_message text default null, p_reports text default '{}', p_key text default null) returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_apply_sanction(%L::uuid, %L, %L, %L, %L::uuid[], %L::uuid, %L)',
    pg_temp.uid(p_user), p_action, p_reason, p_message, p_reports, p_key,
    case when p_action <> 'warn' then 'other' end)) $$;
-- Puts rows back by hand (as the owner, with the status triggers off: no transition writes this).
create function pg_temp.reset(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.notes(p_user text) returns bigint language sql as $$
  select count(*) from public.notifications as n where n.user_id = pg_temp.uid(p_user) and n.type = 'moderation.lifted' $$;
create function pg_temp.acct(p_user text) returns jsonb language sql as $$
  select jsonb_build_object('status', pp.account_status, 'until', pp.suspended_until)
  from public.profile_private as pp where pp.user_id = pg_temp.uid(p_user) $$;

-- The moderator MOD (a persona) suspends U-NEW for 7 days and U-UNR for 30.
select is(pg_temp.apply('MOD', 'U-NEW', 'suspend_7d') ->> 'status', 'suspended', 'U-NEW is suspended for 7 days');
select is(pg_temp.apply('MOD', 'U-UNR', 'suspend_30d') ->> 'status', 'suspended', 'U-UNR is suspended for 30 days');

select is(private.job_moderation_expiry(now() + interval '3 days'), 0, 'three days in, nothing has ended');
select is(pg_temp.acct('U-NEW') ->> 'status', 'suspended', 'and the suspension stands');
select is(private.job_moderation_expiry(now() + interval '8 days'),
  (select count(*)::int from public.profile_private as pp where pp.account_status = 'suspended'
    and pp.suspended_until <= now() + interval '8 days'),
  'by day eight the job ends each suspension that is due, the fixture ones too');
select is(pg_temp.acct('U-NEW'), jsonb_build_object('status', 'active', 'until', null), 'the account is active again');
select is(pg_temp.acct('U-UNR') ->> 'status', 'suspended', 'a 30-day suspension still stands');
select is((select n.ctx from public.notifications as n where n.user_id = pg_temp.uid('U-NEW') and n.type = 'moderation.lifted'),
  jsonb_build_object('expired', true), 'the member is told it has ended');
select is(private.job_moderation_expiry(now() + interval '9 days'), 0, 'a second run finds nothing');
select is(pg_temp.notes('U-NEW'), 1::bigint, 'and tells nobody twice');

-- The boundary: a suspension ending exactly at p_now has ended (the scan's <= and the recompute's > are opposites), and the
-- notice's dedupe key (the member and the end second) makes a second send for the same end a no-op.
select is(pg_temp.apply('MOD', 'U-REQ', 'suspend_7d') ->> 'status', 'suspended', 'U-REQ is suspended for 7 days');
select is(private.job_moderation_expiry((select m.ends_at from public.moderation_actions as m
    where m.target_user_id = pg_temp.uid('U-REQ') and m.action = 'suspend')), 1, 'a suspension ending exactly at p_now has ended');
select is(pg_temp.notes('U-REQ'), 1::bigint, 'and the member is told once');
select pg_temp.reset(format($q$ update public.profile_private set account_status = 'suspended',
  suspended_until = (select m.ends_at from public.moderation_actions as m where m.target_user_id = %1$L and m.action = 'suspend')
  where user_id = %1$L $q$, pg_temp.uid('U-REQ')));
select private.job_moderation_expiry((select m.ends_at from public.moderation_actions as m
  where m.target_user_id = pg_temp.uid('U-REQ') and m.action = 'suspend'));
select is(pg_temp.notes('U-REQ'), 1::bigint, 'a second send for the same end second is a no-op');

-- The series a suspension paused resume with the account (03 §6, as an early lift resumes them). S1 is U-DRV's: the apply
-- pauses it until the Beirut day after the end; a pause of the member's own, beyond that day, stays.
select is(pg_temp.apply('MOD', 'U-DRV', 'suspend_7d') ->> 'status', 'suspended', 'U-DRV is suspended for 7 days');
select is((select s.status::text from public.trip_series as s where s.id = 'a2900000-0000-4000-8000-000000000001'), 'paused',
  'and the apply paused S1');
select private.job_moderation_expiry(now() + interval '8 days');
select is((select jsonb_build_object('status', s.status, 'until', s.paused_until) from public.trip_series as s
  where s.id = 'a2900000-0000-4000-8000-000000000001'), jsonb_build_object('status', 'active', 'until', null),
  'when the suspension ends S1 is active again');
select pg_temp.reset(format($q$ update public.profile_private set account_status = 'suspended',
  suspended_until = now() + interval '7 days' where user_id = %L $q$, pg_temp.uid('U-DRV')));
select pg_temp.reset(format($q$ update public.trip_series set status = 'paused',
  paused_until = ((now() + interval '40 days') at time zone 'Asia/Beirut')::date where id = %L $q$,
  'a2900000-0000-4000-8000-000000000001'));
select private.job_moderation_expiry(now() + interval '8 days');
select is((select s.status::text from public.trip_series as s where s.id = 'a2900000-0000-4000-8000-000000000001'), 'paused',
  'a pause of the member''s own, beyond that day, stays when the account is active again');
-- A pause of the member's own that ends sooner than the suspension's day (an overlapping suspension leaves the first's earlier
-- date) resumes with the account too.
select pg_temp.reset(format($q$ update public.profile_private set account_status = 'suspended',
  suspended_until = now() + interval '7 days' where user_id = %L $q$, pg_temp.uid('U-DRV')));
select pg_temp.reset(format($q$ update public.trip_series set status = 'paused',
  paused_until = ((now() + interval '2 days') at time zone 'Asia/Beirut')::date where id = %L $q$,
  'a2900000-0000-4000-8000-000000000001'));
select private.job_moderation_expiry(now() + interval '8 days');
select is((select s.status::text from public.trip_series as s where s.id = 'a2900000-0000-4000-8000-000000000001'), 'active',
  'a pause dated before the suspension''s own day resumes with the account');

-- The job's re-check under its lock (03 §1.5): a profile row that still says "ended" while a suspension is in force
-- (as when one is applied between the job's scan and its lock) stays suspended, and nobody is told it has ended.
select pg_temp.reset(format($q$ update public.profile_private set account_status = 'suspended',
  suspended_until = now() - interval '1 minute' where user_id = %L $q$, pg_temp.uid('U-UNR')));
select is(private.job_moderation_expiry(now()), 0, 'a suspension applied meanwhile is not ended by the job');
select is(pg_temp.notes('U-UNR'), 0::bigint, 'and the member is not told it has ended');
select is(pg_temp.acct('U-UNR') ->> 'status', 'suspended', 'the account stays suspended');
select cmp_ok((select count(*) from private.job_runs as j where j.job = 'moderation-expiry' and j.error is null
    and j.started_at >= clock_timestamp() - interval '10 minutes'), '>=', 9::bigint, 'each of our runs is recorded');
select is((select count(*) from cron.job as j where j.jobname = 'moderation-expiry' and j.schedule = '4-59/5 * * * *'), 1::bigint,
  'and it is scheduled every five minutes');

-- job_runs.error is capped at 1000 characters (02): with 80 failing members the run still commits and ends the
-- good suspension, names the first 20 failures and counts the rest.
select pg_temp.reset(format($q$ update public.profile_private set account_status = 'suspended',
  suspended_until = now() - interval '1 minute' where user_id = %L $q$, pg_temp.uid('U-ACC')));
select pg_temp.reset($q$ insert into public.profile_private (user_id, account_status, suspended_until)
  select ('a5700000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, 'suspended', now() - interval '1 hour'
  from generate_series(1, 80) as n $q$);
create function tests.refuse_many_expiries() returns trigger language plpgsql as $$
begin
  if new.user_id::text like 'a5700000-%' then
    raise exception using errcode = 'P0001', message = 'planted';
  end if;
  return new;
end;
$$;
create trigger refuse_many_expiries before update on public.profile_private
  for each row execute function tests.refuse_many_expiries();
-- No row from pg_cron's own run may land between this call and the read of its job_runs row.
lock table private.job_runs in share mode;
select lives_ok($q$ select private.job_moderation_expiry(now()) $q$, '80 failing members do not fail the run');
select is(pg_temp.acct('U-ACC') ->> 'status', 'active', 'the good suspension ends');
select is((select r.error from private.job_runs as r where r.job = 'moderation-expiry' order by r.id desc limit 1),
  (select string_agg('expire: P0001', '; ') from generate_series(1, 20)) || '; +60 more',
  'the first 20 failures are written, the rest counted');

select * from finish();
rollback;
