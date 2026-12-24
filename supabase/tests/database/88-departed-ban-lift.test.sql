-- B43 part 5d: an admin lifts a ban that was decided on a deleted member's report (admin_sanction_departed), the only ban no other call
-- could lift (admin_lift_sanction needs a moderation_actions row; a departed ban has none). Admin only, a fresh sign-in, a reason, an
-- audit row; it deletes the ban's code (the person may sign in again); a code that other open reports still wait for turns back into a
-- kept code; a ban that is not a departed one (an ordinary ban's code) is not touched. Fictitious people only; rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(38);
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

-- The base case, as test 86: U-DRV asked to leave ten days ago, the dispute on their trip is withdrawn, R1 (reported by U-ACC) is in review.
select vault.create_secret('fictitious-test-key-b43d', 'ban_hash_key', 'B43 pgTAP only; rolled back');
create temp table code as select pg_temp.code() as h;
grant select on code to public;
select pg_temp.flip($q$ update public.disputes set status = 'withdrawn' where id = 'a3800000-0000-4000-8000-0000000000d1' $q$);
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '10 days' where user_id = pg_temp.uid('U-DRV') $q$);
create function pg_temp.lift(p_who text, p_report text, p_reason text default 'The ban was a mistake, lifted.', p_stale boolean default false) returns jsonb language sql as $$
  select pg_temp.run_as(p_who, format('select public.admin_lift_departed_ban(%L::uuid, %L)', p_report, p_reason), p_stale) $$;
create function pg_temp.departed(p_who text) returns text language sql as $$
  select case when pg_temp.run_as(p_who, format('select public.admin_get_report(%L::uuid)', 'a3900000-0000-4000-8000-000000000001')) ? 'id'
    then coalesce((pg_temp.run_as(p_who, format('select public.admin_get_report(%L::uuid)', 'a3900000-0000-4000-8000-000000000001')) -> 'departed')::text, 'absent')
    else 'error' end $$;
create function pg_temp.second_report() returns void language sql as $$
  select pg_temp.flip($q$ insert into public.reports (id, reporter_id, target_kind, target_user_id, trip_id, booking_id, conversation_id, category,
      source, note, evidence, status, assigned_to)
    select 'a3900000-0000-4000-8000-000000000002', r.reporter_id, r.target_kind, r.target_user_id, r.trip_id, r.booking_id, r.conversation_id,
      r.category, r.source, r.note, r.evidence, 'in_review', r.assigned_to from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000001' $q$) $$;

savepoint l1;
-- The report read tells the console where a departed report stands: null while the member is here.
select is(pg_temp.departed('MOD'), 'absent', 'the report read says nothing of a departure while the member is here');
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select is(pg_temp.departed('MOD'), '{"ban_in_force": false, "code_waiting": true}', 'once they are gone the read says a code waits for the decision');
select pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'ban');
select is(pg_temp.departed('MOD'), '{"ban_in_force": true, "code_waiting": false}', 'after a ban the read says it is in force');
select is((select b.kind || ':' || coalesce(b.decided_report_ids::text, 'none') from private.banned_subjects as b where b.subject_hash = (select h from code)),
  'ban:{a3900000-0000-4000-8000-000000000001}', 'a ban decided on the report remembers which report decided it');
select is(pg_temp.lift('MOD', 'a3900000-0000-4000-8000-000000000001') ->> 'state', 'PT403', 'a moderator cannot lift it');
select is(pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000001', 'The ban was a mistake, lifted.', true) ->> 'state', 'PT401', 'nor can an admin with a stale sign-in');
select is(pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000001', 'short') ->> 'state', 'PT400', 'a reason under 10 characters is refused');
select is(pg_temp.lift('ADM', 'a3900000-0000-4000-8000-0000000000ff') ->> 'state', 'PT404', 'an unknown report is not found');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code)), 1::bigint, 'the refusals left the ban');
savepoint l1b;
select pg_temp.flip($q$ update public.reports set reporter_id = pg_temp.uid('ADM') where id = 'a3900000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000001') ->> 'state', 'PT403', 'an admin who reported it cannot lift the ban');
rollback to savepoint l1b;
select is(pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000001')::text, '{"report_id": "a3900000-0000-4000-8000-000000000001", "still_banned": false}', 'an admin lifts it and the answer says the person is free');
select is(pg_temp.departed('ADM'), '{"ban_in_force": false, "code_waiting": false}', 'and the read says no ban stands');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code)), 0::bigint, 'the code is gone: the person can sign in again');
select is((select count(*) from private.audit_log as a where a.action = 'moderation.departed_lift' and a.actor_id = pg_temp.uid('ADM')
    and a.entity = 'report' and a.entity_id = 'a3900000-0000-4000-8000-000000000001' and a.reason = 'The ban was a mistake, lifted.'), 1::bigint, 'one audit row says who and why');
select is(pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000001') ->> 'state', 'PT409', 'lifting it again is refused');
rollback to savepoint l1;

savepoint l2;
-- A suspension decided on the report is no ban: nothing to lift.
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'suspend_7d');
select is(pg_temp.departed('ADM'), '{"ban_in_force": false, "code_waiting": false}', 'a suspension is no ban in force');
select is(pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000001') ->> 'state', 'PT409', 'a report decided with a suspension has no ban to lift');
rollback to savepoint l2;

savepoint l3;
-- Another report is still open: the code stays as a kept code for it, and goes when that report is closed.
select pg_temp.second_report();
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'ban');
select is(pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000001') ->> 'report_id', 'a3900000-0000-4000-8000-000000000001', 'the ban is lifted while another report is open');
select is((select b.kind || ':' || coalesce(b.until::text, 'none') || ':' || coalesce(b.decided_report_ids::text, 'none') || ':' || b.report_ids::text
    from private.banned_subjects as b where b.subject_hash = (select h from code)),
  'kept:none:{}:{a3900000-0000-4000-8000-000000000002}', 'the code stays as a kept one for the other report only');
select is(pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000001') ->> 'state', 'PT409', 'and it cannot be lifted twice');
select pg_temp.dismiss('a3900000-0000-4000-8000-000000000002');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code)), 0::bigint, 'closing the other report removes the code');
rollback to savepoint l3;

savepoint l4;
-- An ordinary ban of the same identity (admin_lift_sanction's, with its moderation_actions row) is under the departed decision.
select pg_temp.flip($q$ insert into public.moderation_actions (id, target_user_id, moderator_id, action, starts_at, reason)
  values ('a4000000-0000-4000-8000-0000000000b3', pg_temp.uid('U-DRV'), pg_temp.uid('ADM'), 'ban', now() - interval '3 days', 'An ordinary ban of the fixtures.') $q$);
select pg_temp.flip($q$ insert into private.banned_subjects (subject_hash, action_id, kind) values ((select h from code), 'a4000000-0000-4000-8000-0000000000b3', 'ban') $q$);
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'ban');
select is((select cardinality(b.decided_report_ids) || ':' || (b.underlying_action_id = 'a4000000-0000-4000-8000-0000000000b3')::text
    from private.banned_subjects as b where b.subject_hash = (select h from code)), '1:true',
  'a departed ban decided over an ordinary ban is marked and remembers the ordinary ban');
select is(pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000001') ->> 'still_banned', 'true', 'lifting the decision succeeds and the answer says the person is still banned');
select is((select b.kind || ':' || b.action_id::text || ':' || cardinality(b.decided_report_ids)::text
    from private.banned_subjects as b where b.subject_hash = (select h from code)),
  'ban:a4000000-0000-4000-8000-0000000000b3:0', 'and the ordinary ban is back, as it was');
rollback to savepoint l4;

savepoint l4b;
-- The ordinary ban is lifted first (admin_lift_sanction): the departed decision still holds the identity; its own lift then frees it.
select pg_temp.flip($q$ insert into public.moderation_actions (id, target_user_id, moderator_id, action, starts_at, reason)
  values ('a4000000-0000-4000-8000-0000000000b3', pg_temp.uid('U-DRV'), pg_temp.uid('ADM'), 'ban', now() - interval '3 days', 'An ordinary ban of the fixtures.') $q$);
select pg_temp.flip($q$ insert into private.banned_subjects (subject_hash, action_id, kind) values ((select h from code), 'a4000000-0000-4000-8000-0000000000b3', 'ban') $q$);
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'ban');
select is(pg_temp.run_as('ADM', format('select public.admin_lift_sanction(%L::uuid, %L)', 'a4000000-0000-4000-8000-0000000000b3',
  'The ordinary ban was a mistake, lifted.')) ->> 'lifts_action_id', 'a4000000-0000-4000-8000-0000000000b3', 'an admin lifts the ordinary ban of the departed member');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code) and b.kind = 'ban'), 1::bigint,
  'the identity stays banned by the departed decision');
select is((select b.underlying_action_id from private.banned_subjects as b where b.subject_hash = (select h from code)), null,
  'and the lift of the ordinary ban cleared it from the code, so the departed lift cannot bring it back');
select is(pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000001') ->> 'report_id', 'a3900000-0000-4000-8000-000000000001', 'lifting that decision');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code)), 0::bigint, 'frees it, the ordinary ban being lifted already');
rollback to savepoint l4b;

savepoint l6;
-- A suspension decided on a second report is refused while the departed ban stands (it would be lost with the ban), and the report can be closed otherwise.
select pg_temp.second_report();
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'ban');
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000002', 'suspend_7d') ->> 'state', 'PT409', 'a suspension is refused while the departed ban stands');
select is(pg_temp.sanction('MOD', 'a3900000-0000-4000-8000-000000000002', 'warn') ->> 'action', 'warn', 'the second report is closed with a warning');
rollback to savepoint l6;

savepoint l5;
-- Two reports ban the same identity: lifting one takes back that decision only; the identity stays banned until the other is lifted too.
select pg_temp.second_report();
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'ban');
select pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000002', 'ban');
select is((select b.decided_report_ids from private.banned_subjects as b where b.subject_hash = (select h from code)),
  array['a3900000-0000-4000-8000-000000000001', 'a3900000-0000-4000-8000-000000000002']::uuid[], 'two decisions are both remembered');
select pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000001');
select is((select b.kind || ':' || b.decided_report_ids::text from private.banned_subjects as b where b.subject_hash = (select h from code)),
  'ban:{a3900000-0000-4000-8000-000000000002}', 'lifting the first leaves the identity banned by the second');
select pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000002');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = (select h from code)), 0::bigint, 'and lifting the second frees it');
rollback to savepoint l5;

savepoint l7;
-- The report was purged after its retention: the ban is still lifted by the id the code remembers.
do $d$ begin perform svc.delete_account(pg_temp.uid('U-DRV'), now()); end $d$;
select pg_temp.sanction('ADM', 'a3900000-0000-4000-8000-000000000001', 'ban');
select pg_temp.flip($q$ delete from public.reports where id = 'a3900000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000001') ->> 'report_id', 'a3900000-0000-4000-8000-000000000001', 'a ban whose report was purged can still be lifted');
select is(pg_temp.lift('ADM', 'a3900000-0000-4000-8000-000000000001') ->> 'state', 'PT404', 'and a purged report with no ban is not found');
rollback to savepoint l7;

select is(has_function_privilege('anon', 'public.admin_lift_departed_ban(uuid, text)', 'execute'), false, 'anon cannot call the lift');
select is(has_function_privilege('authenticated', 'public.admin_lift_departed_ban(uuid, text)', 'execute'), true, 'a signed-in admin can (the role is checked inside)');

select * from finish();
rollback;
