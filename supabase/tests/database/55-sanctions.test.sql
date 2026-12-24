-- B40 part 3, first half (FC1a): public.admin_preview_sanction and public.admin_apply_sanction (design 06 §9.3; 03 §3.17,
-- §4.9; 02 §6.7.3). Who may execute them is the generated matrix (supabase/tests/rpc/admin_*_sanction); this file proves
-- what they do: the preview's counts and the ladder's hint, a warning (one action row, one audit row, the notice), who is
-- refused (the actor, staff for a moderator, a banned member, a ban), the reports a sanction closes and the retry key.
-- Suspensions and the lift are 56-sanctions-suspend. Fictitious people only; everything rolls back.
-- T1 and T2 are U-DRV's trips, B1 U-ACC's seat on T1, S1 U-DRV's series.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(42);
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

-- ================================================================================================================
-- 1. admin_preview_sanction: the consequences, nothing written
-- ================================================================================================================
select is(pg_temp.preview('MOD', 'U-DRV', 'suspend_7d'),
  jsonb_build_object('trips_cancelled', 2, 'bookings_cancelled', 1, 'passengers_affected', 1, 'series_affected', 1,
    'held_amount_returned_minor', 0, 'suggested', 'warn'),
  'a 7-day suspension of U-DRV would cancel T1 and T2, one seat, tell one passenger and pause S1');
select is(pg_temp.preview('MOD', 'U-DRV', 'warn'),
  jsonb_build_object('trips_cancelled', 0, 'bookings_cancelled', 0, 'passengers_affected', 0, 'series_affected', 0,
    'held_amount_returned_minor', 0, 'suggested', 'warn'), 'a warning changes nothing');
select is(pg_temp.preview('MOD', 'U-ACC', 'suspend_30d') - 'suggested',
  jsonb_build_object('trips_cancelled', 0, 'bookings_cancelled', 1, 'passengers_affected', 0, 'series_affected', 0,
    'held_amount_returned_minor', 0), 'a passenger''s suspension cancels their own seat only');
select cmp_ok((pg_temp.preview('MOD', 'U-DRV', 'ban') ->> 'trips_cancelled')::int, '>=',
  (pg_temp.preview('MOD', 'U-DRV', 'suspend_30d') ->> 'trips_cancelled')::int, 'a ban''s preview counts at least a 30-day suspension''s trips');
select is(pg_temp.preview('MOD', 'U-DRV', 'suspend_90d') ->> 'message', 'invalid_input', 'an unknown step is refused');
select is(pg_temp.preview('MOD', 'MOD', 'warn') ->> 'message', 'self_action_forbidden', 'never one''s own account');
select is(pg_temp.preview('MOD', 'U-PIN', 'warn') ->> 'message', 'forbidden', 'a moderator cannot sanction staff');
select is(pg_temp.preview('MOD', 'U-BAN', 'warn') ->> 'message', 'invalid_state', 'a banned member is past this');
select is(pg_temp.run_as('MOD', 'select public.admin_preview_sanction(gen_random_uuid(), ''warn'')') ->> 'message',
  'not_found', 'an unknown member is not_found');
select is((select count(*) from public.moderation_actions as m where m.action in ('warn', 'suspend')
    and m.target_user_id = pg_temp.uid('U-DRV')) + pg_temp.audits('moderation.suspend', 'U-DRV'), 0::bigint,
  'and a preview writes nothing');

-- ================================================================================================================
-- 2. admin_apply_sanction, warn: the row, the audit, the notice, the ladder, the retry
-- ================================================================================================================
select is(pg_temp.apply('MOD', 'U-UNR', 'warn', 'short') ->> 'message', 'reason_required', 'a reason under 10 characters is refused');
select is(pg_temp.apply('MOD', 'U-UNR', 'warn', p_message => repeat('x', 301)) ->> 'message', 'invalid_input',
  'a message over 300 characters is refused');
select is(pg_temp.notes('U-UNR', 'moderation.warned') + pg_temp.audits('moderation.warn', 'U-UNR'), 0::bigint, 'nothing was written');
select is(pg_temp.apply('MOD', 'U-UNR', 'warn', p_message => 'Please keep to the community rules.')
    - 'action_id' - 'ends_at' - 'status',
  jsonb_build_object('action', 'warn', 'trips_cancelled', 0, 'bookings_cancelled', 0, 'reports_actioned', 0),
  'a moderator warns a member');
select is((select jsonb_build_object('action', m.action, 'by', m.moderator_id, 'days', m.suspend_days, 'ends', m.ends_at,
      'reason', m.reason, 'message', m.user_message)
    from public.moderation_actions as m where m.id = (pg_temp.act('U-UNR', 'warn')).id),
  jsonb_build_object('action', 'warn', 'by', pg_temp.uid('MOD'), 'days', null, 'ends', null,
    'reason', 'Repeated rude messages.', 'message', 'Please keep to the community rules.'), 'one warn row, with the reason');
select is(pg_temp.acct('U-UNR') ->> 'status', 'active', 'the account stays active');
select is((select n.ctx from public.notifications as n where n.user_id = pg_temp.uid('U-UNR') and n.type = 'moderation.warned'),
  jsonb_build_object('action_id', (pg_temp.act('U-UNR', 'warn')).id, 'user_message', 'Please keep to the community rules.'),
  'the member gets moderation.warned with the message, never the reason');
select is((select jsonb_build_object('actor', a.actor_id, 'diff', a.diff, 'reason', a.reason)
    from private.audit_log as a where a.action = 'moderation.warn' and a.entity_id = pg_temp.uid('U-UNR')::text),
  jsonb_build_object('actor', pg_temp.uid('MOD'), 'diff', jsonb_build_object('suggested', 'warn', 'reports', 0),
    'reason', 'Repeated rude messages.'), 'one moderation.warn audit row keeps the suggestion the moderator saw');
select is(pg_temp.preview('MOD', 'U-UNR', 'suspend_7d') ->> 'suggested', 'suspend_7d', 'the ladder: a warning is followed by 7 days');
select is(pg_temp.apply('MOD', 'U-NEW', 'warn', p_key => 'c4000000-0000-4000-8000-000000000001') ->> 'action_id',
  pg_temp.apply('MOD', 'U-NEW', 'warn', p_key => 'c4000000-0000-4000-8000-000000000001') ->> 'action_id',
  'the same request id returns the same action');
select is((select count(*) from public.moderation_actions as m where m.target_user_id = pg_temp.uid('U-NEW')), 1::bigint,
  'and writes it once');
select is(pg_temp.apply('MOD', 'U-NEW', 'warn', 'Another reason entirely.', p_key => 'c4000000-0000-4000-8000-000000000001') ->> 'message',
  'idempotency_key_reused', 'the same id with other arguments is refused');

-- ================================================================================================================
-- 3. Who is refused
-- ================================================================================================================
select is(pg_temp.apply('MOD', 'U-DRV', 'ban') ->> 'message', 'forbidden', 'a moderator cannot ban (60-sanction-ban has the admin''s)');
select is(pg_temp.apply('ADM', 'ADM', 'ban') ->> 'message', 'self_action_forbidden', 'not even an admin, oneself');
select is(pg_temp.apply('MOD', 'U-PIN', 'warn') ->> 'message', 'forbidden', 'a moderator cannot warn an admin');
select is(pg_temp.apply('MOD', 'U-PAST', 'warn') ->> 'message', 'forbidden', 'nor a moderator');
select is(pg_temp.apply('ADM', 'U-PAST', 'warn') ->> 'action', 'warn', 'an admin can warn staff');
select is(pg_temp.apply('MOD', 'MOD', 'warn') ->> 'message', 'self_action_forbidden', 'never one''s own account');
select is(pg_temp.apply('MOD', 'U-BAN', 'warn') ->> 'message', 'invalid_state', 'a banned member cannot be sanctioned again');
select is(pg_temp.apply('U-UNR', 'U-NEW', 'warn') ->> 'message', 'forbidden', 'a member is no staff');
select is(pg_temp.apply('MOD', 'U-NEW', 'jail') ->> 'message', 'invalid_input', 'an unknown step is refused');

-- ================================================================================================================
-- 8. The reports a sanction closes
-- ================================================================================================================
select pg_temp.rep(1, 'in_review', 'U-REQ', 'U-NEW');
select pg_temp.rep(2, 'open');
select pg_temp.rep(4, 'escalated');
select pg_temp.rep(5, 'in_review');
select is(pg_temp.apply('MOD', 'U-UNR', 'warn', p_reports => '{a3900000-0000-4000-8000-000000000301}') ->> 'message', 'invalid_input',
  'a report about someone else is refused');
select is(pg_temp.apply('MOD', 'U-UNR', 'warn', p_reports => '{a3900000-0000-4000-8000-000000000302}') ->> 'message', 'invalid_state',
  'an open report is not in review yet');
select pg_temp.rep(3, 'in_review', 'MOD');
-- L1 (58-sanction-involved) refuses a moderator who filed a report in the last 90 days on any sanction; this one is aged past
-- that window, so the refusal below can only come from the report-level guard (private.refuse_report_party).
update public.reports set created_at = now() - interval '91 days' where id = 'a3900000-0000-4000-8000-000000000303';
select is(pg_temp.apply('MOD', 'U-UNR', 'warn', p_reports => '{a3900000-0000-4000-8000-000000000303}') ->> 'message', 'involved_party',
  'the moderator who filed the report is a party');
select is(pg_temp.apply('MOD', 'U-UNR', 'warn', p_reports => '{a3900000-0000-4000-8000-000000000304}') ->> 'message', 'forbidden',
  'an escalated report is an admin''s');
select is(pg_temp.apply('MOD', 'U-UNR', 'warn', p_reports => '{a3900000-0000-4000-8000-0000000003ff}') ->> 'message', 'not_found',
  'an unknown report is not_found');
select is((select count(*) from public.reports as r where r.id::text like 'a3900000-0000-4000-8000-0000000003%'
    and r.status in ('actioned', 'dismissed')), 0::bigint, 'and no refusal closes any report');
select is(pg_temp.apply('ADM', 'U-UNR', 'warn', p_reports => '{a3900000-0000-4000-8000-000000000304,a3900000-0000-4000-8000-000000000305}')
    ->> 'reports_actioned', '2', 'an admin closes an escalated report and an in-review one together');
select is(pg_temp.notes('U-REQ', 'report.closed'), 2::bigint, 'the reporter is told of each');

-- ================================================================================================================
-- 10. T-VER-6: no sanction touches the Verified mark
-- ================================================================================================================
select is((select count(*) from public.profiles as p join pre_verified as v on v.id = p.id
    where p.verified_at is distinct from v.verified_at), 0::bigint, 'no profile''s verified_at changed');

-- A member's block on the moderator never hides the notice (the notice is sent as the system's own).
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-NEW'), pg_temp.uid('MOD'));
select is(pg_temp.apply('MOD', 'U-NEW', 'warn', 'Another warning, after a block.') ->> 'action', 'warn', 'a member who blocked the moderator is warned');
select is(pg_temp.notes('U-NEW', 'moderation.warned'), 2::bigint, 'and is told');

select * from finish();
rollback;