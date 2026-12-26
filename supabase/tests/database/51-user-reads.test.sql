-- B41 part 1, the console's user reads (design 06 §9.5, §6.5; AC-16, AC-20; 08 PT-BOPLA-01..05):
-- admin_search_users (exact e-mail, name fragment, 20 rows, 30 calls in 10 minutes, audited with the ids) and
-- admin_get_user (the e-mail for an admin only, verified and the staff-only verified_on, no badge, no location).
-- Who may execute what is the generated matrix (supabase/tests/rpc/); this file proves the behaviour.
-- Fictitious personas only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(106);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- One statement as a persona (aal2 by default, p_aal1 for a session before MFA): its result as jsonb, or
-- {state, message, detail, hint} when it raises. The caller is the owner again afterwards.
create function pg_temp.run_as(p_code text, p_sql text, p_aal1 boolean default false) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
  v_hint text;
begin
  begin
    perform tests.authenticate_as(p_code, false, p_aal1);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail,
      v_hint = pg_exception_hint;
    v := jsonb_build_object('state', v_state, 'message', v_message, 'detail', v_detail, 'hint', nullif(v_hint, ''));
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create function pg_temp.search(p_code text, p_mode text, p_query text) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_search_users(%L, %L)', p_mode, p_query))
$$;

create function pg_temp.detail(p_code text, p_target text, p_aal1 boolean default false) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_get_user(%L)', pg_temp.uid(p_target)), p_aal1)
$$;

-- Every key of a document, at any depth.
create function pg_temp.keys(j jsonb) returns setof text
language plpgsql as $$
declare
  e record;
begin
  if jsonb_typeof(j) = 'object' then
    for e in select f.key, f.value from jsonb_each(j) as f loop
      return next e.key;
      return query select * from pg_temp.keys(e.value);
    end loop;
  elsif jsonb_typeof(j) = 'array' then
    for e in select a.value from jsonb_array_elements(j) as a loop
      return query select * from pg_temp.keys(e.value);
    end loop;
  end if;
end;
$$;

create function pg_temp.audits(p_action text, p_actor text) returns bigint
language sql as $$
  select count(*) from private.audit_log as a where a.action = p_action and a.actor_id = pg_temp.uid(p_actor)
$$;

create function pg_temp.names(j jsonb) returns text
language sql as $$
  select coalesce(string_agg(r ->> 'display_name', ', ' order by r ->> 'display_name'), '')
  from jsonb_array_elements(j -> 'rows') as r
$$;

-- 1. The e-mail mode (06 §9.5): a full address, compared in lower case, 0 or 1 row.
select is(pg_temp.names(pg_temp.search('MOD', 'email', 'karim.haddad@net.demo.usj.test')), 'Karim Haddad',
  'an exact e-mail finds one member');
select is(pg_temp.names(pg_temp.search('MOD', 'email', '  KARIM.Haddad@NET.demo.usj.test ')), 'Karim Haddad',
  'the e-mail is trimmed and compared in lower case');
select is(jsonb_array_length(pg_temp.search('MOD', 'email', 'nobody@net.demo.usj.test') -> 'rows'), 0,
  'an unknown e-mail finds nobody');
update private.identity_links set email = 'KARIM.HADDAD@net.demo.usj.test' where user_id = pg_temp.uid('U-UNR');
select is(jsonb_array_length(pg_temp.search('MOD', 'email', 'karim.haddad@net.demo.usj.test') -> 'rows'), 1,
  'an exact e-mail never gives more than one row, even when two links share the address');
select is(jsonb_array_length(pg_temp.search('MOD', 'email', 'karim.haddad') -> 'rows'), null,
  'a fragment of an address is refused, not searched');
select is(pg_temp.search('MOD', 'email', 'karim.haddad') ->> 'message', 'invalid_input', 'the refusal is invalid_input');
select is(pg_temp.search('MOD', 'email', 'karim.haddad') ->> 'detail', '{"field" : "query", "rule" : "format"}',
  'the rule is format');
select is(jsonb_array_length(pg_temp.search('MOD', 'email', '%@net.demo.usj.test') -> 'rows'), 0,
  'a wildcard e-mail is compared as text and finds nobody');

-- 2. The name mode (06 §9.5): 3+ characters after trim, a case- and accent-insensitive substring.
select is(pg_temp.names(pg_temp.search('MOD', 'name', 'karim')), 'Karim Haddad', 'a name fragment finds the member');
select is(pg_temp.names(pg_temp.search('MOD', 'name', 'KARIM HAD')), 'Karim Haddad',
  'case does not matter and the fragment may span the first and last name');
select is(pg_temp.names(pg_temp.search('MOD', 'name', 'lea azar')), 'Léa Azar', 'an unaccented query finds an accented name');
select is(pg_temp.names(pg_temp.search('MOD', 'name', 'LÉA')), 'Léa Azar', 'an accented query finds it too');
select is(pg_temp.search('MOD', 'name', 'ka') ->> 'message', 'invalid_input', 'a 2-character name is refused (min_length)');
select is(pg_temp.search('MOD', 'name', 'ka') ->> 'detail', '{"field" : "query", "rule" : "min_length"}',
  'the rule is min_length');
select is(pg_temp.search('MOD', 'name', '  ka  ') ->> 'detail', '{"field" : "query", "rule" : "min_length"}',
  'the length is counted after the trim');
select is(pg_temp.search('MOD', 'name', 'a' || chr(769) || chr(769)) ->> 'detail', '{"field" : "query", "rule" : "min_length"}',
  'the minimum counts the searched characters: a letter and two combining accents is one (review round 1)');
select is(pg_temp.search('MOD', 'name', chr(769) || chr(769) || chr(769)) ->> 'detail', '{"field" : "query", "rule" : "min_length"}',
  'three combining marks alone are refused too');
select is(pg_temp.search('MOD', 'name', '') ->> 'message', 'invalid_input', 'no empty query lists everyone');
select is(pg_temp.search('MOD', 'name', null) ->> 'message', 'invalid_input', 'no null query lists everyone');
select is(pg_temp.search('MOD', 'name', repeat('a', 101)) ->> 'detail', '{"field" : "query", "rule" : "max_length"}',
  'a name query over 100 characters is refused');
select is(pg_temp.search('MOD', 'name', '%%%') -> 'rows', '[]'::jsonb, '% is not a wildcard');
select is(pg_temp.search('MOD', 'name', '___') -> 'rows', '[]'::jsonb, '_ is not a wildcard');
select is(pg_temp.search('MOD', 'name', E'\\\\\\') -> 'rows', '[]'::jsonb, 'a backslash is not an escape');
select is(pg_temp.search('MOD', 'mail', 'karim') ->> 'detail', '{"field" : "mode", "rule" : "enum"}', 'an unknown mode is refused');
select is(pg_temp.search('MOD', null, 'karim') ->> 'message', 'invalid_input', 'a null mode is refused');

-- 3. The row and the 20-row cap (06 §9.5, AC-16, AC-20).
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.search('MOD', 'name', 'karim') -> 'rows' -> 0) as k),
  array['account_status', 'display_name', 'member_since', 'staff_roles', 'user_id'],
  'a row carries the chip, the status, the staff roles and the month: no faculty, no member role');
select is(pg_temp.search('MOD', 'name', 'lina') -> 'rows' -> 0 -> 'staff_roles', '["moderator"]'::jsonb,
  'a row names the staff roles');
select is(pg_temp.search('MOD', 'name', 'karim') -> 'rows' -> 0 -> 'staff_roles', '[]'::jsonb, 'a member has none');
select ok(pg_temp.search('MOD', 'name', 'tarek') -> 'rows' -> 0 ->> 'account_status' = 'suspended',
  'a row carries the account status');
select ok((pg_temp.search('MOD', 'name', 'karim') -> 'rows' -> 0 ->> 'member_since') ~ '^[0-9]{4}-[0-9]{2}$',
  'member since is a month and a year');
insert into auth.users (id, email, raw_app_meta_data)
select ('b4100000-0000-4000-8000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'bulk' || i || '@net.demo.usj.test', '{}'
from generate_series(1, 21) as i;
insert into public.profiles (id, first_name, last_name)
select ('b4100000-0000-4000-8000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'Bulkuser', chr(64 + i) || 'zz'
from generate_series(1, 21) as i;
insert into public.profile_private (user_id)
select ('b4100000-0000-4000-8000-0000000000' || lpad(i::text, 2, '0'))::uuid from generate_series(1, 21) as i;
select is(jsonb_array_length(pg_temp.search('MOD', 'name', 'bulkuser') -> 'rows'), 20, 'at most 20 rows');
select is(pg_temp.search('MOD', 'name', 'bulkuser') -> 'more_results', 'true'::jsonb, 'more_results is true when a 21st matches');
select is(pg_temp.search('MOD', 'name', 'karim') -> 'more_results', 'false'::jsonb, 'and false otherwise');
select is(jsonb_array_length(pg_temp.search('MOD', 'name', 'bulkuser a') -> 'rows'), 1, 'a longer fragment narrows the list');
delete from public.profiles where id::text like 'b4100000-%';
delete from auth.users where id::text like 'b4100000-%';

-- 4. The audit (06 §6.1): one user.search per call, with the ids and never the query text.
select lives_ok($$ select set_config('cousj.before', (select count(*)::text from private.audit_log where action = 'user.search'), true) $$,
  'count the search audit rows');
select pg_temp.search('ADM', 'name', 'karim');
select is((select count(*) from private.audit_log where action = 'user.search')::text,
  (current_setting('cousj.before')::int + 1)::text, 'one search, one audit row');
select is((select a.diff from private.audit_log as a where a.action = 'user.search' and a.actor_id = pg_temp.uid('ADM')
    order by a.id desc limit 1),
  jsonb_build_object('mode', 'name', 'query_length', 5, 'result_ids', jsonb_build_array(pg_temp.uid('U-DRV'))),
  'the row holds the mode, the query length and the result ids');
select is((select position('karim' in lower(a.diff::text)) from private.audit_log as a
    where a.action = 'user.search' and a.actor_id = pg_temp.uid('ADM') order by a.id desc limit 1), 0,
  'and not the query text');
select pg_temp.search('ADM', 'name', 'ka');
select is((select count(*) from private.audit_log where action = 'user.search')::text,
  (current_setting('cousj.before')::int + 1)::text, 'a refused call writes no audit row');

-- 5. The rate limit (06 §6.5): 30 calls in 10 minutes per staff member, the 31st is rate_limited.
delete from private.rate_limit_counters where action like 'admin_search_users@%';
select is((select count(*) from generate_series(1, 30) as i
    where pg_temp.search('MOD', 'name', 'karim') ? 'rows'), 30::bigint, 'the first 30 calls pass');
select is(pg_temp.search('MOD', 'name', 'karim') ->> 'message', 'rate_limited', 'the 31st is rate_limited');
select is(pg_temp.search('MOD', 'name', 'karim') ->> 'state', 'PT429', 'rate_limited is PT429');
select ok(pg_temp.search('ADM', 'name', 'karim') ? 'rows', 'the limit is per staff member');

-- 6. Who may search (06 §5.2).
select is(pg_temp.search('U-UNR', 'name', 'karim') ->> 'message', 'forbidden', 'a member may not search');
select is(pg_temp.search('anon', 'name', 'karim') ->> 'state', '42501', 'a caller with no account may not execute it');
select is(pg_temp.run_as('MOD', $$ select public.admin_search_users('name', 'karim') $$, true) ->> 'message', 'mfa_required',
  'a session before MFA may not search');

-- 7. admin_get_user (06 §9.5): the e-mail for an admin only.
select ok(not (pg_temp.detail('MOD', 'U-DRV') ? 'email'), 'a moderator''s DTO has no email key');
select is(pg_temp.detail('ADM', 'U-DRV') ->> 'email', 'karim.haddad@net.demo.usj.test', 'an admin''s DTO has the e-mail');
select is(pg_temp.detail('MOD', 'U-DRV') ->> 'display_name', 'Karim Haddad', 'the display name');
select is(pg_temp.detail('MOD', 'U-DRV') ->> 'account_status', 'active', 'the account status');
select is(pg_temp.detail('MOD', 'U-SUS') ->> 'account_status', 'suspended', 'a suspended member shows suspended');
select ok(not exists (select 1 from pg_temp.keys(pg_temp.detail('ADM', 'U-DRV')) as k
    where k ~* '(^|_)(lat|lng|lon|latitude|longitude|location|geom|address|pin|home)(_|$)'),
  'no key of the DTO names a location (06 §9.5, whole words)');
select ok(not exists (select 1 from pg_temp.keys(pg_temp.detail('ADM', 'U-DRV')) as k
    where k in ('badge', 'badge_source', 'role', 'member_role', 'verified_at', 'verified_detail')),
  'no badge, no badge_source, no member role, no retired key (AC-20)');
select ok(not exists (select 1 from pg_temp.keys(pg_temp.detail('MOD', 'U-DRV')) as k
    where k in ('badge', 'badge_source', 'role', 'member_role', 'email')), 'the same for a moderator');
select is(pg_temp.detail('MOD', 'U-DRV') -> 'faculty', 'null'::jsonb, 'no faculty shows as null ("Not given")');
update public.profiles set faculty_code = 'FXT' where id = pg_temp.uid('U-DRV');
select is(pg_temp.detail('MOD', 'U-DRV') ->> 'faculty', 'Faculty of Fixtures', 'a faculty the member added is shown');
select is(pg_temp.detail('MOD', 'U-DRV') -> 'staff_roles', '[]'::jsonb, 'staff roles of a member');
select is(pg_temp.detail('MOD', 'MOD') -> 'staff_roles', '["moderator"]'::jsonb, 'staff roles of a moderator');

-- 8. The Verified block (S0-35, S0-38): the boolean and the staff-only date.
select is(pg_temp.detail('MOD', 'U-REQ') -> 'verified', 'false'::jsonb, 'no completed trip: verified is false');
select is(pg_temp.detail('MOD', 'U-REQ') -> 'verified_on', 'null'::jsonb, 'and verified_on is null');
update public.profiles set verified_at = timestamptz '2026-12-01 22:30:00+00' where id = pg_temp.uid('U-REQ');
select is(pg_temp.detail('MOD', 'U-REQ') -> 'verified', 'true'::jsonb, 'once earned, verified is true');
select is(pg_temp.detail('MOD', 'U-REQ') ->> 'verified_on', '2026-12-02', 'verified_on is the Beirut date of the milestone');
select is((select array_agg(p.proname::text order by p.proname) from pg_catalog.pg_proc as p
    join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
    where n.nspname in ('public', 'svc') and p.prosrc ~ 'verified_on'), array['admin_get_user'],
  'no function but admin_get_user reads or returns verified_on');
select is(has_column_privilege('authenticated', 'public.profiles', 'verified_at', 'select'), false,
  'no client reads profiles.verified_at');
select ok(not exists (select 1 from pg_temp.keys(pg_temp.run_as('U-REQ', 'select public.get_my_profile()')) as k
    where k in ('verified_on', 'verified_at')), 'a member''s own profile read carries no date of the mark');
select ok(not exists (select 1 from pg_temp.keys(pg_temp.run_as('U-DRV',
    format('select public.get_person_card(%L)', pg_temp.uid('U-REQ')))) as k
    where k in ('verified_on', 'verified_at')), 'the person card carries no date of the mark');

-- 9. The counts (06 §9.5): attestations, reports, reliability inside the window, system cancellations of blocks.
select ok(pg_temp.detail('MOD', 'U-DRV') #>> '{attestations,age_18_plus}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$',
  'the 18+ attestation date');
select ok(pg_temp.detail('MOD', 'U-DRV') #>> '{attestations,driving}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$',
  'the driving attestation date');
select is(pg_temp.detail('MOD', 'U-ACC') #>> '{attestations,driving}', null, 'no driving attestation shows null');
select is(pg_temp.detail('MOD', 'U-DRV') #> '{attestations,charter}' ->> 'version',
  (select c.text_version from public.consents as c where c.user_id = pg_temp.uid('U-DRV') and c.purpose = 'charter'
    and c.action = 'grant' order by c.id desc limit 1), 'the charter version accepted');
insert into public.reports (reporter_id, target_kind, target_user_id, category, source, evidence)
values (pg_temp.uid('U-BLK'), 'member', pg_temp.uid('U-UNR'), 'other', 'profile', '{"schema": 1}');
-- The two counts only: the link lists beside them (received_recent, filed_recent) are proven in 69-user-member-history.
select is((pg_temp.detail('MOD', 'U-UNR') -> 'reports') - 'received_recent' - 'filed_recent', '{"filed": 0, "received": 1}'::jsonb, 'reports received and filed');
select is((pg_temp.detail('MOD', 'U-BLK') -> 'reports') - 'received_recent' - 'filed_recent', '{"filed": 1, "received": 0}'::jsonb, 'and the other side');
-- 06 R-11 (review of 17 Dec, L1): the counts leave out a report the staff member is a party to, as the report reads do.
-- U-ACC reports MOD: MOD sees neither the count on their own detail nor U-ACC's filed count; an admin who is not a
-- party still sees both; a report on a trip MOD drives is a party report for MOD too, and ends with the arrangement.
insert into public.reports (reporter_id, target_kind, target_user_id, category, source, evidence)
values (pg_temp.uid('U-ACC'), 'member', pg_temp.uid('MOD'), 'other', 'profile', '{"schema": 1}');
select is(pg_temp.detail('MOD', 'MOD') #>> '{reports,received}', '0', 'L1: a report about the viewer is not counted for them');
select is((pg_temp.detail('MOD', 'U-ACC') #>> '{reports,filed}')::int, (pg_temp.detail('ADM', 'U-ACC') #>> '{reports,filed}')::int - 1,
  'L1: nor the reporter''s filed count, for the member the report is about');
select is(pg_temp.detail('ADM', 'MOD') #>> '{reports,received}', '1', 'L1: an admin who is no party still counts it');
insert into public.reports (reporter_id, target_kind, target_user_id, trip_id, category, source, evidence)
values (pg_temp.uid('U-BLK'), 'member', pg_temp.uid('U-UNR'), 'a2800000-0000-4000-8000-000000000001', 'other', 'profile',
  '{"schema": 1}');
select is(pg_temp.detail('MOD', 'U-UNR') #>> '{reports,received}', '2', 'L1: a report on a trip the viewer does not ride counts');
update public.trips set driver_id = pg_temp.uid('MOD') where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.detail('MOD', 'U-UNR') #>> '{reports,received}', '1', 'L1: a report on the viewer''s own trip does not');
select is(pg_temp.detail('MOD', 'U-BLK') #>> '{reports,filed}', '1', 'L1: nor in the reporter''s filed count (the trip report)');
update public.trips set driver_id = pg_temp.uid('U-DRV') where id = 'a2800000-0000-4000-8000-000000000001';
insert into public.reliability_events (user_id, role, kind, trip_id, minutes_late, status, created_at)
values (pg_temp.uid('U-BLK'), 'driver', 'late_cancel', 'a2800000-0000-4000-8000-000000000001', null, 'confirmed', now()),
  (pg_temp.uid('U-BLK'), 'driver', 'no_show', 'a2800000-0000-4000-8000-000000000001', null, 'pending', now()),
  (pg_temp.uid('U-BLK'), 'driver', 'no_show', 'a2800000-0000-4000-8000-000000000002', null, 'confirmed', now()),
  (pg_temp.uid('U-BLK'), 'driver', 'late_cancel', 'a2800000-0000-4000-8000-000000000002', null, 'confirmed', now() - interval '13 months'),
  -- B41 (06 §9.5): the late arrivals count beside them, confirmed marks of the window only.
  -- Two in the window against one late cancellation, so a count of the wrong kind cannot pass.
  (pg_temp.uid('U-BLK'), 'driver', 'late_arrival', 'a2800000-0000-4000-8000-000000000001', 12, 'confirmed', now()),
  (pg_temp.uid('U-BLK'), 'driver', 'late_arrival', 'a2800000-0000-4000-8000-000000000002', 9, 'confirmed', now());
select is(pg_temp.detail('MOD', 'U-BLK') -> 'reliability',
  '{"no_shows": 1, "window_months": 12, "late_arrivals": 2, "late_cancellations": 1}'::jsonb,
  'confirmed events of the window only (a pending one and a 13-month-old one are left out)');
select is(pg_temp.detail('MOD', 'U-DRV') #> '{blocks,system_cancellations}', '0'::jsonb, 'no system cancellation yet');
select private.audit(pg_temp.uid('U-DRV'), 'consent.grant', 'consent', 'b4100000-0000-4000-8000-000000000098', '{"purpose": "charter"}');
select private.audit(pg_temp.uid('U-DRV'), 'block.system_cancel', 'booking', 'b4100000-0000-4000-8000-000000000099',
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001', 'booking_id', 'b4100000-0000-4000-8000-000000000099'));
select is(pg_temp.detail('MOD', 'U-DRV') #> '{blocks,system_cancellations}', '1'::jsonb,
  'a block''s system cancellation counts for the blocker, and never says who was blocked');
select ok(not exists (select 1 from pg_temp.keys(pg_temp.detail('ADM', 'U-DRV')) as k where k in ('blocked_id', 'blocked', 'booking_id', 'trip_id')),
  'no blocked member, no trip');

-- 9b. Review round 3: the cases the first fixtures left weak.
insert into public.reliability_events (user_id, role, kind, trip_id, status, created_at)
values (pg_temp.uid('U-NEW'), 'driver', 'no_show', 'a2800000-0000-4000-8000-000000000001', 'confirmed', now() - interval '13 months');
select is(pg_temp.detail('MOD', 'U-NEW') #> '{reliability,no_shows}', '0'::jsonb, 'a no-show older than the window is not counted');
-- A late-arrival mark that is voided or disputed is not counted (only a confirmed one is, as for the other kinds).
insert into public.reliability_events (user_id, role, kind, trip_id, minutes_late, status)
values (pg_temp.uid('U-NEW'), 'driver', 'late_arrival', 'a2800000-0000-4000-8000-000000000001', 8, 'voided'),
  (pg_temp.uid('U-NEW'), 'driver', 'late_arrival', 'a2800000-0000-4000-8000-000000000002', 8, 'disputed');
select is(pg_temp.detail('MOD', 'U-NEW') #> '{reliability,late_arrivals}', '0'::jsonb, 'a voided or a disputed late arrival is not counted');
-- The window start is counted in Beirut calendar months whatever the session zone is: 22:30 UTC on 31 March 2027 is
-- 01:30 on 1 April in Beirut, one month back is 1 March 01:30 in Beirut, which is 23:30 UTC on 28 February.
select is(private.months_before(timestamptz '2027-03-31 22:30:00+00', 1), timestamptz '2027-02-28 23:30:00+00',
  'one month before a Beirut 1 April is the Beirut 1 March (session zone UTC)');
select set_config('timezone', 'Pacific/Pago_Pago', true);
select is(private.months_before(timestamptz '2027-03-31 22:30:00+00', 1), timestamptz '2027-02-28 23:30:00+00',
  'and it is the same instant with another session zone');
select set_config('timezone', 'UTC', true);
select is(private.months_before(timestamptz '2026-12-17 06:00:00+00', 12), timestamptz '2025-12-17 06:00:00+00',
  'twelve months across no DST edge keep the wall-clock time');
insert into public.reliability_events (user_id, role, kind, trip_id, minutes_late, status)
values (pg_temp.uid('U-PIN'), 'passenger', 'late_cancel', 'a2800000-0000-4000-8000-000000000001', null, 'pending'),
  (pg_temp.uid('U-PIN'), 'passenger', 'no_show', 'a2800000-0000-4000-8000-000000000001', null, 'confirmed'),
  (pg_temp.uid('U-PIN'), 'driver', 'late_arrival', 'a2800000-0000-4000-8000-000000000001', 15, 'pending');
select is(pg_temp.detail('MOD', 'U-PIN') -> 'reliability',
  '{"no_shows": 1, "window_months": 12, "late_arrivals": 0, "late_cancellations": 0}'::jsonb,
  'a pending late cancellation and a pending late arrival are not counted, a confirmed no-show is');
insert into public.reliability_events (user_id, role, kind, trip_id, minutes_late, status, created_at)
values (pg_temp.uid('U-PIN'), 'driver', 'late_arrival', 'a2800000-0000-4000-8000-000000000002', 9, 'confirmed',
  now() - interval '13 months');
select is(pg_temp.detail('MOD', 'U-PIN') #> '{reliability,late_arrivals}', '0'::jsonb,
  'a confirmed late arrival older than the window is not counted');
update public.attestations set withdrawn_at = now() where user_id = pg_temp.uid('U-DRV') and kind = 'driver_licence_insurance';
select is(pg_temp.detail('MOD', 'U-DRV') #> '{attestations,driving}', 'null'::jsonb, 'a withdrawn driving attestation is not shown');
update public.profiles set created_at = timestamptz '2026-11-30 22:30:00+00' where id = pg_temp.uid('U-REQ');
select is(pg_temp.detail('MOD', 'U-REQ') ->> 'member_since', '2026-12-01', 'member since is the Beirut date');
select is(pg_temp.search('ADM', 'name', 'jad tannous') -> 'rows' -> 0 ->> 'member_since', '2026-12', 'and the Beirut month in a row');
select isnt(pg_temp.detail('MOD', 'U-ACC') #> '{attestations,age_18_plus}', 'null'::jsonb, 'the 18+ attestation shows before it is withdrawn');
update public.attestations set withdrawn_at = now() where user_id = pg_temp.uid('U-ACC') and kind = 'age_18_plus';
select is(pg_temp.detail('MOD', 'U-ACC') #> '{attestations,age_18_plus}', 'null'::jsonb, 'a withdrawn attestation is not shown');
insert into public.consents (user_id, purpose, action, text_version, created_at)
values (pg_temp.uid('U-DRV'), 'charter', 'grant', 'charter@v9', now() + interval '1 minute');
select is(pg_temp.detail('MOD', 'U-DRV') #>> '{attestations,charter,version}', 'charter@v9', 'the latest charter grant is shown');
insert into auth.users (id, email, raw_app_meta_data) values
  ('b4100000-0000-4000-8000-0000000000a1', 'zed1@net.demo.usj.test', '{}'),
  ('b4100000-0000-4000-8000-0000000000a2', 'zed2@net.demo.usj.test', '{}');
insert into public.profiles (id, first_name, last_name) values
  ('b4100000-0000-4000-8000-0000000000a1', 'Zedxxxxxxx', 'Qqqq'),
  ('b4100000-0000-4000-8000-0000000000a2', 'Zed', 'Zz');
insert into public.profile_private (user_id) values
  ('b4100000-0000-4000-8000-0000000000a1'), ('b4100000-0000-4000-8000-0000000000a2');
select is(pg_temp.search('ADM', 'name', 'zed') -> 'rows' -> 0 ->> 'display_name', 'Zed Zz',
  'the closest name comes first (similarity), not the smallest id');

-- 10. The audit of the detail, the errors and the callers.
select lives_ok($$ select set_config('cousj.before_view', (select count(*)::text from private.audit_log where action = 'user.view'), true) $$,
  'count the view audit rows');
select pg_temp.detail('MOD', 'U-DRV');
select is((select count(*) from private.audit_log where action = 'user.view')::text,
  (current_setting('cousj.before_view')::int + 1)::text, 'one view, one user.view row');
select is((select a.entity || ':' || a.entity_id from private.audit_log as a where a.action = 'user.view'
    order by a.id desc limit 1), 'user:' || pg_temp.uid('U-DRV')::text, 'it names the member viewed');
select is(pg_temp.run_as('MOD', $$ select public.admin_get_user('b4100000-0000-4000-8000-0000000000ff') $$) ->> 'message',
  'not_found', 'an unknown member is not_found');
select is(pg_temp.run_as('MOD', $$ select public.admin_get_user(null) $$) ->> 'message', 'invalid_input', 'a null id is invalid_input');
select is((select count(*) from private.audit_log where action = 'user.view')::text,
  (current_setting('cousj.before_view')::int + 1)::text, 'a refused read writes no row');
select is(pg_temp.detail('U-UNR', 'U-DRV') ->> 'message', 'forbidden', 'a member may not read the detail');
select is(pg_temp.detail('MOD', 'U-DRV', true) ->> 'message', 'mfa_required', 'a session before MFA may not read it');

-- 11. 02 §6.8.1's counting rule: a driver's marks count once per trip (three passengers reporting one missed trip are
-- one no-show), a passenger's count one each.
delete from public.disputes;
delete from public.reliability_events where user_id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, minutes_late, status)
select pg_temp.uid(x.code), x.role::public.trip_role, x.kind::public.reliability_kind,
  'a2800000-0000-4000-8000-000000000001', b.id::uuid, case when x.kind = 'late_arrival' then 9 end, 'confirmed'
from (values ('U-DRV', 'driver'), ('U-ACC', 'passenger')) as x0 (code, role)
cross join lateral (select x0.code, x0.role, k.kind from (values ('no_show'), ('late_cancel'), ('late_arrival')) as k (kind)) as x
cross join (values ('a3300000-0000-4000-8000-000000000001'), ('a3300000-0000-4000-8000-000000000002')) as b (id);
select is(pg_temp.detail('MOD', 'U-DRV') -> 'reliability',
  '{"no_shows": 1, "window_months": 12, "late_arrivals": 1, "late_cancellations": 1}'::jsonb,
  'two marks of one kind on one trip are one for the driver');
select is(pg_temp.detail('MOD', 'U-ACC') -> 'reliability',
  '{"no_shows": 2, "window_months": 12, "late_arrivals": 2, "late_cancellations": 2}'::jsonb,
  'and two for a passenger');

select * from finish();
rollback;
