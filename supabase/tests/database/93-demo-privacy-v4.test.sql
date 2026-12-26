-- B43 (the student, Sat 26 Dec 2026, "publish the corrections first"): privacy@v4 is privacy@v3 with what is removed
-- automatically, the kept list, the download line and the deletion confirmation corrected, and nothing else. Staging
-- and local only. Everything rolls back.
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
update public.legal_documents set published_at = published_at - interval '2 hours';
select private.publish_demo_privacy_v2() \g /dev/null
update public.legal_documents set published_at = published_at - interval '1 hour' where version = 'privacy@v2';
update public.legal_documents set published_at = published_at - interval '1 hour';
select private.publish_demo_privacy_v3() \g /dev/null
update public.legal_documents set published_at = published_at - interval '1 hour' where version = 'privacy@v3';
-- Onboarded days ago, so that putting the old stamp back differs from stamping them again.
update public.profile_private set onboarded_at = onboarded_at - interval '3 days' where onboarded_at is not null;
create temporary table before_publish as
  select user_id, onboarded_at from public.profile_private where onboarded_at is not null;
create temporary table consents_before as select count(*) as n from public.consents;
select ok((select count(*) from before_publish) > 0, 'there are onboarded members to keep');

set local app.env = 'production';
select private.publish_demo_privacy_v4() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v3', 'production gets nothing');
set local app.env = '';
select private.publish_demo_privacy_v4() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v3', 'nor does a database that does not say where it runs');

set local app.env = 'staging';
select private.publish_demo_privacy_v4() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v4', 'staging gets the fourth notice');

select is((select count(*)::int from before_publish as b join public.profile_private as p using (user_id)
    where p.onboarded_at is distinct from b.onboarded_at), 0, 'every onboarded member stays as they were');
select is((select count(*) from public.consents), (select n from consents_before), 'no consent is added');

create function pg_temp.body(p_version text) returns text
language sql stable as $$
  select d.body_md from public.legal_documents as d where d.kind = 'privacy_notice' and d.version = p_version
$$;
select is(
  replace(replace(replace(replace(replace(pg_temp.body('privacy@v4'),
    E'Be aware that some data is **not yet removed automatically**.',
    E'Be aware that most data is **not yet removed automatically**.'),
    E'- 12 months after a trip has ended (every night): the names behind the driver and passengers are taken off the trip, its bookings and its requests, and its stops and change history are deleted. Place names, notes and typed cancellation reasons stay on these records without a name. The names, stops and change history stay longer while a report or disagreement about the trip is still stored (see their periods in this list), or while a seat or request on it is unfinished; the exact points still go after 30 days. Other records that name you (see below) are not changed.\n- 30 days after a trip has ended: the exact points of the trip, its stops and its requests, and its route (place names, distances and notes stay);\n- 30 days after a trip has ended: the start and end of live sharing and the arrival records, unless a report or disagreement about the trip is still open;\n- seat requests that were declined, withdrawn, expired or cancelled: after 30 days (a trip still to come, or one cancelled for safety, can keep them longer);\n- a ride request you posted: 7 days after the time you asked for;\n- a repeating trip: 30 days after it ends; a weekly seat: its pickup point 30 days and the seat 12 months after it ends, or sooner when the repeating trip itself is removed (a safety cancellation can keep them longer);\n- notifications: after 90 days; the record that one was sent: after 7 days; a phone''s push address not used for 90 days;\n- records of cancellations, no-shows and late arrivals, and closed contests with their notes: after 12 months, unless a report or contest about the trip is open;\n- activity records (who did what, including reads by staff): after 12 months;\n- the sign-in service''s own log entries: after 30 days;\n- the record of a data download that failed: after 30 days;\n- route calculations made for one request: at the first nightly removal after 24 hours; saved routes not used for 30 days (routes between common places and campuses are kept).',
    E'- 12 months after a trip has ended (every night): the names behind the driver and passengers are taken off the trip, its bookings and its requests, and its stops and change history are deleted. Some points stay on these records without a name: the driver''s own start or end point and its name, the route, the points asked for in requests, and notes. A trip is left as it is while it has, or had, a report or a disagreement, or while a seat or request on it is unfinished. Other records that name you (see below) are not changed.'),
    E'**Kept for now with no automatic deletion** (unless you delete your account, see below): your account and profile, what remains of trips, accepted requests and bookings after the periods above, pickup codes, repeating trips and weekly seats that are still running, your confirmations of age and licence, consent records, and a data download request that never finished (until you ask for another).',
    E'**Kept for now with no automatic deletion** (unless you delete your account, see below): your account and profile, what remains of trips, routes, points, requests and bookings after the 12 months above, pickup codes, notifications, records of cancellations, no-shows and late arrivals, trip start and arrival records, contests and their notes, repeating trips, ride requests you posted, the start and end of live sharing (never positions), your confirmations of age and licence, records of notifications sent, route calculations (which hold the exact points used), consent records, activity records, and records of download requests that failed.'),
    E'- **download your data**, once a day. The file is available for 24 hours. It includes both sides of your conversations, without the other person''s name. It does not include: your student, teacher or staff status; your directory identifiers; push addresses; pickup codes; what a moderator wrote about a decision (the kind of reason and any message to you are included); the names of other members, including those you blocked; the text of reports you sent; conversations more than 30 days after the trip; or notifications older than 90 days; reports made about you; what the other person wrote in a disagreement or when cancelling; messages a moderator removed; or saved route calculations, even though we still store them. It lists when a moderator or administrator opened your member page, found you in a search, opened a daily list of unusual searches that included you, or opened a disagreement you are part of or a report you filed: the time, their role and any reason, not their name. It does not list reads of reports made about you, or reads of the record of who did what. Trips, bookings and requests from which your name was removed after 12 months are no longer listed as yours in the file.',
    E'- **download your data**, once a day. The file is available for 24 hours. It includes both sides of your conversations, without the other person''s name. It does not include: your student, teacher or staff status; your directory identifiers; push addresses; pickup codes; what a moderator wrote about a decision (the kind of reason and any message to you are included); the names of other members, including those you blocked; the text of reports you sent; conversations more than 30 days after the trip; or notifications older than 90 days; reports made about you; what the other person wrote in a disagreement or when cancelling; messages a moderator removed; or saved route calculations, even though we still store them. It lists when a moderator or administrator opened your member page, found you in a search, or opened a disagreement you are part of or a report you filed: the time, their role and any reason, not their name. It does not list reads of reports made about you, or reads of the record of who did what. Trips, bookings and requests from which your name was removed after 12 months are no longer listed as yours in the file.'),
    E'**Delete your account** in Profile, Privacy centre, "Delete my account". You type your USJ e-mail address to confirm, and you may be asked to sign in again. It cannot be undone.',
    E'**Delete your account** in Profile, Privacy centre, "Delete my account". You may be asked to sign in again to confirm. It cannot be undone.'),
  pg_temp.body('privacy@v3'),
  'the corrections are the only changes');
select ok(strpos(pg_temp.body('privacy@v4'), '- activity records (who did what, including reads by staff): after 12 months;') > 0
  and strpos(pg_temp.body('privacy@v4'), 'your confirmations of age and licence, consent records, and a data download request that never finished') > 0
  and strpos(pg_temp.body('privacy@v4'), 'You type your USJ e-mail address to confirm') > 0
  and strpos(pg_temp.body('privacy@v4'), 'Be aware that some data is **not yet removed automatically**.') > 0
  and strpos(pg_temp.body('privacy@v4'), 'activity records, and records of download requests') = 0
  and strpos(pg_temp.body('privacy@v4'), 'the route, the points asked for in requests') = 0, 'the corrected lines are there');

select private.publish_demo_privacy_v4() \g /dev/null
select is((select count(*)::int from public.legal_documents where kind = 'privacy_notice'), 4, 'a second run adds nothing');

-- A newer notice published by an admin is never overtaken.
delete from public.legal_documents where version = 'privacy@v4';
insert into public.legal_documents (kind, version, title, body_md, published_at)
values ('privacy_notice', 'privacy@v5', 'P', 'p', now() - interval '1 minute');
select private.publish_demo_privacy_v4() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v5', 'a later notice stays the current one');

delete from public.legal_documents;
select private.publish_demo_privacy_v4() \g /dev/null
select is(pg_temp.current_notice(), 'none', 'without the third notice there is no fourth one');

select ok(not has_function_privilege('authenticated', 'private.publish_demo_privacy_v4()', 'execute'),
  'no member can run it');

select * from finish();
rollback;
