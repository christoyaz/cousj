-- B42 follow-up (03 §3.12, 02 §6.5.1, 08 §13.2): a contest holds the conversation, and its end releases only that
-- hold. private.open_dispute (every dispute: open_contest and the system paths) sets conversations.legal_hold;
-- withdraw_contest and admin_resolve_dispute release it unless a report still names the conversation (a report's hold
-- stays until its 30 days after it closes, 02 §6.5.1); every function that sets or releases it locks the conversation
-- first (03 §1.8, level 6½), and a report's insert holds it FOR KEY SHARE (its foreign key). Fictitious personas; rolled back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(39);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- Runs one statement as a persona (aal2 for MOD and ADM), keeping its effects: its jsonb result, or {state, message}.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code, false, false);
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
create function pg_temp.failed(p_dto jsonb) returns text language sql as $$ select p_dto ->> 'message' $$;

-- B1's thread, C1.
create function pg_temp.held() returns boolean
language sql stable as $$ select legal_hold from public.conversations where id = 'a3500000-0000-4000-8000-000000000001' $$;

-- Puts B1 back as a no_show seat with no dispute, no report and no hold: p_mark true gives it the passenger's pending
-- mark (24 h window left). Written past the triggers, as the owner.
create function pg_temp.rearm(p_mark boolean default true) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
  delete from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-000000000001';
  delete from public.reports;
  update public.bookings set status = 'no_show', status_before_dispute = null, completed_at = null, cancelled_at = null
  where id = 'a3300000-0000-4000-8000-000000000001';
  update public.conversations set legal_hold = false where id = 'a3500000-0000-4000-8000-000000000001';
  if p_mark then
    insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, contest_until)
    values (pg_temp.uid('U-ACC'), 'passenger', 'no_show', 'a2800000-0000-4000-8000-000000000001',
      'a3300000-0000-4000-8000-000000000001', 'pending', now() + interval '23 hours');
  end if;
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.mark() returns bigint
language sql stable as $$
  select r.id from public.reliability_events as r where r.booking_id = 'a3300000-0000-4000-8000-000000000001'
$$;
create function pg_temp.dispute() returns uuid
language sql stable as $$
  select d.id from public.disputes as d where d.booking_id = 'a3300000-0000-4000-8000-000000000001' order by d.opened_at desc limit 1
$$;
create function pg_temp.dstatus() returns text
language sql stable as $$
  select d.status::text from public.disputes as d where d.booking_id = 'a3300000-0000-4000-8000-000000000001'
  order by d.opened_at desc limit 1
$$;

-- U-ACC contests the Absent through the RPC.
create function pg_temp.contest(p_key text default 'c4200000-0000-4000-8000-0000000000f1') returns jsonb
language sql as $$
  select pg_temp.run_as('U-ACC', format($q$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'passenger_no_show', 'i_was_there', null, %L)$q$, p_key))
$$;
create function pg_temp.withdraw() returns jsonb
language sql as $$
  select pg_temp.run_as('U-ACC', format($q$select public.withdraw_contest(%L)$q$, pg_temp.dispute()))
$$;
-- MOD voids the passenger's mark and completes the seat; p_marks false for a contest with no mark.
create function pg_temp.resolve(p_marks boolean default true) returns jsonb
language sql as $$
  select pg_temp.run_as('MOD', format($q$select public.admin_resolve_dispute(%L, %L, %L, null, %L::jsonb,
    'The driver''s own record shows the pickup.', null, %L)$q$,
    pg_temp.dispute(), 'void', case when p_marks then 'completed' else 'cancelled_by_system' end,
    case when p_marks then jsonb_build_array(jsonb_build_object('event_id', pg_temp.mark(), 'decision', 'void'))::text
      else '[]' end, gen_random_uuid()))
$$;
-- U-ACC reports U-DRV with the conversation (the report holds C1 as it always did, 02 §6.5.1).
create function pg_temp.report() returns jsonb
language sql as $$
  select pg_temp.run_as('U-ACC', format($q$select public.create_report('member', %L, 'harassment', 'chat', null, true,
    %L)$q$, pg_temp.uid('U-DRV')::text, gen_random_uuid()))
$$;

-- U-ACC opens six contests in this file, more than a week's limit (limits.contests_per_week = 5, B47), which is
-- not what it tests (39 and 74 do).
update public.app_settings set value = '100' where key = 'limits.contests_per_week';

-- 1. The shape.
select has_function('private', 'release_dispute_hold', array['uuid'], 'private.release_dispute_hold exists');
select ok(coalesce((select not has_function_privilege('authenticated', f.p, 'execute')
    and not has_function_privilege('anon', f.p, 'execute')
  from (select to_regprocedure('private.release_dispute_hold(uuid)') as p) as f where f.p is not null), false),
  'no member or visitor runs it');
select ok(exists (select 1 from pg_constraint as c where c.conrelid = 'public.reports'::regclass and c.contype = 'f'
  and c.confrelid = 'public.conversations'::regclass
  and c.conkey = array[(select a.attnum from pg_attribute as a where a.attrelid = 'public.reports'::regclass
    and a.attname = 'conversation_id')]),
  'a report''s insert holds its conversation FOR KEY SHARE (the foreign key), which the release''s FOR UPDATE waits for');
select is((select count(*)::int from public.conversations where legal_hold), 0, 'no thread is held at first');

-- 2. A contest holds the conversation (03 §3.12), and a replay changes nothing.
select pg_temp.rearm();
select is(pg_temp.failed(pg_temp.contest()), null, 'U-ACC opens the contest');
select is(pg_temp.held(), true, 'C1 is under legal hold');
select is((select count(*)::int from public.conversations where legal_hold), 1, 'only C1');
select is(pg_temp.failed(pg_temp.contest()), null, 'a replay of the request is accepted');
select is(pg_temp.held(), true, 'and the hold stays');

-- 3. Withdrawing the contest releases it.
select is(pg_temp.failed(pg_temp.withdraw()), null, 'the opener withdraws the contest');
select is(pg_temp.dstatus(), 'withdrawn', 'withdrawn');
select is(pg_temp.held(), false, 'C1 is released');

-- 4. Deciding the contest releases it; a second contest in turn holds and releases again.
select pg_temp.rearm();
select pg_temp.contest('c4200000-0000-4000-8000-0000000000f4');
select is(pg_temp.held(), true, 'a contest holds C1');
select is(pg_temp.failed(pg_temp.resolve()), null, 'MOD decides it');
select is(pg_temp.dstatus(), 'decided', 'decided');
select is(pg_temp.held(), false, 'C1 is released');
select pg_temp.rearm(false);
select is(private.open_dispute('a3300000-0000-4000-8000-000000000001', 'interrupted_trip', null, 'system', null,
  'accident_or_emergency', null, null, now() + interval '1 day') is not null, true, 'a system contest opens on the seat');
select is(pg_temp.held(), true, 'it holds C1 as a member''s contest does');
select is(pg_temp.failed(pg_temp.resolve(false)), null, 'MOD decides that one too');
select is(pg_temp.held(), false, 'and releases it again');

-- 5. A report's hold survives (02 §6.5.1): a report that came first, one that came during the contest, and one closed.
select pg_temp.rearm();
select is(pg_temp.failed(pg_temp.report()), null, 'U-ACC reports U-DRV');
select is(pg_temp.held(), true, 'the report holds C1');
select pg_temp.contest('c4200000-0000-4000-8000-0000000000f5');
select is(pg_temp.dstatus(), 'open', 'the contest opens beside it');
select is(pg_temp.failed(pg_temp.resolve()), null, 'MOD decides it');
select is(pg_temp.held(), true, 'the report''s hold survives the decision');

select pg_temp.rearm();
select pg_temp.contest('c4200000-0000-4000-8000-0000000000f6');
select is(pg_temp.failed(pg_temp.report()), null, 'a report arrives during the contest');
select is(pg_temp.held(), true, 'the hold stays');
select is(pg_temp.failed(pg_temp.resolve()), null, 'MOD decides the contest');
select is(pg_temp.held(), true, 'the report''s hold survives the decision');

select pg_temp.rearm();
select pg_temp.contest('c4200000-0000-4000-8000-0000000000f7');
select pg_temp.report();
select is(pg_temp.failed(pg_temp.withdraw()), null, 'the opener withdraws with a report on the thread');
select is(pg_temp.held(), true, 'the report''s hold survives the withdrawal');

select pg_temp.rearm();
select pg_temp.report();
select pg_temp.contest('c4200000-0000-4000-8000-0000000000f8');
update public.reports set status = 'dismissed', closed_at = now(), resolution_reason = 'Closed in a test.'
where conversation_id = 'a3500000-0000-4000-8000-000000000001';
select is(pg_temp.failed(pg_temp.resolve()), null, 'MOD decides the contest after the report closed');
select is(pg_temp.held(), true, 'a closed report''s hold stays too (30 days after it closes)');

-- 6. The conversation's lock comes before the dispute's (03 §1.8): the functions name it, in this order.
select ok((select p.prosrc ~ 'conversations[^;]*for update' from pg_proc as p
  where p.proname = 'admin_resolve_dispute' and p.pronamespace = 'public'::regnamespace),
  'admin_resolve_dispute locks the conversation');
select ok((select p.prosrc ~ 'conversations[^;]*for update[\s\S]*from public\.disputes as x where x\.id = p_dispute_id for update'
  from pg_proc as p where p.proname = 'admin_resolve_dispute' and p.pronamespace = 'public'::regnamespace),
  'before the dispute row');
select ok((select p.prosrc ~ 'conversations[^;]*for update[\s\S]*from public\.disputes as x where x\.id = p_dispute_id for update'
  from pg_proc as p where p.proname = 'withdraw_contest' and p.pronamespace = 'public'::regnamespace),
  'withdraw_contest locks it before the dispute row too');
select ok((select p.prosrc ~ 'conversations[^;]*for update' from pg_proc as p
  where p.proname = 'open_dispute' and p.pronamespace = 'private'::regnamespace),
  'private.open_dispute locks it');

-- 7. Nothing else changed: the audit trail still names dispute.resolve once per decision, and a withdrawal none.
select is((select count(*)::int from private.audit_log as a where a.action = 'dispute.resolve'), 5,
  'one dispute.resolve row per decision (five decisions above)');
select ok(private.audit_catalogue() ? 'dispute.resolve' and private.audit_catalogue() ? 'report.create',
  'the audit catalogue is untouched');

select * from finish();
rollback;
