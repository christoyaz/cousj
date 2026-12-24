-- B45 (the student, Thu 24 Dec 2026): the three approved legal texts of the demo, with invented data, published
-- through private.publish_legal_document. Staging and local only: a database whose app.env is anything else, or
-- unset, gets nothing, so production never does by default. A version already there is left alone. The bodies are
-- the approved files as they stand; a change of meaning goes back to the student.
create function private.publish_demo_legal_texts() returns void
language plpgsql set search_path = ''
as $fn$
declare
  v_env constant text := lower(btrim(coalesce(pg_catalog.current_setting('app.env', true), '')));
  v_reason constant text := 'The student approved this text for the demo with invented data, 24 Dec 2026.';
  v_onboarded uuid[];
begin
  if v_env not in ('staging', 'local') then
    return;
  end if;
  -- Publishing a charter or notice sends every member back through first run. Those who had already accepted these
  -- very versions (the demo's seeded members) are put back.
  v_onboarded := array(select pp.user_id from public.profile_private as pp where pp.onboarded_at is not null);
  if not exists (select 1 from public.legal_documents as l where l.kind = 'charter' and l.version = 'charter@v1') then
    perform private.publish_legal_document(null, 'charter', 'charter@v1', 'Charter', $legal$This charter is the set of rules members accept to use CoUSJ, the carpool app for the USJ community. CoUSJ is a student competition project. This text is a draft that USJ has not approved. Questions: privacy@demo.usj.test.

## Who can use CoUSJ

- You sign in with your own USJ community account. The competition version uses test accounts only.
- You are 18 or older. You confirm this yourself.
- One person, one account: do not let anyone else use yours, and do not pretend to be someone else.

## Carpooling, not a taxi

- You share trips that drivers already make between their area and a USJ campus.
- No driver is ever sent to fetch anyone. A driver chooses the route and the time, and can decline any request.
- It is cost sharing between members. Never ask for a fare, or for more than a share of what the drive costs. The app takes no payment and shows no price today.

## Respect each other

- Be polite in notes and messages.
- No harassment, threats, discrimination, spam or offensive content.
- Do not record or pass on another member's position, route, pickup point or personal details.
- Use what you learn about others only to arrange and make the ride.

## If you drive

- Hold a valid driving licence and valid insurance for the car you drive, and do not drive members otherwise. You confirm this yourself; CoUSJ does not check your papers.
- Drive safely and obey the road rules. Do not use your phone by hand while driving.
- Share your live position on the trips you drive, as you agreed. Only the passengers with a seat on that trip see it.
- Be on time, and cancel as early as you can if you cannot go.

## If you ride

- Be at your pickup point on time.
- Cancel your seat as early as you can if you cannot come.

## Cancellations, no-shows and lateness

- Cancelling your seat less than 2 hours before departure, or, as a driver, cancelling a trip that has passengers or removing a passenger less than 12 hours before departure, is recorded as a late cancellation. A passenger is not marked when the driver changed the trip.
- A no-show, and a driver arriving at the campus more than 5 minutes after the promised time when the app can measure it, can also be recorded.
- These records are made by the app's rules. You can contest a no-show or late-arrival record from the trip's page within 24 hours. While your account is suspended or banned you cannot contest in the app: write to privacy@demo.usj.test. A moderator decides a contested one. A record you do not contest in time is confirmed. A late cancellation is confirmed at once and cannot be contested in the app: if you think it is a mistake, write to privacy@demo.usj.test.
- The people on the same trip can see what was recorded about it: the driver sees which passenger was marked absent, a passenger sees that they reported the driver as not coming, and passengers are told when an arrival is recorded as late, by how many minutes, and whether the driver contested it. Your record is not shown on your profile card or in search results. Moderators can see it.
- No money is charged.

## Reports and blocking

- Report a member from their profile card or from a conversation. A moderator looks at reports. The other member is not told who reported.
- If you report from a conversation, the report can include a copy of your messages with that person (up to the last 50). The box for this is ticked when the form opens: untick it if you do not want to send them.
- You can block a member. You will no longer see each other's trips, requests or messages, and upcoming trips where one of you drives the other are cancelled for the passenger, with no penalty for either of you. If you are both passengers on someone else's trip, both seats stay. You can unblock later, but what was cancelled does not come back.
- To report a problem with the app, use Help.
- The app is not an emergency service. In an emergency, call the emergency services.

## If the rules are broken

- A moderator or administrator can give a warning, suspend an account for 7 or 30 days, or ban it (an administrator only). A person decides, never the app on its own. While a ban stands, the same USJ account cannot be used to create a new CoUSJ account.
- You are told in the app. The message may not say why: you can ask at the contact above.
- A suspension cancels your trips and seats that leave before it ends; a ban cancels all of your upcoming ones. Your waiting requests are closed. Repeating trips are paused by a suspension and ended by a ban. You cannot search, offer, ask for rides or send messages while it lasts. You can still download your data.
- If you think a decision is wrong, write to privacy@demo.usj.test.

## The "Verified" mark

It appears next to your name after your first completed ride, or your first drive with a passenger. It means only that: it is not a check of your identity papers, your licence or your car, and it stays.

## Your data and your rights

The privacy notice says what we collect and who sees it. Nothing in this charter takes away your rights under Lebanon's Law No. 81 of 2018.
$legal$, v_reason);
  end if;
  if not exists (select 1 from public.legal_documents as l where l.kind = 'privacy_notice' and l.version = 'privacy@v1') then
    perform private.publish_legal_document(null, 'privacy_notice', 'privacy@v1', 'Privacy notice', $legal$CoUSJ is a carpool app for the USJ community. It is a student competition project. This text is a draft: USJ has not approved it, a lawyer has not reviewed it, and it does not claim that the app complies with any law.

This version is for the competition. It is meant to hold invented data only, with test accounts. It must not be used with real USJ accounts or real personal details. The notice describes what the app does today, so that it can be read before any real use.

## Who is responsible

- Controller (who decides how your data is used): CoUSJ student project (competition version)
- Contact for questions and requests about your data: privacy@demo.usj.test
- During the competition, the app and its server are run by the student who builds them.

## Why we use your data

To let members of the USJ community share car trips between their area and a USJ campus: to sign you in, show trips to people who search for them, handle requests and bookings, let a driver and a passenger talk, run the trip on the day, and deal with reports, blocks and disagreements. Counts (for example of trips and open reports) are used to run the service. We do not sell your data, send advertising, or use analytics or tracking tools.

We rely on your agreement. The app records it with the date and the version of the text you accepted.

## What we collect

**From your USJ account, when you first sign in:** your name, your USJ e-mail address, the identifiers of your account in USJ's directory, whether you are a student, teacher or staff member (taken from the account or the e-mail domain, and kept for overall totals), and the other account details the sign-in sends with them. We do not receive your password. If your name changes at USJ, the app does not update it by itself: write to the contact above.

**Required to use the app:**

- your confirmation that you are 18 or older, and your acceptance of the charter and of this notice;
- your faculty and your home campus, which the app asks for after the first screen;
- the trips you offer or ask for: campus, direction, date and time, seats, the points you choose, their names, the route, and any note you write;
- your requests, invitations, bookings and weekly repeating trips.

**Required only if you offer rides:** your statement that you hold a valid driving licence and insurance (no document or number is asked for, and we do not check it), and your agreement to share your live position while you drive.

**Optional:** location for placing a point, and phone notifications. You can also write messages, send reports and block other members. If you skip an optional item, you can still use the app.

**Created while you use the app:** messages; in-app notifications; your "Verified" mark and its date; records of late cancellations, no-shows and late arrivals, and your answers to them; the start, end and arrival of a trip; records of who did what, including reads by staff; decisions by moderators about you; sign-in sessions; for moderators and administrators, the set-up of their second sign-in step; and a push address for your phone if you allow notifications.

**What we do not ask for:** a phone number, date of birth, national ID, licence or insurance papers, gender, health details, your contacts or your photos. The app has no profile photo, car details, ratings or payments today. Anything you type yourself, in a note, a message or a report, is stored as you wrote it, so do not put a phone number or private details there unless you mean to.

## Your location

**Placing a point.** If you tap "Use my location", the app uses your position to move the pin near you. While you move the pin, the point under it is sent to our server to check it and work out the drive; that check is not saved. When the app works out the route for a trip you are about to offer, that point is saved with the calculation, even if you do not publish the trip. The point you use in a trip or a request is saved with it. If you have already allowed location, the home map can also show your own position on your phone.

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
- The driver can see which passenger was marked absent. A passenger can see a no-show recorded about their own seat, and a late arrival recorded for the trip.
- If you contest a no-show, the other person on that booking can have access to your reason and note. If you contest a late arrival, only you and the moderators can. A reason you type when you cancel can be shown to the people affected.

**Moderators and administrators** can open member pages (name, faculty, account status, dates such as your last sign-in, your confirmations, reports about you and reports you sent, past decisions and their reasons, counts of no-shows, late cancellations and late arrivals, how many bookings your blocks cancelled, and staff roles), reports, with what the reporter wrote and a copy of what was attached when the report was sent (the reported person's name and faculty, a note they sent with a ride request, the messages if the reporter included them, and then also the trip's direction, time, status and note), and disagreements about marks. If a report has a conversation attached (the reporter included it, or reported a message in it), a moderator or administrator handling it can also open that conversation itself, up to its newest 500 messages and including later ones. They must give a reason and it is recorded. They can remove a message: you no longer see it, but its text is kept for staff. The e-mail address is shown to administrators only. Moderators see who sent a report. Administrators can also read the record of who did what, with the reasons given. Moderators and administrators need a second sign-in step (a code from an authenticator app) for this staff access. We record each time staff open a member page, search for members, open a report or a disagreement, or read the record of who did what. We do not record when they look at the lists of reports and disagreements, which show names. Their screens do not show your position or your points.

**The person running the server** has technical access to everything stored there.

**Outside services**

- Notifications go through Expo's push service and then Google (Android) or Apple (iPhone). They receive your phone's push address, a general sentence with no names or message text, and reference numbers the app uses to open the right screen.
- If a driver taps "Navigate", the trip's stop points are handed to the map app the driver chose (for example Google Maps or Waze), without names.
- The competition server runs on Google Cloud, in a data centre in the European Union, outside Lebanon. It can also run on the developer's own computer. Encrypted backup copies can be kept in Microsoft Azure storage.
- The maps come from our own server. An administrator can switch to a public map service (OpenFreeMap) in an emergency; that service would then see your network address and the map area you look at.

No traffic, price, payment or advertising service receives your data today.

## How long we keep it

Be aware that most data is **not yet removed automatically**.

**Removed automatically today:**

- a data download file: after 24 hours (the removal runs every hour); the record of the request: 30 days after that;
- short-lived technical records used to limit abuse and to repeat a request safely: within about ten days;
- sign-in time records: after the session has ended;
- conversations and their messages: 30 days after the trip (the removal runs every night). A conversation named in an open report, or whose booking or trip has an open disagreement, is kept until that is over; a reported one can be kept until 30 days after its last report is closed;
- 12 months after a trip has ended (every night): the names behind the driver and passengers are taken off the trip, its bookings and its requests, and its stops and change history are deleted. Some points stay on these records without a name: the driver's own start or end point and its name, the route, the points asked for in requests, and notes. A trip is left as it is while it has, or had, a report or a disagreement, or while a seat or request on it is unfinished. Other records that name you (see below) are not changed.

**Removed by an action:** your phone's push address when you sign out or when the push service says it no longer works; a block when you unblock; the ban record described below when a ban is lifted.

**Kept for now with no automatic deletion:** your account and profile, what remains of trips, routes, points, requests and bookings after the 12 months above, pickup codes, notifications, records of cancellations, no-shows and late arrivals, trip start and arrival records, contests and their notes, repeating trips, ride requests you posted, the start and end of live sharing (never positions), your confirmations of age and licence, records of notifications sent, route calculations (which hold the exact points used), reports and the copies of messages, notes and trip details attached to them, moderators' decisions, consent records, activity records, and records of download requests that failed.

A conversation becomes read-only 7 days after the trip, 2 hours after a seat is cancelled, or at once if one of you blocks the other. 30 days after the trip it no longer appears to either person, and the nightly removal then deletes it, unless a report or disagreement holds it as said above. Copies of messages attached to a report are kept with the report.

Our web server log keeps the request, the time, a shortened network address and the type of app or browser. Old log files are deleted after about two weeks; on a quiet server the current file can go back further. The sign-in service's own records can include your network address and device type. Nightly backup copies of the database and of stored files (which can include a data download file) are kept for the last seven days and four weeks. The server also keeps a copy of the database from before each of its last five updates, with no fixed time limit. Something removed can remain in these copies until they are replaced.

If an account is banned, we keep a one-way fingerprint of its USJ directory identifiers while the ban stands. It is used to refuse a new account for the same identity.

## Your choices and rights

In **Profile, Privacy centre** you can:

- **see your consents** and withdraw the ones for location pins and live location. Withdrawing live location stops you offering new rides until you accept again; a trip already under way keeps sharing until it ends. Withdrawing location for pins records your choice but does not change your phone's permission: turn that off in your phone's settings. If you leave it on and tap "Use my location" again, a new consent is recorded.
- **download your data**, once a day. The file is available for 24 hours. It includes both sides of your conversations, without the other person's name. It does not include: your student, teacher or staff status; your directory identifiers; push addresses; pickup codes; the reason a moderator recorded for a decision; the names of other members, including those you blocked; the text of reports you sent; conversations more than 30 days after the trip; or notifications older than 90 days; reports made about you; what the other person wrote in a disagreement or when cancelling; messages a moderator removed; or saved route calculations, even though we still store them. It lists when a moderator or administrator opened your member page, found you in a search, or opened a disagreement you are part of or a report you filed: the time, their role and any reason, not their name. It does not list reads of reports made about you, or reads of the record of who did what. Trips, bookings and requests from which your name was removed after 12 months are no longer listed as yours in the file.

**Deleting your account is not possible in the app yet**, even though the menu shows the option. To ask for deletion, write to the contact above.

When account deletion is added, it will be completed within 10 days of your request. If on the tenth day your account is still suspended, or a report about you is still open, the account is deleted all the same, and we keep a one-way code of it (no name and no e-mail address) so that you cannot come back as a new account before the matter is over: until the suspension ends, or until the report is closed and, if it leads to a suspension or a ban, for as long as that stands. The code is removed within an hour after that.

You can turn notifications off in your phone's settings. You can change or remove your faculty in your profile.

Lebanon's Law No. 81 of 2018 gives you rights over your personal data, including to be informed, to get a copy, to have it corrected or erased, and to go to the courts. To use a right that the app does not offer, or to complain, write to privacy@demo.usj.test.

## Changes to this notice

Each version has a number and a date. Today the app asks you to accept this notice only when you first join: it does not yet ask again when a new version is published. The current version is always in the app.
$legal$, v_reason);
  end if;
  if not exists (select 1 from public.legal_documents as l where l.kind = 'live_location_notice' and l.version = 'live_location@v2') then
    perform private.publish_legal_document(null, 'live_location_notice', 'live_location@v2', 'Live location while you drive', $legal$To offer rides, you share your live location while you drive. Only the booked passengers of the trip see your position on the map, from when you tap Start trip until the trip ends: arrival at the campus, the last drop-off, or the time limit (30 minutes after your latest arrival time, and never more than 2 hours). Near where you start, your position is hidden from them. Your position is also sent to our server to work out arrival times, which your booked passengers receive, also while your position is hidden. Your location is never stored. During the trip only: on Android the app keeps using your location when it is in the background or the screen is off; on iPhone it uses it only while the app is open on screen. Your phone also uses your location to detect arrival at the campus and tells us that you arrived. If you don't accept, you can still ride as a passenger, but you can't offer rides. If your phone's location is off during a trip, the trip still goes ahead and your passengers see that your location isn't shared. You can withdraw this in the Privacy centre; it then applies from your next trip.
$legal$, v_reason);
  end if;
  perform private.complete_onboarding(m.id) from unnest(v_onboarded) as m (id);
end;
$fn$;
revoke all on function private.publish_demo_legal_texts() from public, anon, authenticated, service_role;
comment on function private.publish_demo_legal_texts() is
  'B45: publishes the approved demo legal texts where app.env is staging or local; run by this migration.';

select private.publish_demo_legal_texts();
