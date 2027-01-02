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
- *As built Sun 27 Dec 2026 (B90 part 1; decisions log):* `publish_trip` takes the choice; a later change is `set_instant_booking`, not a key of `edit_trip`. Turning it off works with the flag off.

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
  *As built Sat 26 Dec 2026 (B91):* the lock screen reads "A ride matches a saved ride" (`push.saved_search`), not
  `push.trip_update`, since the member has no trip there.
  *As built Thu 24 Dec 2026 (B91 database part; decisions log):* matching is its own job,
  `saved-search-match`, every 5 minutes, not a step inside publishing: it looks at trips made since the ride was
  saved and in the last 24 h, and runs `search_trips` as the member, so search's rules are the ones applied; the
  search's own block is undone, so none of the member's searches are spent. A trip is therefore told within about
  5 minutes. `delete_saved_search` works with the flag off; saving the same ride again answers the saved one. The weekday and the window are read on the time search
  itself matches: the latest arrival to a campus, the departure from one (so M69 says "arrive by" to a campus).
  Like the home point (08 §20.11), a member's saved rides are removed as soon as the account's deletion is asked,
  and none can be added while it is scheduled; cancelling the deletion does not bring them back *(added Sat 26 Dec)*.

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
  `booking.cancelled_by_passenger`, `booking.removed_by_driver`, `booking.cancelled_by_system`, `booking.renewal_skipped`, `series_booking.ended`, `driver.at_pickup`,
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
  *As built Sat 26 Dec 2026 (B94; decisions log):* the town and village names are not a `places` kind but their own
  table, `private.place_names`, so no other reader of `places` changes; the answer still calls them `locality`.
  Names are also matched with hyphens and apostrophes folded, then by close spelling. No index is used: a search
  reads the whole list (about 2,100 rows once the towns are loaded).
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
*Amended Thu 24 Dec 2026 (B93; decisions log):* a step's migration leaves its key not editable; the B97 gate migration makes it editable and turns it on.
*Amended Sun 27 Dec 2026 (B97; decisions log):* the B97 migration comes before the gate and only makes built extras
editable; an admin turns them on from the console once the gate allows it, never a migration.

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
else gets `not_found`. The function is rate-limited per caller like `search_trips` (08 AZ-12).
*As built, Sun 27 Dec 2026 (B58):* the database side is `public.get_photo_path`, called with the caller's own token,
with the search limits on a counter of its own; the trip branch is `private.trip_open_to`, which `search_trips` will
use when it gains `has_photo`; the moderator branch comes with B59. A refused look-up answers null, so that it is
counted too, and the function says `not_found`. The answer is
`{url (signed, 10 min), expires_at, cache_key}`. DTOs (`get_my_profile`, `get_person_card`, the trip's driver and
co-riders) gain `has_photo boolean` only; `avatar_path` leaves 02's client grant list and 02's "avatar signed-URL
handle" becomes `has_photo`.
*Amended Sun 27 Dec 2026 (B59):* staff do not use the `avatar` kind. `get-media-url(kind 'report_photo', report_id)`
gives a moderator or admin the photo that report kept, not the member's current one, through `admin_get_report_photo`,
while the report is `open`, `in_review` or `escalated` (`invalid_state` after), never to a party to it, audited.

**X1-10 · Removing a photo (B58a; 03 admin_remove_content, 05 M45).** `remove_avatar()` and
`admin_remove_content('profile_photo')` clear `avatar_path` at once (no new URL is issued) and queue the object's
deletion, which a job does through the Storage API within minutes. A nightly sweep deletes any object no profile
references and older than 1 h (sparing an upload in flight): a safety net, through the Storage API, never SQL on
`storage.objects`. An account deletion queues the photo the same way; its cars go with it (cascade). URLs already
signed live at most 10 minutes.
*Amended Sun 27 Dec 2026 (B59):* an object a report's `evidence.photo_path` names is not deleted until that report is
(06 §9.3), after a removal or an account deletion included.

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
*Amended Sun 27 Dec 2026 (B58):* the photo has its own flag, `features.photos`, so the cars can be turned on before
the app has photo screens. Upload and links read it; removing a photo needs neither flag.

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

## X6 · Wallet in TEST MODE (B81), Thu 24 Dec 2026, brought to what was built on Sat 2 Jan 2027

**Not signed.** The design pass of 24 Dec was made by Claude (Sonnet) under the student's delegation and never
reached `main`. Card B81 also asks for a 3-person mini hallway test, which needs people: the signature is owed, and the
test is recorded as not done (the student, 26 Dec). The wallet was then built in a small form (balance, hold, pay, refund, history; [G-X6](../gates/G-X6.md),
which is a draft and has not passed), with `features.wallet` and `wallet.enabled` off. What follows is the part of the
pass that still holds, and says where the code differs. The card was not re-run.

**Boards drawn on 24 Dec** (07 §12.6 item 4, S0-161), default state only, in `docs/design/screens`: M53, M54, M55,
M55b, M56b (Android), C16 and C17 (web). They show the full design. Of these seven, only the held amounts (M54) and history (M55)
screens exist in the app (the Wallet screen, M51, is built too and already had a board); top-up (M53), the entry detail (M55b), withdrawal (M56b), Payment disputes (C16) and the
booking's journals (C17) are not built.

### Decisions, as they stand

**X6-1 · TEST MODE everywhere.** Every wallet screen and console wallet page carries the TEST MODE label or strip,
and every amount reads "(test)" (08 W-4, 05 §5.I, 06 R-14). The visible English string is "TEST MODE" (as on the
student's S0-132 boards); « MODE TEST » in the older text names the same marker.

**X6-2 · Call shapes.** Amounts are `*_minor`, never `*_cents`, and the only provider value is `mock`. As built,
`get_wallet_summary()` returns `eligible`, `paid_rides`, `available_minor`, `held_minor`, `currency` and `test_mode`
(no pending withdrawal, no limits), and `list_wallet_history(p_cursor)` takes no filter. The fuller summary and the top-up and withdrawal calls
are not built.

**X6-3 · M55's filter** as one text button that opens a menu (S0-131) is not built: the history is one list.

**X6-4 · Migrations.** A new enum value (`booking_status` `awaiting_funds`, `payment_mode` `wallet`) goes in a
migration of its own, before any migration that uses it. Neither value has been added: a hold is taken on a booked
seat, and a short balance refuses the booking with `insufficient_funds`.

**X6-6 · The flags.** `admin_set_wallet_enabled` turns paid rides on only when `features.pricing` and `features.wallet`
are on and the wallet checks are green. No migration turns `features.wallet` on or makes it editable, so how the gate
turns it on for staging is still to be built; `private.enable_demo_wallet_flag()`, which the pass proposed, does not
exist.

**X6-7 · Deleting an account with test money.** The student decided on Wed 23 Dec that a test-wallet balance does not
block deletion. As built (`private.wallet_close_member`, run before the profile is deleted): every hold of the member,
as payer or payee, that is not settled is settled by the booking's state (the driver's due share, or `price_final` or
the held amount, for a completed or no-show booking without one; otherwise nothing, so the money returns to the payer);
a balance left is moved to `platform_writeoff` by one `admin_adjust` journal with the reason `account_deleted`; then
the member's accounts are closed. A busy ledger refuses that member until the job's next run. There is no withdrawal
or top-up to cancel, since neither is built.

**X6-8 · The smaller version is what was built** (no top-up, no withdrawal, no payment disputes page). Each demo
member gets US$20.00 once, as a balanced `topup_credit` journal, when a hold first concerns them. The wallet holds
money only between two demo members.

Dropped from the pass: its list of what `main` had before the build, and X6-5 (the functions to re-create for
`awaiting_funds`, which was not added).
