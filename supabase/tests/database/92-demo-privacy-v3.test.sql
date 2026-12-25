-- B43 (the student, Thu 24 Dec 2026): privacy@v3 is privacy@v2 with the deletion lines, the faculty line, three removal
-- periods, the kept list, the backup line and the download line changed and nothing else. Staging and local only. Everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(14);
set local search_path = "$user", public, extensions;

delete from public.legal_documents;

create function pg_temp.current_notice() returns text
language sql stable as $$ select coalesce(private.legal_version('privacy_notice'), 'none') $$;

set local app.env = 'staging';
select private.publish_demo_legal_texts() \g /dev/null
-- One transaction has one now(): the earlier texts are put back in time, as on a host that has had them a while.
update public.legal_documents set published_at = published_at - interval '2 hours';
select private.publish_demo_privacy_v2() \g /dev/null
update public.legal_documents set published_at = published_at - interval '1 hour' where version = 'privacy@v2';
-- Onboarded days ago, so that putting the old stamp back differs from stamping them again.
update public.profile_private set onboarded_at = onboarded_at - interval '3 days' where onboarded_at is not null;
create temporary table before_publish as
  select user_id, onboarded_at from public.profile_private where onboarded_at is not null;
create temporary table consents_before as select count(*) as n from public.consents;
select ok((select count(*) from before_publish) > 0, 'there are onboarded members to keep');

set local app.env = 'production';
select private.publish_demo_privacy_v3() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v2', 'production gets nothing');
set local app.env = '';
select private.publish_demo_privacy_v3() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v2', 'nor does a database that does not say where it runs');

set local app.env = 'staging';
select private.publish_demo_privacy_v3() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v3', 'staging gets the third notice');

select is((select count(*)::int from before_publish as b join public.profile_private as p using (user_id)
    where p.onboarded_at is distinct from b.onboarded_at), 0, 'every onboarded member stays as they were');
select is((select count(*) from public.consents), (select n from consents_before), 'no consent is added');

create function pg_temp.body(p_version text) returns text
language sql stable as $$
  select d.body_md from public.legal_documents as d where d.kind = 'privacy_notice' and d.version = p_version
$$;
select is(
  replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(pg_temp.body('privacy@v3'),
      'which hold only a number that points to nobody', 'which hold only that number'),
    E'**What happens at once.** You are signed out on every phone, and nothing new can be started from the account. Trips you offer that have not started are cancelled and the passengers are told, with no fee and no mark. Seats you booked that have not started are cancelled. Your ride requests, pins and weekly trips end. A trip you are on right now keeps going until it ends; if you drive it, you can finish it.\n\n**When it is done.** Your account is deleted within 10 days of your request, and never before the seventh day. The app shows the date. Three things can make it later than the tenth day, only until they end: a trip in progress, a seat of yours that is under a disagreement staff have not decided, and a late arrival or no-show that you or the other person can still contest.\n\n**What is deleted, and what stays.** Deleted: your account and sign-in, your profile (name, faculty, home campus), your saved home point (it goes the moment you ask, not at the end), your blocks, push addresses, notifications, the messages you sent (a copy attached to a report stays with the report), your records of cancellations, no-shows and late arrivals, and the sign-in service''s own log entries about you. The exact points of your own trips and of your ride requests are removed. What stays: finished trips and bookings, without your name (until the 12 months above); reports and disagreements involving you, which stay for staff without your name on the record (a copy of what was filed, with names as filed, stays inside a report until it is deleted, 12 months after it is closed); moderators'' decisions; your consent records, without your name, marked withdrawn, for 12 months as proof; and records of who did what, which hold only that number. If a report about you is still open, a suspension is still running or you are banned, we keep a one-way code, with no name and no e-mail, so a new account cannot start while it stands. The code is removed within an hour after that. No e-mail is sent. Copies in backups are replaced as said above.', E'When account deletion is added, it will be completed within 10 days of your request. If on the tenth day your account is still suspended, or a report about you is still open, the account is deleted all the same, and we keep a one-way code of it (no name and no e-mail address) so that you cannot come back as a new account before the matter is over: until the suspension ends, or until the report is closed and, if it leads to a suspension or a ban, for as long as that stands. The code is removed within an hour after that.'),
    E'**Delete your account** in Profile, Privacy centre, "Delete my account". You may be asked to sign in again to confirm. It cannot be undone.', E'**Deleting your account is not possible in the app yet**, even though the menu shows the option. To ask for deletion, write to the contact above.'),
    E'**Kept for now with no automatic deletion** (unless you delete your account, see below):', '**Kept for now with no automatic deletion:**'),
    'You can change your faculty in your profile.', 'You can change or remove your faculty in your profile.'),
    E'- a closed report, with the copies attached to it: 12 months after it was closed, or later while a disagreement about the trip is open or the conversation is held;\n- a moderator''s decision: 12 months after it ended, or later while a reopened report names it (a warning: after it was given; a ban: only after it was lifted);\n- consent records of a deleted account: 12 months after the deletion;\n', ''),
    'route calculations (which hold the exact points used), consent records', E'route calculations (which hold the exact points used), reports and the copies of messages, notes and trip details attached to them, moderators'' decisions, consent records'),
    '(data download files are left out)', '(which can include a data download file)'),
    ' Moderators and administrators can also see which members searched unusually often on a day: their name and the number of searches, never where they searched.', ''),
    'open the daily list of members who searched unusually often, ', ''),
  replace(pg_temp.body('privacy@v2'), 'the reason a moderator recorded for a decision',
    'what a moderator wrote about a decision (the kind of reason and any message to you are included)'),
  'the approved changes are the only ones');
select ok(strpos(pg_temp.body('privacy@v3'), 'A trip you are on right now keeps going until it ends; if you drive it, you can finish it.') > 0
  and strpos(pg_temp.body('privacy@v3'), 'You may be asked to sign in again to confirm.') > 0
  and strpos(pg_temp.body('privacy@v3'), 'If a report about you is still open, a suspension is still running or you are banned, we keep a one-way code, with no name and no e-mail, so a new account cannot start while it stands.') > 0
  and strpos(pg_temp.body('privacy@v3'), 'your consent records, without your name, marked withdrawn, for 12 months as proof') > 0
  and strpos(pg_temp.body('privacy@v3'), 'change or remove') = 0
  and strpos(pg_temp.body('privacy@v3'), 'not possible in the app yet') = 0, 'the approved sentences are there');

select ok(strpos(pg_temp.body('privacy@v3'), E'- a closed report, with the copies attached to it: 12 months after it was closed, or later while a disagreement about the trip is open or the conversation is held;\n- a moderator''s decision: 12 months after it ended, or later while a reopened report names it (a warning: after it was given; a ban: only after it was lifted);\n- consent records of a deleted account: 12 months after the deletion;\n') > 0
  and strpos(pg_temp.body('privacy@v3'), 'moderators'' decisions, consent records') = 0
  and strpos(pg_temp.body('privacy@v3'), '(data download files are left out)') > 0
  and strpos(pg_temp.body('privacy@v3'), 'which hold only a number that points to nobody') > 0
  and strpos(pg_temp.body('privacy@v3'), 'what a moderator wrote about a decision (the kind of reason and any message to you are included)') > 0
  and strpos(pg_temp.body('privacy@v3'), 'Moderators see who sent a report. Moderators and administrators can also see which members searched unusually often on a day: their name and the number of searches, never where they searched.') > 0
  and strpos(pg_temp.body('privacy@v3'), 'search for members, open the daily list of members who searched unusually often, open a report') > 0, 'the later wordings are there');

select private.publish_demo_privacy_v3() \g /dev/null
select is((select count(*)::int from public.legal_documents where kind = 'privacy_notice'), 3, 'a second run adds nothing');

-- A third version that is there already, under an earlier second one, is left alone and stops no deploy.
update public.legal_documents set published_at = now() - interval '2 days' where version = 'privacy@v3';
select lives_ok('select private.publish_demo_privacy_v3()', 'an existing third version is left as it is');

-- A newer notice published by an admin is never overtaken.
delete from public.legal_documents where version = 'privacy@v3';
insert into public.legal_documents (kind, version, title, body_md, published_at)
values ('privacy_notice', 'privacy@v4', 'P', 'p', now() - interval '1 minute');
select private.publish_demo_privacy_v3() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v4', 'a later notice stays the current one');

delete from public.legal_documents;
select private.publish_demo_privacy_v3() \g /dev/null
select is(pg_temp.current_notice(), 'none', 'without the second notice there is no third one');

select ok(not has_function_privilege('authenticated', 'private.publish_demo_privacy_v3()', 'execute'),
  'no member can run it');

select * from finish();
rollback;
