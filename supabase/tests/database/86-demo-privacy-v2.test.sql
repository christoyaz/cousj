-- B43 (the student, Thu 24 Dec 2026): privacy@v2 is privacy@v1 with three additions and nothing else: the home point,
-- its time in what is kept, and what a lock-screen notification shows. Staging and local only. Everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(13);
set local search_path = "$user", public, extensions;

delete from public.legal_documents;

create function pg_temp.current_notice() returns text
language sql stable as $$ select coalesce(private.legal_version('privacy_notice'), 'none') $$;

set local app.env = 'staging';
select private.publish_demo_legal_texts() \g /dev/null
-- One transaction has one now(): the first texts are put an hour back, as on a host that has had them a while.
update public.legal_documents set published_at = published_at - interval '1 hour';
-- Onboarded days ago, so that putting the old stamp back differs from stamping them again.
update public.profile_private set onboarded_at = onboarded_at - interval '3 days' where onboarded_at is not null;
create temporary table before_publish as
  select user_id, onboarded_at from public.profile_private where onboarded_at is not null;
create temporary table consents_before as select count(*) as n from public.consents;
select ok((select count(*) from before_publish) > 0, 'there are onboarded members to keep');

set local app.env = 'production';
select private.publish_demo_privacy_v2() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v1', 'production gets nothing');
set local app.env = '';
select private.publish_demo_privacy_v2() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v1', 'nor does a database that does not say where it runs');

set local app.env = 'staging';
select private.publish_demo_privacy_v2() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v2', 'staging gets the second notice');

-- The notice says it does not ask again when a new version is published: nobody is sent back to first run, and no
-- consent is written for anyone.
select is((select count(*)::int from before_publish as b join public.profile_private as p using (user_id)
    where p.onboarded_at is distinct from b.onboarded_at), 0, 'every onboarded member stays as they were');
select is((select count(*) from public.consents), (select n from consents_before), 'no consent is added');

create function pg_temp.body(p_version text) returns text
language sql stable as $$
  select d.body_md from public.legal_documents as d where d.kind = 'privacy_notice' and d.version = p_version
$$;
select is(
  replace(replace(replace(pg_temp.body('privacy@v2'),
    E'\n\n' || 'If you save a home point, only you see it; it fills in your pickup or start, and we keep it until you remove it or ask to delete your account. A point you use on a trip or request is seen by others, like any point.', ''),
    E'\n\n' || 'Home point, if you save one: until you remove it or ask to delete your account', ''),
    ' ' || 'A notification, also on your lock screen, can show the trip''s day and time and whether a message is from your driver or your passenger, with no names and no places.', ''),
  pg_temp.body('privacy@v1'), 'the three additions are the only change');
select ok(strpos(pg_temp.body('privacy@v2'), E'\n\n' || 'If you save a home point, only you see it; it fills in your pickup or start, and we keep it until you remove it or ask to delete your account. A point you use on a trip or request is seen by others, like any point.' || E'\n\n') > 0
  and strpos(pg_temp.body('privacy@v2'), E'\n\n' || 'Home point, if you save one: until you remove it or ask to delete your account' || E'\n\n') > 0
  and strpos(pg_temp.body('privacy@v2'), ' ' || 'A notification, also on your lock screen, can show the trip''s day and time and whether a message is from your driver or your passenger, with no names and no places.' || E'\n') > 0, 'the three additions are there');

select private.publish_demo_privacy_v2() \g /dev/null
select is((select count(*)::int from public.legal_documents where kind = 'privacy_notice'), 2, 'a second run adds nothing');

-- A second version that is there already, under an earlier first one, is left alone and stops no deploy.
update public.legal_documents set published_at = now() - interval '2 days' where version = 'privacy@v2';
select lives_ok('select private.publish_demo_privacy_v2()', 'an existing second version is left as it is');

-- A newer notice published by an admin is never overtaken.
delete from public.legal_documents where version = 'privacy@v2';
insert into public.legal_documents (kind, version, title, body_md, published_at)
values ('privacy_notice', 'privacy@v3', 'P', 'p', now() - interval '1 minute');
select private.publish_demo_privacy_v2() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v3', 'a later notice stays the current one');

delete from public.legal_documents;
select private.publish_demo_privacy_v2() \g /dev/null
select is(pg_temp.current_notice(), 'none', 'without the first notice there is no second one');

select ok(not has_function_privilege('authenticated', 'private.publish_demo_privacy_v2()', 'execute'),
  'no member can run it');

select * from finish();
rollback;
