-- B45 (design 06 §9.9, §10; 02 §5.2, §6.1.8, §6.1.9): the reference data of the console: faculties and legal
-- documents. Who may execute the four calls is the generated matrix (supabase/tests/rpc); this file proves what
-- they do. Fictitious personas and texts; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(59);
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

-- Legal documents. The licences kind asks nothing of members. (PostgREST's role also preloads safeupdate, which
-- this session may not load: that the clearing UPDATE passes it is proven by a run as authenticator, in the PR.)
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
-- A text still marked as a draft is not publishable: the mark in the title, or DRAFT in capitals in the body.
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v95', 'Licences (draft)')), 'invalid_input title draft',
  'a draft mark in the title');
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v95', 'T', E'Status: DRAFT, not approved.')),
  'invalid_input body_md draft', 'a DRAFT mark in the body');
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v95', 'T', 'DRAFT')), 'invalid_input body_md draft', 'the mark alone');
-- The wording the repository's drafts carry.
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v97', 'T',
  E'# Notice\n\n> **Draft, not approved and not published.** Text.')), 'invalid_input body_md draft', 'a draft banner');
-- The approved demo texts say that USJ has not approved them; that is a true sentence, not a draft mark.
select is(pg_temp.pub('licences', 'licences@v99', 'T', 'This text is a draft that USJ has not approved.') ->> 'version',
  'licences@v99', 'a sentence about approval is published');
-- A blank still to fill in, a TODO and a status line are a draft too; a link and a heading about drafts are not.
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v97', 'T', 'The controller is [controller name and address].')),
  'invalid_input body_md draft', 'a blank to fill in');
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v97', 'T', 'TODO(docs): the text.')),
  'invalid_input body_md draft', 'a TODO');
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v97', 'T', '**Status:** draft')),
  'invalid_input body_md draft', 'a status line');
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v97', 'T', '[Draft] The text.')),
  'invalid_input body_md draft', 'a bracketed mark');
select is(pg_temp.pub('licences', 'licences@v98', 'T', E'## Draft messages\n\nSee [our site](https://cousj.test).')
  ->> 'version', 'licences@v98', 'a link and an ordinary heading pass');
select is(pg_temp.pub('licences', 'licences@v96', 'T', 'You may draft a message; OVERDRAFT is no mark.') ->> 'version',
  'licences@v96', 'the word in a sentence is no mark');
select is(pg_temp.pub('licences', 'licences@v91', 'T', E'line one\r\n\tline two') ->> 'version', 'licences@v91',
  'Windows line ends are taken');
select is((select body_md from public.legal_documents where version = 'licences@v91'), E'line one\n    line two',
  'and stored with line feeds and spaces');
select is(pg_temp.pub('licences', 'licences@v92', 'T', 'Text', 'short') ->> 'message', 'reason_required', 'a reason');
select is(pg_temp.pub('live_location_notice', 'live_location@v90') -> 'requires_reacceptance', 'false'::jsonb,
  'the live-location notice is re-asked by its consent, not by onboarding');
select is(private.consent_version('live_location'), 'live_location@v90', 'its consent now needs the new version');
select is(pg_temp.rule(pg_temp.pub('charter', 'licences@v7')), 'invalid_input version format',
  'the version prefix follows the kind');
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v20261223')), 'invalid_input version format',
  'a date-like number is refused before the audit log would');
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v93', E'Two\nlines')), 'invalid_input title text_1_to_120',
  'a title is one line');
select is(pg_temp.rule(pg_temp.fac('{"code":"MXFAC","name":"Two\nlines"}')), 'invalid_input name text_1_to_120',
  'and so is a faculty name');

-- One text of the pair alone can be accepted by nobody, so it clears nothing.
savepoint pair;
delete from public.legal_documents where kind = 'privacy_notice';
select ok((select count(*) from public.profile_private where onboarded_at is not null) > 0, 'members are onboarded');
create temp table before_alone on commit drop as select pg_temp.waiting() as n;
select is(pg_temp.pub('charter', 'charter@v90') ->> 'version', 'charter@v90', 'a charter with no privacy notice');
select is(pg_temp.waiting(), (select n from before_alone), 'locks nobody out');
rollback to savepoint pair;

savepoint later;
insert into public.legal_documents (kind, version, title, body_md, published_at)
values ('licences', 'licences@v95', 'Racing text', 'A fictitious text.', clock_timestamp());
select is(pg_temp.rule(pg_temp.pub('licences', 'licences@v96')), 'invalid_input version newer_published',
  'a publish that began before the newest text is refused');
rollback to savepoint later;

-- An acceptance that began before a publish must not stamp the member as accepting the older text.
savepoint stale;
insert into public.legal_documents (kind, version, title, body_md, published_at)
values ('charter', 'charter@v89', 'Racing text', 'A fictitious text.', clock_timestamp());
select is(pg_temp.rule(pg_temp.pub('privacy_notice', 'privacy@v90')), 'invalid_input version newer_published',
  'a publish of the other text of the pair waits for a fresh try');
rollback to savepoint stale;
insert into public.legal_documents (kind, version, title, body_md, published_at)
values ('charter', 'charter@v89', 'Racing text', 'A fictitious text.', clock_timestamp());
update public.profile_private set onboarded_at = null;
select is(pg_temp.run_as('ADM', format('select public.accept_legal_document(''charter'', %L)',
    private.legal_version('charter'))) ->> 'onboarded', 'false',
  'a text published since the call began still counts');
rollback to savepoint stale;

select is(pg_temp.pub('charter', 'charter@v90') -> 'requires_reacceptance', 'true'::jsonb,
  'a new charter asks to be accepted again');
select is((select count(*) from public.profile_private where onboarded_at is not null), 0::bigint,
  'every member, the admin included, must accept again');
select is(pg_temp.run_as('ADM', 'select public.admin_list_legal_documents()') ->> 'message', 'forbidden',
  'so the console is closed to the admin until then (02 §5.2)');
select is(pg_temp.run_as('ADM', 'select public.accept_legal_document(''charter'', ''charter@v90'')') ->> 'onboarded',
  'true', 'accepting it brings the admin back, the privacy notice being accepted already');
select is(jsonb_typeof(pg_temp.run_as('ADM', 'select public.admin_list_faculties()')), 'array',
  'and the console answers again');
select is((select d - 'published_at' from jsonb_array_elements(
    pg_temp.run_as('ADM', 'select public.admin_list_legal_documents()')) as d where d ->> 'version' = 'charter@v90'),
  '{"kind":"charter","version":"charter@v90","title":"Matrix test text","requires_reacceptance":true}'::jsonb,
  'the list holds each version without its body');

-- An approved text also goes in by migration, with no admin: how the first pair reaches a new installation.
select throws_ok('select private.publish_legal_document(null, ''charter'', ''licences@v1'', ''T'', ''Text'', ''a reason of ten'')',
  'PT400', 'invalid_input', 'the same checks apply');
delete from public.legal_documents where kind in ('charter', 'privacy_notice');
update public.profile_private set onboarded_at = null;
select private.publish_legal_document(null, 'charter', 'charter@v1', 'Charter', 'A fictitious text.', 'approved first text');
select private.publish_legal_document(null, 'privacy_notice', 'privacy@v1', 'Privacy notice', 'A fictitious text.',
  'approved first text');
select is(private.legal_version('charter') || ' ' || private.legal_version('privacy_notice'), 'charter@v1 privacy@v1',
  'both first texts are current with no admin');
select is((select actor_kind::text || ' ' || coalesce(actor_id::text, 'none') from private.audit_log
    where action = 'legal_document.publish' order by id desc limit 1), 'system none', 'audited as the system');

select * from finish();
rollback;
