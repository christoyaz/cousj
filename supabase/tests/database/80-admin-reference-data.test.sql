-- B45 (design 06 §9.9, §10; 02 §5.2, §6.1.8, §6.1.9): the reference data of the console: faculties and legal
-- documents. Who may execute the four calls is the generated matrix (supabase/tests/rpc); this file proves what
-- they do. Fictitious personas and texts; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(34);
set local search_path = "$user", public, extensions;

-- One call as a persona (aal2 for ADM): its result as jsonb, or {message, detail} when it raises.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code, false, false);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_message = message_text, v_detail = pg_exception_detail;
    v := jsonb_build_object('message', v_message, 'detail', v_detail);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.fac(p jsonb, p_reason text default 'A reason of ten characters') returns jsonb
language sql as $$
  select pg_temp.run_as('ADM', format('select public.admin_upsert_faculty(%L::jsonb, %L)', p, p_reason))
$$;
create function pg_temp.pub(p_kind text, p_version text, p_title text default 'Matrix test text',
  p_body text default E'# Test\n\nA fictitious text.', p_reason text default 'A reason of ten characters')
returns jsonb
language sql as $$
  select pg_temp.run_as('ADM', format('select public.admin_publish_legal_document(%L, %L, %L, %L, %L)',
    p_kind, p_version, p_title, p_body, p_reason))
$$;
create function pg_temp.rule(p jsonb) returns text
language sql immutable as $$
  select concat_ws(' ', p ->> 'message', (p ->> 'detail')::jsonb ->> 'field', (p ->> 'detail')::jsonb ->> 'rule')
$$;
create function pg_temp.audits(p_action text) returns bigint
language sql stable as $$
  select count(*) from private.audit_log where action = p_action
$$;
create function pg_temp.waiting() returns bigint
language sql stable as $$
  select count(*) from public.profile_private where onboarded_at is null
$$;

-- Faculties.
select is(pg_temp.fac('{"code":"MXFAC","name":"Matrix test faculty","kind":"faculty"}'),
  '{"code":"MXFAC","name":"Matrix test faculty","kind":"faculty","campus_id":null,"active":true,"sort":0}'::jsonb,
  'a new faculty is created active and returned');
select is(pg_temp.audits('faculty.upsert'), 1::bigint, 'one audit row');
select is((select entity_id from private.audit_log where action = 'faculty.upsert'), 'MXFAC', 'keyed by the code');
select is(pg_temp.fac('{"code":"MXFAC","active":false,"sort":5}') ->> 'name', 'Matrix test faculty',
  'only the keys given change');
select is((select (active, sort) from public.faculties where code = 'MXFAC')::text, '(f,5)', 'closed and sorted');
select is((select diff from private.audit_log where action = 'faculty.upsert' order by id desc limit 1),
  '{"active":[true,false],"sort":[0,5]}'::jsonb, 'the diff holds the changed fields only');
select is(pg_temp.rule(pg_temp.fac('{"code":"MXFAC","active":false}')), 'invalid_input faculty no_change',
  'a save that changes nothing is refused');
select is(pg_temp.rule(pg_temp.fac('{"code":"MXNEW","name":"No kind"}')), 'invalid_input faculty required_fields',
  'a new faculty needs a name and a kind');
select is(pg_temp.rule(pg_temp.fac('{"code":"mx","name":"Bad code","kind":"faculty"}')), 'invalid_input code format',
  'the code format');
select is(pg_temp.rule(pg_temp.fac('{"code":"MXFAC","kind":"club"}')), 'invalid_input kind one_of', 'the kind list');
select is(pg_temp.rule(pg_temp.fac('{"code":"MXFAC","name":" padded "}')), 'invalid_input name text_1_to_120',
  'the name is clean and trimmed');
select is(pg_temp.rule(pg_temp.fac('{"code":"MXFAC","campus_id":"00000000-0000-0000-0000-000000000000"}')),
  'invalid_input campus_id unknown', 'an unknown campus is refused');
select is(pg_temp.rule(pg_temp.fac('{"code":"MXFAC","badge":1}')), 'invalid_input faculty unknown_key',
  'an unknown key is refused');
select is(pg_temp.fac('{"code":"MXFAC","sort":1}', 'short') ->> 'message', 'reason_required', 'a reason');
select ok(exists (select 1 from jsonb_array_elements(pg_temp.run_as('ADM', 'select public.admin_list_faculties()')) as f
  where f ->> 'code' = 'MXFAC' and f -> 'active' = 'false'::jsonb), 'the console list holds closed faculties');

-- Legal documents. The licences kind asks nothing of members.
create temp table before_publish on commit drop as select pg_temp.waiting() as n;
select is(pg_temp.pub('licences', 'licences@v90') - 'published_at',
  '{"kind":"licences","version":"licences@v90","title":"Matrix test text","requires_reacceptance":false}'::jsonb,
  'a published text is returned without its body');
select is(private.legal_version('licences'), 'licences@v90', 'and is the current version at once');
select is(pg_temp.waiting(), (select n from before_publish), 'licences clear no onboarding');
select is((select diff from private.audit_log where action = 'legal_document.publish' order by id desc limit 1),
  '{"kind":"licences","version":"licences v90","requires_reacceptance":false}'::jsonb,
  'audited, the @ written as a space (an audit diff may hold no address)');
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v90')), 'invalid_input version duplicate',
  'a version is published once');
select is(pg_temp.rule(pg_temp.pub('licences', 'v91')), 'invalid_input version format', 'the version format');
select is(pg_temp.rule(pg_temp.pub('terms', 'terms@v1')), 'invalid_input kind one_of', 'the kind list');
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v91', '')), 'invalid_input title text_1_to_120', 'a title');
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v91', 'T', E' \n ')), 'invalid_input body_md text_1_to_100000',
  'a body');
select is(pg_temp.pub('licences', 'licences@v91', 'T', E'line one\r\nline two') ->> 'version', 'licences@v91',
  'Windows line ends are taken');
select is((select body_md from public.legal_documents where version = 'licences@v91'), E'line one\nline two',
  'and stored as line feeds');
select is(pg_temp.pub('licences', 'licences@v92', 'T', 'Text', 'short') ->> 'message', 'reason_required', 'a reason');
select is(pg_temp.pub('live_location_notice', 'live_location@v90') -> 'requires_reacceptance', 'false'::jsonb,
  'the live-location notice is re-asked by its consent, not by onboarding');
select is(private.consent_version('live_location'), 'live_location@v90', 'its consent now needs the new version');
select ok((select count(*) from public.profile_private where onboarded_at is not null) > 0, 'members are onboarded');
select is(pg_temp.pub('charter', 'charter@v90') -> 'requires_reacceptance', 'true'::jsonb,
  'a new charter asks to be accepted again');
select is((select count(*) from public.profile_private where onboarded_at is not null), 0::bigint,
  'every member, the admin included, must accept again');
select is(pg_temp.run_as('ADM', 'select public.admin_list_legal_documents()') ->> 'message', 'forbidden',
  'so the console is closed to the admin until then (02 §5.2)');
update public.profile_private set onboarded_at = now();
select is((select d - 'published_at' from jsonb_array_elements(
    pg_temp.run_as('ADM', 'select public.admin_list_legal_documents()')) as d where d ->> 'version' = 'charter@v90'),
  '{"kind":"charter","version":"charter@v90","title":"Matrix test text","requires_reacceptance":true}'::jsonb,
  'the list holds each version without its body');

select * from finish();
rollback;
