-- B26, the database part (design 02 §5.5, §6.1.1, §6.1.2, §7.1, DM-5; 03 §1.2, DL-19, T-VER-6, T-VER-10; 05 M15,
-- M35, M44, M64; 08 §6.3, §6.4, §9.1): the Verified milestone column and its reader, the caller's own profile
-- read and edits, the faculty list and the person card. Who may execute what is the generated matrix
-- (supabase/tests/rpc/); this file proves the behaviour and the `rules` rows of security/rpc-matrix.yaml.
-- Fictitious people only (the personas of 08 §7.1); everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(67);
set local search_path = "$user", public, extensions;

-- A persona's account id.
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement as a persona: its result as jsonb, or {state, message, detail, hint} when it raises. The
-- caller is the owner again afterwards.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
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
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail,
      v_hint = pg_exception_hint;
    v := jsonb_build_object('state', v_state, 'message', v_message,
      'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end,
      'hint', nullif(v_hint, ''));
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create function pg_temp.me(p_code text) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, 'select public.get_my_profile()')
$$;
create function pg_temp.card(p_code text, p_subject uuid) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.get_person_card(%L::uuid)', p_subject))
$$;
create function pg_temp.edit(p_code text, p_faculty text, p_campus uuid) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.update_my_profile(%L, %L::uuid)', p_faculty, p_campus))
$$;
create function pg_temp.prefs(p_code text, p_locale text, p_invites boolean) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.update_my_preferences(%L, %L::boolean)', p_locale, p_invites))
$$;
create function pg_temp.keys(p jsonb) returns text[]
language sql immutable as $$
  select array_agg(k order by k) from jsonb_object_keys(p) as k
$$;
create function pg_temp.campus(p_code text) returns uuid
language sql stable as $$
  select c.id from public.campuses as c where c.code = p_code
$$;
create function pg_temp.an_active_campus(p_rank integer) returns uuid
language sql stable as $$
  select c.id from public.campuses as c where c.active order by c.sort, c.code offset p_rank - 1 limit 1
$$;

-- The faculty list: the fixture's FXT (sort 1), an earlier one and a closed one.
insert into public.faculties (code, name, kind, sort, active) values
  ('FXA', 'School of Fixture Arts', 'school', 0, true),
  ('FXCLOSED', 'Closed Fixture Institute', 'institute', 2, false);

-- profiles.verified_at and private.is_verified (02 §5.5, §6.1.1; S0-38)
select has_column('public', 'profiles', 'verified_at', 'profiles.verified_at exists');
select col_type_is('public', 'profiles', 'verified_at', 'timestamp with time zone', 'verified_at is a timestamptz');
select col_is_null('public', 'profiles', 'verified_at', 'verified_at is nullable');
select col_hasnt_default('public', 'profiles', 'verified_at', 'verified_at has no default: null until earned');
select ok(not has_column_privilege('authenticated', 'public.profiles', 'verified_at', 'select'),
  'verified_at is not granted to authenticated: members get the boolean only');
select is((select count(*)::integer from public.profiles where verified_at is not null), 0,
  'nobody has the mark yet: only a completion sets it (B38)');
select ok(not private.is_verified(pg_temp.uid('U-PAST')), 'is_verified: false while verified_at is null');
-- The fixtures stand in for 02 §12.1's completions, which arrive with B38: U-PAST, U-SUS and U-DRV earned the mark.
update public.profiles set verified_at = now() - interval '3 days'
where id in (pg_temp.uid('U-PAST'), pg_temp.uid('U-SUS'), pg_temp.uid('U-DRV'));
select ok(private.is_verified(pg_temp.uid('U-PAST')), 'is_verified: true once verified_at is set');
select ok(not private.is_verified(pg_temp.uid('U-REQ')), 'is_verified: false for a member with no completed trip');
select ok(not private.is_verified('00000000-0000-4000-8000-0000000000ff'), 'is_verified: false for an unknown id');
select ok(not private.is_verified(null), 'is_verified: false for no id');

-- 08 §20 "no phone": no column of ours holds a phone number (the B26 schema test; PT-PHONE-01).
select is((select array_agg(c.table_schema || '.' || c.table_name || '.' || c.column_name)
           from information_schema.columns as c
           where c.table_schema in ('public', 'private', 'svc', 'wallet')
             and (c.column_name ~* '(phone|msisdn|whatsapp)' or c.column_name ~* '(^|_)(tel|mobile|gsm)(_|$)')),
  null, 'no phone field exists anywhere in our schemas');

-- get_my_profile (05 M15, M44; 02 §5.5, §7.1; S0-124)
select is(pg_temp.keys(pg_temp.me('U-PAST')),
  array['email', 'faculty', 'first_name', 'has_photo', 'home_campus_id', 'id', 'is_demo', 'last_name', 'verified'],
  'get_my_profile returns these fields only: no badge, role, status or verified_at');
select is(pg_temp.me('U-PAST'),
  jsonb_build_object('id', pg_temp.uid('U-PAST'), 'first_name', 'Léa', 'last_name', 'Azar',
    'email', 'lea.azar@net.demo.usj.test', 'verified', true, 'faculty', null, 'home_campus_id', null, 'is_demo', false,
    'has_photo', false),
  'U-PAST: its full name, its own USJ e-mail, verified, no faculty and no campus yet');
select is(pg_temp.me('U-REQ') -> 'verified', 'false'::jsonb, 'U-REQ, with no completed trip: verified false');
select is(pg_temp.keys(pg_temp.me('U-REQ')), pg_temp.keys(pg_temp.me('U-PAST')),
  'the same keys whether or not the mark is earned (T-VER-10: no date, reason or "new" key)');
select is(pg_temp.me('U-SUS') -> 'verified', 'true'::jsonb,
  'a suspension removes nothing: U-SUS still reads its own mark (T-VER-6)');
select is(pg_temp.me('U-BAN') ->> 'email', 'omar.zein@demo.usj.test', 'a banned member reads its own profile');
select is(pg_temp.me('U-NEW') ->> 'first_name', 'Yara', 'so does a member still in the first run');
select is(pg_temp.me('U-DRV') ->> 'email', 'karim.haddad@net.demo.usj.test', 'each member reads its own e-mail only');

-- list_faculties (05 M44; S0-141)
select is(pg_temp.run_as('U-NEW', 'select public.list_faculties()'),
  '[{"code": "FXA", "name": "School of Fixture Arts", "kind": "school", "campus_id": null},
    {"code": "FXT", "name": "Faculty of Fixtures", "kind": "faculty", "campus_id": null}]'::jsonb,
  'list_faculties: the active faculties in their order, never a closed one');
select is(pg_temp.run_as('U-BAN', 'select to_jsonb(jsonb_array_length(public.list_faculties()))'), '2'::jsonb,
  'a banned member reads the same reference list');

-- update_my_profile (05 M44; 02 §6.1.1): sets or clears the optional faculty and home campus
select is(pg_temp.edit('U-ACC', 'FXT', pg_temp.an_active_campus(1)) - 'id' - 'email',
  jsonb_build_object('first_name', 'Maya', 'last_name', 'Khoury', 'verified', false,
    'faculty', '{"code": "FXT", "name": "Faculty of Fixtures"}'::jsonb, 'home_campus_id', pg_temp.an_active_campus(1),
    'is_demo', false, 'has_photo', false),
  'update_my_profile sets both and returns the profile as get_my_profile reads it');
select is((select row(p.faculty_code, p.home_campus_id)::text from public.profiles as p where p.id = pg_temp.uid('U-ACC')),
  row('FXT', pg_temp.an_active_campus(1))::text, 'the row holds them');
select is(pg_temp.me('U-ACC') -> 'faculty', '{"code": "FXT", "name": "Faculty of Fixtures"}'::jsonb,
  'get_my_profile shows the faculty the member added');
select is((select row(p.first_name, p.last_name)::text from public.profiles as p where p.id = pg_temp.uid('U-ACC')),
  row('Maya', 'Khoury')::text, 'the name stays the IdP''s: the RPC has no name input');
select is((select count(*)::integer from public.profiles where faculty_code is not null or home_campus_id is not null),
  1, 'no other member''s row changes');
select is(pg_temp.edit('U-ACC', 'FXA', pg_temp.an_active_campus(2)) -> 'faculty',
  '{"code": "FXA", "name": "School of Fixture Arts"}'::jsonb, 'a member changes its faculty');
select is(pg_temp.edit('U-ACC', null, null) - 'id' - 'email' - 'first_name' - 'last_name' - 'verified' - 'is_demo' - 'has_photo',
  '{"faculty": null, "home_campus_id": null}'::jsonb, 'null clears both: a member may save with no faculty');
select is(pg_temp.edit('U-ACC', 'NOPE', null),
  '{"state": "PT400", "message": "invalid_input", "detail": {"field": "faculty_code", "rule": "one_of"}, "hint": "errors.invalid_input"}'::jsonb,
  'an unknown faculty: invalid_input (faculty_code, one_of)');
select is(pg_temp.edit('U-ACC', 'FXCLOSED', null) -> 'detail', '{"field": "faculty_code", "rule": "one_of"}'::jsonb,
  'a closed faculty cannot be picked (rule faculty_not_an_active_faculty)');
select is(pg_temp.edit('U-ACC', null, pg_temp.campus('FXTC')),
  '{"state": "PT400", "message": "invalid_input", "detail": {"field": "home_campus_id", "rule": "one_of"}, "hint": "errors.invalid_input"}'::jsonb,
  'a closed campus cannot be picked (rule campus_not_an_active_campus)');
select is(pg_temp.edit('U-ACC', null, '00000000-0000-4000-8000-0000000000ff') -> 'detail',
  '{"field": "home_campus_id", "rule": "one_of"}'::jsonb, 'nor an unknown campus id');
-- A faculty and a campus the member already holds may be kept after they close.
update public.profiles set faculty_code = 'FXCLOSED', home_campus_id = pg_temp.campus('FXTC')
where id = pg_temp.uid('U-UNR');
select is(pg_temp.edit('U-UNR', 'FXCLOSED', pg_temp.campus('FXTC')) -> 'faculty',
  '{"code": "FXCLOSED", "name": "Closed Fixture Institute"}'::jsonb,
  'the member''s current faculty and campus are kept on save after they close');
select is(pg_temp.edit('U-UNR', 'FXCLOSED', null) -> 'home_campus_id', 'null'::jsonb,
  'and the campus is cleared alone');
select is(pg_temp.edit('U-UNR', 'FXT', pg_temp.campus('FXTC')) -> 'detail',
  '{"field": "home_campus_id", "rule": "one_of"}'::jsonb, 'but once left, a closed campus cannot be picked again');
select is((select faculty_code from public.profiles where id = pg_temp.uid('U-UNR')), 'FXCLOSED',
  'a refused edit changes nothing');
-- A save with nothing changed writes no new row version (its ctid stays).
create temp table b26_before on commit drop as select ctid as before_ctid from public.profiles where id = pg_temp.uid('U-UNR');
select is(pg_temp.edit('U-UNR', 'FXCLOSED', null) -> 'faculty' ->> 'code', 'FXCLOSED', 'the same values again');
select is((select p.ctid from public.profiles as p where p.id = pg_temp.uid('U-UNR')), (select b.before_ctid from b26_before as b),
  'leave the row untouched (natural idempotency)');

-- update_my_preferences (05 M64; 02 §6.1.2; 08 §9.1)
select is(pg_temp.prefs('U-REQ', null, false), '{"locale": "en", "accept_invites": false}'::jsonb,
  'update_my_preferences switches "Drivers may invite me" off and returns the two preferences');
select is(pg_temp.prefs('U-REQ', 'fr', null), '{"locale": "fr", "accept_invites": false}'::jsonb,
  'a null leaves a preference as it was');
select is((select row(pp.locale, pp.accept_invites)::text from public.profile_private as pp where pp.user_id = pg_temp.uid('U-REQ')),
  row('fr', false)::text, 'the row holds them');
select is(pg_temp.prefs('U-REQ', 'de', true),
  '{"state": "PT400", "message": "invalid_input", "detail": {"field": "locale", "rule": "one_of"}, "hint": "errors.invalid_input"}'::jsonb,
  'a locale other than en, fr or ar: invalid_input (rule locale_not_en_fr_or_ar)');
select is((select pp.accept_invites from public.profile_private as pp where pp.user_id = pg_temp.uid('U-REQ')), false,
  'a refused call changes nothing');
select is((select count(*)::integer from public.profile_private where locale <> 'en' or not accept_invites), 1,
  'no other member''s preferences change');
select is(pg_temp.prefs('U-REQ', 'en', true), '{"locale": "en", "accept_invites": true}'::jsonb,
  'both back in one call');

-- get_person_card (05 M35; 02 §7.1, DM-5; 08 §6.3, §6.4): the ride context has only its "self" branch
update public.profiles set faculty_code = 'FXT' where id = pg_temp.uid('U-DRV');
select is(pg_temp.keys(pg_temp.card('U-DRV', pg_temp.uid('U-DRV'))),
  array['faculty', 'first_name', 'has_photo', 'id', 'is_demo', 'last_name', 'verified'],
  'the card carries these fields only: no e-mail, campus, badge, role, status or verified_at');
select is(pg_temp.card('U-DRV', pg_temp.uid('U-DRV')),
  jsonb_build_object('id', pg_temp.uid('U-DRV'), 'first_name', 'Karim', 'last_name', 'Haddad', 'verified', true,
    'faculty', '{"code": "FXT", "name": "Faculty of Fixtures"}'::jsonb, 'is_demo', false, 'has_photo', false),
  'in the ride context: the full name, verified as a boolean and the faculty the member added');
update public.profiles set verified_at = null, faculty_code = null where id = pg_temp.uid('U-DRV');
select is(pg_temp.card('U-DRV', pg_temp.uid('U-DRV')) - 'id',
  '{"first_name": "Karim", "last_name": "Haddad", "verified": false, "faculty": null, "is_demo": false, "has_photo": false}'::jsonb,
  'without the mark and with no faculty: false and null, with the same keys');
-- B35: U-UNR, since C1 (branch (2)) links U-ACC and U-DRV.
select is(pg_temp.card('U-UNR', pg_temp.uid('U-DRV')),
  '{"state": "PT404", "message": "not_found", "detail": null, "hint": "errors.not_found"}'::jsonb,
  'an unrelated member reads nothing: not_found');
select is(pg_temp.card('U-REQ', pg_temp.uid('U-PAST')) ->> 'message', 'not_found',
  'U-REQ never reads Léa Azar''s card (no ride context yet)');
select is(pg_temp.card('U-DRV', pg_temp.uid('U-BLK')) ->> 'message', 'not_found',
  'nor U-DRV the member it blocked');
select is(pg_temp.card('ADM', pg_temp.uid('U-ACC')) ->> 'message', 'not_found',
  'staff get no member card through the app (DM-9)');
select is(pg_temp.card('U-UNR', '00000000-0000-4000-8000-0000000000ff'), pg_temp.card('U-UNR', pg_temp.uid('U-DRV')),
  'an unknown id answers exactly as a hidden member: no existence oracle (rule unknown_or_null_member)');
select is(pg_temp.run_as('U-ACC', 'select public.get_person_card(null)') ->> 'message', 'not_found',
  'no id: not_found');
select is(pg_temp.card('U-SUS', pg_temp.uid('U-SUS')) ->> 'message', 'account_inactive',
  'a suspended member reads no card, not even its own (03 §1.2)');

-- 02 §12 T-EQ for the card, every persona pair: an active caller gets exactly the subject's card when
-- private.in_ride_context(caller, subject) holds and exactly not_found otherwise; an inactive caller gets
-- account_inactive. Returns the pairs that break it.
create function pg_temp.card_mismatches() returns text[]
language plpgsql as $$
declare
  c record;
  s record;
  v jsonb;
  v_ok boolean;
  v_out text[] := '{}';
begin
  for c in select p.code, p.user_id from tests.personas as p where p.user_id is not null order by p.code loop
    for s in select p.code, p.user_id from tests.personas as p where p.user_id is not null order by p.code loop
      v := pg_temp.card(c.code, s.user_id);
      if not private.is_active_member(c.user_id) then
        v_ok := v ->> 'message' = 'account_inactive';
      elsif private.in_ride_context(c.user_id, s.user_id) then
        v_ok := v = (
          select jsonb_build_object('id', p.id, 'first_name', p.first_name, 'last_name', p.last_name,
            'verified', p.verified_at is not null,
            'faculty', (select jsonb_build_object('code', f.code, 'name', f.name)
                        from public.faculties as f where f.code = p.faculty_code),
            'is_demo', p.is_demo, 'has_photo', false)
          from public.profiles as p where p.id = s.user_id);
      else
        v_ok := v = '{"state": "PT404", "message": "not_found", "detail": null, "hint": "errors.not_found"}'::jsonb;
      end if;
      if not coalesce(v_ok, false) then
        v_out := v_out || (c.code || ' -> ' || s.code);
      end if;
    end loop;
  end loop;
  return v_out;
end;
$$;
select is(pg_temp.card_mismatches(), '{}'::text[],
  'every persona pair: the card exactly when the ride context holds, else not_found (T-EQ, "self" branch)');

-- A ride context between two different members, simulated inside this rolled-back transaction until B31,
-- B33 and B35 add the real branches: U-ACC may see U-DRV, not the reverse. The card must be the SUBJECT's.
create or replace function private.in_ride_context(p_viewer uuid, p_subject uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(p_subject = p_viewer, false)
      or (p_viewer = '5b000000-0000-4000-8000-000000000002' and p_subject = '5b000000-0000-4000-8000-000000000001')
$$;
update public.profiles set verified_at = now() - interval '2 days', faculty_code = 'FXA' where id = pg_temp.uid('U-DRV');
select is(pg_temp.card('U-ACC', pg_temp.uid('U-DRV')),
  jsonb_build_object('id', pg_temp.uid('U-DRV'), 'first_name', 'Karim', 'last_name', 'Haddad', 'verified', true,
    'faculty', '{"code": "FXA", "name": "School of Fixture Arts"}'::jsonb, 'is_demo', false, 'has_photo', false),
  'in a ride context with another member: that member''s name, mark and faculty, never the caller''s');
select is(pg_temp.card('U-DRV', pg_temp.uid('U-ACC')) ->> 'message', 'not_found',
  'the context is the helper''s, one way here: U-DRV still reads nothing of U-ACC');
select is(pg_temp.card_mismatches(), '{}'::text[],
  'every persona pair again, with the simulated context: the card exactly when the helper allows it');

-- Deleting (rule account_deleting): every B26 RPC refuses, as assert_not_deleted and assert_active_member do.
update public.profile_private set account_status = 'deleting' where user_id = pg_temp.uid('U-PAST');
select is(pg_temp.me('U-PAST'),
  '{"state": "PT403", "message": "account_inactive", "detail": {"reason": "deleting"}, "hint": "errors.account_inactive"}'::jsonb,
  'get_my_profile: account_inactive (deleting)');
select is(pg_temp.run_as('U-PAST', 'select public.list_faculties()') -> 'detail', '{"reason": "deleting"}'::jsonb,
  'list_faculties: account_inactive (deleting)');
select is(pg_temp.edit('U-PAST', null, null) -> 'detail', '{"reason": "deleting"}'::jsonb,
  'update_my_profile: account_inactive (deleting)');
select is(pg_temp.prefs('U-PAST', null, null) -> 'detail', '{"reason": "deleting"}'::jsonb,
  'update_my_preferences: account_inactive (deleting)');
select is(pg_temp.card('U-PAST', pg_temp.uid('U-PAST')) -> 'detail', '{"reason": "deleting"}'::jsonb,
  'get_person_card: account_inactive (deleting)');

-- The functions themselves (03 §1.1).
select is((select array_agg(p.proname::text order by p.proname) from pg_catalog.pg_proc as p
           where p.pronamespace = 'public'::regnamespace and p.proname in
             ('get_my_profile', 'list_faculties', 'update_my_profile', 'update_my_preferences', 'get_person_card')
             and p.prosecdef and p.proconfig @> array['search_path=""']),
  array['get_my_profile', 'get_person_card', 'list_faculties', 'update_my_preferences', 'update_my_profile'],
  'the five RPCs are SECURITY DEFINER with an empty search_path');
select is((select array_agg(p.proname::text order by p.proname) from pg_catalog.pg_proc as p
           where p.pronamespace = 'public'::regnamespace and p.provolatile = 's' and p.proname in
             ('get_my_profile', 'list_faculties', 'update_my_profile', 'update_my_preferences', 'get_person_card')),
  array['get_my_profile', 'get_person_card', 'list_faculties'], 'the three reads are stable, the two edits volatile');

select * from finish();
rollback;
