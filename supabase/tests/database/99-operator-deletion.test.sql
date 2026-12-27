-- B43 (08 §20.11, the PC manager's decision of 26 Dec 2026): an operator records a deletion for a member who cannot
-- sign in, with private.operator_request_deletion, on the server only. It does what the member's own request does,
-- through the same helper; by default it only says what it would do. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(38);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.op(p_code text, p_confirm text default null, p_reason text default 'Lost the phone, proven by sign-in',
  p_ticket text default 'DEL-1') returns jsonb language sql as $$
  select private.operator_request_deletion(pg_temp.uid(p_code), p_reason, p_ticket, p_confirm)
$$;
create function pg_temp.asked(p_code text) returns timestamptz language sql as $$
  select pp.deletion_requested_at from public.profile_private as pp where pp.user_id = pg_temp.uid(p_code)
$$;
create function pg_temp.audits() returns bigint language sql as $$
  select count(*) from private.audit_log as a
  where a.action in ('account.deletion_requested', 'account.deletion_recorded_by_operator')
$$;
-- Everything a request may change, without ids or times of its own making.
create function pg_temp.world(p_code text) returns jsonb language sql as $$
  select jsonb_build_object(
    'trips', (select jsonb_agg(t.id::text || ' ' || t.status order by t.id) from public.trips as t),
    'seats', (select jsonb_agg(b.id::text || ' ' || b.status order by b.id) from public.bookings as b),
    'requests', (select jsonb_agg(r.id::text || ' ' || r.status order by r.id) from public.ride_requests as r),
    'pins', (select jsonb_agg(p.id::text || ' ' || p.status order by p.id) from public.passenger_requests as p),
    'series', (select jsonb_agg(s.id::text || ' ' || s.status order by s.id) from public.trip_series as s),
    'notices', (select jsonb_agg(n.user_id::text || ' ' || n.type order by n.user_id, n.type) from public.notifications as n),
    'pushes', (select jsonb_agg(o.recipient_id::text || ' ' || o.status order by o.recipient_id, o.status)
      from private.notification_outbox as o),
    'tokens', (select count(*) from public.push_tokens as k where k.user_id = pg_temp.uid(p_code)),
    'sessions', (select count(*) from auth.sessions as s where s.user_id = pg_temp.uid(p_code)),
    'scheduled', pg_temp.asked(p_code) is not null)
$$;
-- The world after the member's own request, or after the operator's, and then as before.
create function pg_temp.after_self(p_code text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  begin
    perform tests.authenticate_as(p_code);
    perform public.request_account_deletion();
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '{}', true);
    perform pg_catalog.set_config('request.jwt.claim.sub', '', true);
    v := pg_temp.world(p_code);
    raise exception using errcode = 'CDRY1';
  exception when sqlstate 'CDRY1' then null;
  end;
  return v;
end;
$$;
create function pg_temp.after_operator(p_code text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  begin
    perform pg_temp.op(p_code, 'record');
    v := pg_temp.world(p_code);
    raise exception using errcode = 'CDRY1';
  exception when sqlstate 'CDRY1' then null;
  end;
  return v;
end;
$$;

insert into auth.sessions (id, user_id)
select p.session_id, p.user_id from tests.personas as p where p.code in ('U-DRV', 'U-ACC')
on conflict (id) do nothing;
insert into public.push_tokens (user_id, token, platform, app_version)
select p.user_id, 'ExponentPushToken[' || p.code || ']', 'android', '1.0.0' from tests.personas as p
where p.code in ('U-DRV', 'U-ACC') on conflict do nothing;

-- ---- who may call it ------------------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'private.operator_request_deletion(uuid, text, text, text)', 'execute')
  and not has_function_privilege('authenticated', 'private.operator_request_deletion(uuid, text, text, text)', 'execute')
  and not has_function_privilege('service_role', 'private.operator_request_deletion(uuid, text, text, text)', 'execute'),
  'no client or service role may call it');
select ok(not has_function_privilege('anon', 'private.record_deletion_request(uuid, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'private.record_deletion_request(uuid, timestamptz)', 'execute')
  and not has_function_privilege('service_role', 'private.record_deletion_request(uuid, timestamptz)', 'execute'),
  'nor the shared helper');

-- ---- refusals -------------------------------------------------------------------------------------------------------
select throws_ok($$select private.operator_request_deletion('00000000-0000-4000-8000-00000000dead', 'r', 'DEL-1', 'record')$$,
  'PT404', 'not_found', 'an unknown id is refused');
select throws_ok($$select pg_temp.op('ADM', 'record')$$, 'PT403', 'forbidden', 'an admin is refused');
select throws_ok($$select pg_temp.op('MOD', 'record')$$, 'PT403', 'forbidden', 'a moderator is refused');
select throws_ok($$select pg_temp.op('U-ACC', 'record', '  ')$$, 'PT400', 'invalid_input', 'a reason is required');
select throws_ok($$select pg_temp.op('U-ACC', 'record', null)$$, 'PT400', 'invalid_input', 'and may not be null');
select throws_ok($$select pg_temp.op('U-ACC', 'record', 'asked by x@y.test')$$, 'PT400', 'invalid_input',
  'and may not hold an e-mail');
select throws_ok($$select pg_temp.op('U-ACC', 'record', 'r', '')$$, 'PT400', 'invalid_input', 'a ticket is required');
select throws_ok($$select pg_temp.op('U-ACC', 'record', 'r', 'a b@c')$$, 'PT400', 'invalid_input', 'in the ticket form');
select throws_ok($$select pg_temp.op('U-ACC', 'yes')$$, 'PT400', 'invalid_input', 'any other confirm value is refused');
select throws_ok($$select pg_temp.op('U-ACC', 'record', repeat('a ', 101))$$, 'PT400', 'invalid_input', 'a reason has 200 characters at most');
select throws_ok($$select pg_temp.op('U-ACC', 'record', 'r', 'DEL-2026-0012')$$, 'PT400', 'invalid_input', 'a ticket may not read as a phone number');
-- An account that the completion job removed while the call waited for its locks: nothing is recorded for it.
select throws_ok($$select private.record_deletion_request('00000000-0000-4000-8000-00000000dead', now())$$,
  'PT404', 'not_found', 'the shared helper records nothing for an account that is gone');
select is(pg_temp.audits(), 0::bigint, 'no refusal wrote anything');

-- ---- the default only says what it would do -------------------------------------------------------------------------
create temp table before as select pg_temp.world('U-DRV') as w;
create temp table dry as select pg_temp.op('U-DRV') as answer;
select is((select answer ->> 'recorded' from dry), 'false', 'without the confirm value nothing is recorded');
select ok((select (answer ->> 'trips_cancelled')::int > 0 from dry), 'the summary counts what would be cancelled');
select is(pg_temp.world('U-DRV'), (select w from before), 'and nothing changed');
select is(pg_temp.audits(), 0::bigint, 'no audit row either');

-- ---- the same effects as the member's own request -------------------------------------------------------------------
select is(pg_temp.after_operator('U-DRV'), pg_temp.after_self('U-DRV'), 'a driver: the same effects both ways');
select is(pg_temp.after_operator('U-ACC'), pg_temp.after_self('U-ACC'), 'a passenger: the same effects both ways');

-- ---- recorded -------------------------------------------------------------------------------------------------------
create temp table done as select pg_temp.op('U-DRV', 'record') as answer;
select is((select answer ->> 'recorded' from done), 'true', 'with the confirm value it is recorded');
select is((select (answer ->> 'due_at')::timestamptz - (answer ->> 'requested_at')::timestamptz from done), interval '10 days',
  'due ten days later');
select results_eq(
  $$select a.actor_id, a.actor_kind::text, a.reason, a.diff ->> 'ticket', a.entity_id from private.audit_log as a
    where a.action = 'account.deletion_recorded_by_operator'$$,
  $$select null::uuid, 'system', 'Lost the phone, proven by sign-in', 'DEL-1', pg_temp.uid('U-DRV')::text$$,
  'the audit row says an operator made it, with the reason and the ticket');
select ok((select private.no_personal_data(a.diff::text || a.reason) from private.audit_log as a
  where a.action = 'account.deletion_recorded_by_operator'), 'and holds no contact detail');
select lives_ok($$select private.job_complete_deletions(now() + interval '6 days')$$, 'the job runs at day six');
select ok(exists (select 1 from auth.users as u where u.id = pg_temp.uid('U-DRV')), 'and leaves the account: the seven-day floor holds');

-- ---- a second call --------------------------------------------------------------------------------------------------
create temp table first_at as select pg_temp.asked('U-DRV') as at;
select is((pg_temp.op('U-DRV', 'record', 'again', 'DEL-2') ->> 'requested_at')::timestamptz, (select at from first_at),
  'a second call keeps the date');
select is(pg_temp.audits(), 1::bigint, 'and writes no second audit row');

-- ---- the member's page in the console ------------------------------------------------------------------------------
create function pg_temp.trail(p_code text, p_about text) returns text language plpgsql as $$
declare
  v text;
  v_about constant uuid := pg_temp.uid(p_about);
begin
  perform tests.authenticate_as(p_code);
  select coalesce(string_agg(x ->> 'action', ' '), '') into v
  from jsonb_array_elements(public.admin_entity_audit('user', v_about)) as x;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '{}', true);
  perform pg_catalog.set_config('request.jwt.claim.sub', '', true);
  return v;
end;
$$;
select ok(pg_temp.trail('ADM', 'U-DRV') like '%account.deletion_recorded_by_operator%', 'an admin reads it there');
select ok(pg_temp.trail('MOD', 'U-DRV') not like '%account.deletion_recorded_by_operator%', 'a moderator does not');

-- ---- suspended and banned members are accepted, and their codes are kept as for their own request --------------------
select vault.create_secret('fictitious-test-key-b43', 'ban_hash_key', 'B43 pgTAP only; rolled back') \g /dev/null
select is(pg_temp.op('U-SUS', 'record') ->> 'recorded', 'true', 'a suspended member');
select is(pg_temp.op('U-BAN', 'record') ->> 'recorded', 'true', 'a banned member');
create temp table codes as select count(*) as n from private.banned_subjects;
set local session_replication_role = replica;
update public.profile_private set suspended_until = now() + interval '20 days' where user_id = pg_temp.uid('U-SUS');
set local session_replication_role = origin;
select lives_ok(format('select svc.delete_account(%L, now() + interval ''11 days'')', pg_temp.uid('U-SUS')),
  'the suspended member''s account completes on the eleventh day');
select is((select count(*) from private.banned_subjects), (select n + 1 from codes), 'and a code of their identity is kept');
select lives_ok(format('select svc.delete_account(%L, now() + interval ''11 days'')', pg_temp.uid('U-BAN')),
  'the banned member''s completes too');
select is((select count(*) from private.banned_subjects), (select n + 1 from codes), 'and the ban''s code stays');
select is((select count(*) from private.verify_audit_chain()), 0::bigint, 'the audit chain verifies');

select * from finish();
rollback;
