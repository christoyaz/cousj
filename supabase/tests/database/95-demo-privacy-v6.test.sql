-- B43 (the student): privacy@v6 is privacy@v5 with the ratings sentences and nothing else.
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
select private.publish_demo_privacy_v5() \g /dev/null
update public.legal_documents set published_at = published_at - interval '1 hour';
-- Onboarded days ago, so that putting the old stamp back differs from stamping them again.
update public.profile_private set onboarded_at = onboarded_at - interval '3 days' where onboarded_at is not null;
create temporary table before_publish as
  select user_id, onboarded_at from public.profile_private where onboarded_at is not null;
create temporary table consents_before as select count(*) as n from public.consents;
select ok((select count(*) from before_publish) > 0, 'there are onboarded members to keep');

set local app.env = 'production';
select private.publish_demo_privacy_v6() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v5', 'production gets nothing');
set local app.env = '';
select private.publish_demo_privacy_v6() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v5', 'nor does a database that does not say where it runs');

set local app.env = 'staging';
select private.publish_demo_privacy_v6() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v6', 'staging gets the sixth notice');

select is((select count(*)::int from before_publish as b join public.profile_private as p using (user_id)
    where p.onboarded_at is distinct from b.onboarded_at), 0, 'every onboarded member stays as they were');
select is((select count(*) from public.consents), (select n from consents_before), 'no consent is added');

create function pg_temp.body(p_version text) returns text
language sql stable as $$
  select d.body_md from public.legal_documents as d where d.kind = 'privacy_notice' and d.version = p_version
$$;
select is(
  replace(replace(replace(replace(replace(replace(replace(replace(replace(pg_temp.body('privacy@v6'),
    E'To let members of the USJ community share car trips between their area and a USJ campus: to sign you in, show trips to people who search for them, handle requests and bookings, let a driver and a passenger talk, run the trip on the day, and deal with reports, blocks and disagreements. To let people who rode together rate each other. Counts (for example of trips and open reports) are used to run the service. We do not sell your data, send advertising, or use analytics or tracking tools.',
    E'To let members of the USJ community share car trips between their area and a USJ campus: to sign you in, show trips to people who search for them, handle requests and bookings, let a driver and a passenger talk, run the trip on the day, and deal with reports, blocks and disagreements. Counts (for example of trips and open reports) are used to run the service. We do not sell your data, send advertising, or use analytics or tracking tools.'),
    E'**Created while you use the app:** messages; in-app notifications; your "Verified" mark and its date; records of late cancellations, no-shows and late arrivals, and your answers to them; the start, end and arrival of a trip; records of who did what, including reads by staff; decisions by moderators about you; sign-in sessions; for moderators and administrators, the set-up of their second sign-in step; for each completed ride you took as a passenger, an estimate of the fuel, CO2 and money it saved; and a push address for your phone if you allow notifications. After a ride, you and the other person can each give 1 to 5 stars and a few positive labels, within 7 days.',
    E'**Created while you use the app:** messages; in-app notifications; your "Verified" mark and its date; records of late cancellations, no-shows and late arrivals, and your answers to them; the start, end and arrival of a trip; records of who did what, including reads by staff; decisions by moderators about you; sign-in sessions; for moderators and administrators, the set-up of their second sign-in step; for each completed ride you took as a passenger, an estimate of the fuel, CO2 and money it saved; and a push address for your phone if you allow notifications.'),
    E'**What we do not ask for:** a phone number, date of birth, national ID, licence or insurance papers, gender, health details, your contacts or your photos. The app has no profile photo, car details or payments today. Anything you type yourself, in a note, a message or a report, is stored as you wrote it, so do not put a phone number or private details there unless you mean to.',
    E'**What we do not ask for:** a phone number, date of birth, national ID, licence or insurance papers, gender, health details, your contacts or your photos. The app has no profile photo, car details, ratings or payments today. Anything you type yourself, in a note, a message or a report, is stored as you wrote it, so do not put a phone number or private details there unless you mean to.'),
    E'- A rating is counted only after both of you have rated; if only one does, it is never shown. You never see a single rating you received. The app does not show you the ratings you gave again; your data download lists them. Your own page shows how many ratings you have received and, from 3, your average and their labels; the average and labels change only when at least 3 more have come in. We tell you when both of you have rated a ride, so you can tell who rated you, but not what they gave. With so few, totals can sometimes still give it away, for example when an average of 5 shows that all three gave five. From 3 ratings, members who see you on a search result, a waiting request or your profile card see your average and how many ratings you have; the figure moves only in steps of at least 3 new ratings. Even if you have no ratings, the same members see your counts of late cancellations, no-shows and late arrivals over the last 12 months.\n- The driver can see which passenger was marked absent. A passenger can see a no-show recorded about their own seat, and a late arrival recorded for the trip.',
    E'- The driver can see which passenger was marked absent. A passenger can see a no-show recorded about their own seat, and a late arrival recorded for the trip.'),
    E'**Moderators and administrators** can open member pages (name, faculty, account status, dates such as your last sign-in, your confirmations, reports about you and reports you sent, past decisions and their reasons, counts of no-shows, late cancellations and late arrivals, how many bookings your blocks cancelled, and staff roles; your average rating from 3 ratings, how many you received and their labels), reports, with what the reporter wrote and a copy of what was attached when the report was sent (the reported person''s name and faculty, a note they sent with a ride request, the messages if the reporter included them, and then also the trip''s direction, time, status and note), and disagreements about marks. If a report has a conversation attached (the reporter included it, or reported a message in it), a moderator or administrator handling it can also open that conversation itself, up to its newest 500 messages and including later ones. They must give a reason and it is recorded. They can remove a message: you no longer see it, but its text is kept for staff. The e-mail address is shown to administrators only. Moderators see who sent a report. Moderators and administrators can also see which members searched unusually often on a day: their name and the number of searches, never where they searched. Administrators can also read the record of who did what, with the reasons given. Moderators and administrators need a second sign-in step (a code from an authenticator app) for this staff access. We record each time staff open a member page, search for members, open the daily list of members who searched unusually often, open a report or a disagreement, or read the record of who did what. We do not record when they look at the lists of reports and disagreements, which show names. Their screens do not show your position or your points.',
    E'**Moderators and administrators** can open member pages (name, faculty, account status, dates such as your last sign-in, your confirmations, reports about you and reports you sent, past decisions and their reasons, counts of no-shows, late cancellations and late arrivals, how many bookings your blocks cancelled, and staff roles), reports, with what the reporter wrote and a copy of what was attached when the report was sent (the reported person''s name and faculty, a note they sent with a ride request, the messages if the reporter included them, and then also the trip''s direction, time, status and note), and disagreements about marks. If a report has a conversation attached (the reporter included it, or reported a message in it), a moderator or administrator handling it can also open that conversation itself, up to its newest 500 messages and including later ones. They must give a reason and it is recorded. They can remove a message: you no longer see it, but its text is kept for staff. The e-mail address is shown to administrators only. Moderators see who sent a report. Moderators and administrators can also see which members searched unusually often on a day: their name and the number of searches, never where they searched. Administrators can also read the record of who did what, with the reasons given. Moderators and administrators need a second sign-in step (a code from an authenticator app) for this staff access. We record each time staff open a member page, search for members, open the daily list of members who searched unusually often, open a report or a disagreement, or read the record of who did what. We do not record when they look at the lists of reports and disagreements, which show names. Their screens do not show your position or your points.'),
    E'- 12 months after a ride, a rating no longer says which ride it was or who gave it; the stars and labels stay with the person rated (longer while a report or disagreement about the trip is still stored).\n\n**Removed by an action:** your phone''s push address when you sign out or when the push service says it no longer works; a block when you unblock; the ban record described below when a ban is lifted.',
    E'**Removed by an action:** your phone''s push address when you sign out or when the push service says it no longer works; a block when you unblock; the ban record described below when a ban is lifted.'),
    E'**Kept for now with no automatic deletion** (unless you delete your account, see below): your account and profile, what remains of trips, accepted requests and bookings after the periods above, pickup codes, repeating trips and weekly seats that are still running, your confirmations of age and licence, consent records, ratings (including one never shown because the other person did not rate), and a data download request that never finished (until you ask for another).',
    E'**Kept for now with no automatic deletion** (unless you delete your account, see below): your account and profile, what remains of trips, accepted requests and bookings after the periods above, pickup codes, repeating trips and weekly seats that are still running, your confirmations of age and licence, consent records, and a data download request that never finished (until you ask for another).'),
    E'- **download your data**, once a day. The file is available for 24 hours. It includes both sides of your conversations, without the other person''s name. It includes the ratings you gave, until your name is taken off them 12 months after the ride, the number of ratings you have received and, from 3, the same average as your own page; not their labels or who rated you. It does not include: your student, teacher or staff status; your directory identifiers; push addresses; pickup codes; what a moderator wrote about a decision (the kind of reason and any message to you are included); the names of other members, including those you blocked; the text of reports you sent; conversations more than 30 days after the trip; or notifications older than 90 days; reports made about you; what the other person wrote in a disagreement or when cancelling; messages a moderator removed; or saved route calculations, even though we still store them. It lists when a moderator or administrator opened your member page, found you in a search, opened a daily list of unusual searches that included you, or opened a disagreement you are part of or a report you filed: the time, their role and any reason, not their name. It does not list reads of reports made about you, or reads of the record of who did what. Trips, bookings and requests from which your name was removed after 12 months are no longer listed as yours in the file.',
    E'- **download your data**, once a day. The file is available for 24 hours. It includes both sides of your conversations, without the other person''s name. It does not include: your student, teacher or staff status; your directory identifiers; push addresses; pickup codes; what a moderator wrote about a decision (the kind of reason and any message to you are included); the names of other members, including those you blocked; the text of reports you sent; conversations more than 30 days after the trip; or notifications older than 90 days; reports made about you; what the other person wrote in a disagreement or when cancelling; messages a moderator removed; or saved route calculations, even though we still store them. It lists when a moderator or administrator opened your member page, found you in a search, opened a daily list of unusual searches that included you, or opened a disagreement you are part of or a report you filed: the time, their role and any reason, not their name. It does not list reads of reports made about you, or reads of the record of who did what. Trips, bookings and requests from which your name was removed after 12 months are no longer listed as yours in the file.'),
    E'**What is deleted, and what stays.** Deleted: your account and sign-in, your profile (name, faculty, home campus), your saved home point (it goes the moment you ask, not at the end), your blocks, push addresses, notifications, the messages you sent (a copy attached to a report stays with the report), your records of cancellations, no-shows and late arrivals, and the sign-in service''s own log entries about you. The exact points of your own trips and of your ride requests are removed. What stays: finished trips and bookings, without your name (until the 12 months above); reports and disagreements involving you, which stay for staff without your name on the record (a copy of what was filed, with names as filed, stays inside a report until it is deleted, 12 months after it is closed); moderators'' decisions; your consent records, without your name, marked withdrawn, for 12 months as proof; ratings you gave or received, without your name; and records of who did what, which hold only a number that points to nobody. If a report about you is still open, a suspension is still running or you are banned, we keep a one-way code, with no name and no e-mail, so a new account cannot start while it stands. The code is removed within an hour after that. No e-mail is sent. Copies in backups are replaced as said above.',
    E'**What is deleted, and what stays.** Deleted: your account and sign-in, your profile (name, faculty, home campus), your saved home point (it goes the moment you ask, not at the end), your blocks, push addresses, notifications, the messages you sent (a copy attached to a report stays with the report), your records of cancellations, no-shows and late arrivals, and the sign-in service''s own log entries about you. The exact points of your own trips and of your ride requests are removed. What stays: finished trips and bookings, without your name (until the 12 months above); reports and disagreements involving you, which stay for staff without your name on the record (a copy of what was filed, with names as filed, stays inside a report until it is deleted, 12 months after it is closed); moderators'' decisions; your consent records, without your name, marked withdrawn, for 12 months as proof; and records of who did what, which hold only a number that points to nobody. If a report about you is still open, a suspension is still running or you are banned, we keep a one-way code, with no name and no e-mail, so a new account cannot start while it stands. The code is removed within an hour after that. No e-mail is sent. Copies in backups are replaced as said above.'),
  pg_temp.body('privacy@v5'),
  'the ratings sentences are the only change');
select ok(strpos(pg_temp.body('privacy@v6'), E'To let people who rode together rate each other.') > 0
  and strpos(pg_temp.body('privacy@v6'), E'After a ride, you and the other person can each give 1 to 5 stars and a few positive labels, within 7 days.') > 0
  and strpos(pg_temp.body('privacy@v6'), E'The app has no profile photo, car details or payments today.') > 0
  and strpos(pg_temp.body('privacy@v6'), E'- A rating is counted only after both of you have rated;') > 0
  and strpos(pg_temp.body('privacy@v6'), E'if only one does, it is never shown.') > 0
  and strpos(pg_temp.body('privacy@v6'), E'You never see a single rating you received.') > 0
  and strpos(pg_temp.body('privacy@v6'), E'The app does not show you the ratings you gave again;') > 0
  and strpos(pg_temp.body('privacy@v6'), E'your data download lists them.') > 0
  and strpos(pg_temp.body('privacy@v6'), E'Your own page shows how many ratings you have received and, from 3, your average and their labels;') > 0
  and strpos(pg_temp.body('privacy@v6'), E'the average and labels change only when at least 3 more have come in.') > 0
  and strpos(pg_temp.body('privacy@v6'), E'We tell you when both of you have rated a ride, so you can tell who rated you, but not what they gave.') > 0
  and strpos(pg_temp.body('privacy@v6'), E'With so few, totals can sometimes still give it away, for example when an average of 5 shows that all three gave five.') > 0
  and strpos(pg_temp.body('privacy@v6'), E'From 3 ratings, members who see you on a search result, a waiting request or your profile card see your average and how many ratings you have;') > 0
  and strpos(pg_temp.body('privacy@v6'), E'the figure moves only in steps of at least 3 new ratings.') > 0
  and strpos(pg_temp.body('privacy@v6'), E'Even if you have no ratings, the same members see your counts of late cancellations, no-shows and late arrivals over the last 12 months.') > 0
  and strpos(pg_temp.body('privacy@v6'), E'**Moderators and administrators** can open member pages (name, faculty, account status, dates such as your last sign-in, your confirmations, reports about you and reports you sent, past decisions and their reasons, counts of no-shows, late cancellations and late arrivals, how many bookings your blocks cancelled, and staff roles;') > 0
  and strpos(pg_temp.body('privacy@v6'), E'your average rating from 3 ratings, how many you received and their labels), reports, with what the reporter wrote and a copy of what was attached when the report was sent (the reported person''s name and faculty, a note they sent with a ride request, the messages if the reporter included them, and then also the trip''s direction, time, status and note), and disagreements about marks.') > 0
  and strpos(pg_temp.body('privacy@v6'), E'- 12 months after a ride, a rating no longer says which ride it was or who gave it;') > 0
  and strpos(pg_temp.body('privacy@v6'), E'the stars and labels stay with the person rated (longer while a report or disagreement about the trip is still stored).') > 0
  and strpos(pg_temp.body('privacy@v6'), E'**Kept for now with no automatic deletion** (unless you delete your account, see below): your account and profile, what remains of trips, accepted requests and bookings after the periods above, pickup codes, repeating trips and weekly seats that are still running, your confirmations of age and licence, consent records, ratings (including one never shown because the other person did not rate), and a data download request that never finished (until you ask for another).') > 0
  and strpos(pg_temp.body('privacy@v6'), E'It includes the ratings you gave, until your name is taken off them 12 months after the ride, the number of ratings you have received and, from 3, the same average as your own page;') > 0
  and strpos(pg_temp.body('privacy@v6'), E'not their labels or who rated you.') > 0
  and strpos(pg_temp.body('privacy@v6'), E'ratings you gave or received, without your name;') > 0
  and strpos(pg_temp.body('privacy@v6'), 'add up to three cars') = 0, 'every ratings sentence is there and cars are not');

select private.publish_demo_privacy_v6() \g /dev/null
select is((select count(*)::int from public.legal_documents where kind = 'privacy_notice'), 6, 'a second run adds nothing');

-- A newer notice published by an admin is never overtaken.
delete from public.legal_documents where version = 'privacy@v6';
insert into public.legal_documents (kind, version, title, body_md, published_at)
values ('privacy_notice', 'privacy@v7', 'P', 'p', now() - interval '1 minute');
select private.publish_demo_privacy_v6() \g /dev/null
select is(pg_temp.current_notice(), 'privacy@v7', 'a later notice stays the current one');

delete from public.legal_documents;
select private.publish_demo_privacy_v6() \g /dev/null
select is(pg_temp.current_notice(), 'none', 'without the fifth notice there is no sixth one');

select ok(not has_function_privilege('authenticated', 'private.publish_demo_privacy_v6()', 'execute'),
  'no member can run it');

select * from finish();
rollback;
