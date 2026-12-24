-- B43 part 5c (the student's rule, 24 Dec 2026): a report still open about the member on the day their deletion completes keeps only
-- a one-way code of the identity until the report is closed, or until the suspension it leads to ends; a ban it leads to keeps the
-- code as a ban's stands (02 §6.1.11 gives it no end). One case each: the report closed with no sanction, with a suspension, with
-- a ban, with a warning; two reports; a suspension and a report together; a ban already on file. Fictitious people only; rolls back.
-- R1 is U-DRV's report (U-ACC reported, MOD took it); U-DRV's identity is the one the code is a hash of.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(56);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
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
create function pg_temp.flip(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.depart(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate || ':' || sqlerrm;
end;
$$;
-- The code of U-DRV's identity (fictitious tenant and object id of the fixtures).
create function pg_temp.code() returns bytea language sql stable as $$
  select private.subject_hash(l.tid, l.oid) from private.identity_links as l where l.user_id = pg_temp.uid('U-DRV') $$;
create function pg_temp.dismiss(p_report text) returns jsonb language sql as $$
  select pg_temp.run_as('MOD', format('select public.admin_dismiss_report(%L::uuid, %L)', p_report, 'Nothing was found, closed.')) $$;
create function pg_temp.sanction(p_who text, p_report text, p_action text) returns jsonb language sql as $$
  select pg_temp.run_as(p_who, format('select public.admin_sanction_departed(%L::uuid, %L, %L)', p_report, p_action,
    'A decision on the report of a member who left.')) $$;

-- The base case: U-DRV asked to leave ten days ago, the dispute on their trip is withdrawn, R1 is still in review.
select vault.create_secret('fictitious-test-key-b43c', 'ban_hash_key', 'B43 pgTAP only; rolled back');
create temp table code as select pg_temp.code() as h;
grant select on code to public;
select pg_temp.flip($q$ update public.disputes set status = 'withdrawn' where id = 'a3800000-0000-4000-8000-0000000000d1' $q$);
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '10 days' where user_id = pg_temp.uid('U-DRV') $q$);

savepoint c1;
-- 1. The report is closed with no sanction: the code goes with it.
select is(pg_temp.depart(format('select svc.delete_account(%L, now())', pg_temp.uid('U-DRV'))), 'ok', 'a member with an open report goes on the tenth day');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code)), 1::bigint, 'and a code of their identity is kept');
select is((select b.report_ids from private.banned_subjects as b where b.subject_hash = (select h from code)),
  array['a3900000-0000-4000-8000-000000000001']::uuid[], 'for that report only');
select is((select b.until from private.banned_subjects as b where b.subject_hash = (select h from code)), null, 'with no end date of its own');
select is((select r.target_user_id from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000001'), null, 'the report stays for staff, with no target id');
select is(pg_temp.dismiss('a3900000-0000-4000-8000-000000000001') ->> 'state', null, 'a moderator dismisses it');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code)), 0::bigint, 'and the code is gone');
rollback to savepoint c1;

savepoint c2;
-- 2. The report leads to a suspension: the code stays until it ends, and the report's id leaves it.
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000001', 'suspend_7d') ->> 'action', 'suspend_7d', 'a moderator suspends for 7 days');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code)
    and b.until > now() + interval '6 days 23 hours' and b.until < now() + interval '7 days 1 hour' and b.report_ids = '{}'), 1::bigint,
  'the code stays until the suspension ends, waiting for no report');
select is((select r.status::text from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000001'), 'actioned', 'the report is closed');
select is((select count(*) from private.audit_log as a where a.action = 'moderation.departed'), 1::bigint, 'one audit row says so');
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000001', 'suspend_7d') ->> 'state', 'PT409', 'and it cannot be decided twice');
rollback to savepoint c2;

savepoint c3;
-- 3. The report leads to a ban: an admin's call with a fresh sign-in; the code stays as a ban's does.
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000001', 'ban') ->> 'state', 'PT403', 'a moderator cannot ban');
select is(pg_temp.run_as('ADM', format('select public.admin_sanction_departed(%L::uuid, %L, %L)', 'a3900000-0000-4000-8000-000000000001', 'ban',
    'A decision on the report of a member who left.'), true) ->> 'state', 'PT401', 'nor can an admin with a stale sign-in');
select is(pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'ban') ->> 'action', 'ban', 'an admin bans');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code) and b.until is null and b.report_ids = '{}'),
  1::bigint, 'the code stays, with no end (the design gives a ban none) and no report to wait for');
select is((select r.status::text from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000001'), 'actioned', 'and the report is closed');
rollback to savepoint c3;

savepoint c4;
-- 4. A warning: the report is closed and the code goes.
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000001', 'warn') ->> 'action', 'warn', 'a warning closes the report');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code)), 0::bigint, 'and the code goes');
rollback to savepoint c4;

savepoint c5;
-- 5. No open report: no code. And a decision on a report with no code, or a report whose member is still here, is refused.
select pg_temp.flip($q$ update public.reports set status = 'dismissed', closed_at = now() where id = 'a3900000-0000-4000-8000-000000000001' $q$);
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code)), 0::bigint, 'a closed report keeps no code');
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000001', 'warn') ->> 'state', 'PT409', 'a closed report cannot be decided');
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-0000000000ff', 'warn') ->> 'state', 'PT404', 'an unknown report is not found');
rollback to savepoint c5;

savepoint c6;
-- 6. The member is still here: admin_apply_sanction decides it, this call refuses.
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000001', 'warn') ->> 'state', 'PT400', 'a report whose member is still here is refused');
rollback to savepoint c6;

savepoint c7;
-- 7. Two open reports: the code waits for both.
select pg_temp.flip($q$ insert into public.reports (id, reporter_id, target_kind, target_user_id, trip_id, booking_id, conversation_id, category,
    source, note, evidence, status, assigned_to)
  select 'a3900000-0000-4000-8000-000000000002', r.reporter_id, r.target_kind, r.target_user_id, r.trip_id, r.booking_id, r.conversation_id,
    r.category, r.source, r.note, r.evidence, 'in_review', r.assigned_to from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000001' $q$);
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select is((select cardinality(b.report_ids) from private.banned_subjects as b where b.subject_hash = (select h from code)), 2, 'the code waits for both reports');
select pg_temp.dismiss('a3900000-0000-4000-8000-000000000001');
select is((select cardinality(b.report_ids) from private.banned_subjects as b where b.subject_hash = (select h from code)), 1, 'closing one leaves it waiting for the other');
select pg_temp.dismiss('a3900000-0000-4000-8000-000000000002');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code)), 0::bigint, 'and closing the last removes it');
rollback to savepoint c7;

savepoint c8;
-- 8. A suspension running past the tenth day and an open report together: the code keeps the suspension's end after the report closes.
select pg_temp.flip($q$ update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '20 days'
  where user_id = pg_temp.uid('U-DRV') $q$);
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code) and b.until > now() + interval '19 days'
    and cardinality(b.report_ids) = 1), 1::bigint, 'the code has both: the suspension''s end and the report');
select pg_temp.dismiss('a3900000-0000-4000-8000-000000000001');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code) and b.until > now() + interval '19 days'
    and b.report_ids = '{}'), 1::bigint, 'closing the report leaves the code until the suspension ends');
rollback to savepoint c8;

savepoint c9;
-- 9. A ban already on file stays a ban and takes the open report's id; closing the report does not remove it.
insert into private.banned_subjects (subject_hash, action_id) values ((select h from code), gen_random_uuid());
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select is((select b.kind || ':' || b.report_ids::text from private.banned_subjects as b where b.subject_hash = (select h from code)),
  'ban:{a3900000-0000-4000-8000-000000000001}', 'a ban''s code stays a ban and notes the open report');
select pg_temp.dismiss('a3900000-0000-4000-8000-000000000001');
select is((select b.kind || ':' || b.report_ids::text from private.banned_subjects as b where b.subject_hash = (select h from code)),
  'ban:{}', 'closing the report does not remove it');
rollback to savepoint c9;

savepoint c9b;
-- 9b. The ban is lifted while the report is open: the code stays, kept for the report, and goes when it is closed.
insert into private.banned_subjects (subject_hash, action_id) values ((select h from code), 'a4000000-0000-4000-8000-0000000000b1');
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
delete from private.banned_subjects where action_id = 'a4000000-0000-4000-8000-0000000000b1';
select is((select b.kind from private.banned_subjects as b where b.subject_hash = (select h from code)), 'kept', 'a lifted ban leaves a kept code while a report is open');
select pg_temp.dismiss('a3900000-0000-4000-8000-000000000001');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code)), 0::bigint, 'and it goes with the report');
rollback to savepoint c9b;

savepoint c9c;
-- 9c. An older ban on the identity is lifted after a ban was decided on the open report: the code stays, for that ban was not lifted.
insert into private.banned_subjects (subject_hash, action_id) values ((select h from code), 'a4000000-0000-4000-8000-0000000000b2');
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'ban');
delete from private.banned_subjects where action_id = 'a4000000-0000-4000-8000-0000000000b2'; -- what admin_lift_sanction does to the older ban
select is((select b.kind || ':' || b.report_ids::text from private.banned_subjects as b where b.subject_hash = (select h from code)), 'ban:{}',
  'the lift of an older ban does not remove the code of the ban decided on the report');
rollback to savepoint c9c;

savepoint c10;
-- 10. No identity on file: the member waits (no code could be kept).
select pg_temp.flip($q$ delete from private.identity_links where user_id = pg_temp.uid('U-DRV') $q$);
select is(pg_temp.depart(format('select svc.delete_account(%L, now())', pg_temp.uid('U-DRV'))), 'PT409:invalid_state', 'an open report and no identity: the deletion waits');
rollback to savepoint c10;

savepoint c11;
-- 11. A ban decided on one report is not undone by another report: it is a ban, whatever happens to the second.
select pg_temp.flip($q$ insert into public.reports (id, reporter_id, target_kind, target_user_id, trip_id, booking_id, conversation_id, category,
    source, note, evidence, status, assigned_to)
  select 'a3900000-0000-4000-8000-000000000002', r.reporter_id, r.target_kind, r.target_user_id, r.trip_id, r.booking_id, r.conversation_id,
    r.category, r.source, r.note, r.evidence, 'in_review', r.assigned_to from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000001' $q$);
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'ban');
select pg_temp.dismiss('a3900000-0000-4000-8000-000000000002');
select is((select b.kind || ':' || coalesce(b.until::text, 'none') from private.banned_subjects as b where b.subject_hash = (select h from code)), 'ban:none',
  'dismissing the other report leaves the ban');
rollback to savepoint c11;

savepoint c11b;
select pg_temp.flip($q$ insert into public.reports (id, reporter_id, target_kind, target_user_id, trip_id, booking_id, conversation_id, category,
    source, note, evidence, status, assigned_to)
  select 'a3900000-0000-4000-8000-000000000002', r.reporter_id, r.target_kind, r.target_user_id, r.trip_id, r.booking_id, r.conversation_id,
    r.category, r.source, r.note, r.evidence, 'in_review', r.assigned_to from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000001' $q$);
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'ban');
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000002', 'suspend_7d') ->> 'state', 'PT409',
  'a suspension on another report is refused while a ban stands (it would be lost with the ban)');
select is((select b.kind || ':' || coalesce(b.until::text, 'none') from private.banned_subjects as b where b.subject_hash = (select h from code)), 'ban:none',
  'a moderator''s suspension on the other report does not give the ban an end');
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000002', 'warn') ->> 'action', 'warn', 'and the report can still be closed with a warning');
rollback to savepoint c11b;

savepoint c12;
-- 12. Every open state counts at the deletion; an escalated report is an admin's.
select pg_temp.flip($q$ update public.reports set status = 'open' where id = 'a3900000-0000-4000-8000-000000000001' $q$);
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select is((select cardinality(b.report_ids) from private.banned_subjects as b where b.subject_hash = (select h from code)), 1, 'an open (untaken) report keeps the code');
rollback to savepoint c12;
savepoint c12b;
select pg_temp.flip($q$ update public.reports set status = 'escalated' where id = 'a3900000-0000-4000-8000-000000000001' $q$);
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select is((select cardinality(b.report_ids) from private.banned_subjects as b where b.subject_hash = (select h from code)), 1, 'an escalated report keeps the code');
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000001', 'warn') ->> 'state', 'PT403', 'a moderator may not decide an escalated report');
select is(pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'warn') ->> 'action', 'warn', 'an admin may');
rollback to savepoint c12b;

savepoint c13;
-- 13. The reporter may not decide their own report; a report no code waits for is not found; a longer suspension is not shortened;
-- a ban takes the end away; the reporter is told.
select pg_temp.flip($q$ update public.reports set reporter_id = pg_temp.uid('MOD') where id = 'a3900000-0000-4000-8000-000000000001' $q$);
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000001', 'warn') ->> 'message', 'involved_party', 'a party to the report is refused');
rollback to savepoint c13;
savepoint c13b;
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
delete from private.banned_subjects;
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000001', 'warn') ->> 'state', 'PT404', 'a report no code waits for is not found');
rollback to savepoint c13b;
savepoint c13c;
select pg_temp.flip($q$ update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '20 days'
  where user_id = pg_temp.uid('U-DRV') $q$);
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000001', 'suspend_7d');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code) and b.until > now() + interval '19 days'), 1::bigint,
  'a shorter suspension does not shorten the longer one already kept');
rollback to savepoint c13c;
savepoint c13d;
select pg_temp.flip($q$ update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '20 days'
  where user_id = pg_temp.uid('U-DRV') $q$);
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'ban');
select is((select b.until from private.banned_subjects as b where b.subject_hash = (select h from code)), null, 'a ban takes the end date away');
rollback to savepoint c13d;
savepoint c13e;
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000001', 'suspend_7d');
select is((select count(*) from public.notifications as n where n.user_id = pg_temp.uid('U-ACC') and n.type = 'report.closed'), 1::bigint, 'the reporter is told');
rollback to savepoint c13e;

savepoint c14;
-- 14. A report about a staff member is an admin's (06 R-11): the role goes with the account, so the report is escalated first.
insert into public.user_roles (user_id, role, granted_by, reason)
select pg_temp.uid('U-DRV'), 'moderator'::public.staff_role, pg_temp.uid('ADM'), 'moderation duty for the test';
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select is((select r.status::text from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000001'), 'escalated', 'their open report is escalated at the deletion');
select is(pg_temp.dismiss('a3900000-0000-4000-8000-000000000001') ->> 'state', 'PT403', 'a moderator cannot dismiss it');
-- As an escalation by hand (admin_escalate_report) does: every admin who is no party is told once; the reporter is a party and is not.
select is((select count(*) from public.notifications as n where n.user_id = pg_temp.uid('ADM') and n.type = 'staff.report_escalated'
    and n.ctx ->> 'report_id' = 'a3900000-0000-4000-8000-000000000001'), 1::bigint, 'an admin is told that the report was escalated');
select is((select count(*) from public.notifications as n where n.user_id = pg_temp.uid('U-ACC') and n.type = 'staff.report_escalated'), 0::bigint,
  'the reporter is not');
rollback to savepoint c14;

select is((select p.prosecdef from pg_proc as p where p.oid = 'private.release_report_code()'::regprocedure), true, 'the release trigger function is a definer');
select is((select count(*) from pg_trigger as t where t.tgrelid = 'public.reports'::regclass and t.tgname = 'reports_release_code'), 1::bigint,
  'and the trigger is on reports');
select is(has_function_privilege('anon', 'public.admin_sanction_departed(uuid, text, text)', 'execute'), false, 'anon cannot call the decision');
select is(has_function_privilege('authenticated', 'public.admin_sanction_departed(uuid, text, text)', 'execute'), true, 'a signed-in staff member can (the role is checked inside)');
select is(pg_temp.run_as('U-ACC', format('select public.admin_sanction_departed(%L::uuid, %L, %L)', 'a3900000-0000-4000-8000-000000000001', 'warn',
  'A decision on the report of a member who left.')) ->> 'state', 'PT403', 'a member who is not staff is refused');

select * from finish();
rollback;
