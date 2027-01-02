-- B43 (the student): privacy@v5 is privacy@v4 with the emergency line and the savings records lines, and nothing else.
-- Staging and local only. Everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(12);
set local search_path = "$user", public, extensions;

delete from public.legal_documents;

create function pg_temp.current_notice() returns text
language sql stable as $$ select coalesce(private.legal_version('privacy_notice'), 'none') $$;

set local app.env = 'staging';
select private.publish_demo_legal_texts() \g /dev/null
-- One transaction has one now(): the earlier texts are put back in time, as on a host that has had them a while.
update public.legal_documents set published_at = published_at - interval '1 hour';
select private.publish_demo_privacy_v2() \g /dev/null
update public.legal_documents set published_at = published_at - interval '1 hour';
select private.publish_demo_privacy_v3() \g /dev/null
update public.legal_documents set published_at = published_at - interval '1 hour';
select private.publish_demo_privacy_v4() \g /dev/null
update public.legal_documents set published_at = published_at - interval '1 hour';
-- Onboarded days ago, so that putting the old stamp back differs from stamping them again.
update public.profile_private set onboarded_at = onboarded_at - interval '3 days' where onboarded_at is not null;
create temporary table before_publish as
  select user_id, onboarded_at from public.profile_private where onboarded_at is not null;
create temporary table consents_before as select count(*) as n from public.consents;
select ok((select count(*) from before_publish) > 0, 'there are onboarded members to keep');

set local app.env = 'production';
select private.publish_demo_privacy_v5() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v4', 'production gets nothing');
set local app.env = '';
select private.publish_demo_privacy_v5() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v4', 'nor does a database that does not say where it runs');

set local app.env = 'staging';
select private.publish_demo_privacy_v5() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v5', 'staging gets the fifth notice');

select is((select count(*)::int from before_publish as b join public.profile_private as p using (user_id)
    where p.onboarded_at is distinct from b.onboarded_at), 0, 'every onboarded member stays as they were');
select is((select count(*) from public.consents), (select n from consents_before), 'no consent is added');

create function pg_temp.body(p_version text) returns text
language sql stable as $$
  select d.body_md from public.legal_documents as d where d.kind = 'privacy_notice' and d.version = p_version
$$;
select is(
  replace(replace(replace(pg_temp.body('privacy@v5'),
    E'\nThe emergency screen lets you call emergency numbers (today 112, 140 and 125) and share your trip details with anyone you choose, through your phone. A passenger''s message names the driver; a driver''s message names the passengers. It also gives the start, pickup or drop-off place, the campus, the times and a short trip reference, and, when car details are on, the car and, if you may see it, its plate. CoUSJ does not receive what you send or whom you send it to, and does not monitor trips.\n',
    E''),
    E'second sign-in step; for each completed ride you took as a passenger, an estimate of the fuel, CO2 and money it saved; and a push address',
    E'second sign-in step; and a push address'),
    E'**Removed by an action:** your phone''s push address when you sign out or when the push service says it no longer works; a block when you unblock; the ban record described below when a ban is lifted.\n\nSavings estimates are kept; after 12 months, or when you delete your account, without your name.\n',
    E'**Removed by an action:** your phone''s push address when you sign out or when the push service says it no longer works; a block when you unblock; the ban record described below when a ban is lifted.\n'),
  pg_temp.body('privacy@v4'),
  'the emergency and savings lines are the only changes');
select ok(strpos(pg_temp.body('privacy@v5'), 'call emergency numbers (today 112, 140 and 125) and share your trip details') > 0
  and strpos(pg_temp.body('privacy@v5'), 'CoUSJ does not receive what you send or whom you send it to') > 0
  and strpos(pg_temp.body('privacy@v5'), E'for each completed ride you took as a passenger, an estimate of the fuel, CO2 and money it saved') > 0
  and strpos(pg_temp.body('privacy@v5'), E'Savings estimates are kept; after 12 months, or when you delete your account, without your name.') > 0
  and strpos(pg_temp.body('privacy@v5'), 'ratings or payments today') > 0, 'the emergency screen is described and ratings are not');

select private.publish_demo_privacy_v5() \g /dev/null
select is((select count(*)::int from public.legal_documents where kind = 'privacy_notice'), 5, 'a second run adds nothing');

-- A newer notice published by an admin is never overtaken.
delete from public.legal_documents where version = 'privacy@v5';
insert into public.legal_documents (kind, version, title, body_md, published_at)
values ('privacy_notice', 'privacy@v6', 'P', 'p', now() - interval '1 minute');
select private.publish_demo_privacy_v5() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v6', 'a later notice stays the current one');

delete from public.legal_documents;
select private.publish_demo_privacy_v5() \g /dev/null
select is(pg_temp.current_notice(), 'none', 'without the fourth notice there is no fifth one');

select ok(not has_function_privilege('authenticated', 'private.publish_demo_privacy_v5()', 'execute'),
  'no member can run it');

select * from finish();
rollback;
