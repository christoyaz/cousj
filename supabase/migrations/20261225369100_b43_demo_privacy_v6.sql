-- B43: the demo's privacy notice, version 6: privacy@v6 with the approved sentences for ratings, car details, saved rides, the offline trip card, notification choices and the traffic link. Published only when those extras go on
-- (the student). Staging and local only, as the earlier ones.
create function private.publish_demo_privacy_v6() returns void
language plpgsql set search_path = ''
as $fn$
declare
  v_env constant text := lower(btrim(coalesce(pg_catalog.current_setting('app.env', true), '')));
  v_reason constant text := 'The student approved these sentences of the privacy notice for the demo, 28 Dec 2026.';
  v_onboarded uuid[];
  v_stamps timestamptz[];
begin
  -- Only where privacy@v5 is the current notice and no privacy@v6 is there: a text published by an admin is never
  -- overtaken, and never stops a deploy as a duplicate.
  if v_env not in ('staging', 'local') or private.legal_version('privacy_notice') is distinct from 'privacy@v5'
     or exists (select 1 from public.legal_documents as l where l.kind = 'privacy_notice' and l.version = 'privacy@v6')
  then
    return;
  end if;
  -- A publish sends every member back through first run. The notice says it does not ask again when a new version is
  -- published, so those who had finished it are put back as they were; their consent records keep privacy@v5.
  -- No one finishes first run between this reading and the publish. The publish's own lock first, then the table, so an
  -- admin's publish cannot deadlock it; exclusive, so no row lock is held under it (reads go on).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('legal_publish', 0));
  lock table public.profile_private in exclusive mode;
  select array_agg(pp.user_id), array_agg(pp.onboarded_at) into v_onboarded, v_stamps
  from public.profile_private as pp where pp.onboarded_at is not null;
  perform private.publish_legal_document(null, 'privacy_notice', 'privacy@v6', 'Privacy notice', $legal$CoUSJ is a carpool app for the USJ community. It is a student competition project. This text is a draft: USJ has not approved it, a lawyer has not reviewed it, and it does not claim that the app complies with any law.

This version is for the competition. It is meant to hold invented data only, with test accounts. It must not be used with real USJ accounts or real personal details. The notice describes what the app does today, so that it can be read before any real use.

## Who is responsible

- Controller (who decides how your data is used): CoUSJ student project (competition version)
- Contact for questions and requests about your data: privacy@demo.usj.test
- During the competition, the app and its server are run by the student who builds them.

## Why we use your data

To let members of the USJ community share car trips between their area and a USJ campus: to sign you in, show trips to people who search for them, handle requests and bookings, let a driver and a passenger talk, run the trip on the day, and deal with reports, blocks and disagreements. To let people who rode together rate each other. To help passengers recognise the car. Counts (for example of trips and open reports) are used to run the service. We do not sell your data, send advertising, or use analytics or tracking tools.

We rely on your agreement. The app records it with the date and the version of the text you accepted.

## What we collect

**From your USJ account, when you first sign in:** your name, your USJ e-mail address, the identifiers of your account in USJ's directory, whether you are a student, teacher or staff member (taken from the account or the e-mail domain, and kept for overall totals), and the other account details the sign-in sends with them. We do not receive your password. If your name changes at USJ, the app does not update it by itself: write to the contact above.

**Required to use the app:**

- your confirmation that you are 18 or older, and your acceptance of the charter and of this notice;
- your faculty and your home campus, which the app asks for after the first screen;
- the trips you offer or ask for: campus, direction, date and time, seats, the points you choose, their names, the route, and any note you write;
- your requests, invitations, bookings and weekly repeating trips.

**Required only if you offer rides:** your statement that you hold a valid driving licence and insurance (no document or number is asked for, and we do not check it), and your agreement to share your live position while you drive.

**Optional:** location for placing a point, and phone notifications; your choices of which phone notifications to get (requests, trip changes, reminders, messages, saved rides), kept until your account is deleted. Notices still appear in the app, and safety and account notices are always sent. You can save up to five rides to be told about new trips: the campus, direction, your exact point and its name, the days and the time window. We also keep when you saved it and when we last told you about a match. You can also write messages, send reports and block other members. If you skip an optional item, you can still use the app.

If you offer rides you can add up to three cars: the model or type, year, colour and plate.

**Created while you use the app:** messages; in-app notifications; your "Verified" mark and its date; records of late cancellations, no-shows and late arrivals, and your answers to them; the start, end and arrival of a trip; records of who did what, including reads by staff; decisions by moderators about you; sign-in sessions; for moderators and administrators, the set-up of their second sign-in step; for each completed ride you took as a passenger, an estimate of the fuel, CO2 and money it saved; and a push address for your phone if you allow notifications. After a ride, you and the other person can each give 1 to 5 stars and a few positive labels, within 7 days.

**What we do not ask for:** a phone number, date of birth, national ID, licence or insurance papers, gender, health details, your contacts or your photos. The app has no profile photo or payments today. Car details are optional. Anything you type yourself, in a note, a message or a report, is stored as you wrote it, so do not put a phone number or private details there unless you mean to.

## Your location

**Placing a point.** If you tap "Use my location", the app uses your position to move the pin near you. While you move the pin, the point under it is sent to our server to check it and work out the drive; that check is not saved. When the app works out the route for a trip you are about to offer, that point is saved with the calculation, even if you do not publish the trip. The point you use in a trip or a request is saved with it. If you have already allowed location, the home map can also show your own position on your phone.

If you save a home point, only you see it; it fills in your pickup or start, and we keep it until you remove it or ask to delete your account. A point you use on a trip or request is seen by others, like any point.

**Live position, for drivers.** To offer rides you must agree to share your position while you drive a trip you started. Only the passengers with a seat on that trip can see it on their map. Your position is not sent to passengers until you have moved about 250 metres away from where sharing began; after that it is sent, even if you come back near that place. It is passed on live and never stored. While you share, your phone also sends your position to our server about once a minute, or sooner after 500 metres, to work out arrival times. This happens near where you started too. The server does not store that position. The estimated times to each stop and to the campus are sent to the passengers with a seat, also while your position is still held back from them. The times are not stored. Sharing ends when the trip reaches its end, or at the latest 30 minutes after the latest arrival time you gave (or, for a trip from campus, the planned arrival time). Each sharing session lasts at most 2 hours. There is no stop button during a trip. On Android it continues while the app is in the background, with a notification on your phone; on iPhone it is meant to work only while the app is open on screen. Closing the app stops it.

**Arrival.** While you share, your phone works out by itself when you reach the campus. It sends the fact that you arrived, with a rough distance from the campus (for example 'within 150 metres'), how accurate the reading was, how long you had been there, and whether the position looked simulated or jumped in an impossible way. It does not send the position itself. Moderators can see these rough measures if the arrival is contested.

**Passengers** do not share their live position.

## Who sees your data

**Other signed-in members**

- Someone searching for a trip like yours can see your full name, your "Verified" mark, the campus, direction and time, free seats, your note, your own start or end point **exactly**, your route, and the days of the week if the trip repeats. Other people's stops are shown to them only as approximate areas, and the route is not drawn through those areas. Choose a nearby corner or landmark, not your front door.
- A driver you ask for a seat sees your name, your note and the **exact** point you chose.
- A driver looking for passengers along their route sees your name, your note, the time you need and an **approximate area** of your pickup, not the exact point.
- Once a seat is accepted, the driver and the passengers of that trip see each other's full names and the stops at their exact points.
- Your faculty shows only on your profile card. It can be opened by people you share or have shared a ride with (for a cancelled seat, up to 24 hours after the cancellation), by someone you have asked for a seat or invited (or who has asked or invited you) while that request is waiting, and by someone you have a conversation with that is still visible. Your home campus, e-mail address and student, teacher or staff status are not shown to other members.
- A conversation is between two people: the driver and the passenger.
- A rating is counted only after both of you have rated; if only one does, it is never shown. You never see a single rating you received. The app does not show you the ratings you gave again; your data download lists them. Your own page shows how many ratings you have received and, from 3, your average and their labels; the average and labels change only when at least 3 more have come in. We tell you when both of you have rated a ride, so you can tell who rated you, but not what they gave. With so few, totals can sometimes still give it away, for example when an average of 5 shows that all three gave five. From 3 ratings, members who see you on a search result, a waiting request or your profile card see your average and how many ratings you have; the figure moves only in steps of at least 3 new ratings. Even if you have no ratings, the same members see your counts of late cancellations, no-shows and late arrivals over the last 12 months.
- The make, model and colour of the car of a trip are shown to people linked to that trip (including a waiting request, and for 24 hours after a cancelled seat). The full plate is shown only to passengers with a seat, until one hour after arrival. People you share or have shared a ride with (for a cancelled seat, up to 24 hours after the cancellation), or have a waiting request or a visible conversation with, can also read the make, model, year and colour of your cars, never the plate. If you use Share trip details, the message includes the car, and the plate if you may see it. We use the fuel figure of the car of the trip, and of a passenger's own main car, to estimate the fuel and CO2 a shared ride saves. If you choose a car type instead of a model, moderators and administrators see your name, the car type and the year in a review list, without the plate. They can approve it, change it to a lower type or refuse it, with a recorded reason, and you are told. We do not record when they look at this list.
- The driver can see which passenger was marked absent. A passenger can see a no-show recorded about their own seat, and a late arrival recorded for the trip.
- If you contest a no-show, the other person on that booking can have access to your reason and note. If you contest a late arrival, only you and the moderators can. A reason you type when you cancel can be shown to the people affected.

**Moderators and administrators** can open member pages (name, faculty, account status, dates such as your last sign-in, your confirmations, reports about you and reports you sent, past decisions and their reasons, counts of no-shows, late cancellations and late arrivals, how many bookings your blocks cancelled, and staff roles; your average rating from 3 ratings, how many you received and their labels; your cars, with only the last two characters of the plate), reports, with what the reporter wrote and a copy of what was attached when the report was sent (the reported person's name and faculty, a note they sent with a ride request, the messages if the reporter included them, and then also the trip's direction, time, status and note), and disagreements about marks. If a report has a conversation attached (the reporter included it, or reported a message in it), a moderator or administrator handling it can also open that conversation itself, up to its newest 500 messages and including later ones. They must give a reason and it is recorded. They can remove a message: you no longer see it, but its text is kept for staff. The e-mail address is shown to administrators only. Moderators see who sent a report. Moderators and administrators can also see which members searched unusually often on a day: their name and the number of searches, never where they searched. Administrators can also read the record of who did what, with the reasons given. Moderators and administrators need a second sign-in step (a code from an authenticator app) for this staff access. We record each time staff open a member page, search for members, open the daily list of members who searched unusually often, open a report or a disagreement, or read the record of who did what. We do not record when they look at the lists of reports and disagreements, which show names. Their screens do not show your position or your points.

The emergency screen lets you call emergency numbers (today 112, 140 and 125) and share your trip details with anyone you choose, through your phone. A passenger's message names the driver; a driver's message names the passengers. It also gives the start, pickup or drop-off place, the campus, the times and a short trip reference, and, when car details are on, the car and, if you may see it, its plate. CoUSJ does not receive what you send or whom you send it to, and does not monitor trips.

Only you see your saved rides.

So that a trip can be read without a connection, when you open your trips your phone keeps an encrypted card for each booked trip leaving within 24 hours: campus, times, the driver's full name and your pickup or drop-off place, or, if you drive, your passengers' full names, their pickup or drop-off places and times. If a trip is cancelled, its card stays until your trips next load. Cards are erased when you sign out, or when the app next starts more than 24 hours after departure.

**The person running the server** has technical access to everything stored there.

**Outside services**

- Notifications go through Expo's push service and then Google (Android) or Apple (iPhone). They receive your phone's push address, a general sentence with no names or message text, and reference numbers the app uses to open the right screen. A notification, also on your lock screen, can show the trip's day and time and whether a message is from your driver or your passenger, with no names and no places.
- If a driver taps "Navigate", the trip's stop points are handed to the map app the driver chose (for example Google Maps or Waze), without names.
- The competition server runs on Google Cloud, in a data centre in the European Union, outside Lebanon. It can also run on the developer's own computer. Encrypted backup copies can be kept in Microsoft Azure storage.
- If you tap See live traffic, Google Maps opens on the campus area; Google sees your network address and handles it under its own terms.
- The maps come from our own server. An administrator can switch to a public map service (OpenFreeMap) in an emergency; that service would then see your network address and the map area you look at.

No price, payment or advertising service receives your data today.

## How long we keep it

Be aware that some data is **not yet removed automatically**.

**Removed automatically today:**

- a data download file: after 24 hours (the removal runs every hour); the record of the request: 30 days after that;
- short-lived technical records used to limit abuse and to repeat a request safely: within about ten days;
- sign-in time records: after the session has ended;
- conversations and their messages: 30 days after the trip (the removal runs every night). A conversation named in an open report, or whose booking or trip has an open disagreement, is kept until that is over; a reported one can be kept until 30 days after its last report is closed;
- a closed report, with the copies attached to it: 12 months after it was closed, or later while a disagreement about the trip is open or the conversation is held;
- a moderator's decision: 12 months after it ended, or later while a reopened report names it (a warning: after it was given; a ban: only after it was lifted);
- consent records of a deleted account: 12 months after the deletion;
- 12 months after a trip has ended (every night): the names behind the driver and passengers are taken off the trip, its bookings and its requests, and its stops and change history are deleted. Place names, notes and typed cancellation reasons stay on these records without a name. The names, stops and change history stay longer while a report or disagreement about the trip is still stored (see their periods in this list), or while a seat or request on it is unfinished; the exact points still go after 30 days. Other records that name you (see below) are not changed.
- 30 days after a trip has ended: the exact points of the trip, its stops and its requests, and its route (place names, distances and notes stay);
- 30 days after a trip has ended: the start and end of live sharing and the arrival records, unless a report or disagreement about the trip is still open;
- seat requests that were declined, withdrawn, expired or cancelled: after 30 days (a trip still to come, or one cancelled for safety, can keep them longer);
- a ride request you posted: 7 days after the time you asked for;
- a repeating trip: 30 days after it ends; a weekly seat: its pickup point 30 days and the seat 12 months after it ends, or sooner when the repeating trip itself is removed (a safety cancellation can keep them longer);
- notifications: after 90 days; the record that one was sent: after 7 days; a phone's push address not used for 90 days;
- records of cancellations, no-shows and late arrivals, and closed contests with their notes: after 12 months, unless a report or contest about the trip is open;
- activity records (who did what, including reads by staff): after 12 months;
- the sign-in service's own log entries: after 30 days;
- the record of a data download that failed: after 30 days;
- route calculations made for one request: at the first nightly removal after 24 hours; saved routes not used for 30 days (routes between common places and campuses are kept).

- 12 months after a ride, a rating no longer says which ride it was or who gave it; the stars and labels stay with the person rated (longer while a report or disagreement about the trip is still stored);
- a car you remove: 12 months after; 12 months after a trip, the trip no longer points to the car (longer while a report or disagreement about the trip is still stored).

**Removed by an action:** your phone's push address when you sign out or when the push service says it no longer works; a block when you unblock; the ban record described below when a ban is lifted.

Savings estimates are kept; after 12 months, or when you delete your account, without your name.

Home point, if you save one: until you remove it or ask to delete your account

A saved ride: until you delete it or ask to delete your account.

**Kept for now with no automatic deletion** (unless you delete your account, see below): your account and profile, what remains of trips, accepted requests and bookings after the periods above, pickup codes, repeating trips and weekly seats that are still running, your confirmations of age and licence, consent records, ratings (including one never shown because the other person did not rate), and a data download request that never finished (until you ask for another).

A conversation becomes read-only 7 days after the trip, 2 hours after a seat is cancelled, or at once if one of you blocks the other. 30 days after the trip it no longer appears to either person, and the nightly removal then deletes it, unless a report or disagreement holds it as said above. Copies of messages attached to a report are kept with the report.

Our web server log keeps the request, the time, a shortened network address and the type of app or browser. Old log files are deleted after about two weeks; on a quiet server the current file can go back further. The sign-in service's own records can include your network address and device type. Nightly backup copies of the database and of stored files (data download files are left out) are kept for the last seven days and four weeks. The server also keeps a copy of the database from before each of its last five updates, with no fixed time limit. Something removed can remain in these copies until they are replaced.

If an account is banned, we keep a one-way fingerprint of its USJ directory identifiers while the ban stands. It is used to refuse a new account for the same identity.

## Your choices and rights

In **Profile, Privacy centre** you can:

- **see your consents** and withdraw the ones for location pins and live location. Withdrawing live location stops you offering new rides until you accept again; a trip already under way keeps sharing until it ends. Withdrawing location for pins records your choice but does not change your phone's permission: turn that off in your phone's settings. If you leave it on and tap "Use my location" again, a new consent is recorded.
- **download your data**, once a day. The file is available for 24 hours. It includes both sides of your conversations, without the other person's name. It includes the ratings you gave, until your name is taken off them 12 months after the ride, the number of ratings you have received and, from 3, the same average as your own page; not their labels or who rated you. It includes your cars, including removed ones until they are deleted, with the full plate, and the result of a review of a car, without the moderator's reason. The file includes your saved rides. The file includes your notification choices. It does not include: your student, teacher or staff status; your directory identifiers; push addresses; pickup codes; what a moderator wrote about a decision (the kind of reason and any message to you are included); the names of other members, including those you blocked; the text of reports you sent; conversations more than 30 days after the trip; or notifications older than 90 days; reports made about you; what the other person wrote in a disagreement or when cancelling; messages a moderator removed; or saved route calculations, even though we still store them. It lists when a moderator or administrator opened your member page, found you in a search, opened a daily list of unusual searches that included you, or opened a disagreement you are part of or a report you filed: the time, their role and any reason, not their name. It does not list reads of reports made about you, or reads of the record of who did what. Trips, bookings and requests from which your name was removed after 12 months are no longer listed as yours in the file.

**Delete your account** in Profile, Privacy centre, "Delete my account". You type your USJ e-mail address to confirm, and you may be asked to sign in again. It cannot be undone.

**What happens at once.** You are signed out on every phone, and nothing new can be started from the account. Trips you offer that have not started are cancelled and the passengers are told, with no fee and no mark. Seats you booked that have not started are cancelled. Your ride requests, pins and weekly trips end. A trip you are on right now keeps going until it ends; if you drive it, you can finish it.

**When it is done.** Your account is deleted within 10 days of your request, and never before the seventh day. The app shows the date. Three things can make it later than the tenth day, only until they end: a trip in progress, a seat of yours that is under a disagreement staff have not decided, and a late arrival or no-show that you or the other person can still contest.

**What is deleted, and what stays.** Deleted: your account and sign-in, your profile (name, faculty, home campus), your saved home point (it goes the moment you ask, not at the end), your saved rides, with their places and times (they also go the moment you ask), your blocks, push addresses, notifications, the messages you sent (a copy attached to a report stays with the report), your records of cancellations, no-shows and late arrivals, and the sign-in service's own log entries about you; your cars are deleted too, when the deletion is completed. The exact points of your own trips and of your ride requests are removed. What stays: finished trips and bookings, without your name (until the 12 months above); reports and disagreements involving you, which stay for staff without your name on the record (a copy of what was filed, with names as filed, stays inside a report until it is deleted, 12 months after it is closed); moderators' decisions; your consent records, without your name, marked withdrawn, for 12 months as proof; ratings you gave or received, without your name; and records of who did what, which hold only a number that points to nobody. If a report about you is still open, a suspension is still running or you are banned, we keep a one-way code, with no name and no e-mail, so a new account cannot start while it stands. The code is removed within an hour after that. No e-mail is sent. Copies in backups are replaced as said above.

You can turn notifications off in your phone's settings. You can change your faculty in your profile.

Lebanon's Law No. 81 of 2018 gives you rights over your personal data, including to be informed, to get a copy, to have it corrected or erased, and to go to the courts. To use a right that the app does not offer, or to complain, write to privacy@demo.usj.test.

## Changes to this notice

Each version has a number and a date. Today the app asks you to accept this notice only when you first join: it does not yet ask again when a new version is published. The current version is always in the app.
$legal$, v_reason);
  update public.profile_private as pp set onboarded_at = m.stamp
  from unnest(v_onboarded, v_stamps) as m (id, stamp) where pp.user_id = m.id;
end;
$fn$;
revoke all on function private.publish_demo_privacy_v6() from public, anon, authenticated, service_role;
comment on function private.publish_demo_privacy_v6() is
  'B43: publishes privacy@v6 of the demo where app.env is staging or local; run by this migration.';

select private.publish_demo_privacy_v6();
