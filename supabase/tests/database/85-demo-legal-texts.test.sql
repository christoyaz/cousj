-- B45 (the student, Thu 24 Dec 2026): the three approved demo texts, published by
-- private.publish_demo_legal_texts() on staging and local only. Everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(15);
set local search_path = "$user", public, extensions;

delete from public.legal_documents;

create function pg_temp.published() returns text
language sql stable as $$
  select coalesce(string_agg(d.kind::text || ' ' || d.version, ', ' order by d.kind::text), '')
  from public.legal_documents as d where d.published_at <= now()
$$;

select private.publish_demo_legal_texts() \g /dev/null
select is(pg_temp.published(), '', 'a database that does not say where it runs gets nothing');
set local app.env = 'production';
select private.publish_demo_legal_texts() \g /dev/null
select is(pg_temp.published(), '', 'production gets nothing');

-- The demo's members accepted charter@v1 and privacy@v1 before these rows existed: they stay onboarded.
create temporary table before_publish as
  select user_id from public.profile_private where onboarded_at is not null;
select ok((select count(*) from before_publish) > 0, 'there are onboarded members to keep');
set local app.env = 'staging';
select private.publish_demo_legal_texts() \g /dev/null
select is((select count(*)::int from before_publish as b
    join public.profile_private as p using (user_id) where p.onboarded_at is null), 0,
  'a member who had accepted these versions is still onboarded');
select is(pg_temp.published(),
  'charter charter@v1, live_location_notice live_location@v2, privacy_notice privacy@v1',
  'staging gets the three texts');
select is((select string_agg(d.kind::text, ', ' order by d.kind::text) from public.legal_documents as d
    where d.body_md like '%privacy@demo.usj.test%'),
  'charter, privacy_notice', 'the charter and the notice name the made-up address');
select is((select count(*)::int from private.audit_log as a where a.action = 'legal_document.publish'), 3,
  'each publish is audited');
select is((select d.requires_reacceptance from public.legal_documents as d where d.kind = 'charter'), true,
  'the charter is one members accept');

select private.publish_demo_legal_texts() \g /dev/null
select is((select count(*)::int from public.legal_documents), 3, 'a second run adds nothing');

-- Demo scenes 1, 2 and 7: first run reads the current charter and notice, and publishing a trip asks for consent
-- to the current live-location notice.
select is(private.legal_version('charter'), 'charter@v1', 'the current charter');
select is(private.legal_version('privacy_notice'), 'privacy@v1', 'the current privacy notice');
select is(private.consent_version('live_location'), 'live_location@v2', 'the current live-location version');

delete from public.legal_documents;
insert into public.legal_documents (kind, version, title, body_md, published_at)
values ('live_location_notice', 'live_location@v2', 'PLACEHOLDER', 'PLACEHOLDER', now() - interval '1 day');
set local app.env = 'local';
select private.publish_demo_legal_texts() \g /dev/null
select is((select d.title from public.legal_documents as d where d.kind = 'live_location_notice'), 'PLACEHOLDER',
  'a version that is already there is left alone');
select is((select count(*)::int from public.legal_documents), 3, 'and the other two are published, on local too');

select ok(not has_function_privilege('authenticated', 'private.publish_demo_legal_texts()', 'execute'),
  'no member can run it');

select * from finish();
rollback;
