# Design review log

The record of each extra's design pass (design 09 §10.1, §10.8): a re-check of the extra's F2 boards (07 UI-12,
§12.6 item 4) against the core as built, the DR checks of 07 §12.5 on what the pass changes, the boards it draws,
and the decisions that bind the extra's steps. A decision here amends the design it names; that design carries a
dated pointer line. One section per pass, in the order the passes run.

## X7 · Comforts (B89), Tue 15 Dec 2026

**Signed:** Claude (Opus), Tue 15 Dec 2026, under the student's delegation of the same day (product, design and technical calls are Claude's, each logged, the big ones after the other model's opinion: Sonnet, see "Second opinion" below; the student keeps personal data beyond the design, scope and legal texts). Nothing here adds a kind of personal data the design does not already name: the saved ride's pin is 08 §23 X7's own row, and its label is the same kind as a ride request's pickup label; the group's audience is 08 §23 X7's "accepted passengers + driver". The student can reopen any decision below; until then B90 to B96 build to it.

**Against:** `main` at `eed267b` (B33's bookings merged). The core is still being built (B28 to B38 in progress):
where an X7 step needs a core screen that is not merged yet, it builds on that screen's merged version and the
lane that owns it.

**Boards re-checked** (docs/design/screens): M19 (the instant-booking row), M27, M17 place search (Android, iOS),
M65 (Android), M71 (Android, iOS), M14, M22 and M23 ("Saved rides", "Alert me about new matches"), M42. **Drawn by
this pass** (07 §12.6 item 4, S0-161: they had no artboard): M69 and M70, Android, at F2 (below).

### Decisions

**X7-1 · Instant booking (B90; M19, M27; 03 RQ-2, §4.4, §4.5).**
- Data: `trips.instant_booking` and `trip_series.instant_booking`, boolean, not null, default false (02, as
  designed). `publish_trip` and `edit_trip` take it once `features.instant_booking` is on; while the flag is off,
  `true` keeps today's `invalid_input('instant_booking', 'not_available')`.
- One call, one transaction: the app first gets the insertion quote for the trip and its pickup from the
  route-quote function (B15's), then calls `create_ride_request` with a new optional `p_route_quote_id`. When the
  trip is instant and the quote is the server's own, fresh and made for this caller, trip and pickup, the function
  creates the request and accepts it in the same transaction; otherwise it creates a pending request exactly as
  today. So a crash never leaves a booked-but-unannounced or announced-but-unbooked state, and the driver gets one
  push, never a "new request" for a seat already booked.
- The accept part is B33's accept body moved into one private function with the actor as a parameter (the driver
  for `accept_ride_request`, null for instant booking): the same seat lock (§1.8), guards, promise check and hold
  (B84, with X6), so the race test still gives one seat. With a null actor the driver-only `not_found` does not apply, and a new check stands in for the caller being the driver: the trip's driver is an active member (a suspended driver's trip takes no instant booking). 03 §4.4's inputs gain `p_route_quote_id` with B90. The audit row is `actor_kind = 'system'`, reason
  `instant_booking` (b03c's `private.audit` already writes a null actor as the system).
- Instant only when nothing else moves: the late-risk acknowledgement is the driver's alone, so a quote that needs it
  falls back to a pending request, and so does a quote that changes any other booking's promised pickup (no
  `trip.route_changed` the driver never saw). Every other failed guard falls back to pending too; the passenger
  never sees an error for it.
- Events: on success the passenger gets `request.accepted` and the driver a new `booking.instant_created` (added to
  the push catalogue: `push.trip_update`, high; inbox "Maya Khoury booked a seat" with the trip line); on a fallback,
  `request.created` as today. Idempotent by `p_client_request_id`, as today.
- Copy: M19 row "Instant booking", hint "Passengers book without waiting for you", a switch, off by default
  (S0-102: the hint is the driver's consent; they can still remove a passenger as in the core); M27 button "Book now"
  on an instant trip, "Request a seat" otherwise; M26 then shows the booked state or today's "Request sent".

**X7-2 · Saved rides (B91; M22, M23, M69; 08 §23 X7).**
- Name: "Saved rides" everywhere the member sees it (S0-91); "saved search" stays the code and table name.
- Data (02, new, `public.saved_searches`): `id`, `member_id` (cascade on account deletion), `campus_id`,
  `direction`, `pin` (geography point, the same precision as a ride request's pickup), `point_label` (the locality
  label shown on M69), `weekdays` (smallint bitmask, Mon = 1 … Sun = 64, not 0), `window_start` and `window_end`
  (time, Beirut, `window_end > window_start`: no window across midnight), `created_at`, `last_match_at`. At most 5
  per member (`save_search` refuses the sixth with `limit_reached`). RLS: the owner reads their own rows; no DML
  (RPCs `save_search`, `list_saved_searches`, `delete_saved_search`). An inventory row per column (the pin is
  personal data).
- Matching: when a trip is published or materialised, a job step finds the saved rides it serves with search's own
  visibility rules (03 §4.4: campus and direction, status, seats, the 15-minute cut-off, no block either way, never
  the trip's own driver), the departure's weekday and time in the window, and the pin within the matcher's pickup
  reach (04). One `saved_search.match` per (saved ride, trip), and at most one per saved ride per Beirut day
  (`last_match_at`), so a busy commute route does not flood the member.
- Push: the lock screen stays generic (`push.trip_update`; APP-CONCEPT §2 ranks above S0-91's sample text, which
  names a campus). The inbox row reads "A ride matches your saved ride" with the trip line, and opens
  `/find/results?saved=<id>`.

**X7-3 · Group chat (B92; M71, M14, M42; 02 §6.5; 03 §3.15, §3.17).**
- Beside, not instead: each booking keeps its 1:1 chat (`unique (booking_id)` unchanged); the trip also has one
  group, listed in M14 beside the 1:1 rows.
- Data: `conversations.kind` (`direct` default, or `trip_group`); a `trip_group` row has no `booking_id`, no
  `passenger_id` and null `driver_read_at` and `passenger_read_at` (checks tie them to `kind = 'direct'`), one per
  trip (`unique (trip_id) where kind = 'trip_group'`), and a `topic_key` (uuid) for its Realtime topic; B92's forward migration drops the not-null on `booking_id` and `passenger_id` for that. New
  `public.conversation_members` (`conversation_id`, `member_id`, `joined_at`, `left_at`, `read_at`; primary key on
  the pair; an index on `(member_id, left_at)`) holds a group's roster. `private.rls_conversation_member` splits: the 1:1 case as today (the two columns, the block check per pair), the group case a current row of the roster.
- Who: the driver and every passenger whose booking is `confirmed` or `boarded` (and `completed`, for the read-only
  period). The group opens with the first confirmed booking. One trigger on `bookings` status changes keeps the
  roster, so every path that ends a booking (cancel, removal, no-show, block, auto-close, a dispute's outcome, a
  security cancel, account deletion) sets `left_at` in its own transaction without each path having to remember it.
  A member who books the same trip again re-joins and sees only messages from their newest `joined_at`.
- Revocation: on any roster loss the group's `topic_key` rotates and the remaining members get a `roster_changed`
  broadcast and rejoin the new topic (the live-session pattern of 03 §3.16), so a removed member's open subscription
  goes stale at once; the `realtime.messages` policy reads the same membership function.
- Blocks are per pair, not per conversation: a block between two passengers of the same trip ends no booking (DL-9
  ends shared bookings between a passenger and a driver only), so neither leaves the group. Instead the blocker never
  sees the blocked member's messages, name or initials (the `messages` read and the roster read filter the pair both
  ways), neither gets a push for the other's messages, and the group is never closed by a block (the 1:1 rule of
  closing the whole conversation does not carry over). A block between a passenger and the driver ends that booking,
  so the passenger leaves the group as above.
- Rules otherwise as 1:1: 03 §3.15's content rules, quick replies, read-only after the trip by the same setting `chat.read_only_after_trip` (7 days since S0-126; 02 §6.5.1 and 03 §1.6 still say 24 h, which the chat step corrects), deleted 30 days after, `legal_hold` while a report on it is open. A report's evidence snapshot on a group holds the
  reported message and the messages around it, not the whole group; moderators reach no more of it than that.
- Push: `message.new` to every current member but the sender and anyone either side of a block with them, collapsed
  per (conversation, recipient) at most once per 5 minutes (03 §3.20's dedupe key already fits); the generic text
  without the role line ("New message", S0-160), since "From your driver" would be wrong for a passenger's message.
- Names: the board's names over incoming bubbles are the members' **full names** (the identity rule: only the map
  chips and the stop list shorten a name), with the stacked initials in the top bar.

**X7-4 · Per-type notification settings (B93; M65; 03 §3.20).**
- The M65 board's five switches: Requests and invites, Trip changes and cancellations, Reminders before a trip,
  Messages, Saved rides (and Wallet when X6 is on), then "Safety and account notices always come through." All on
  by default; the board shows Saved rides off as a sample state, but saving a ride is itself the opt-in to its
  alerts, so off by default would make a new saved ride silent.
- A switch maps event types (not generic keys, which some types share), listed in 03 §3.20 with B93: requests =
  `request.created`, `invite.*`, `booking.instant_created`; trip changes = `request.accepted`, `request.declined`,
  `request.expired`, `request.cancelled`, `trip.edited`, `trip.route_changed`, `trip.cancelled`, `trip.started`,
  `booking.cancelled_by_passenger`, `booking.removed_by_driver`, `series_booking.ended`, `driver.at_pickup`,
  `arrival.recorded`, `contest.resolved`, `late_arrival.marked` (to passengers); reminders = `reminder.t60`, `reminder.t15`, `rating.requested`; messages = `message.new`; saved rides =
  `saved_search.match`; wallet = `wallet.*`. Never muted: every `push.action_needed` event (`noshow.marked`,
  `driver_no_show.reported`, `late_arrival.marked` to the driver, `contest.opened`, `trip.holiday_prompt`, the funds prompts), every
  `push.account` event, `trip.security_cancelled`, and staff pushes (06). A new event type joins a switch or the
  never-muted list in the step that adds it (B34's catalogue test is the reminder).
- Data (02, new, `public.notification_preferences`): `member_id` (primary key, cascade), one boolean column per
  switch (a new switch is a forward migration, typed in the DTO and the inventory), `updated_at`; a missing row
  means all on. `private.emit` still writes the inbox row, and skips only the outbox row when the recipient's switch
  is off (after its push-token check; the dedupe key unchanged). RPCs `get_notification_preferences`,
  `set_notification_preferences`.

**X7-5 · Place-name search (B94; M17; 08 §23 X7).**
- The floating search bar over the map with results in a card under it (S0-133, P1, the board); 05 M17's older
  "inside the full sheet" line is superseded.
- `search_places(p_query)` (authenticated, rate-limited like the other read RPCs): `places` of kind `landmark`, `meeting_point`, `highway_exit` and a new `locality` (B94 adds the enum value, forward-only); never a `campus_gate` and never a campus as the point. A locality row has its own name in `name`, its wider area in `locality`, and the `district` its boundary falls in (one of the nine of 02);
  at least 2 characters; matched on `private.search_key` (accents and case folded) with the existing trigram index;
  at most 8 results, each a label and its area, never an address.
- The localities are curated rows we seed from our own OpenStreetMap extract (the one the tiles and OSRM already
  use) at build time, with the ODbL attribution the About page already carries and a licence line for the derived
  data; no geocoder is called at run time, so no member input leaves our servers. Picking a result moves the map;
  the member still places the pin.

**X7-6 · Offline trip card (B96; M70; 05 §9.3).**
- As 05 §9.3 designs it: `offline.v1`, the TanStack persister (approved 14 Dec), encrypted like the session
  (`LargeSecureStore`'s AES-GCM, a key in SecureStore), written on each successful read of the member's trips,
  only for booked trips departing in the next 24 h; cleared on sign-out, on the trip's completion or cancellation,
  and 24 h after its departure. The chat queue of those trips becomes durable.
- Shows, for a passenger: the trip line, the pickup label and time, the promise, the driver's full name, the car (only with X1; the row is absent otherwise), and the first quick replies to the driver. For a driver: the trip line, the departure, and each booked passenger's full name, pickup label and time. A banner says when it was saved and that it may be out of date. The board draws the passenger's card.

**X7-7 · Admin stats (B95; 06 §9.14, CON-X7).** As 06 §9.14: numbers only, totals by role only, any count of 1 to 4
shown as "< 5", the role split hidden for a campus under 5 active members; `admin_stats(p_from, p_to,
p_campus_id)`. If X3's page is not built when B95 starts, B95 builds the page with the X7 metrics and X3 adds its own
later. Built with the console lane.

**X7-8 · Flags.** Each comfort behind its `features.*` key (seeded in b11b, `editable = false`); each step's
migration sets its key `editable = true`; all stay OFF until G-X7 (B97) turns them on in staging.

### Boards drawn by this pass

- M69 Saved rides (Android): docs/design/screens/M69-default-android.png
- M70 Offline trip card (Android): docs/design/screens/M70-default-android.png

The two boards are drawn in the app's own tokens (07 §3: navy `#232C69`, the neutral surfaces, Roboto, MDI glyphs)
from a throwaway HTML page rendered at 360 × 800 dp, like the canvas exports beside them; the default state only.
Their other states (empty, loading, error, long text, 200 % text, 320 dp) are checked on the built screens, as
S0-161 allows. M69: the M22 "Saved rides" row repeated, a count "2 of 5 saved", a delete button per row, one line
on how alerts work. M70: the offline banner (S-OFF's wording, with the time it was saved), the trip line, the
pickup range, the promise, the driver and the car, and the first quick replies to the driver.

### DR checks on what the pass changes

- DR-1: M69 has no primary action (it is a list; saving starts on M23); M70's only actions are the quick replies.
- DR-2: list rows, icon tiles, the strip and the chips are 07's components; no new colour, size or font.
- DR-3: the empty states are one line each (M69 "No saved rides yet. Save one from your search results.", M70 is
  not reachable without a saved card); loading and error follow S-LOAD and S-ERR; offline is M70 itself.
- DR-4: a 40-character driver name wraps on M70's Driver row; a two-line point label wraps on M69's second line.
- DR-5: checked on the built screens (S0-161).
- DR-6: M69's delete is 48 dp with the label "Delete saved ride to <campus>"; the chips are 40 dp tall inside a
  48 dp target.
- DR-7: the offline state is a word and an icon, not a colour.
- DR-8: `delete` (delete-outline), the bookmark for a saved ride (as M22), `offline` (wifi-off), the pin and
  `promise.ok` glyphs as elsewhere.
- DR-9: no drag; M17's search adds a typed way to move the map (2.5.7).
- DR-10: M17's search results are a list.
- DR-11: plain English; time ranges with 07 §8.4's thin spaces in the build; "Saved rides" (S0-91).
- DR-12: Help stays in Profile; M69 and M70 add no error of their own.
- DR-13: M70 shows only the member's own trip; the saved-ride, group-chat and instant-booking pushes stay generic
  on the lock screen (X7-1 to X7-3); the place search sends nothing outside our servers (X7-5).
- DR-14: no estimate on these screens beyond the core's promise; no wallet frame.

### Second opinion

Sonnet 5.5, on the first draft (the same day), checked against `main`. Taken:
- X7-3: the draft said a block between two members of a trip ends a booking; it does not between two passengers
  (03 §3.17, DL-9). Blocks are now filtered per pair inside the group. Also taken: one trigger for every
  booking-ending path, the topic rotation on roster loss, messages from the newest join only, a scoped report
  snapshot, the role-free push text, the 1:1 chat kept beside the group, full names over bubbles.
- X7-1: B33's accept body is driver-gated (`b33_accept.sql`), so the shared body takes the actor as a parameter;
  the double push to the driver (`request.created`, then a booking) is gone by making create-and-accept one call; no
  instant booking when the late-risk acknowledgement would be needed or another rider's pickup moves.
- X7-4: switches keyed by event type, since `saved_search.match` and `trip.security_cancelled` share
  `push.trip_update`; `rating.requested` can be muted (Reminders).
- X7-2: the daily cap per saved ride, no window across midnight, search's visibility rules.
- X7-5: `places.kind` has no `locality`; B94 adds it. The ODbL line for the seeded names.
Not taken: preferences as one `jsonb` map (typed columns keep the DTO, the inventory and the matrix explicit; a new
switch is a forward migration either way). Saved rides on by default stays, with the reason above.

## X1 · Profile photo and car details (B56), Tue 15 Dec 2026

**Signed:** Claude (Opus), Tue 15 Dec 2026, under the student's delegation of the same day (product, design and
technical calls are Claude's, each logged, the big ones after the other model's opinion: Sonnet, see "Second
opinion" below).

**Against:** `main` at `8098bd0`. Nothing of X1 is built: no `vehicles` or `vehicle_models` table, no
`profiles.avatar_path`, no bucket and no media function; `publish_trip` refuses any `p_vehicle_id` with
`invalid_input('vehicle_id', 'not_available')`; `features.vehicles` is seeded false; the `Avatar` component draws
initials only; the console has no pages yet. X1's RPCs are named in 02 and 03 but never specified.

**Boards re-checked** (docs/design/screens): M45 (the photo sheet, Android), M35 (the car row "Toyota Yaris · Grey",
no plate), M19 (no car row drawn), M26 and M36 (they draw no car). M46 and M47 have no board: they were held back
because the drafts showed plates that were not the sentinel `X` (screen-map). **Drawn by this pass:** none (X1-13).

### Decisions

**X1-1 · The plate (B57a; 02 §6.11.2, 05 M47, 08).**
- Stored normalised, `^[A-Z][0-9]{1,6}$`: the RPC strips spaces and upper-cases, then the CHECK runs on that form;
  the app shows "B 123456". 05 M47's "up to 7 digits" is dropped (it was marked [I]; 02 cites research 05 §8.1).
- The masked form stays the built `private.plate_hint`: "•• " and the last two digits. 08's example "••• 456"
  shows more; the form that shows less wins, and B57a fixes 08's example. Seeds and fixtures use the letter `X`.

**X1-2 · Who sees the plate (B57a; 02 §6.11.2, 05 P4, 08 AZ-10).**
- 05 says "after acceptance", 02 "from confirmation", 08 "accepted": in the core, accepting a request creates the
  confirmed booking, so they are one moment. The full plate goes only through `get_trip_vehicle(p_trip_id)`: to the
  trip's driver and to each passenger whose booking is confirmed or boarded, from that moment to the trip's end
  + 1 h. Before that, a member in the ride context sees model and colour only (05 P4, the form that shows less;
  02's and 08's masked plate before acceptance is dropped).
- No client role gets a column grant on `plate` or `plate_hint`; the owner reads them through `list_my_vehicles()`.
  The client grant on `vehicles` narrows to `id, owner_id, vehicle_model_id, model_year, colour`; `review_status`,
  `review_reasons`, the declared consumption (X3) and the bookkeeping columns never leave the owner and the console;
  the select policy hides archived cars from everyone but their owner.
- A blocked pair (either way), a suspended or banned caller, or a suspended or banned owner gets `not_found`
  (APP-CONCEPT: such a member is hidden from others).
- The Emergency share text (05 P4 and its share text) and the X5 share card follow the same rule: the full plate to
  a confirmed passenger inside the window, no plate otherwise. This amends 03 §7.1's `get_trip_share_card` (masked
  always): a passenger in trouble needs the plate a helper can look for. The masked form (`plate_hint`) is left for
  the console (B59), never a member's screen.
- A suspended owner's car goes dark like the rest of the member; B57a tests what a confirmed passenger sees when
  the driver is suspended before the trip ends, and records it.

**X1-3 · Up to three cars (B57a; 05 M46, S0-129).** 05 and the student's S0-129 say three; 02 and 03 set no cap.
`upsert_vehicle` refuses a fourth active car with a new code `limit_reached` (params `{max: 3}`), with its
`errors.limit_reached` string.

**X1-4 · Colours (B57a, B57b; 02, 05 M47, 07).** 02's twelve values stand. 05 draws a swatch but no colour is
defined anywhere: B57b adds twelve `vehicle.<colour>` swatch tokens to `packages/design-tokens` (colours only from
tokens), `other` drawn as an outlined neutral swatch. The colour's name is always beside its swatch, so colour is
never the only cue (07 DR-7).

**X1-5 · "My model isn't listed" (B57a; 04 §7.6, 05 M47).** 04's eight categories win over 05's list (small,
medium, large, SUV, van × fuel): `small_city`, `compact`, `family_sedan`, `compact_suv`, `pickup`, `large_suv`,
`hybrid`, `electric`. Picking a category points the car at that category's `is_category_default` row, so a car always
references a `vehicle_models` row and `vehicles` has no category column.

**X1-6 · Seats (B57a; 02, 03 §3.1 step 5, 05 M47).** `seats_max` counts passenger seats. M47 has no seats field, so
v1 cars keep 02's default 4 and `upsert_vehicle` takes no seat count: the trip's own seats (M19, 1 to 4) are the
limit, and 03's "≤ the vehicle's seats − 1" is dropped. A seats field on M47 would be a later UX change.

**X1-7 · The car RPCs (B57a; new contracts in 03).**
- `search_vehicle_models(p_q text, p_year int)`: at least 2 characters, trigram match, at most 20 rows; an alias
  answers with its twin's figures.
- `list_my_vehicles()`: the caller's active cars, with the full plate.
- `upsert_vehicle(p_id uuid or null, p_vehicle_model_id bigint or null, p_fallback_category or null (exactly one
  of the two; 05 M47's names), p_model_year, p_colour, p_plate, p_is_default, p_client_request_id)`: the year
  inside the model's range; the first car becomes the default; returns the owner's row.
- `delete_vehicle(p_id)`: archives (`archived_at`); refuses with a new code `vehicle_in_use` (params
  `{departure_at}`) while an upcoming or running trip, or an active series, uses it. Archived cars are hidden and
  purged 12 months later (02 as written).
- `get_trip_vehicle(p_trip_id)`: X1-2.
- `publish_trip` and the trip edit take `p_vehicle_id` once `features.vehicles` is on: the caller's own active car,
  else `invalid_input('vehicle_id', 'not_found')`. While the flag is off, today's `not_available` answer and its test
  stay as they are. A trip may have no car (a required car is X3's rule).
- Every new RPC follows 03 §1.1 (definer, empty search path, caller check, revoke from public and anon) and gets
  its rows in the RLS and RPC matrices. The cells follow this design, so they are Claude's (hand-over §2). The two
  new codes join 03 §1.2's table in B57a.

**X1-8 · The photo pipeline (B58a, B58b; 01 §11, 02 media-upload, 05 §10.3).**
- App: square crop, 512 × 512 JPEG at 0.8 with `expo-image-manipulator` (EXIF dropped), one multipart part
  `avatar.jpg` (05 and 01 as written).
- `media-upload` (user JWT, flag on, active member, a per-member rate limit as 08 AZ-12): `Content-Length` at most
  2 MB, checked before the body is read; one part; JPEG by magic bytes; the SOF header read before any decoding:
  baseline only (progressive and CMYK refused), at most 1024 px a side (02's 2048 tightened: the app sends 512).
  Decoded and re-encoded with `jpeg-js` under a 64 MB memory cap, so no metadata survives; stored at
  `avatars/<uid>/<random uuid>.jpg`; `svc.set_avatar(uid, path)` swaps the path, then the previous object is
  deleted through the Storage API.
- One stored size. imgproxy renditions are not used by X1: the 512 px object (about 50 KB) is served as is and
  `expo-image` caches it under the path. B58a records whether the stack still needs imgproxy (01's rows stay until
  then).
- A test uploads a JPEG that carries EXIF GPS and proves the stored object has no APP1 segment (08 PT-STO-03).

**X1-9 · Reading a photo (B58a; 02, 08 §6.4, §6.9).** `get-media-url(kind 'avatar', member_id, trip_id?)` answers
the member themself; a member for whom `private.in_ride_context(caller, member)` holds; with `trip_id`, a caller to
whom `search_trips` could return that trip of the member's (the same visibility check, in one private helper both
use: search is not a ride context on the server, 08 §6.4, so it needs its own branch); or a moderator on an open
report about the member (audited, B59). A blocked pair, a suspended caller, a suspended or banned owner, or anyone
else gets `not_found`. The function is rate-limited per caller like `search_trips` (08 AZ-12). The answer is
`{url (signed, 10 min), expires_at, cache_key}`. DTOs (`get_my_profile`, `get_person_card`, the trip's driver and
co-riders) gain `has_photo boolean` only; `avatar_path` leaves 02's client grant list and 02's "avatar signed-URL
handle" becomes `has_photo`.

**X1-10 · Removing a photo (B58a; 03 admin_remove_content, 05 M45).** `remove_avatar()` and
`admin_remove_content('profile_photo')` clear `avatar_path` at once (no new URL is issued) and queue the object's
deletion, which a job does through the Storage API within minutes. A nightly sweep deletes any object no profile
references and older than 1 h (sparing an upload in flight): a safety net, through the Storage API, never SQL on
`storage.objects`. An account deletion queues the photo the same way; its cars go with it (cascade). URLs already
signed live at most 10 minutes.

**X1-11 · Where the car and the photo show (APP-CONCEPT: ride contexts only).**
- The car: M26's driver row (model and colour; the plate per X1-2 for a confirmed passenger), M35 (as the board),
  M36's peek (05; its board draws none, built per 05), the share card. Never on a TripCard or a search row (03 as
  written).
- The photo: `Avatar` shows it wherever APP-CONCEPT's ride contexts show a person: search results (the driver on
  the TripCard, 05 M23, with `has_photo` on the row and X1-9's search branch), requests and invites (M13), the trip
  page (M26 driver and co-riders, M35, M36) and chat (M42); initials otherwise. The car is on the trip page and
  never on a search row (03, S0-58), so 02's `search_trips` line loses "car model/colour, plate_hint".

**X1-12 · One flag.** `features.vehicles` gates both the car and the photo; it is turned on only after B57 and B58
both pass G-X1 (B60).

**X1-13 · Boards.** M46 and M47 are built from 05's text and 07's components; their boards are drawn from the built
screens with `X` plates before G-X1 (S0-161), not now. M45 stands; "Remove photo" shows only when there is a photo.

**X1-14 · The model seed (B57a; 04 §7.6).** The builder is `tools/data/build-vehicle-models.ts` (tools are Node
TypeScript by rule, not the Python 04 names). The EPA (fueleconomy.gov) and ADEME (data.gouv.fr) downloads are not
reachable from the cloud sessions yet: until the student allows those hosts, the builder and its tests run on small
committed extracts, and the real seed waits. No consumption figure is typed by hand. The sources' licences are
checked and recorded in B57a.

**X1-15 · Logs.** No plate, photo path, signed URL or image byte in any log; B58a adds a test that reads the
functions' logs for them.

**X1-16 · Libraries (approved Mon 14 Dec 2026).** `expo-image`, `expo-image-picker`, `expo-image-manipulator` at
SDK 57's versions, the CAMERA permission (asked only on "Take a photo"; denied → the library only, 05 §10.3), and
`jpeg-js` as the Deno JPEG library: one ADR for X1's media stack, a licence line and a $0 cost row each. imgproxy is
not added. The student approved these on Mon 14 Dec 2026 (decisions log, the `deps` row "Also approved, on the same
terms"); `jpeg-js` is Claude's pick of "a Deno JPEG library" and gets its own ADR line, licence and $0 cost row. The
CAMERA permission changes 08's permission list and the manifest guard's list: B58b adds exactly that one
permission to both, as a critical change.

**X1-17 · Order.** B57a (cars, database, security-critical) → B57b (M46, M47, M19's car row, the car on M26 and
M35) → B58a (photo, database and functions, security-critical) → B58b (M45, photos in `Avatar`) → B59 (console,
after the console base) → B60. One migration PR in flight at a time. 08 is not edited by this pass (an 08 change is
a critical review): X1-1, X1-2, X1-8, X1-9 and X1-15's 08 lines go in with B57a and B58a, and X1-16's with B58b,
which are critical anyway. B57a also rewrites the lines this pass only points at: 02's `vehicles` grant, its
`search_trips` row and its pgTAP row for `get_trip_vehicle`, and 03 §7.1's share card row.

### DR checks on what the pass changes

- DR-1: M46's one primary action is "Add a car"; M47's is "Save"; M45 is a three-row sheet.
- DR-2: list rows, the sheet, chips and swatches are 07's components; the twelve swatches are tokens (X1-4).
- DR-3: M46 empty: one line and "Add a car"; the photo falls back to initials; errors follow S-ERR.
- DR-4: a long model name wraps on M46 and M35; a plate never wraps (seven characters at most).
- DR-5: checked on the built screens (S0-161).
- DR-6: swatches are 48 dp targets named by the colour ("Grey"); M45's rows are 56 dp.
- DR-7: a colour always shows its name (X1-4).
- DR-8: MDI `car`, `camera`, `image`, `delete-outline`, as the boards.
- DR-9: the crop has buttons as well as the pinch (2.5.7).
- DR-10: M46 is a list.
- DR-11: plain English; "My model isn't listed".
- DR-12: Help stays in Profile; X1 adds `limit_reached` and `vehicle_in_use` with their strings.
- DR-13: the plate and the photo stay in ride contexts (X1-2, X1-9, X1-11); no photo or car in a push.

- DR-14: no estimate or wallet frame on these screens.

Review round (Sonnet, the same day) led to: the photo on search rows (APP-CONCEPT), model and colour only before
acceptance (05 P4), the full plate in a confirmed passenger's share text, suspended owners hidden, the narrower
vehicle grant, no seat count on the car, 05's parameter name, and the CAMERA line of 08 planned in B58b. A
targeted check then led to: no plate at all outside the window, the rate limit on `get-media-url`, the lines B57a
rewrites, and the suspended-driver test.

### Second opinion

Sonnet 5.5, on the first draft (the same day), checked against `main`. Taken:
- X1-8: imgproxy left out; the SOF header read before decoding, a memory cap on `jpeg-js`, the server cap at
  1024 px, progressive and CMYK refused, the EXIF test.
- X1-9: `has_photo` only and `avatar_path` out of the client grant; the moderator's view.
- X1-10: the old object deleted on a swap through the Storage API, a quick queued delete on removal, the sweep only
  as a safety net and never by SQL; account deletion.
- X1-1: the two-digit mask kept, the CHECK on the normalised form, 08's example fixed.
- X1-2 and X1-9: blocked and suspended callers; `review_status` kept out of ride context.
- X1-6 and X1-7: a car edit never below booked seats; a car on a running trip cannot be deleted.
- X1-2: the full plate on a confirmed passenger's share text (after the review round; it was first not taken).
- X1-12: one flag, on after both parts. X1-15: the logging test.
Not taken: no photo on search rows. The review round showed APP-CONCEPT lists search results among the ride contexts
where the photo shows, so X1-9 gives search its own branch instead.

## X6 · Wallet in TEST MODE (B81), Thu 24 Dec 2026

**Not signed yet.** Claude (Sonnet) made the decisions below under the student's delegation and drew the missing
boards. Card B81 also asks for a 3-person mini hallway test, which needs people and is the student's. The payment
partner's hosted flow is still unknown; test mode uses our own MockWallet page, so no X6 step waits for it. Whether
X6 is built, in full or in a smaller form, is the student's call (due Sun 27 Dec); nothing below assumes either.

**Against:** `main` at `ab039f466`. The card's order (B81 after B80) is not met: this pass is written early so that the
decision can use it. It is re-read against `main` when B82 starts.

**Boards re-checked** (docs/design/screens): M27, M31, M40, M51, M52, M56 and C15. **Drawn by this pass** (07 §12.6 item 4,
S0-161: they had no artboard): M53, M54, M55, M55b, M56b (Android) and C16, C17 (web).

The domain, data, security and console design of X6 already exists (02 §6.12, 03 §3.19 and §4.11, 05 §5.I, 06 §9.15
to §9.17, 08 §10) and is not repeated here. This section holds only what was missing or did not agree.

**What was compared on the screens X6 adds to** (board against 05):
- M27 (Android): no price or balance line yet, and it still shows the request's expiry line, which S0-160 dropped. X6
  adds "Available $X (test)" and, when short, Top up.
- M31 (Android, with wallet): the TEST MODE strip, the title, the $0.80 (test) fee and both buttons agree; it still has
  a trip line under the title, which S0-111b removed.
- M40 (driver on Android, passenger on iOS): both show the money line; neither has the TEST MODE strip (the built
  screen adds it, X6-1); the passenger line says "Karim" where 05 says "Karim Haddad".
- M61: there is no board file; 05's text was read. Its settle-first wallet rows are replaced by X6-7.

**Owed on C16** (06 §9.16 asks for more than the board shows): the current share at the final roster, both members'
dispute counts, the booking timeline, the "How it's calculated" details locked at acceptance, the target time, the
amount field of Split, and the content of the Blocked releases tab.

**Owed in 08 §20.11** (a rule file, so not edited here): "a positive wallet balance (withdraw it)" and "a tombstone
id" for the wallet owner are replaced by X6-7; 08 §10.8's second-admin rule needs X6-7's system write-off named.

### What `main` already has

- The settings `features.wallet`, `wallet.enabled` and the other `wallet.*` keys are seeded (B03b, B11b), with the
  step-up on a `wallet.*` change (B45). B82 creates none of them.
- The `wallet.*` notification types are in the push catalogue (B13a). `profiles.is_demo` (W-3) and
  `private.assert_recent_sso` exist. The console's `MoneyText` already adds "(test)".
- `open_contest` refuses the subject `payment` (`not_available`) until X6. `booking_status` has no `awaiting_funds`
  and `payment_mode` holds only `none`.
- No wallet table, function, Edge Function, package or app screen exists. The seat price (X3, B69 to B71) is not on
  `main`: a hold is the locked price, so nothing from B84 on can work before it, and `admin_set_wallet_enabled(true)`
  is refused while pricing is off (06 §9.15).

### Decisions

**X6-1 · TEST MODE everywhere.** Every wallet screen and console wallet page carries the TEST MODE label or strip,
and every amount reads "(test)" (08 W-4, 05 §5.I, 06 R-14). The boards M51 and M52 show some amounts without the
suffix; the built screens add it. The visible English string is "TEST MODE" (as on the student's S0-132 boards);
« MODE TEST » in the older text names the same marker and is its French form.

**X6-2 · One shape for the wallet calls** (05 §5.I and 03 §4.11 differed; 02's names win):
- Amounts are `*_minor`, never `*_cents`. The switch is `enabled` (`wallet.enabled`), not `paid_rides_enabled`.
- `get_wallet_summary()` returns `{provider, enabled, currency, available_minor, held_minor, withdraw_pending_minor,
  balance_minor, limits {max_balance_minor, max_inflow_month_minor, inflow_this_month_minor}}`, where
  `balance_minor` is `available + held`, so M51's figure is computed by the server.
- `list_wallet_history(p_filter text default 'all', p_cursor text default null)`; `p_filter` is `all`, `topups`,
  `paid`, `earned`, `refunds` or `withdrawals`.
- `start_withdrawal`'s destination is 02's `withdrawal_method`: `bank_account`, not `bank`.
- M52 has no channel picker: the app sends `mock_card`.

**X6-3 · M55's filter** is one text button that opens a menu ("All entries"), not a row of pills (S0-131).

**X6-4 · Migrations.** The new enum values (`booking_status` `awaiting_funds`, `payment_mode` `wallet`) go in a
migration of their own, before any migration that uses them (PostgreSQL refuses a new enum value inside the
transaction that added it).

**X6-5 · Re-created functions** are the largest risk of X6. On `main` at `ee30de2e8`, the newest text of at least 63
functions tests for a `'confirmed'` seat; B84 must decide for each whether `awaiting_funds` belongs, and B84 to B86
also change `open_contest`, `admin_resolve_dispute`, the accept and cancel paths, `get_deletion_blockers`, deletion and
export. Each migration starts from the newest text of the function on `main`, changes only its own lines, and its
critique compares the two texts. The list is taken again by query when B84 starts. X7's instant booking (B90) takes
the same hold as B84, so it is checked with them if X6 is built first.

**X6-6 · The flags.** No build step (B82 to B87) turns a wallet flag on. The gate B88 does, for staging only:
- `features.wallet`: one reviewed migration creates the idempotent `private.enable_demo_wallet_flag()` (no grant), which
  sets the flag to true only where `app.env` is `staging`, and calls it. A new host runs its migrations before
  `app.env` is set, so `infra/scripts/deploy.sh` calls it again after setting `app.env`, as it does for the demo legal
  texts (#892). Its guard is narrower than theirs, which allows `staging` or `local`: local and production databases
  stay off;
- `wallet.enabled`: an admin turns it on in the console, through `admin_set_wallet_enabled`. No migration ever sets
  it. On staging this is the student's action, since Claude does not sign in as an admin there.

**X6-7 · Deleting an account with test money** (decided by Claude, Thu 24 Dec 2026). The student decided on Wed 23 Dec
that a test-wallet balance does not block deletion; this is how that is carried out. M61 shows the balance and says it
will be cancelled. The request moves no money. At completion, `svc.delete_account` does this, in its one transaction
and in this order. It comes after every seat the function ends itself (the automatic steps, then the seats still on an
arrived trip, each settled or scheduled by the normal booking rules) and before the profile is deleted:
1. **Holds.** Every hold not yet `settled` where the member is payer or payee is settled now. A `scheduled` hold is
   settled by its own rule without waiting for `release_at`; a `release_blocked` one, or one the limits now block, is
   tried once more. A hold that is `held` or `disputed`, or still blocked, goes back to the payer (`hold_return`,
   `ref_type` `hold`). A contest can be open here: the payee may be deleted while a passenger's seat is under contest,
   and either side during a `late_arrival` contest. The contest stays open for the marks and the booking's state only,
   and `admin_resolve_dispute` moves no money for a hold already `settled`.
2. **Pending withdrawal and top-up.** A `requested` withdrawal is failed (`withdrawal_fail`) and marked `cancelled`; a
   `pending` top-up is marked `cancelled`.
3. **Write-off.** If `user_available` is above zero, one `admin_adjust` journal moves all of it to `platform_writeoff`,
   with no actor (the system), the fixed reason `account_deleted`, `ref_type` `adjustment`, `ref_id` the
   `user_available` account's id and `idempotency_key` `sha256('account_deletion_writeoff' ‖ that id ‖ 1)`. It is
   exempt from the second-admin rule above US$20 (08 §10.8): `private.post_journal` posts it, not
   `admin_wallet_adjustment`, with no `wallet_adjustments` row. It writes one `audit_log` row,
   `wallet.deletion_writeoff` (that account id and the amount, no personal data). A zero balance posts no journal and
   writes no row.
4. **Close.** Every account of the member (available, held, withdraw pending, and receivable if one exists) is now at
   zero and gets `closed_at`. 02 §6.12.1's CHECK needs this before `owner_id` can become null.

Tests owed by the step that builds this (pgTAP):
- the payee is deleted with a passenger's contest open: the hold returns to the passenger, the payee's accounts close,
  and the later decision moves marks and no money;
- the payer is deleted during a `late_arrival` contest: their hold returns, then is written off, and the later
  decision settles the other passengers' holds and skips that one.

A provider event that arrives later for a cancelled top-up or withdrawal is stored as `ignored` and moves no money.
With a real provider, cancelling money is a legal question for go-live.

**X6-8 · If the student chooses the smaller version** (no top-up, no withdrawal, no payment disputes page):
- A contested no-show is still decided, by an admin, on the existing contest page. The money follows the booking's
  final state: `completed` pays the driver `price_final`, which is `min(locked price, share at the final roster)`, and
  returns the rest of the hold to the passenger; `no_show` pays the driver 100 % of `price_final`, the rest returned;
  `driver_no_show` or `cancelled_by_system` returns the whole hold. An interrupted trip takes release or refund only.
  No split.
- Each demo member's $20 is seeded as a balanced `topup_credit` journal (`ext_topup_clearing −2000`,
  `user_available +2000`, `ref_type` `topup` with a fixed seed id, key `sha256('seed_topup' ‖ account id ‖ 1)`), so the
  ledger still adds up. Maya's seeded balance changes from US$0 (02 §14.4 and the demo script, changed with that
  build).
- An uncontested "driver didn't come" still refunds the passenger after the 24 h window (DL-5).
- A short balance reads "Your balance is too low for this seat." (to the driver: "{{name}}'s balance is too low for
  this seat."), with no Top up link.
- X6-7 keeps steps 1, 3 and 4.

### The new boards

Drawn in the app's colours with Roboto and MDI glyphs from a throwaway HTML page (360 × 800 for the app,
1200 × 760 for the console), default state only. M53 Completed; M54 one hold; M55 grouped by week with the limits in
the footer (S0-132); M55b with the trip, the reference and Report a problem; M56b Completed with no account number;
C16 the Payment disputes tab with its decision panel; C17 a booking's two journals, both balanced, with the late
cancel split of DS-X6-2. Other states follow 05 §5.I and are checked on the built screens (S0-161): M53 also
Pending, Failed (Try again), Still pending and "Top-up not finished"; M56b also Pending and Failed (reversed); M54
and M55 empty ("No money is held.", "No entries yet.").

### DR checks on what the pass changes

- DR-1: M53 and M56b have one action, Done; M54 and M55 are lists with none.
- DR-2: rows, icon circles and the strip as on M51 and M52; no new colour or size.
- DR-7: a status is a word and an icon, not a colour.
- DR-9: nothing needs a drag.
- DR-11: plain English; no banned word seen on the boards.
- DR-13: names appear only for the other person of the member's own ride; no account, card or phone number.
- DR-14: TEST MODE on every board and "(test)" after every amount.
- DR-3 to DR-6 and DR-8 are checked on the built screens (S0-161).

A critique of the first draft (Thu 24 Dec 2026) led to X6-6 to X6-8 as they read now.
