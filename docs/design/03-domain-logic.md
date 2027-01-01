# CoUSJ design, section 03: domain logic, RPCs, state machines and jobs

**Status:** design v1, Sun 27 Sep 2026, written before any code.
**Precedence:** the brief (`00-brief-verbatim.md`) and its addendum (`00-brief-addendum-2026-10-07.md`, added Wed 7 Oct 2026) > `APP-CONCEPT.md` v2 > this section > `research/*` and `PLAN.md` v4. Where APP-CONCEPT is silent, this section decides and lists the decision in §0.3.
**Scope:** every server-side operation (Postgres `SECURITY DEFINER` RPC or Supabase Edge Function), every state machine, every scheduled job, and the concurrency and time rules they share. Table and column names follow the shared naming list; the data-model section owns the final names. Appendix A lists the columns this logic needs, so the data-model section can check them.
**Evidence tags:** [V] verified at the cited source (URLs in the Sources section at the end), [I] inferred, [U] unknown and to be checked in a spike.
**Integration pass (27 Sep 2026):** names in this file were aligned with section 02 (final data names) and section 06 (`admin_*` contracts); the decisions and the full old → new list are in `00-DESIGN-INDEX.md` §6 and §11. Appendix A is kept as the input it was; section 02 supersedes it.
**Student answers (28 Sep 2026):** `trip.publish_min_lead` 30 min (was 90), hence `request.expiry_before_departure` 15 min (was 60) and a pin's expiry at `needed_at − 15 min`; the cap of 2 paid trips per driver per day is confirmed (DL-11, DL-16, §1.6, §3.3, §3.4, §3.20, §4, §7.2, §8; index `## Student answers 28 Sep`).
**Hosting order (28 Sep 2026, Oracle first):** staging runs 24/7 on Oracle's A1, so the missed-daily-runs rule (`job_catch_up_daily`, T-JOB-3) is kept but marked "only if Azure" (§6, §8.8; index §10).
**Campus update (Fri 2 Oct 2026, S0-18 to S0-33):** v1 covers every USJ campus, so every trip, series, pin, search and match belongs to one campus and one direction (new DL-18); the single-campus setting `campus.multi_enabled` and its `single_campus_v1` refusal are retired (§1.6, §4.12); holidays resolve per campus (§3.2); the late-arrival geofence is the trip's own campus (§3.9, §3.10); in-app texts name the campus (§3.7, §3.20); search DTOs return no role or faculty and onboarding has no faculty or role step (§1.2, §4.1, §4.4); worked examples keep CST as the example campus (§7); new tests T-CAMP-1..10 and T-ONB-1 (§8.9); open questions OQ-9..OQ-13.
**Cross-check (Fri 2 Oct 2026):** OQ-9 and OQ-10 note that 02 now settles their data parts (reference point, not a gate; nullable geofence); OQ-12 and the `admin_upsert_campus` row (§4.12) follow 06 §9.7 (closing refused while future trips, series or open pins exist), pending 02 DQ-7.
**Identity rules, Fri 2 Oct 2026 (S0-34..S0-37):** new decision DL-19, the earned "Verified" mark (a successful trip with nothing bad since, derived at read time by 02 §5.5, members get only a boolean, staff see why), which retires S0-19's "USJ verified" on every member in the search returns of §4.4; §3.13 and §3.17 say which marks and sanctions remove it and that a lift does not restore it; names stay full in every ride context and are shortened only by the app on map chips and the stop list (S0-34, no RPC change); faculty stays off search results (S0-36); OQ-11 is settled by S0-37 (the role is stored for console totals only); new tests T-VER-1..10 (§8.10); §9 and the New names follow; new open question OQ-14 (a sanction lifted on appeal). Cross-check of the same day: §9 and §8.10 follow `BUILD-STEPS.md` (the `private.is_verified` stub from B26; T-VER-9 in B43, T-VER-7's X2 and X4 parts in B65 and B75); OQ-14 notes that 06 OQ-C11 is the same question; §4.1's onboarding note says OQ-11 is settled; the member-facing copy in the §7 worked examples uses the full name ("Karim Haddad accepted", S0-34).
**Verified as a milestone, Fri 2 Oct 2026 (S0-38):** the student clarified S0-35: "✓ Verified" is a milestone, like Instagram's check, not a score. DL-19 is rewritten: one completed ride, or one completed drive with at least one completed booking, earns the mark, which 02's `private.mark_verified` stores once in `profiles.verified_at` inside BK-6, BK-14 and TR-8 (§3.1, §3.5) and nothing ever clears: no-shows, late cancellations, late arrivals, reports and sanctions never remove it (§3.13, §3.17), nor does retention. §1.8 adds the `profiles` row as the last lock level; T-VER-1..10 are rewritten under the same ids (§8.10) and §9 follows (the reader from build step B26, the setter from B38); OQ-14 is withdrawn (a lift has nothing to restore); 02's `private.verified_state` is retired; New names follow.
**Live location in the core, Thu 8 Oct 2026 (S0-58):** the student moved the driver's live location, the campus arrival detection and the late-arrival marks from the X2 extra into the core (build steps B38a "Live sessions and sharing", B38b "Live ETAs and the pickup range", B38c "Arrival detection and late-arrival marks"); the refunds stay with the wallet (X6) and X2 keeps only the traffic adapter (§0.2, §9). Live sharing is a condition to offer rides: `publish_trip` needs a current `live_location@v2` consent in either direction (§4.2 step 11), there is no Stop or Pause mid-trip, and a withdrawal blocks future publishes (§3.16, §4.1 `record_consent`). Only the driver's own `start_trip` sets the new `trips.driver_started_at` and sends `trip.started`; the trip clock's start at `departure_at` sends nothing, so passengers keep "Ride hasn't started yet" until the tap, and a late tap is not penalised (TR-3, §4.7). The passenger's pickup shows as a 4-minute range, `max(pickup ETA, promised pickup) ± 2 min`, planned before Start trip and live after (§3.7). `features.live_location` is the core privacy kill switch, true from B38a (§1.6). DL-12, §3.9, §3.10, §3.13, §3.20, §6, §7.1, §7.5, §8.5 (new T-START-1..3) and §8.10 follow.

---

## 0. Reading guide

### 0.1 How to use this file
- §1 is binding for every function: the security template, caller checks, error model, idempotency, time, settings, events and lock order.
- §2 is the small money and price interface the core depends on (the pricing section owns the formula).
- §3 gives every state machine: states, transitions, who triggers them, guards and side effects. These tables are the source of truth for the pgTAP transition tests.
- §4 specifies every operation: inputs, auth, validation order, effects, errors, idempotency and notifications.
- §5 lists the race cases and how each is closed. §6 lists the pg_cron jobs. §7 gives the sequence diagrams. §8 lists the acceptance checks. §9 maps everything to the build order.

### 0.2 Build-order tags used in this file
| Tag | Meaning (APP-CONCEPT §5) |
|---|---|
| **P1** | Phase 1 foundations (identity, schema, outbox, routing rail) |
| **Core** | Phase 2 core |
| **X1 … X7** | Phase 4 extras 1–7 (X1 photo + car, X2 traffic provider (live location, arrival detection and late-arrival marks are Core since S0-58), X3 pricing, X4 ratings + reliability counts, X5 Urgence, X6 wallet, X7 comforts) |

Each operation and each state carries its tag. A tag above the current step means the code path exists behind a feature flag that is off (§1.6 `features.*`), never half-built.

### 0.3 Decisions taken in this section (APP-CONCEPT is silent or ambiguous)
| # | Decision | Why |
|---|---|---|
| DL-1 | « Absent » becomes available at **pickup time + 5 min** (APP-CONCEPT §2; applied literally by the integration pass). The driver's « I'm here » signal (tap or the `at_pickup` quick reply) is offered first and recorded, but not required; a mark without a prior « I'm here » shows as such on the dispute timeline | APP-CONCEPT: "available 5 min after the pickup time". The passenger is notified at the mark and can contest within 24 h, and the money stays held through that window (DL-4). **Decided by the critic pass (28 Sep 2026):** APP-CONCEPT's rule is final for v1 (fidelity); the stricter variant (« I'm here » required first) is recorded as a possible v2 change, not an open question |
| DL-2 | Once a booking is confirmed, its pickup time **never moves earlier automatically** (a later cancellation shortens the route, but pickups keep their promised time). Only an explicit driver edit can move it earlier, and that edit notifies and allows a free cancel | A passenger must never miss the car because someone else cancelled |
| DL-3 | "Cancel for free after an edit" lasts **until departure** of the edited occurrence. A stop insertion that moves an existing passenger's pickup by more than 5 min counts as an edit for that passenger | APP-CONCEPT: "every edit notifies… who may then cancel for free" |
| DL-4 | Release tiers after arrival: passenger confirms → now; clean driver tap or geofence → +60 min; anything weak (flags, auto-close, a pending late-arrival mark, a no-show) → +24 h | APP-CONCEPT "short contest window"; research 12 §0 (BlaBlaCar's 1 h) |
| DL-5 | A "driver didn't come" report refunds the passenger **after** the driver's 24 h contest window; the hold stays until then | The driver can contest within 24 h (APP-CONCEPT); returning early and clawing back later is impossible if the passenger spends it |
| DL-6 | Every local trip time (departure **and** latest arrival, one-off or series, and a passenger pin's needed time) is restricted to **05:00–22:59 Asia/Beirut** | Lebanon's DST transitions happen at local midnight (§1.5; the repeated hour is 23:00–23:59 on Sat 24 Oct 2026), so no trip time can ever be ambiguous or non-existent. The critic pass extended the rule to the latest arrival, which could otherwise land in the repeated hour |
| DL-7 | The hold stays at the **locked price**; the final charge `min(locked, share at the final roster)` is computed at settlement | APP-CONCEPT: "the hold is the maximum"; a later cancellation can raise the share back up to (never above) the locked price |
| DL-8 | A weekly (standing) booking is renewed **in the same transaction** that materialises the occurrence, before anyone else can see it | Standing passengers keep their seat; no race with new requests |
| DL-9 | A block cancels the two members' shared future bookings as **system** cancellations (no fee, no mark), logged for moderators | Safety first; the log stops drivers from using blocks to dodge late-cancel marks |
| DL-10 | Moderators warn and suspend; a **ban needs the admin role** | 05 §6.2 permission matrix; bans are irreversible in practice |
| DL-11 | A request or invite cannot be created within 15 min of departure (`request.expiry_before_departure`; student answer, 28 Sep 2026: was 60 min) | It would expire at once (APP-CONCEPT expiry rule) |
| DL-12 | Late arrival is measured by the geofence (Core since S0-58); without a geofence event, by the driver's « Arrived » tap; never by the passenger's tap | See OQ-1 |
| DL-13 | Accepting an invite re-quotes the route; if the detour grew by more than 5 min, or the time promise is newly broken, the invite becomes stale and the driver must re-invite | The driver decided on the old numbers |
| DL-14 | A standing booking covers **one weekday** of a series ("every Monday") | APP-CONCEPT's example; Mon/Wed/Fri = three standing bookings |
| DL-15 | The kill switch (wallet off) returns every open hold; bookings continue as free rides; withdrawals stay possible | Users must always be able to take their money out |
| DL-16 | **Publishing needs 30 min of lead** (`trip.publish_min_lead`; student answer, 28 Sep 2026: was 90 min), while an edit of an existing trip keeps the 15-min `trip.min_lead` (critic pass) | A request can only be created before `departure − 15 min` (DL-11) and search hides trips inside that window, so a trip published less than 15 min ahead could never be found or requested. 30 min leaves a 15-min request window; the settings registry keeps the lead above the request cut-off (30 > 15). A trip published less than 60 min ahead simply has no T−60 reminder (§3.20). The demo profile shortens both (2 min / 1 min) so a live demo can run request → accept → trip day in minutes |
| DL-17 | **Bulk operations push once per recipient** (critic pass): a series edit applied to its occurrences, a `series_future` cancel, a pause or end with `p_cancel_materialised`, a suspension, ban, block, deletion, holiday cancellation or the kill switch writes one inbox row per affected occurrence but at most **one push per recipient per operation** (`dedupe_key = '<operation>:<operation_id>:<recipient>'`) | No notification storm: a standing passenger of a Mon–Fri series edit gets one push, not five |
| DL-18 | **One campus per trip, no crossing** (campus update, Fri 2 Oct 2026). Every trip, series, passenger pin and request carries exactly one `campus_id` and one `trip_direction` (`to_campus` or `from_campus`); the other end is always the member's pin. Search, pin search, invites and requests only ever link a trip and a pin of the **same campus and direction**, even for campuses a few hundred metres apart (CSM, CSH and CIS on Rue de Damas). A trip's or series' campus never changes (§3.8). The person-level checks (the same need in PR-1, siblings in RQ-4, overlaps in §4.2 and §4.5, the daily limits) **ignore the campus**: one person cannot be on two outings at once, whatever the campus. Any number of campuses may be active at once; opening or closing one is configuration (`admin_upsert_campus`, §4.12) | APP-CONCEPT §1 and S0-30: home ↔ one USJ campus, both directions, no campus ↔ campus, no free destinations. S0-33: a passenger only joins trips drivers already make; a pin is seen only by drivers with a published trip of the same campus (§3.3), and no driver is ever dispatched |
| DL-19 | **"Verified" is a milestone: earned once, never given, kept for good** (identity rules, Fri 2 Oct 2026; S0-35 replaced S0-19's "USJ verified" on every member; S0-38, the same day, made it a milestone, like Instagram's check, not a score). A member, driver or passenger, has the mark once they have completed **one ride** or **one drive in which at least one passenger rode**, and keeps it. It is **stored once** in 02 §5.5's `profiles.verified_at`, set by `private.mark_verified` inside the transition that completes the booking or the trip and never cleared, and it reaches members only as the boolean `verified` (`private.is_verified(uid)`: `verified_at is not null`) beside the member's full name in search results, pin results, the trip page, requests and invites, the chat list and the person card, and on the member's own profile (02 §7.1). **Earning it:** as a passenger, a booking that enters `completed` (BK-6 from `report_arrival`, `confirm_arrival` or `job_auto_close`; BK-14 from `admin_resolve_dispute`) marks its passenger at that instant; as a driver, a trip occurrence that enters `completed` (TR-8, `job_complete_trips`) with **at least one booking in `completed`** marks its driver at the trip's `completed_at`. *(Amended Wed 16 Dec 2026, the student's decision, the pickup code (decisions log): only a booking **boarded by code** earns: the driver typed the 4-digit code the server made for that booking and showed only to its passenger (`submit_pickup_code`, BK-5, `bookings.pickup_code_at`). A passenger's completed booking earns the mark only if it was boarded by code, and a driver's completed trip only if at least one of its completed bookings was. A booking completed without the code (the passenger's own « I'm on board » or « I've arrived safely », the driver's « Picked up without code », or a confirmed seat closed by « Arrived » or the auto-close) completes as before and earns nothing; BK-14 to `completed` earns only for a booking boarded by code. The check sits in `private.mark_verified_all`, which every completing transition calls last.)* **Edge cases** (lettered as in S0-35's version, so earlier references still land): (a) **no dates are compared** any more, so S0-35's tie rule is gone; (b) a drive where every passenger was a no-show earns nothing (index OQ-ST-23, settled by S0-38), nor does a lapsed (TR-4), cancelled (TR-5) or interrupted (TR-7) trip; a passenger of an interrupted trip earns it only if BK-14 makes the booking `completed`; (c) **no reliability mark counts against it**, whatever its kind, role or status (`pending`, `disputed`, `confirmed` or `voided`); a `no_show` or `driver_no_show` booking simply does not earn it; (d) **timing:** a passenger's mark appears at arrival (BK-6), a driver's when the trip completes (TR-8: every booking final, every contest window closed, no open dispute), so the driver's completed bookings are final when they are counted; (e) **a lift has nothing to restore**, since no sanction removed the mark (OQ-14, withdrawn); (f) **late cancellations and late arrivals never remove it** (they stay X4 counts, §3.13), nor do reports, blocks, ratings (X4) or `cancelled_by_system` bookings; (g) the mark never depends on who looks, so **blocked pairs are unaffected** (DL-9); (h) **history:** the column is kept for the account's life, so the 12-month pseudonymisation of the trip that earned it and the purge of old marks and sanctions never touch it; account deletion deletes it with the profile, and a later sign-in starts a new account without it (§3.18); (i) the stored instant is the transition's own (the booking's `completed_at`, the resolution's instant, or the trip's `completed_at`), so a missing trip `arrived_at` no longer matters; (j) **warnings, suspensions and bans never remove it**, nor do `lift`, `remove_content` and `security_cancel` (moderation stays in §3.17); a suspended or banned member is out of every ride context anyway (02 §5.3), and staff accounts follow the same rule; (k) **set once:** a later qualifying completion changes nothing, and the helper is idempotent; (l) **a dispute after it is earned:** a payment contest (X6) that moves the earning booking out of `completed` (BK-12, then BK-14 to `cancelled_by_system`) does not clear it; (m) **nobody sets or removes it by hand:** no RPC, `admin_*` RPC or job other than the three transitions writes the column. **What shows:** before the first completed trip, nothing (no "New" tag, S0-35 kept); after it, "✓ Verified" for good. Members never see the date; staff see the date it was earned through section 06's `admin_get_user`. *(Withdrawn Fri 2 Oct 2026 (S0-38): S0-35's "latest successful trip with nothing bad at or after it", derived at read time by 02's `private.verified_state` from bookings, trips, confirmed no-shows and sanctions, with its tie rule, its lost-mark case, its lift rule (OQ-14) and its 12-month lapse.)* | APP-CONCEPT §2 What others see (S0-35, clarified by S0-38). A milestone stored once leaves nothing to keep in sync with contest windows, dispute decisions, sanctions or retention, and because nothing can remove it, the mark says nothing about another member's no-shows or sanctions |

---

## 1. Conventions (apply to every function)

### 1.1 Function kinds and the security template
| Kind | Schema | Callable by | Used for |
|---|---|---|---|
| **Client RPC** | `public` | `authenticated` only | Every state change a user makes. Called through PostgREST `/rpc/<name>` with a JSON body (POST only, never GET, so no argument lands in a URL or an access log) |
| **Service RPC** | `svc` (exposed to PostgREST, `usage` granted to `service_role` only) | Edge Functions holding the service key | Writing what only a server may compute: route quotes, outbox claims, wallet provider events, account deletion |
| **Internal** | `private` (not exposed) | Other functions and pg_cron (owner) | Helpers, jobs (`private.job_*`), invariants |
| **Edge Function** | Deno, `supabase/functions/<name>` | The app (JWT verified) or a provider (`wallet-webhook`, HMAC) | Anything that calls the outside world: OSRM, the traffic adapter, Expo Push, the MockWallet |

Template for every client RPC (the pgTAP suite checks it mechanically, §8.1 T-SEC-1..4):
```sql
create or replace function public.accept_ride_request(
  p_request_id uuid, p_route_quote_id uuid,
  p_ack_late_risk boolean default false, p_client_request_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''              -- every object is schema-qualified inside
as $$ ... $$;
revoke all on function public.accept_ride_request(uuid, uuid, boolean, uuid) from public, anon;
grant execute on function public.accept_ride_request(uuid, uuid, boolean, uuid) to authenticated;
```
- The caller is always `(select auth.uid())`. No RPC takes a user id for "me".
- Supabase grants `EXECUTE` on new `public` functions to `anon` and `authenticated` by default [I], so the `revoke` is mandatory; test T-SEC-2 lists every function in `public` and fails if `anon` can execute one.
- Clients have no `INSERT/UPDATE/DELETE` grant on any table whose rows change state (trips, trip_stops, ride_requests, bookings, wallet_*, arrival_events, reliability_events, ratings, disputes, moderation_actions). Reads go through RLS policies and views (data-model and security sections).
- Job functions take `p_now timestamptz default now()` so tests can move the clock; only the owner may execute them (research 12 §5.7: `now()` is frozen for the whole transaction [V]).

### 1.2 Caller checks (helpers in `private`)
| Helper | Passes when | Raises |
|---|---|---|
| `private.assert_active_member(uid)` | `profiles` row exists; not deleted or being deleted; the 18+ attestation and the current charter and privacy consents exist; no active suspension or ban. Nothing else: no faculty, role or badge is required (S0-19, S0-20; §4.1) | `account_inactive` with `detail.reason` ∈ `onboarding_incomplete`, `suspended`, `banned`, `deleting`, `deletion_scheduled` (a scheduled deletion with no trip running, B43) |
| `private.assert_not_deleted(uid)` | as above, but a suspended or banned member passes | `account_inactive` (`deleting`) |
| `private.assert_driver(uid)` | active member + a current licence-and-insurance attestation; from X3 on, a paid trip also needs a vehicle with a `vehicle_models` row | `driver_attestation_required`, `vehicle_required` |
| `private.has_role(uid, role)` | a live `user_roles` row (`moderator` or `admin`; admin implies moderator), on an active account with no deletion scheduled (B43: a scheduled account has no staff power) | — (boolean) |
| `private.is_blocked_between(a, b)` | a `blocks` row exists in either direction | — (boolean) |
| `private.is_trip_participant(uid, trip_id)` | the trip's driver, or the passenger of a booking of that trip in any state except `cancelled_*` more than 24 h ago | — (boolean) |
| `private.feature(name)` | `app_settings['features.<name>']` is true | — (boolean) |
| `private.wallet_on()` | `feature('wallet')` and `app_settings['wallet.enabled']` are both true (the step has shipped and the kill switch is on) | — (boolean) |

Suspended or banned members may still call: the privacy-centre reads, `get_deletion_blockers`, `export-my-data`, `delete-my-account`, `mark_notifications_read`, `start_withdrawal`, `open_contest` on their own past bookings, and the trip-day calls needed to finish a trip already in progress (`report_arrival`, `confirm_arrival`). *Amended Sat 28 Nov 2026 (B25; the student's answer of the same day in the chat, "Yes, their own data"):* also `list_notifications` and `get_unread_counts`, the inbox's reads beside `mark_notifications_read`, so they refuse no more than the table's own-rows policy does (the `public.notifications` row of `security/rls-matrix.yaml` reads own rows in any account state); like it, they refuse only a member being deleted (`assert_not_deleted`). The reason of a suspension or a ban is shown by M09, from `get_my_account_state` (05 M09), not by the inbox.

*Amended Sat 28 Nov 2026 (B26; the student's answer of the same day in the chat, "Yes, their own data"; decisions log):* the list also holds `get_my_profile` and `list_faculties`, which check only `assert_not_deleted`: the first reads the member's own data (T-VER-6: a suspended member still reads its own mark) and the second reference rows every member may already select, and a banned member can already export all of its data. *Amended Sat 26 Dec 2026 (B58):* `remove_avatar` too checks only `assert_not_deleted`, so a suspended or banned member, or one whose deletion is scheduled, can still take their own photo down (removal only, never a new photo; decided Sat 26 Dec 2026 under the student's delegation, decisions log).

### 1.3 Error model
- Raise with `using errcode = 'PTxxx', message = '<code>', detail = '<json>', hint = 'errors.<code>'`. PostgREST turns `PTxyz` into HTTP status `xyz` [V] and returns `code`, `message`, `details` and `hint` in the body [V]. The `message` is a stable machine code; the app maps `hint` to an English i18n string.
- Business outcomes that must still commit side effects (for example a notification) are **returned**, not raised: `{"outcome": "insufficient_funds", ...}`. A raise rolls back everything, including the outbox row.

| Code | HTTP | Meaning |
|---|---|---|
| `invalid_input` | 400 | A field fails validation; `detail = {"field": ..., "rule": ...}` |
| `horizon_exceeded` | 400 | Departure more than 7 days ahead, or less than the minimum lead |
| `promise_impossible` | 400 | The latest arrival is earlier than departure + the free-flow duration |
| `pin_out_of_area` | 400 | The pin is outside Lebanon's bounding box or not 1–100 km from the campus (04 §1.4, E11); `detail = {"field": "pin", "rule": "outside_lebanon"}` (or `too_close`, `too_far`), never a coordinate *(Amended Sat 28 Nov 2026 (B28 part 2a; decisions log))* |
| `reauth_required` | 401 | A step-up action without a fresh sign-in (§4.10) |
| `insufficient_funds` | 402 | (raised only by wallet-only calls; accept returns it as an outcome) |
| `account_inactive` | 403 | §1.2 |
| `driver_attestation_required`, `vehicle_required` | 403 | §1.2 |
| `forbidden` | 403 | The caller has the wrong role for an object it may see |
| `conversation_not_attached` | 409 | A staff read or removal of a report's conversation when the report has none (06 §9.3) *(Added Wed 23 Dec 2026 (B40): 06 named it)* |
| `involved_party` | 403 | A staff member acts on a report, contest or trip they are a party to: its reporter, the driver or a passenger of its trip (06 §5.3). Its target gets `self_action_forbidden`, an action on their own account *(Added Thu 17 Dec 2026 (B40 part 2): 06 §5.3 named it; the console's report actions raise it; Fri 18 Dec 2026 (B40 L1): so do the sanction RPCs, for a member the staff member filed a report about or shares a trip with, 06 §5.3)* |
| `mfa_required` | 403 | A staff RPC from a session that has not passed MFA (the JWT `aal` is not `aal2`) while `app.staff_mfa_required` is on (06 §4.5, §5.2) *(Added Tue 15 Dec 2026 (B19): 06 §10 named it; the matrix check reads this table)* |
| `not_found` | 404 | Missing, **or invisible to the caller** (blocked, not a participant). Never reveal a block |
| `invalid_state` | 409 | The object is not in a state that allows the call; `detail = {"state": ..., "allowed": [...]}` |
| `seat_unavailable`, `trip_full` | 409 | No free seat |
| `booking_conflict` | 409 | The caller already has an overlapping trip or booking |
| `live_consent_required` | 409 | No current `live_location` consent: publishing any trip (§4.2 step 11) and starting live sharing (§3.16); `detail = {"purpose": "live_location"}` *(Amended Sat 28 Nov 2026 (B28 part 2a; decisions log); 04 §1.4)* |
| `duplicate_request` | 409 | A pending request or invite already links this passenger and trip (also: a second rating for the same booking) |
| `price_changed` | 409 | The server price is higher than the one the app displayed; `detail = {"price_minor": ...}`; the app asks again (the passenger pays the price seen) |
| `route_changed`, `quote_expired` | 409 | Re-quote and try again (§3.7) |
| `version_conflict` | 409 | `update_trip` / `update_trip_series`: `p_expected_edit_seq` differs from the stored `edit_seq` (the driver edited on another device); `detail = {"edit_seq": ...}`. Same code as section 06's console RPCs |
| `late_risk_not_acknowledged` | 409 | The stop breaks the time promise; the driver must confirm |
| `late_fee_not_acknowledged` | 409 | A late cancel needs explicit confirmation; `detail = {"fee_minor": ..., "counts_as_late": true}` |
| `confirm_early_required` | 409 | « Arrived » is earlier than plausible; confirm to record it with a flag |
| `too_early`, `too_late` | 409 | Outside the allowed time window; `detail = {"opens_at": ...}` or `{"closed_at": ...}` |
| `wallet_disabled` | 409 | The wallet kill switch is off |
| `wallet_limit_exceeded` | 409 | `detail = {"limit": ..., "max_minor": ...}`, where `limit` is `balance`, `monthly_inflow` or `paid_trips_per_day` |
| `deletion_blocked` | 409 | `detail = {"blockers": [...]}` (§3.18) |
| `idempotency_key_reused` | 422 | The same `client_request_id` with different arguments |
| `limit_reached` | 409 | A cap on what a member may hold; `detail = {"max": ...}` (X1: a fourth active car; *added Thu 24 Dec 2026, B57 part 2*; X7: a sixth saved ride, B91) |
| `vehicle_in_use` | 409 | `delete_vehicle` while a ride not yet over, or a series not ended, uses the car; `detail = {"departure_at": ...}` (null when only a series holds it); `upsert_vehicle` changing that car's model or plate, `detail = {"rule": "identity"}` (X1; *added Thu 24 Dec 2026, B57 part 2*) |
| `rate_limited` | 429 | `detail = {"limit": ..., "retry_after_s": ...}` |
| `upstream_timeout` | 504 | An Edge Function's own call to the database ran out of its time limit (`search-trips`: its `search_trips` call, 2 s). Raised by a function, never by an RPC; the body has the same four fields (`code` `PT504`, `hint` `errors.upstream_timeout`) *(Added Thu 24 Dec 2026 (B101): the 24 Dec staging burst answered 500 `internal` for it)* |
| (Postgres `40P01` deadlock, `40001`) | 500 | The client retries with the **same** `client_request_id`; the lock order (§1.8) makes this rare |
| (Postgres `23P01` exclusion violation) | — | Never reaches the client: every RPC that inserts or moves a `trips` or `bookings` window catches `exclusion_violation` from the overlap constraints (02 §6.3.3, §6.4.5) and re-raises `booking_conflict` (409). Critic pass |

### 1.4 Idempotency
- Every client RPC that a double tap could repeat takes `p_client_request_id uuid` (the app makes a new UUID per user intent, reuses it on retries).
- `private.idem_begin(uid, rpc, key, args_json)`:
  1. `insert into idempotency_keys(user_id, key, rpc, args_hash) values (...) on conflict do nothing`;
  2. on conflict, it reads the row: same `args_hash` → returns the stored `response` (the call is a replay and does nothing else); different hash → `idempotency_key_reused`.
  3. A concurrent duplicate blocks on the unique index until the first transaction ends, then sees the stored response [I, standard unique-index behaviour].
- `private.idem_finish(uid, key, response)` stores the response before the function returns. Keys are purged after 7 days (§6).
- The key row is written in the **same transaction** as the work. A call that raises rolls its key back too, so a retry with the same key runs again. The "confirm the late fee" flow (§7.3) relies on this: the first call raises `late_fee_not_acknowledged`, the confirmed call reuses the key.
- A **returned** business outcome (`insufficient_funds`, `expired`, `unavailable`, `invite_stale`, `disputed`) is stored and final for that key: a replay returns it again. The app therefore reuses a key only for a network retry of the same tap, and makes a new key for the next deliberate attempt (for example "Accept" again after the passenger topped up). Critic pass.
- Device events (arrival, absent, at-pickup, boarded, confirm) carry `p_client_event_id uuid` instead, unique per `(booking_id, client_event_id)` in `arrival_events`, so an offline queue can replay them safely.
- Outgoing idempotency: every call to the wallet provider carries `sha256(op ‖ entity_id ‖ seq)` (10 §4.5); every outbox row carries a `dedupe_key` (§3.20).

### 1.5 Time rules
- **Storage:** every instant is `timestamptz` (stored as UTC). The database, PostgREST and the job roles run with `timezone = 'UTC'`. No function uses `current_date`, `localtime` or a session-dependent cast.
- **The business zone is `Asia/Beirut`** for everything local: series times, "today", holidays, the 05:00–22:59 window, peak-hour pricing windows, monthly wallet limits.
  - Local date: `(p_now at time zone 'Asia/Beirut')::date`.
  - Local wall time → instant: `(p_date + p_local_time) at time zone 'Asia/Beirut'` (a `timestamp` read as Beirut time gives the `timestamptz`).
  - Never add `interval 'N days'` to a `timestamptz` to mean "the same local time N days later"; convert to a local date first.
- **DST in Lebanon** (tzdata, checked on this machine and against timeanddate) [V]:
  - summer time ends **Sun 25 Oct 2026 at 00:00 EEST → Sat 24 Oct 23:00 EET**, so 23:00–23:59 on Sat 24 Oct happens twice;
  - it starts **Sun 28 Mar 2027 at 00:00 EET → 01:00 EEST**, so 00:00–00:59 that night does not exist.
  - Postgres reads an ambiguous local time as standard time and a non-existent one with the offset in force just before the jump [V]. DL-6 keeps every trip time in 05:00–22:59, so neither case can occur; the tests still cover them (§8.2 T-TIME-*).
  - Example: a Mon–Fri 07:25 series gives Fri 23 Oct 2026 = 04:25 UTC and Mon 26 Oct 2026 = 05:25 UTC; reminders follow each occurrence's own UTC instant.
  - **Government changes:** Lebanon has changed DST dates at short notice before [I]. Postgres uses its own compiled tzdata unless built with system tzdata [I, check the Supabase image in the P1 spike, U]. Mitigation: the nightly `dst-reanchor` job (§6) recomputes each future occurrence's instant from its series' local time and, if it moved, applies it as a system edit with notifications. The runbook says "upgrade the Postgres image, then run `private.job_dst_reanchor()`". *As built Wed 23 Dec 2026 (B29 part 3; decisions log):* the job recomputes from the occurrence's own wall time (`private.series_trip_times`, 02 §6.3.3), not the series' template, so a time the driver gave one date, or one made before a series edit, is kept. A move is a `system` edit: §3.8 steps 1 to 4, `trip.edited` to passengers and requesters (one push a member a run), none to the driver; a move `trips_no_overlap` refuses (after the run's other moves) is left and named in `job_runs`, and one onto a seat of the driver's own is made and named. An edit of either time re-anchors both.
- **pg_cron runs in GMT** unless `cron.timezone` is set [V]. Every schedule in §6 is written in UTC, and every job computes local time itself, so no job depends on that setting.
- **Device clocks are not trusted.** Device events store `client_ts` and `received_at`; the effective time is `least(coalesce(client_ts, received_at), received_at)` (a device can make an event look earlier, which only ever hurts its sender, never later). Contest windows start at `received_at`. *As built Tue 22 Dec 2026 (B38c part 2a):* an arrival's device time received more than `arrival.client_ts_trust_s` after its stamp is stored as null, so its effective time is the receipt (§3.9).
- The app shows times in Asia/Beirut whatever the device zone, labelled "Beirut time" when they differ [I].

### 1.6 Settings
- All tunables live in `app_settings(key, value jsonb, version, updated_by, updated_at, reason)`, changed only through `admin_update_settings` (section 06; audited, reason required). Read through `private.setting(key)`.
- The **legal** wallet ceilings are separate read-only rows (`wallet.legal.*`) that the admin cannot edit; product values are validated to be ≤ the legal ones.
- **Rule snapshot:** at acceptance, `bookings.rules_snapshot` stores the cancellation, no-show, late-arrival and release values in force. Every later rule on that booking reads the snapshot (research 10 §4.7: "rules read the version in force at the time of the booking").
- A **demo profile** (`app_settings['profile'] = 'demo'`) overrides the windows marked "demo" so the jury demo fits in minutes. A production config test fails if the demo profile is on.

| Key | Default | Demo | Used by |
|---|---|---|---|
| `features.vehicles` / `photos` / `live_location` / `live_traffic` / `pricing` / `impact` / `ratings` / `urgence` / `wallet` / `instant_booking` / `saved_searches` / `group_chat` / `notification_preferences` / `place_search` / `offline_card` / `admin_stats` | all `false` until their step ships, except `live_location`: since S0-58 the core's privacy kill switch, `true` from build step B38a; it gates live sharing (§3.16) and the `geofence` source (§4.7), the one stated exception to "Core never branches on flags" (05 §4.5) | — | §0.2 |
| `trip.publish_horizon` | 7 days | — | publish, materialise |
| `trip.publish_min_lead` | 30 min (student answer, 28 Sep 2026; was 90 min) (must stay > `request.expiry_before_departure`, 30 > 15; the settings registry refuses otherwise, except in the demo profile) | 2 min | publish, materialisation (DL-16) |
| `trip.min_lead` | 15 min | 2 min | `update_trip` (a moved departure) |
| `trip.local_time_window` | 05:00–22:59 | — | DL-6 (departure, latest arrival, pin time) |
| ~~`campus.multi_enabled`~~ | **Retired (campus update, Fri 2 Oct 2026, S0-30):** v1 runs every USJ campus, so nothing refuses a second active campus and `single_campus_v1` goes; the key is not created. The owners of 06 (AC-14, §9.7), 09 and BUILD-STEPS (B47's proof) remove it on their side | — | — |
| `trip.boarding_lead` | 15 min | — | §3.1 |
| `trip.pin_distance_km` | min 1, max 100 from the trip's campus point (`campuses.location` of `campus_id`) | — | publish, request, pin |
| `trip.max_promise_span` | 3 h (latest arrival − departure) | — | publish |
| `trip.pickup_dwell_s` | 60 | — | ETA maths §3.7 |
| `trip.auto_close_after` | planned arrival + 2 h | + 5 min | auto-close |
| `trip.arrival_reminder_after` | planned arrival + 30 min | + 1 min | auto-close |
| `request.expiry_before_departure` | 15 min (student answer, 28 Sep 2026; was 60 min) (must stay < `trip.publish_min_lead`: the registry runs the same pair check when either key changes) | 1 min | §3.4 (DL-11; also search filter E1) |
| `request.ttl` | 12 h | — | §3.4 |
| `request.max_pending_per_passenger` | 5 | — | create request |
| `request.max_created_per_day` | 20 | — | create request |
| `request.note_max_chars` | 200 | — | request, invite |
| `invite.max_pending_per_trip` | 8 | — | create invite |
| `invite.max_created_per_day` | 20 | — | create invite (new, B32 part 3a) |
| `invite.max_pending_per_passenger` | 5 | — | create invite (new, B32 part 3a: Claude's call, 18 Dec 2026) |
| `request.decline_cooldown_days` | 7 (at most 30 *as built Thu 24 Dec 2026, B43*: a declined request is deleted after 30 days) | — | create request, create invite (new, B32 part 3a; 08 §9.2) |
| `invite.max_detour_growth_s` | 300 | — | DL-13 |
| `match.time_window_min` | 30 | — | search |
| `match.corridor_radius_m` | 3000 | — | search prefilter |
| `match.max_detour_s` | 1200 | — | search |
| `match.refine_top_n` | 10 | — | search |
| `route.quote_ttl` | 10 min | — | §3.7 |
| `route.shift_notify_threshold_s` | 300 | — | DL-3 |
| `pin.max_open_per_passenger` | 5 | — | passenger pins |
| `cancel.passenger_late_before` | 2 h | — | §3.5 |
| `cancel.passenger_late_fee_pct` | 50 | — | §3.5 |
| `cancel.driver_late_before` | 12 h | — | §3.5 |
| `cancel.driver_reason_max_chars` | 140 | — | cancel |
| `cancel.grace_after_accept_min` | 0 | — | PLAN §9 WA11 |
| `noshow.absent_after_pickup` | 5 min | 1 min | DL-1 |
| `noshow.driver_report_after_pickup` | 15 min | 1 min | §3.11 |
| `contest.window` | 24 h | 3 min | §3.12 |
| `late.grace_s` / `late.full_refund_after_s` / `late.half_refund_pct` | 300 / 900 / 50 | — | §3.10 |
| `late.reevaluate_window` | 15 min | — | §3.10 |
| `release.t1_window` / `release.t2_window` | 60 min / 24 h | 1 min / 3 min | §3.9 |
| `arrival.too_early_floor_s` / `arrival.too_early_leg_factor` | 300 / 0.5 | — | §3.9 |
| `arrival.client_ts_trust_s` / `arrival.dwell_max_s` | 120 / 120 | — | §3.9, §4.7 (new, B38c part 2a; staff-visible) |
| `series.max_unfunded_renewals` | 2 | — | §3.6 |
| `series.renewal_funds_deadline` | 12 h before departure | — | §3.6 |
| `chat.read_only_after_trip` / `chat.read_only_after_cancel` / `chat.purge_after_trip` | 24 h / 2 h / 30 days (*as built Tue 15 Dec 2026, B35 part 1a: 168 h, a week, after S0-126; maxima 720 h / 168 h / 365 days*) | — | §3.15 |
| `chat.max_chars` / `chat.max_per_minute` | 1000 / 30 | — | send_message |
| `ratings.window` / `ratings.min_for_average` / `ratings.prompt_after_arrival` | 7 days / 3 / 30 min | — | §3.14 |
| `reliability.window` | 12 months (at most 12 *as built Thu 24 Dec 2026, B43*: marks are deleted after 12 months) | — | §3.13 |
| `moderation.suspend_days` / `moderation.ban_requires_admin` | [7, 30] / true | — | §3.17 |
| `moderation.involved_report_days` / `moderation.involved_ride_days` (staff, editable; *as built Fri 18 Dec 2026, B40 L1*) | 90 / 30 (the first at most 365 *as built Thu 24 Dec 2026, B43*: reports go 12 months after closing) | — | §4.9 `sanction_target`, 06 §5.3 |
| `moderation.denylist` (staff, editable; *as built, B35 part 2c*) | [] | — | 08 §9.4, send_message |
| `limits.trips_per_day` / `limits.reports_per_day` / `limits.exports_per_day` | 10 / 10 / 1 | — | rate limits |
| `limits.quotes_per_min` | 30 | — | `trip-quote` (§4.3; added Tue 15 Dec 2026, B15 part 3c) |
| `limits.uploads_per_day` | 10 | — | `begin_photo_upload`, a Beirut day (08 §14.2; added Thu 24 Dec 2026, B58; X1) |
| `limits.vehicle_saves_per_day` | 20 | — | `upsert_vehicle`, a Beirut day (08 §14.2; added Thu 24 Dec 2026, B57 part 2; X1) |
| `limits.price_reads_per_10min` | 120 | — | `get_trip_prices`, ten minutes, per member (x3-pricing-impact §4.1; added Sat 26 Dec 2026, B71; X3) |
| `limits.price_breakdowns_per_10min` | 60 | — | `get_trip_price_breakdown`, ten minutes, per member (x3-pricing-impact §4.1; added Sat 26 Dec 2026, B71; X3) |
| `limits.price_previews_per_10min` | 60 | — | `preview_seat_share`, ten minutes, per member; `admin_preview_seat_share`, per admin, counted apart (06 §9.12) (x3-pricing-impact §4.1; added Sat 26 Dec 2026, B71; X3) |
| `wallet.enabled` | false | true | kill switch §3.19 |
| `wallet.legal.max_balance_minor` / `wallet.legal.max_inflow_month_minor` | 300000 / 1000000 (US$3,000 / US$10,000, BD 13790 Art. 35) [V, 10 §1.3] | — | read-only |
| `wallet.max_balance_minor` / `wallet.max_inflow_month_minor` | = legal | — | limits |
| `wallet.topup_presets_minor` / `wallet.topup_min_minor` / `wallet.withdraw_min_minor` | [500, 1000, 2000] / 100 / 100 | — | top-up, withdrawal |
| `wallet.max_paid_trips_per_driver_day` | 2 (confirmed by the student, 28 Sep 2026; admin-configurable) | — | accept (PLAN PAY-12) |
| `wallet.step_up_max_age` | 10 min | — | withdrawal, deletion |
| `notify.quiet_hours` | 22:00–07:00, low-priority events only | — | §3.20 |
| `notify.max_attempts` | 6 | — | §3.20 |

*As built Sun 27 Dec 2026 (B97; 20261225363200):* `features.admin_stats`, `notification_preferences`, `offline_card` and `place_search` are editable from the console and still `false`. `group_chat`, `instant_booking` and `saved_searches` stay read-only until what they owe is done.

*As built Mon 28 Dec 2026 (B91; 20261225368300):* `features.saved_searches` is editable too and still `false`; turning it on waits for the privacy notice that names saved rides. `group_chat` and `instant_booking` stay read-only.

### 1.7 Events: outbox, in-app inbox, audit, realtime
Every state change calls, inside its own transaction:
- `private.emit(event_type, recipient_id, ctx jsonb, dedupe_key, not_before default now(), push_key default null)`:
  1. inserts the in-app `notifications` row (the source of truth; its text may name people, because only the recipient reads it);
  2. if the catalogue (§3.20) says "push" for that event and the recipient has a push token, inserts a `notification_outbox` row with a **generic** lock-screen text key and `unique(dedupe_key)`;
  3. never emits to the actor about their own action, and never emits to a member who has blocked the actor (they get no push about that person), except a staff event (`staff.*`): a staff member cannot mute those (06 §12), so an admin who blocked the member who filed a report, opened a dispute or granted a role still gets the alert (*amended Wed 23 Dec 2026, B41 staff-alert gap; decisions log*).
  *Amended Thu 24 Dec 2026 (B36; decisions log): the block mute does not apply to `trip.route_changed` (DL-3, §3.7 step 2) or `request.auto_withdrawn` (RQ-4). They are news about the recipient's own booking or request, whose actor may be another passenger or another trip's driver; muting hid a moved pickup and its free cancel. Their `ctx` names only the recipient's own trip, booking or request and that trip's driver, never the actor, and the push text is generic. Every other event except `staff.*` stays muted, and no one is told about their own action.*
  *Amended Fri 13 Nov 2026 (B13a review round 1): this signature has no operation key, so the inbox row and the outbox row share `dedupe_key`, and DL-17's one push per recipient per bulk operation (§3.20 "Bulk operations", T-OUT-5) cannot be expressed yet. B36, the first step with a bulk operation, adds the operation key to `private.emit` in a forward migration (drop and recreate, with its revoke and the B11b and generated tests that name the signature) and proves T-OUT-5.*
  *Amended Tue 15 Dec 2026 (B36 part 3c; decisions log): `push_key` is that operation key, DL-17's `'<operation>:<operation_id>:<recipient>'`. The inbox row stays deduped by `dedupe_key`; the outbox row is deduped by `coalesce(push_key, dedupe_key, 'notification:' || id)`, so one operation gives a member one push. A key over 200 characters, or one that does not end with `':'` and the recipient's id after at least one character, is `invalid_input` (`push_key`), so a caller's mistake can never let one member's push swallow another's.*
- `private.audit(actor, action, entity, entity_id, diff jsonb, reason)` for every moderation, admin, money, role, consent, export and deletion action (append-only `audit_log`), and a published trip (`trip.publish`; *Amended Sat 28 Nov 2026 (B28 part 2a; decisions log), suggested, waits for the student, doc item 15*), and an accepted booking (`booking.create` {trip_id}; *Amended Tue 1 Dec 2026 (B33 part 2b; decisions log), suggested, waits for the student, doc item 21 (i)*).
- `private.broadcast(topic, event, payload)` sends a status-only Realtime message (`user:<uid>`, `trip:<trip_id>`) so open screens refresh; never a coordinate (the realtime section owns topics and policies).

### 1.8 Lock order and isolation
- Isolation stays at Postgres' default **READ COMMITTED**, with explicit row locks. Nothing relies on SERIALIZABLE.
- **Global lock order.** Every function takes locks in this order, and in ascending id order within one level:
  1. the `app_settings` row `wallet.enabled` (`FOR SHARE`; the kill switch takes `FOR UPDATE`), wallet paths only;
  2. `trip_series`;
  3. `trips`;
  4. a per-user transaction advisory lock, `pg_advisory_xact_lock(private.lock_key('user', uid))`, for every member whose bookings or requests the call may change (the passenger in an accept, the member in a deletion);
  5. `passenger_requests`, then `ride_requests`;
  6. `series_bookings`, then `bookings`, then the booking's `private.pickup_codes` row (*added Wed 16 Dec 2026*, `submit_pickup_code`);
     *As built Wed 9 Dec 2026 (B35 part 1a; decisions log):* `conversations` sit after `bookings` and before `trip_stops` (6½): the booking triggers update a thread inside the booking's transaction, and `send_message` (part 2a) locks only its conversation, `FOR UPDATE`.
  7. `trip_stops`;
  8. `wallet_accounts` (ascending `id`), then `wallet_holds`;
  9. `disputes`, `reliability_events`;
  10. `profiles`, only to record the Verified milestone (`private.mark_verified`, DL-19; S0-38): last in the transaction, ascending `id` (a job or a trip-level arrival collects the members it marks and marks them at the end).
  *As built Sun 27 Dec 2026 (B43):* the audit chain's one transaction lock (`private.audit`, held to the end of the transaction) comes after every level above and after the rows a call's own deletes and updates lock: a call that writes audit rows does so after its own row locks (a deletion writes its audit rows after its last delete). The rule for the next author: **take every row lock and send every `private.emit` before the first audit row** (an emit takes a key share on the recipient's row, so audit-then-emit meets a call that holds that row and wants the chain: proved with two sessions on the deletion of an admin, `tools/races/b33-races.int.test.ts`; the calls that still audit and then emit, a fail-closed retry, are listed in the note `b43-lock-rule`). A job that runs several audited calls in one transaction holds the chain from the second call on, so it waits for a lock only briefly (`lock_timeout`, shorter than `deadlock_timeout`, so the job is never the victim and the other call rarely is) or commits between calls: `private.job_complete_deletions` does the first. The same rule is in the comment on `private.audit`.
  *As built Wed 23 Dec 2026 (B39):* the word filter's per-member advisory lock, `private.lock_key('filter', uid)`, comes after every level a call holds (`send_message`: its conversation; the request and invite calls: the trip and the user lock), and its holder waits for none of those levels.
- A function that discovers it needs a lock of an earlier level after a later one (for example a job that starts from bookings) first collects the ids without locking, then locks from level 1 down and re-checks every state it read.
- Jobs use `FOR UPDATE SKIP LOCKED` on their work rows (Postgres: suitable "with multiple consumers accessing a queue-like table" [V]) and re-check the state after the lock.

---

## 2. The price and money interface the core uses

The pricing section owns the formula (APP-CONCEPT §2: trip energy cost ÷ (passengers + 0.5), US$1.00 minimum per paid seat, rounded down to US$0.05, never above the full-cost legal ceiling, lower-only driver override). This section only needs these functions and rules:

| Function (pricing section confirms the name) | Returns |
|---|---|
| `private.seat_price(p_trip_id uuid, p_passengers int)` | `(amount_minor bigint, currency 'USD', fuel_price_id, electricity_price_id, pricing_settings_version, breakdown jsonb)`: the price of **one** seat when `p_passengers` paid seats are taken, after the driver's cap or « free » and after the legal ceiling. `0` = free |

| Amount | Rule | When |
|---|---|---|
| `price_seen_minor` | `seat_price(trip, active_seats + 1)` at the moment the passenger requests (or the driver invites) | stored on `ride_requests` |
| `price_locked_minor` | `min(price_seen_minor, seat_price(trip, active_seats_after_accept))` | acceptance; the hold amount (DL-7) |
| `price_final_minor` | `min(price_locked_minor, seat_price(trip, n_final))`, where `n_final = trips.final_paid_seats`, frozen once when the trip reaches `arrived`: the bookings then in `completed` or `no_show` (late-cancelled and driver-no-show bookings do not count). Later disputes never change it, so every booking of the trip settles on the same roster | settlement |
| Late-cancel fee | `floor_to_5(price_current × 50 %)`, where `price_current = min(price_locked, seat_price(trip, active_seats including the canceller))` | passenger cancel < 2 h |
| Late-arrival driver share | `> 5 min`: `floor_to_5(price_final × 50 %)`; `> 15 min`: 0 | settlement |
| No-show | 100 % of `price_final` | settlement |

*Amended Thu 24 Dec 2026 (B68, `x3-pricing-impact.md` §3.3), the `price_final_minor` row:* `n_final` also counts the seats `disputed` when the trip stops running; it is frozen at an interruption too; a seat it never counted, resolved as paid later, takes at most what the trip's ceiling and energy cost leave.

`floor_to_5(x) = floor(x / 5) * 5` in cents (US$0.05 steps). Amounts are `bigint` cents, never floats. When `features.pricing` is off, every price is 0 and no hold is ever placed. When `features.wallet` or `wallet.enabled` is off, prices are shown as indicative ("no payment in the app") and no money moves (`bookings.payment_mode = 'none'`).

---

## 3. State machines

Every transition below is implemented in exactly one function (named in the "Trigger" column), runs under the locks of §1.8, and is covered by a pgTAP transition test (§8). An illegal transition raises `invalid_state` with the current state in `detail`. "Active booking" means a booking in `awaiting_funds`, `confirmed` or `boarded`.

### 3.1 Trip occurrence (`trips.status`)

```
                 publish_trip / job_materialise_series
                              │
                              ▼
   cancel_trip ◄────────  scheduled  ──── T−15 and ≥1 active booking ───►  boarding
   admin / system             │  │                                          │    │
        │                     │  └── departure, 0 active bookings ──► lapsed ◄───┘ (same rule)
        ▼                     │                                          │
    cancelled ◄───────────────┼──────────── start_trip (≥ T−15) or ──────┘
        ▲                     │             departure with ≥1 active booking
        │ interrupt_trip      ▼
        └────────────── in_progress ── last on-board booking arrives / auto-close ──► arrived
                                                                                        │
                                   every booking final, windows closed, no open dispute ▼
                                                                                    completed
```

| State | Meaning | Tag |
|---|---|---|
| `scheduled` | Published or materialised. Searchable, for its own campus and direction only (DL-18), while a seat is free, the departure is more than 15 min away (`request.expiry_before_departure`, DL-11) and the viewer is not blocked | Core |
| `boarding` | From `departure_at − 15 min`, when at least one booking is active. « I'm here », boarding marks and `start_trip` (which opens live sharing, §3.16) are allowed | Core |
| `in_progress` | The driver started, or the departure time passed with an active booking | Core |
| `arrived` | The car reached the trip's campus (to) or the last drop-off (from), or the trip was auto-closed. The paid roster is frozen (`final_paid_seats`), ratings open, settlement windows start | Core |
| `completed` | Every booking final, every contest window closed, no open dispute, every hold settled | Core |
| `cancelled` | Cancelled before starting, or interrupted | Core |
| `lapsed` | The departure passed with no active booking (nothing happened; no marks) | Core |

| # | From → To | Trigger (actor) | Guard | Side effects |
|---|---|---|---|---|
| TR-1 | ∅ → `scheduled` | `publish_trip` (driver) · `private.job_materialise_series` (system) | §4.2 validation; for materialisation §3.2 | `campus_id` and `direction` fixed for the trip's life (DL-18); stops `origin` + the trip's campus (or the campus + `destination`), the campus stop at `campuses.location` (OQ-9); route from the publish quote (or the series template); for a series, standing bookings renewed in the same transaction (§3.6); `trip.materialised` in-app to the driver (materialisation only) |
| TR-2 | `scheduled` → `boarding` | `private.job_advance_trips` | `now ≥ departure_at − boarding_lead` and ≥ 1 active booking | Broadcast. The T−15 reminder is sent by the reminder scan, not by this transition (§3.20) |
| TR-3 | `scheduled`/`boarding` → `in_progress` | `start_trip` (driver, from `departure_at − 15 min`) · `job_advance_trips` at `departure_at` | ≥ 1 active booking | `started_at`. **Only the driver's `start_trip`** sets `driver_started_at` (once) and sends `trip.started` to active passengers (push, dedupe per trip); the app then opens live sharing (§3.16). The clock's advance at `departure_at` sends nothing, so passengers keep "Ride hasn't started yet" until the driver taps. A driver who taps after the clock started the trip gets the same `driver_started_at`, push and sharing with no state change, and no penalty: only the arrival promise counts (§3.10) *(amended Thu 8 Oct 2026, S0-58)* |
| TR-4 | `scheduled`/`boarding` → `lapsed` | `job_advance_trips` | `now ≥ departure_at` and 0 active bookings | Pending requests and invites → `expired`; nothing else |
| TR-5 | `scheduled`/`boarding` → `cancelled` | `cancel_trip` (driver) · `admin_security_cancel` (moderator, section 06) · moderation, deletion, holiday, attestation revoked (system) | Not yet `in_progress` | Active bookings → `cancelled_by_driver` (driver-initiated) or `cancelled_by_system`; holds returned in full; one `late_cancel` reliability event (role `driver`) if driver-initiated, `now > departure_at − 12 h`, ≥ 1 active booking and the reason is not `holiday` on a `holidays` date of the trip's campus (§3.2); pending requests and invites → `cancelled`; live session ended; conversations read-only at `now + 2 h`; `trip.cancelled` to passengers and requesters (push) with the driver's short reason when late |
| TR-6 | `in_progress` → `arrived` | `report_arrival` (driver: tap or geofence) · `confirm_arrival` (the last passenger, only on a trip the driver started: `driver_started_at` set) · `private.job_auto_close` | No booking left in `confirmed`/`boarded` after the event | `arrived_at`, `arrival_source`; `final_paid_seats` frozen; late evaluation (§3.10); settlement per booking (§3.9); ratings open (X4); live session ended; chat `read_only_at = arrived_at + 24 h` (*as built Tue 15 Dec 2026, B35: `arrived_at + chat.read_only_after_trip`, a week since S0-126; B38 reads the setting*) |
| TR-7 | `in_progress` → `cancelled` | `interrupt_trip` (driver) | Reason ∈ `breakdown`, `accident`, `emergency`, `other`; not when no seat is on board and one is `completed` | `other`: on-board bookings → `cancelled_by_driver` (full refund) + `late_cancel` (role `driver`); the other three: on-board bookings → `disputed` (admin decides the money, no automatic mark), and the app opens the Urgence screen for `accident`/`emergency`; live session ended (`trip_cancelled`); a seat already `completed` stays so, and its passenger and the driver still read `get_trip_wrap_up` |
| TR-8 | `arrived` → `completed` | `private.job_complete_trips` | Every booking in a terminal state, no open dispute, every hold `settled` (or no hold), `now ≥ arrived_at + contest.window` | `completed_at`; impact figures frozen (X3); chat purge date fixed at `arrived_at + 30 days`; with ≥ 1 `completed` booking boarded by code (*since Wed 16 Dec 2026*, the pickup code), the driver's Verified milestone, `private.mark_verified(driver_id, completed_at)` (DL-19; a trip whose every passenger was a no-show, or whose seats were all completed without the code, earns nothing) |

Edits allowed per state are in §3.8. Nothing may change a trip in `arrived`, `completed`, `cancelled` or `lapsed` except the jobs and the admin dispute tools. A trip whose passengers are all `no_show`/`driver_no_show` arrives through the driver's « Arrived » (with no booking list) or the auto-close.

### 3.2 Trip series (`trip_series.status`) and materialisation

| State | Meaning |
|---|---|
| `active` | Occurrences are materialised as their departure comes within 7 days |
| `paused` | Nothing is materialised until `paused_until` (or a resume); standing bookings are paused too |
| `ended` | No more occurrences; standing bookings ended |

| # | From → To | Trigger | Side effects |
|---|---|---|---|
| SE-1 | ∅ → `active` | `publish_trip` with `p_repeat` | Immediate materialisation of every date inside the horizon |
| SE-2 | `active` → `paused` | `pause_trip_series` (driver) · a suspension of the driver (system, `paused_until` = suspension end) | Standing bookings → `paused`. Already-materialised occurrences stay unless `p_cancel_materialised = true` (then TR-5 per occurrence, normal late rules) |
| SE-3 | `paused` → `active` | `resume_trip_series` · `job_materialise_series` once `paused_until` has passed · suspension lifted | Standing bookings → `active`; the next materialisation renews them |
| SE-4 | `active`/`paused` → `ended` | `end_trip_series` (driver) · `ends_on` passed (job) · ban, deletion, attestation revoked (system) | Standing bookings → `ended`; materialised occurrences as SE-2 |

A new occurrence appears **as soon as its departure is within 7 days** (APP-CONCEPT "up to 7 days ahead"). The job runs hourly, so each occurrence appears at most one hour after it enters the horizon, which is how "repeating trips create next week's occurrences automatically".

*(As built Wed 23 Dec 2026, B29: each series runs in its own block, and the run's `job_runs.error` names the first 20 failures as `<series>: <SQLSTATE>`, then `+N more`, so it always fits the column's 1000 characters. `auto-close` (per trip) and `moderation-expiry` (per member, SQLSTATE only) are cut the same way.)*

**Materialisation algorithm** (`private.job_materialise_series(p_now)`, hourly, plus inline at SE-1 and SE-3):

*As built (Thu 24 Dec 2026, issue #785): `materialise_series` itself locks the series row `FOR NO KEY UPDATE`, so its own lock never blocks a driver's cancel (`FOR KEY SHARE`). The hourly job's cursor takes `FOR NO KEY UPDATE SKIP LOCKED` for the same reason.*
```sql
for s in select * from public.trip_series
          where status = 'active'
             or (status = 'paused' and paused_until is not null
                 and paused_until <= (p_now at time zone tz)::date)   -- SE-3 on the fly
          order by id
          for no key update skip locked loop
  v_last := null;
  if s.status = 'paused' then                                          -- SE-3: the pause date has passed
    update public.trip_series set status = 'active', paused_until = null where id = s.id;
    perform private.resume_series_bookings(s.id);                      -- SB-3, before any renewal below
  end if;
  for d in select g::date from generate_series(
             greatest(s.starts_on, (p_now at time zone s.tz)::date),
             least(coalesce(s.ends_on, 'infinity'::date),
                   ((p_now + private.setting_interval('trip.publish_horizon')) at time zone s.tz)::date),
             interval '1 day') g loop
    continue when not (extract(isodow from d)::int = any (s.weekdays));
    v_dep := (d + s.local_departure_time) at time zone s.tz;          -- DST-safe (§1.5, DL-6)
    continue when v_dep <= p_now + private.setting_interval('trip.publish_min_lead')   -- DL-16
               or v_dep >  p_now + private.setting_interval('trip.publish_horizon');
    continue when exists (select 1 from public.trip_series_exceptions x
                           where x.series_id = s.id and x.local_date = d and x.kind = 'skip');
    if s.skip_holidays and private.is_holiday(d, s.campus_id)
       and not exists (select 1 from public.trip_series_exceptions x
                       where x.series_id = s.id and x.local_date = d and x.kind = 'holiday_override') then
      insert into public.trip_series_exceptions(series_id, local_date, kind)
        values (s.id, d, 'holiday_skip') on conflict do nothing;       -- driver and standing passengers told once, in-app
      continue;
    end if;
    if private.user_has_overlap(s.driver_id, v_dep, v_dep + make_interval(secs => s.route_duration_s)) then
      insert into public.trip_series_exceptions(series_id, local_date, kind)
        values (s.id, d, 'conflict_skip') on conflict do nothing;      -- driver told in-app
      continue;
    end if;
    insert into public.trips(series_id, occurrence_date, driver_id, campus_id, direction,
                             departure_at, latest_arrival_at, status /* , … */)
      values (s.id, d, s.driver_id, s.campus_id, s.direction, v_dep,     -- the series' campus, always (DL-18)
              case when s.local_latest_arrival_time is null then null
                   else (d + s.local_latest_arrival_time) at time zone s.tz end,
              'scheduled' /* , … */)
      on conflict (series_id, occurrence_date) do nothing
      returning id into v_trip;
    continue when v_trip is null;                                      -- already materialised: idempotent
    perform private.copy_series_route(s.id, v_trip);                   -- origin/campus stops + base route
    perform private.renew_series_bookings(v_trip, p_now);              -- §3.6, same transaction (DL-8); added by B37
                                                                       -- (B29 ships the job without this line)
    v_last := d;
  end loop;
  if v_last is not null then
    update public.trip_series set materialised_through = greatest(materialised_through, v_last) where id = s.id;
  end if;
end loop;
```
- `private.is_holiday(d, campus)` reads `holidays` (the campus's row or an all-campus row): true when a row exists for `local_date = d` with `campus_id = s.campus_id` (that campus only) or `campus_id is null` (every campus). A closure of one campus therefore never skips a series to another campus on the same date (T-CAMP-3). Seed: the Lebanese public holidays and the official USJ 2026-27 calendar (research 02 §4: the Christmas and New Year congé Thu 24 Dec 2026 – Sun 3 Jan 2027, Wed 6 Jan 2027 Armenian Christmas, Tue 9 Feb 2027 Saint Maron, 10–11 Mar 2027 Eid al-Fitr "to be confirmed", and the rest of the year) [V, 02 §4.1]. "Pas de cours" days (Thu 7 – Sat 16 Jan 2027) and exam weeks are **not** holidays: offices are open and PSG staff still commute (OQ-4). Lunar dates are entered with `confirmed = false` and corrected by an admin when announced. *As built Wed 9 Dec 2026 (B23 part b1; decisions log): the seed holds the days research 02 §4.1 read, Sun 1 Nov 2026 to Thu 11 Mar 2027; the rest of 2026-27 waits for the console (B44) or a later seed pass, and a series skips no later holiday until then. `is_holiday` takes the Beirut local date; an unconfirmed day counts.* The national holidays and the university-wide USJ calendar are seeded with `campus_id = null` (every campus); a date that only one campus closes is a row with that campus's `campus_id`.
- **A holiday added after materialisation** (`admin_upsert_holiday`): occurrences on that date **of that campus**, in either direction (every campus when `campus_id` is null), with no active booking are cancelled (reason `holiday`, no mark); occurrences with bookings stay, and their drivers get `trip.holiday_prompt` (in-app: "[date] is now a holiday at [campus short name]: keep or cancel your trip?", for example "… a holiday at CST Mar Roukoz …", or "… a holiday at every USJ campus …" for a null row). Trips to other campuses on that date are untouched (T-CAMP-4). A cancel with reason `holiday` on a holiday date **of the trip's campus** carries no late mark.
- **Series edits** (`update_trip_series`) change future materialisation; with `p_apply_to_materialised = true`, the same patch runs through the `update_trip` logic on each future materialised occurrence in one transaction (all or nothing).
- The series stores its base route (`route_line`, `route_distance_m`, `route_duration_s`) from the publish quote; `private.copy_series_route` copies it with ETAs recomputed for the occurrence's departure time.

### 3.3 Passenger request pin (`passenger_requests.status`)

| # | From → To | Trigger | Guard / side effects |
|---|---|---|---|
| PR-1 | ∅ → `open` | `create_passenger_request` (passenger) | Active member; the chosen campus exists and is active (else `not_found`, campus); the pin 1–100 km from that campus (`pin_out_of_area`); `needed_at = (local_date + local_time) at time zone 'Asia/Beirut'` inside the horizon and the local time window; ≤ 5 open pins; no active booking for the same need (same direction and local date, time within ±30 min, at any campus: DL-18). `expires_at = needed_at − 15 min` (the invite cut-off `request.expiry_before_departure`, DL-11; student answer, 28 Sep 2026: was 60 min) |
| PR-2 | `open` → `matched` | inside `accept_ride_request` | The passenger now holds a confirmed booking with the same direction and local date. Pending invites linked to the pin → `withdrawn` (`pin_matched`) |
| PR-3 | `open` → `cancelled` | `cancel_passenger_request` (passenger) · suspension, ban, deletion, a block with the inviting driver (system) | Pending invites linked to it → `cancelled` |
| PR-4 | `open` → `expired` | `private.job_expire_requests` | `now ≥ expires_at`; linked pending invites expire on their own clock |

*As built Thu 17 Dec 2026 (B32 part 1b, A; decisions log):* a pin's owner reads it directly (RLS) and through `list_my_passenger_requests()` (its open pins not yet past `expires_at`, the soonest first) and `get_passenger_request(id)` (any state); both answer the pin as the owner typed it, the point included. *(Amended Fri 18 Dec 2026, B32 part 3a B1a; decisions log: the table no longer grants `pin` and `pin_label` to anyone, so the owner reads the point through these two RPCs only.)* `cancel_passenger_request` (PR-3) takes the caller's lock, is `not_found` to anyone but the owner (a missing pin alike, so it never reveals one) and `invalid_state` with `detail.status` on a closed pin. PR-3's invite effects and the system cancel on a suspension, ban, deletion or block join with part 3 and their own steps.

`time_kind` is `arrive_by` for `to_campus` and `depart_at` for `from_campus`. Drivers see open pins only through `search_passenger_requests` for one of their own scheduled trips (§4.4), and only pins of that trip's campus and direction (DL-18). A pin is never sent to drivers as a job: it waits for a driver who already makes that trip (S0-33).

*As built Thu 17 Dec 2026 (B32 part 1b, B; decisions log):* `create_passenger_request` runs its checks in this order, the first failure wins: the caller (`account_inactive`); the campus, active (`not_found`, `field: campus_id`); the direction (`invalid_input`, `one_of`); the pin's numbers, rounded to 5 decimals, then E11 through `private.check_pin_area`, as `search_trips` does; the label (required, ≤ 80) and the note (≤ `least(request.note_max_chars, 200)`), cleaned (08 §15.2); the day and the time inside `trip.local_time_window`, then `needed_at` inside `[now, the publish horizon]` (`horizon_exceeded`, the rules `past` and `horizon` of `search_trips`); a pin whose `expires_at` is not ahead is `too_late` with `closed_at` (a pin needed within 15 min could never be invited; PR-1 names no code for it); DL-18's live seat, a confirmed or boarded booking on a live trip in the same direction on the same Beirut date whose promise (to a campus) or departure (from one) is within `match.time_window_min` of `needed_at`, at any campus (`booking_conflict` naming the seat's trip); `pin.max_open_per_passenger` open (`rate_limited` with `{limit, max}`), then `pin.max_created_per_day` a day (`rl_hit`). The caller's advisory lock is taken before the seat and cap reads. PR-4 in the minute tick is part 1c; the inviting driver's read and PR-2's invite effects join with part 3.

### 3.4 Ride request (`ride_requests`, kind `request` or `invite`)

| State | Meaning |
|---|---|
| `pending` | Waiting for the counterpart (the driver for a request, the passenger for an invite) |
| `accepted` | A booking exists (`booking_id` set) |
| `declined` | The counterpart said no |
| `withdrawn` | The creator took it back, or the system did because a sibling was accepted or the pin was matched |
| `expired` | `expires_at` passed, the trip lapsed, or an invite became stale (DL-13) |
| `cancelled` | The trip was cancelled, a party became inactive, or a block now separates them |

| # | From → To | Trigger (actor) | Guard | Side effects |
|---|---|---|---|---|
| RQ-1 | ∅ → `pending` | `create_ride_request` (passenger) · `create_invite` (driver) | §4.5; `expires_at = least(departure_at − 15 min, created_at + 12 h)` must be in the future (DL-11) | `price_seen_minor` stored; `request.created` (push to the driver) or `invite.created` (push to the passenger); async quote (§3.7) |
| RQ-2 | `pending` → `accepted` | `accept_ride_request` (the counterpart) · instant booking (X7, system at creation) | §4.5 accept validation | Booking (§3.5 BK-1), stop and route (§3.7), conversation (§3.15), hold (X6), siblings withdrawn, pin matched, standing booking if `scope = 'weekly'` (§3.6); `request.accepted` / `invite.accepted` (push) |
| RQ-3 | `pending` → `declined` | `decline_ride_request` (the counterpart) | — | `request.declined` / `invite.declined` (push, generic reason) |
| RQ-4 | `pending` → `withdrawn` | `withdraw_ride_request` (creator) · accept of a sibling (`sibling_accepted`) · pin matched (`pin_matched`) | Siblings = the same passenger's other pending requests and invites with the same direction and the same local departure date, whatever their campus (they are alternatives for one outing, DL-18) | `request.withdrawn` in-app to the counterpart (no push for system withdrawals) |
| RQ-5 | `pending` → `expired` | `job_expire_requests` · an accept attempt after `expires_at` · TR-4 · stale invite (DL-13, `route_changed`) | — | `request.expired` (push to the passenger, in-app to the driver) *(Amended Fri 18 Dec 2026, B32 part 3a B1a; decisions log: an invite's expiry tells its driver, `invite.expired` (§3.20), through the job and `private.expire_request` alike.)* *(Amended Sat 28 Nov 2026, B31 part 1d; decisions log: the passenger only, as §3.20's catalogue has it; the driver's To answer box drops the row (decisions log, Sat 28 Nov 2026, B31 part 1d))* |
| RQ-6 | `pending` → `cancelled` | TR-5 · suspension, ban, deletion · a new block | — | `request.cancelled` in-app (push to the passenger when the trip was cancelled) |

- A trip edit keeps pending requests pending, recomputes `expires_at` from the new departure and notifies the requester (`trip.edited`). `price_seen_minor` is never raised.
- A full trip keeps pending requests pending (a seat may free up); an accept then fails with `seat_unavailable`.
- If the passenger's balance fell below the price between the request and the acceptance (X6), `accept_ride_request` **returns** `{"outcome": "insufficient_funds"}`, the request stays pending, and both sides are told (`request.needs_funds`: "the passenger must top up before the driver can accept"). A paid request can only be created with `available ≥ price_seen_minor` (research 10 §4.4 precheck), so this is rare.

### 3.5 Booking (`bookings.status`)

| State | Meaning | Tag |
|---|---|---|
| `awaiting_funds` | A weekly renewal reserved the seat but the hold failed; the passenger must top up before `departure − 12 h` | X6 |
| `confirmed` | Seat taken; stop on the route; chat open | Core |
| `boarded` | The driver or the passenger marked "on board" (optional; arrival implies it) | Core |
| `completed` | The ride happened (an arrival event covers this booking) | Core |
| `no_show` | The driver marked the passenger « Absent » | Core |
| `driver_no_show` | The passenger reported "driver didn't come" | Core |
| `disputed` | A contest is open; `status_before_dispute` keeps the prior state | Core |
| `cancelled_by_passenger` | Passenger cancelled (`late_cancel` true or false) | Core |
| `cancelled_by_driver` | Driver removed the passenger or cancelled the trip (`late_cancel` true or false) | Core |
| `cancelled_by_system` | Admin, moderation, block, deletion or an unfunded renewal; never a mark or a fee | Core |

| # | From → To | Trigger (actor) | Guard | Side effects (money only when X6 is on and the booking is paid) |
|---|---|---|---|---|
| BK-1 | ∅ → `confirmed` | RQ-2 · weekly renewal with a successful (or no) hold | §4.5 / §3.6 | `price_locked_minor`, `rules_snapshot`, `pickup_stop_id`; **hold** of `price_locked_minor` (`held`) |
| BK-2 | ∅ → `awaiting_funds` | weekly renewal, hold failed | X6 on, paid | Seat counted; `booking.renewal_needs_funds` (push) |
| BK-3 | `awaiting_funds` → `confirmed` | `private.retry_unfunded_for_user` after a top-up · `job_retry_unfunded_renewals` | Hold succeeds | Hold `held`; `booking.renewed` (push) |
| BK-4 | `awaiting_funds` → `cancelled_by_system` | `job_retry_unfunded_renewals` | `now ≥ departure_at − 12 h` | Reason `renewal_unfunded`, no fee, no mark; `series_bookings.consecutive_unfunded += 1`, ≥ 2 → standing booking `ended` |
| BK-5 | `confirmed` → `boarded` | `submit_pickup_code` (the driver types the passenger's code: **by code**) · `mark_boarded` (the passenger's « I'm on board », or the driver's « Picked up without code ») | Trip `boarding`/`in_progress`; `now ≥ pickup_at − 15 min`; by code: the code matches, fewer than 5 wrong codes so far, and the driver has not boarded the seat without code | `boarded_at`; timeline event `boarded`; by code also `pickup_code_at`, the proof DL-19 needs (a seat the passenger marked on board stays `boarded` and may still be boarded by code; one the driver boarded without code never can) *(pickup code: the student's decision, Wed 16 Dec 2026)* |
| BK-6 | `confirmed`/`boarded` → `completed` | `report_arrival` · `confirm_arrival` · `job_auto_close` | `now ≥ departure_at`; no conflicting claim; `confirm_arrival` on a trip never started: only a seat boarded by code | `completed_at`; tier and `release_at` (§3.9); rating window opens (X4); the passenger's Verified milestone, `private.mark_verified(passenger_id, completed_at)` (DL-19; only for a booking boarded by code since Wed 16 Dec 2026; a no-op once earned) |
| BK-7 | `confirmed` → `no_show` | `mark_absent` (driver) | DL-1: `now ≥ pickup_at + noshow.absent_after_pickup` (5 min); not boarded | Stop removed; `no_show` mark (role `passenger`, `pending`, 24 h); hold `scheduled`, 100 % to the driver at `+24 h`; `noshow.marked` (push) |
| BK-8 | `confirmed` → `driver_no_show` | `report_driver_no_show` (passenger) | `now ≥ pickup_at + 15 min`; not boarded; no arrival event for this booking | Stop removed; `no_show` mark (role `driver`, `pending`, 24 h); hold `scheduled`, 0 % to the driver (full return) at `+24 h` (DL-5); `driver_no_show.reported` (push to the driver) |
| BK-9 | `confirmed`/`awaiting_funds` → `cancelled_by_passenger` | `cancel_booking` (passenger) | Not boarded; trip not `arrived` | An `awaiting_funds` booking is always free to cancel. **Late** when `now > departure_at − 2 h` and `(free_cancel_until is null or now >= free_cancel_until)` (write it exactly so: a bare `now ≥ free_cancel_until` is NULL when the column is null and would make every cancel free) and `now ≥ confirmed_at + grace_after_accept_min`: needs `p_ack_late = true`; `late_cancel` (role `passenger`, confirmed at once); hold **split now**: `floor_to_5(price_current × 50 %)` to the driver, the rest returned. Early: hold returned. Stop removed; `booking.cancelled_by_passenger` (push to the driver) |
| BK-10 | `confirmed`/`awaiting_funds` → `cancelled_by_driver` | `remove_passenger` · `cancel_trip` · `interrupt_trip(other)` (driver) | Not boarded (except TR-7) | **Late** when `now > departure_at − 12 h`: one `late_cancel` (role `driver`) per call, `reason_text` required and shown to the passengers. Hold always returned in full. `booking.removed_by_driver` / `trip.cancelled` (push) |
| BK-11 | any active → `cancelled_by_system` | admin, moderation, block (DL-9), deletion, BK-4 | — | Hold returned in full; no marks; notification with a neutral text |
| BK-12 | `no_show`/`driver_no_show`/`completed` → `disputed` | `open_contest` (the side that disagrees) | Inside the window (§3.12); one open dispute per booking | `status_before_dispute`; hold `disputed`; `contest.opened` (push to the other side, in-app to the admin queue) |
| BK-13 | `confirmed`/`boarded`/`no_show`/`driver_no_show` → `disputed` | `interrupt_trip(breakdown/accident/emergency)` · conflicting claims: a driver « Arrived » covering a `driver_no_show` booking; « Absent » on a `driver_no_show` booking; "driver didn't come" on a `no_show` booking; « Absent » on a `boarded` booking that only its passenger's « I'm on board » boarded (*Wed 16 Dec 2026*: the seat is given back and a passenger `no_show` mark is kept, frozen as `disputed`) | — | As BK-12, opened by the system (`opened_role = 'system'`) |
| BK-14 | `disputed` → `completed`/`no_show`/`driver_no_show`/`cancelled_by_system` | `admin_resolve_dispute` (admin) | Reason required | Hold settled with the admin's amount; reliability events confirmed or voided; `contest.resolved` (push to both); to `completed`: the passenger's Verified milestone, `private.mark_verified(passenger_id, now)` (DL-19) |

*As built Thu 24 Dec 2026 (B36):* the driver's late window (BK-10, TR-5) also counts from the departure the passengers held: when a departure was moved later while the trip was already inside the window, with a seat then held that is still held, the departure it had still counts, so a later cancel or removal is late, `get_cancel_terms` says so first, and a `holiday` reason excuses only a date that is itself a holiday. A move made outside the window, a seat taken after the move, and a move that goes no later than the departure the seat was taken for change nothing. It is read from `trip_changes` and `bookings.created_at`. A passenger who chose « Keep my seat » after the move does not change this: the earlier departure keeps counting. A move the system made (a clock change) does not count. The lead the mark shows is still counted to the new departure. A move put back to the time the seat was taken for counts for nothing even after an earlier move the passenger kept: an accepted limit (Claude's product decision, 25 Dec).

- `pickup_at` is the booking's pickup stop `promised_at` for `to_campus` trips and the trip's `departure_at` for `from_campus` trips (everyone boards at the campus).
- **Free cancellation** (`bookings.free_cancel_until`) is set to the occurrence's `departure_at` by any driver edit (§3.8), by a stop insertion that moves this passenger's pickup later by more than `route.shift_notify_threshold_s` (DL-3), and by a renewal whose price rose (§3.6). A passenger cancel before `free_cancel_until` is never late.
- **Seat counter.** `trips.seats_booked` = the number of active bookings, changed only inside the functions that move a booking into or out of an active state, with `check (seats_booked between 0 and seats_total)`. A nightly invariant job compares it with `count(*)` (§6).
- **Money table (X6).** Hold `held` at BK-1/BK-3 → one of: returned (BK-9 early, BK-10, BK-11, TR-5), split now (BK-9 late), scheduled at `+24 h` (BK-7: 100 %; BK-8: 0 %), scheduled by tier (BK-6, §3.9), disputed (BK-12/13) → admin amount (BK-14).

### 3.6 Weekly booking renewal (`series_bookings.status`)

| # | From → To | Trigger | Side effects |
|---|---|---|---|
| SB-1 | ∅ → `active` | RQ-2 with `scope = 'weekly'` on an occurrence of a series | `weekday = isodow(local date)`, the pickup pin and label, `pickup_offset_s` (pickup ETA − departure, from the accepted quote). Every other already-materialised future occurrence of the series on that weekday also gets a booking (same checks as below) |
| SB-2 | `active` → `paused` | series paused (SE-2) (a suspended driver's series pauses, so their seats pause) | No renewals. A suspended *passenger*'s seat is not paused (it would show the driver the suspension): it stays `active` and the renewal makes nothing for them (§3.17, B37 part 8h) |
| SB-3 | `paused` → `active` | series resumed (a suspended passenger's seat comes back too; a blocked pair's does not) | Renewals resume at the next materialisation |
| SB-4 | `active`/`paused` → `ended` | `end_series_booking` (passenger or driver, always free) · `cancel_booking(scope = 'weekly')` · `remove_passenger(scope = 'weekly')` · series ended · block · ban · deletion · 2 consecutive unfunded renewals | Future renewals stop. Already-materialised bookings are **not** touched (they follow the normal cancel rules if someone cancels them). `series_booking.ended` (push to the other side) |

*As built Thu 24 Dec 2026 (B37 part 4a; decisions log):* `end_series_booking(p_series_booking_id)` returns `{series_booking_id, status, ended_at, ended_reason}` (`ended_by_passenger` or `ended_by_driver`); a stranger, an unknown id and a block between the two are `not_found`; ending an ended seat answers with the first ending and writes and sends nothing; the other side gets `series_booking.ended`. `get_series_booking(p_series_booking_id)` returns the seat (`id`, `status`, `weekday`, `as`, `pickup_label`, `pickup_offset_s`, `ended_at`, `ended_reason`), its `series` (campus, direction, `local_departure_time`, `tz`, status, `paused_until`, `ends_on`), the other `member` (full name and `verified`) and `upcoming`, the seat's own next booked weeks (confirmed or boarded, trip not finished, at most 8, by `bookings.series_booking_id`).

*As built Thu 24 Dec 2026 (B37 part 4b; decisions log):* `cancel_booking` and `remove_passenger` with `p_scope = 'weekly'` cancel the booking as before and end the seat that renewed it (`ended_by_passenger` or `ended_by_driver`; the booked future weeks stay) and answer with `weekly: true`; a booking with no live seat is `invalid_input` rule `not_weekly`; the late rules are the occurrence's. `get_cancel_terms(p_booking_id, null, 'weekly')` returns the occurrence's terms plus `weekly {series_booking_id, weekday}` (null for an occurrence scope); the trip form has no weekly scope. `private.check_booking_cancel_scope` (cancel_booking, remove_passenger, get_cancel_terms) lets `weekly` through and refuses a null scope; `cancel_trip` keeps the occurrence-only `private.check_cancel_scope`; `series_future` still waits for B29. The cancel and the removal take the series row FOR NO KEY UPDATE (§1.8 level 2) before the trip, the passenger, the seat and the booking. The driver gets `series_booking.ended` beside `booking.cancelled_by_passenger` on a weekly cancel, as SB-4 and §4.6 each say.

*As built Thu 24 Dec 2026 (B37 part 3a; decisions log):* SB-2, SB-3 and the series-ended case of SB-4 are one trigger on `trip_series.status` (`private.trip_series_standing_seats`), so every path that moves a series' status moves its standing seats: a resume brings back the seats whose two members are active and not blocked (*as built, B37 part 8h:* a suspended passenger counts, since their seat is never paused by the suspension; a suspended driver's seats wait for their own reason to lift). The trigger locks the seats in one ascending pass and takes no user lock (§1.8); a deletion first locks its own and its standing seats' series ascending, and the job's end-date step ends the due series one at a time, ascending: its caller holds the series row, which serialises the writers of the series' seats. A block between the passenger and the driver does not end their standing seats in `block_user` (seat locks beside its user locks deadlocked with the materialiser); the policies hide the seat from both while the block stands, and the renewal skips it, silently, while the block stands.

*As built Thu 24 Dec 2026 (B37 part 8h; decisions log):* `private.suspend_effects` also reaches the member's own standing seats as a passenger: a ban ends them (SB-4; `ended_reason` `ended_by_passenger`, neutral because the driver reads it, and the driver told with `series_booking.ended` like for any ended seat, so that a ban is not the one ending that comes with no notice; the banned member is not told by this step). A suspension changes **no** seat of the passenger: SB-2 as first written (suspension of either member pauses the seat) holds for a suspended *driver* (the series pause pauses the seats), but a seat paused on a series that is still active would show the driver that the passenger is suspended, so the seat of a suspended passenger stays active and the renewal (part 8e) makes nothing for a passenger who is not an active member ("no renewals" is met there); nothing is left paused by a sanction on a passenger, so no way back is needed. The same holds after a driver's pause and resume of the series during the suspension: the series trigger (`private.trip_series_standing_seats`) now also brings back the seat of a passenger who is suspended (a banned or deleted passenger's seat is ended already; a block between the pair still keeps it paused). The notice to the driver goes through `private.sanction_notify` (the caller's claims cleared), so a driver who blocked the moderator still gets it. Accepted: two seats of one passenger on one driver's series make two notices (one per seat, as `deletion_effects` does), and the admin-deletion/ban lock window is retried by the deletion job. The series where the member holds a live seat are locked FOR NO KEY UPDATE with the member's own series in one ascending pass before any trip or user lock (§1.8 level 2), and `admin_apply_sanction` takes the same series first, before the profile row and the reports (a deletion and a security cancel take series first too). A seat that already ended keeps its first ending.

*As built Thu 24 Dec 2026 (B37 part 3c; decisions log):* the retention and the export of the standing seats. `private.job_retention_standing_seats(p_now)` (a block of `job_privacy_retention`, 02 §10.1) nulls an ended seat's `pickup_point` 720 hours after `ended_at` and deletes the row 12 Beirut calendar months after it; `job_pseudonymise_history` sets `bookings.series_booking_id` null with the member ids. `export_data` has a `standing_seats` key: the passenger's own seats with their pickup label and point; the driver's seats without passenger or pickup, and not a seat a block hides from them. Suspension, ban and lift hooks wait for the ban thread's functions (`suspend_effects`, `admin_apply_sanction`, `admin_lift_sanction`).

*As built Thu 24 Dec 2026 (B37 part 8d-1; decisions log):* `accept_ride_request` writes SB-1 through `private.create_series_booking(booking, request)` in the booking's own transaction, after taking the series row `FOR NO KEY UPDATE` first (§1.8 level 2): the weekday is the occurrence's Beirut date's, the pickup pin and label the request's, `pickup_offset_s` the booking's (the accepted quote's), `created_from_request_id` the request; the seat's `series_booking_id` points to it. A weekly request whose series is no longer `active`, whose trip left it (`detached`), whose weekday the series does not run, or whose occurrence moved to another weekday than asked (`ride_requests.weekly_weekday`, the student's yes of 24 Dec 2026), is refused at the accept with `invalid_state` (`field` `series`), the request staying pending, never an occurrence-only seat; a second live standing seat of the passenger on that weekday is `booking_conflict`. Asking for a weekly seat is part 8d-2; the other already-materialised occurrences of the weekday and the renewal are part 8e.

*As built Thu 24 Dec 2026 (B37 part 8d-2; decisions log):* `create_ride_request` with scope `weekly` is refused (`invalid_input`, field `scope`, rule `not_available`) unless the trip is an occurrence of an `active` series, not `detached`, on a weekday the series runs (a driver may have moved the occurrence to another day; it stays undetached); a live or paused standing seat of the caller on that series and weekday is `booking_conflict`. The request stores `weekly_weekday`, the occurrence's Beirut weekday (1 to 7; the server derives it, a client never sends it, the student's yes of 24 Dec 2026), and the member's data export names it beside the scope. The accept is part 8d-1.

*As built Fri 25 Dec 2026 (B37 part 8e-2; decisions log; the coordinator's decision):* a week the renewal could not book is told once per seat and date (the dedupe key `<seat>:<occurrence date>`), in words that name no cause: `booking.renewal_skipped` to the passenger (push: the generic trip update, normal) reads "Your weekly seat on {date} couldn't be booked. Look for another ride for that day."; `series_booking.week_skipped` to the driver (in-app, no name, no seat, no booking in its ctx) reads "One weekly seat on {date} wasn't renewed." and, only when its ctx `seat_open` is true, "It's open to other passengers." The inbox row keeps its second line of the date, campus and direction (T-CAMP-9), and shows the advice sentence under it as the row's message. (`seat_open` is decided once the run has tried every standing seat of the occurrence, and is the same for every cause: true only when the car still has a free seat and the trip runs at its time, so a suspended passenger's week in a full car says no more than an overlap does). Told for: a suspended passenger, no free seat, an overlap or the same need, a moved occurrence. Told to nobody for: a block either way (the seat is hidden by its policy from both sides, and the shared future bookings already ended as `booking.cancelled_by_system` at the block (DL-9), so the passenger's app shows no weekly seat that goes unbooked; a notice would show the block, and the block decides even when another cause also holds), a booking of the passenger on the trip in any status (a day they cancelled, a seat the driver removed, the second run), a date the driver skipped, a holiday (no trip is made), and an occurrence the driver moved to another day (the occurrence keeps its date, and its seats are those of that date). The driver's dedupe key is a hash of the seat and the date, so that the row shows no seat id; a driver who reads the row can match the hash only against seats they already see, which tells them nothing new, and it never gives a cause. This replaces the "no notice yet" of the paragraph below. A driver's change of the series' departure time (`update_trip_series`) leaves the dates already made at the old time, so an active seat with no booking on such a date is told "couldn't be booked" like any skipped week (true, since the renewal skips it as moved; the notice does not name the cause). Since `trips_keep_series_date` stops a series trip's `occurrence_date` from changing, the renewal's return for an occurrence moved to another day is a guard the app cannot reach today.

*As built Fri 25 Dec 2026 (B37 part 8e; decisions log):* `private.renew_series_bookings(trip, p_now, catch_up)` runs inside `private.materialise_series` after each new occurrence, and again over the series' earlier scheduled, undetached occurrences (catch-up: a seat made after an occurrence existed is filled by the next hourly run, with free cancel until departure). It skips a week, and tells nobody or both sides as the paragraph above says, when the passenger is not an active member, a block separates the pair (the seat stays; its policy hides it), the passenger already has any booking on the trip (a cancelled one too, so an "only this day" cancel stays cancelled), an overlapping booking or trip or the same need on that day, or no seat is free. An occurrence moved off the series' schedule is skipped too. No price and no hold (X6 is off): the route stays `stale` for the recompute, as after a stop removal. `materialise_series` takes the driver's and the standing passengers' user locks in one ascending pass, after the series lock and the trip locks (§1.8); a caller that makes several series in one transaction (`job_materialise_series`, `admin_delete_holiday`) takes the trips and all those user locks first through `private.lock_series_renewal`. The notice is sent with the caller's claims cleared, so that a booking made by an admin's call is told even to a passenger who blocked that admin. A ban ends the seat first (8h), a suspension only stops the renewal, an ended series makes no more trips, and the second run at the same instant makes nothing.

**Renewal step** (`private.renew_series_bookings(trip, p_now)`, inside the materialisation transaction, DL-8), for each `active` standing booking of the series whose weekday matches:
1. Take the passenger's advisory lock (§1.8 level 4).
2. Skip this week, with an in-app notice to both sides (*as built, B37 part 8e-2: one neutral sentence for each side that never gives a cause, and none for a block, a booking of the passenger on the trip in any status, or a date or holiday with no trip*), when: the passenger is not an active member (suspended: the standing booking stays as it is and nothing is made; the driver is told by the same neutral sentence as for any other cause, which replaces the rule of no notice to the driver of *B37 part 8h*, decided on 25 Dec 2026; the residual is that a suspension shows as one visible seat skipped week after week, which the driver could already read from the seat and its missing bookings); a block separates them; the passenger already has an overlapping active booking or trip; no seat is free.
3. Insert the booking and its pickup stop with `planned_eta_at = promised_at = departure_at + pickup_offset_s`, a new conversation, and `rules_snapshot`; emit `route.recompute` so the Edge Function refines the order and the ETAs (§3.7). The recompute treats renewed stops like insertions: a `promised_at` that moves later by more than 5 min follows DL-3 (notice and free cancel) *(as built, B36 R1: the automatic recompute does not apply such a move, it answers `promise_later` and leaves the route `stale` for the driver's own edit)*; none ever moves earlier.
4. Price: `price_seen = price_locked = seat_price(trip, active_seats + 1)` **at renewal** (each week is a new acceptance). If it is higher than the previous week's `price_locked_minor`, set `free_cancel_until = departure_at` and push `booking.renewed_price_up`.
5. X6: hold the price. Success → `confirmed`; not enough funds → `awaiting_funds` (BK-2); wallet off or free → `confirmed` with `payment_mode = 'none'`.
6. Emit `booking.renewed` (in-app; push only in the cases of steps 4 and 5).

### 3.7 Stops, detour, ETAs and the time-promise warning

**Model.** `trip_stops` is the ordered route:
- `to_campus`: `origin` (the driver's departure pin) → `pickup` × n → `destination` (the trip's campus);
- `from_campus`: `origin` (the trip's campus) → `dropoff` × n → `destination` (the driver's pin).

The campus stop is always the point of the trip's own campus (`campuses.location` of `trips.campus_id`; OQ-9 on gates), so every ETA, detour and `campus_eta_at` is computed on that campus's route; there is no shared "campus ETA" across campuses.

Each stop has `seq`, `kind`, `booking_id`, `point`, `label`, `planned_eta_at`, `promised_at` (pickups only), `leg_distance_m`, `leg_duration_s` (from the previous stop) and `status` (`pending`, `done`, `removed`). `trips.route_version` increments on every change to the stop list or the route line, and `trips.planned_arrival_at` is the ETA of the last stop. A trip has at most `seats_total` passenger stops.

**Route quotes.** OSRM and the traffic adapter live outside the database, so a server-computed quote sits between "look" and "commit":
1. The app calls the Edge Function `trip-quote` (§4.3) with the trip, the new point and the mode.
2. The function computes the candidate routes and stores an immutable `route_quotes` row through `svc.store_route_quote` (clients cannot write that table). A quote holds the trip, the `route_version` it was computed on, the ordered stops with their points and ETAs, the route line, `detour_s`, `detour_m`, `campus_eta_at`, `breaks_promise`, `late_by_s`, each existing stop's `shift_s`, the provider (`osrm` or `fallback`; a traffic-provider result is never stored, Mapbox Product Terms §2.10.1, section 04 PV-3), `estimated`, `requested_by` and `expires_at = created_at + 10 min`.
3. The committing RPC (`accept_ride_request`, `update_trip`, `create_invite`, `publish_trip`) takes the `quote_id` and applies it only if `quote.route_version = trips.route_version` (else `route_changed`) and `now < quote.expires_at` (else `quote_expired`). The app then re-quotes and shows the new numbers.

**Insertion algorithm** (in `trip-quote`, deterministic):
1. Candidates: the new point at every position between the first and the last stop (at most 5 positions, because seats ≤ 4).
2. For each candidate, one OSRM `route` request with all its waypoints (or one `table` request for the whole matrix), `overview=full` for the winner only. Durations are multiplied by the time-of-day factor `eta.tod_factors` for the trip's local departure time (section 04 §3.4); a live traffic hint is shown but never stored.
3. ETA chain: `eta_0 = departure_at`; `eta_i = eta_(i−1) + leg_i × factor + (stop i−1 is a pickup ? pickup_dwell_s : 0)`; then, for every existing pickup, `eta_i = max(eta_i, promised_at_i)` (the driver waits; DL-2), and the chain continues from that value.
4. Winner: the smallest campus ETA (`to_campus`) or the smallest total duration (`from_campus`); ties → the smallest largest shift of an existing stop; then the earliest position.
5. Output: `detour_s = new total − current total`, `detour_m`, the new stop's ETA, `campus_eta_at`, `breaks_promise = campus_eta_at > latest_arrival_at` (`to_campus` only), `late_by_s`, and `shift_s` per existing stop.
6. OSRM unreachable → haversine × 1.4 at 30 km/h with `estimated = true` (04 §3.3). An estimated quote can be accepted; a background `route.recompute` replaces it.

**Applying an insertion** (inside the accept transaction, under the trip lock):
1. renumber the stops as in the quote and insert the new stop with `promised_at = planned_eta_at`;
2. for each existing pickup whose ETA moved later by more than `route.shift_notify_threshold_s`: set its `promised_at` to the new ETA, set its booking's `free_cancel_until = departure_at`, and emit `trip.route_changed` (push, DL-3);
3. update the route line, `route_distance_m`, `route_duration_s` and `planned_arrival_at`; `route_version += 1`.

**Removing a stop** (a cancellation or a no-show): the stop becomes `removed`, `route_version += 1`, and `route.recompute` is emitted. The Edge Function recomputes and calls `svc.apply_route_recompute(trip, quote)`, which applies only on an unchanged `route_version`. Pickups keep their `promised_at` (DL-2), so later passengers are never told to be ready earlier; the campus ETA may improve.

**The time-promise warning** (APP-CONCEPT §2: "the driver is warned and decides"):
- a request accept on a quote with `breaks_promise = true` needs `p_ack_late_risk = true`, else `late_risk_not_acknowledged` with `detail = {"campus_eta_at", "latest_arrival_at", "late_by_s"}`;
- the app shows "Arrival at [campus short name] about 08:07, 12 min after your promise (07:55). The late-arrival rules still apply.", the campus named by its `campuses.short_name` (for a CST trip: "Arrival at CST Mar Roukoz about 08:07, …");
- feasibility is per campus route: the promise can only be set where `latest_arrival_at ≥ departure_at + the free-flow duration from the pin to that campus` (§4.2 step 6), so the same pin and times can be valid for one campus and `promise_impossible` for a farther one (T-CAMP-7);
- invites: the driver acknowledges when inviting. At the passenger's acceptance, a fresh quote that breaks the promise when the invite quote did not, or a detour that grew by more than `invite.max_detour_growth_s`, makes the invite stale (RQ-5, DL-13).

**The passenger's pickup range** (amended Thu 8 Oct 2026, S0-58). A passenger's to-campus trip shows the estimated pickup as a 4-minute range, e.g. "07:39 – 07:43 pickup" (amended Fri 9 Oct 2026, S0-63: an en dash with a thin space on each side, never broken across two lines, as 07 §8 writes every time range; was "07:39–07:43 pickup"; amended Sat 10 Oct 2026, S0-65: on the trip card, in the search results and on Home's next ride, the word "pickup" becomes a small "Pickup" label above the range, on one line with the "Arrives by" label at the other end, and the range and the promise's time share one baseline under them (07 §5.5); the trip page and the live peek keep "07:39 – 07:43 pickup" on their peek line; amended Sat 10 Oct 2026, S0-66: the trip page's peek, and the live peek before pickup, now open with the same two rows (05 §4.9), and the live peek after pickup is open), beside the driver's promise "by 07:55" (`latest_arrival_at`, always the fixed promise; amended Sat 10 Oct 2026, S0-64: on the trip card, in the search results and on Home's next ride, the time stands under a small "Arrives by" label instead of "by 07:55", and a screen reader reads that end as "arrives by 07:55" (07 §5.5); the trip page and the live peek keep "by 07:55" on their peek line; amended Sat 10 Oct 2026, S0-66: on the trip page's peek, and on the live peek before pickup, the time stands under "Arrives by" too):
- `centre = max(pickup ETA, promised pickup)`, rounded to the nearest whole minute (30 s rounds up); the range is `centre − 2 min` to `centre + 2 min`. Taking the later of the two means the range never starts more than 2 minutes before the `promised_at` that DL-2 protects and the no-show windows count from.
- The pickup ETA is the stop's `planned_eta_at` until the driver taps Start trip, then the live ETA for that stop from the `live:` messages (`eta.stops`, 04 §5.4 payload v2; §3.16). In search results, where no pickup is promised yet, the centre is the quoted ETA of the new pickup stop (`pickup_eta_at`, the refine quote's `stop_eta_at`, §4.4; 04 §2.5).
- The app computes it from `get_trip`, section 05's `get_home` and the search results (02 §7.1); nothing is stored. It shows on the passenger's to-campus trip card (search results, Home's next ride), the trip page and the live peek; from-campus trips and the driver's own screens keep the departure time.
- The live campus estimate (`eta.campus_s`) appears only in the passenger's status line, as "Running late · at CST about 08:01" once it passes `latest_arrival_at`. It is information only: the late-arrival mark comes from §3.10 alone.

### 3.8 Edits (`update_trip`, `update_trip_series`)

| Field | `scheduled` | `boarding` | Later | Needs an edit quote |
|---|---|---|---|---|
| `departure_at` | ✅ (lead ≥ 15 min, horizon, local window; a series occurrence: same date) | ❌ | ❌ | ✅ |
| `latest_arrival_at` (to campus) | ✅ (≥ departure + free-flow duration, ≤ departure + 3 h) | ❌ (protects the late rule) | ❌ | ✅ |
| The driver's pin (origin or destination) | ✅ | ❌ | ❌ | ✅ |
| `seats_total` | ✅ (≥ active bookings, 1–4) | increase only | ❌ | — |
| `notes` (≤ 300 chars) | ✅ | ✅ | ❌ | — |
| Price mode or cap (X3) | lower only | lower only | ❌ | — |
| `vehicle_id` (X1) | ✅ | ❌ | ❌ | — |
| `instant_booking` (X7) | ✅ | ✅ | ❌ | — |
| Direction, campus | ❌ (cancel and publish again; a trip or series belongs to one campus for life, DL-18) | ❌ | ❌ | — |

Every accepted edit:
1. `edit_seq += 1`; an `audit_log` row with the diff;
2. for every active booking: `free_cancel_until = departure_at` (the new one) and `trip.edited` (push) with a short diff ("departure 07:30 → 07:15");
3. for pending requests and invites: `expires_at` recomputed; `trip.edited` (push to the requesters);
4. a quote-carrying edit renumbers the stops and resets **every** pickup's `promised_at` to its new ETA (an explicit edit may move pickups earlier, which is why it notifies and frees cancellation);
5. a quote with `breaks_promise` needs `p_ack_late_risk`;
6. price changes: `price_locked_minor = min(price_locked_minor, new price)` on every active booking (a hold is never raised; X6 returns the difference at settlement);
7. reminders follow automatically, because the reminder scan reads the current times (§3.20).

*As built Thu 24 Dec 2026 (B29):* an occurrence of a weekly series keeps its date. A new time on the same date is allowed; moving it to another date is refused (`invalid_input`, `field: departure_at`, rule `series_date`), since the materialisation job and the series calls find a date's trip by `occurrence_date`. A one-off trip can still change date.

*Amended Thu 24 Dec 2026 (B68, `x3-pricing-impact.md`):* item 6's "new price" is `seat_price(trip, 1)` from the booking's rows, applied only when a price input changed. A seat leaving `disputed` for `completed` or `no_show` after the trip stopped running settles on the frozen divisor (§2). `create_invite` and `accept_ride_request` keep answering null amounts; the app reads them with `get_trip_prices`.

### 3.9 Arrival and release

**Trip-day timeline.** Every trip-day fact is an append-only `arrival_events` row per booking: `at_pickup`, `boarded`, `absent_marked`, `driver_no_show_reported`, `arrived` (driver tap or geofence), `passenger_confirmed`, `auto_closed`, `interrupted`, `contest_opened`, `admin_resolved`. Columns: `source` (`driver_tap`, `geofence`, `passenger_tap`, `cron`, `admin`), `actor_id`, `client_event_id`, `client_ts`, `received_at`, `effective_ts`, `flags text[]`, `evidence jsonb` (the research 12 §5.3 whitelist CHECK: distance and accuracy buckets, dwell in 10 s steps, `mocked_seen`, `teleport_seen`, `live_share`, `app_version`; **no coordinate can be stored**). The console's dispute view reads this timeline.

**Signals** (APP-CONCEPT §3 step 7):
| Signal | Who | Available | Effect on the booking |
|---|---|---|---|
| « Arrived » (trip level, `to_campus`) | Driver | `now ≥ departure_at` | Every booking still on board → `completed` |
| « Dropped off » (per passenger, `from_campus`, or an early drop in `to_campus`) | Driver | same | That booking → `completed` |
| Geofence (Core since S0-58, B38c) | Driver's phone, inside the live-location task: entering the geofence of **the trip's own campus** (`campuses.geofence` of `trips.campus_id`, `to_campus`); the phone watches only that polygon, never a neighbouring campus's (OQ-10) | while sharing | As the tap, `source = geofence` |
| « I've arrived safely » (« Bien arrivé(e) ») | Passenger | `now ≥ departure_at`; if the driver never tapped Start trip, only a seat boarded by its pickup code (TR-6) | Own booking → `completed`, tier T0 |
| Auto-close | `job_auto_close` | `planned_arrival_at + 2 h`, no arrival event | Remaining on-board bookings → `completed` with `auto_closed`, tier T2 |

**Red flags** (sticky once raised on any event of a booking; research 12 §1.7):
- `too_early`: `effective_ts < departure_at + max(too_early_floor_s, too_early_leg_factor × leg_duration_s)` (the booking's own leg from its stop to the destination). The RPC first answers `confirm_early_required`; a confirmed tap is stored with the flag. A tap before `departure_at` is refused (`too_early`).
- `far`: `evidence.dist_bucket ∈ ('le2000', 'gt2000')` when live sharing is on (the app showed "You seem about 1 km from the destination").
- `mocked`, `teleport`: from the device evidence.
- `offline_late` (device time more than 30 min before receipt) is informational only.
- *As built Tue 22 Dec 2026 (B38c part 2a; decisions log):* `report_arrival` takes `source = 'geofence'` (trip-level, `to_campus`, `features.live_location` on, `evidence.dwell_s` required and capped by `arrival.dwell_max_s`; else `invalid_input` with `source`/`not_available` or `dwell_s`/`required`). The server sets `far`, `mocked`, `teleport` and `offline_late` on every event, taps included. A device time received more than `arrival.client_ts_trust_s` after its stamp is stored as no device time, so `effective_ts` is the receipt (a backdated stamp cannot make an arrival read on time; the contest for a late mark comes with part 2b). `arrival_events.late_by_s` is set at insert on a trip-level event; the kind `departed` is accepted, its writer comes with the ETA calibration. `report_arrival` answers `late_status` once the trip has arrived.

**Tier and `release_at`** (per booking, recomputed by `private.settlement_retier(booking)` at each event):
| Tier | When | `release_at` |
|---|---|---|
| T0 | a `passenger_confirmed` event | `now` |
| T1 | a driver `arrived` event (tap or geofence) and no red flag | `first clean event received_at + release.t1_window` (60 min) |
| T2 | any red flag, only `auto_closed`, or a pending late-arrival mark on the trip | `now + release.t2_window` (24 h) |
| No-show | BK-7 | `absent received_at + contest.window`, driver share 100 % |
| Driver no-show | BK-8 | `report received_at + contest.window`, driver share 0 % |

- `release_at` only moves earlier, except that a **new** red flag resets it to `now + 24 h` (research 12 §1.7).
- A pending late-arrival mark sets `release_at = max(release_at, mark.contest_until)` for every on-board booking of the trip, even after a T0 confirmation (the driver's contest right must stay open).
- An open dispute blocks the release until an admin decides.

**Settlement** (X6, `private.job_release_due(p_now)`, every minute):
1. `select … from wallet_holds where status = 'scheduled' and release_at <= p_now order by release_at limit 200 for update skip locked`; re-check that the booking has no open dispute.
2. Compute the driver's share from frozen data only: `price_final` (§2) for arrivals, then the late-arrival rule (§3.10); 100 % of `price_final` for a confirmed no-show; 0 for a driver no-show; the admin's amount after a dispute.
3. Check the driver's limits (§3.19). Over a limit → the hold becomes `release_blocked`, the driver is told "withdraw to receive" (`wallet.release_blocked`), and the money stays held; the hourly `release-blocked-retry` job and the admin can move it on.
4. Post one balanced settlement journal (`release`, `no_show_capture`, `late_arrival_refund` or `hold_return`): `P.held −held`, `D.available +share`, `P.available +(held − share)`.
5. `wallet_holds`: `status = 'settled'`, `outcome` ∈ `released` (share = held), `split` (0 < share < held), `returned` (share = 0), `released_minor`, `returned_minor`, `settled_at`.
6. Notify: the driver `wallet.released` (push, generic "Wallet update"); the passenger `wallet.refunded` when the return is above 0 (in-app).

*(As built Sun 27 Dec 2026, B84, first step: `release-due` derives what is due from the booking itself (no `scheduled` state or stored `release_at` yet), holds only when booked through a request, and a short balance refuses the booking by raising `insufficient_funds` instead of returning it as an outcome (§1.3, §3.4). An `offline_late` flag delays nothing. Whoever makes `wallet.enabled` editable keeps the order: the setting, then the ledger's lock, then the audit lock.)*

Without the wallet (Core to X5) the same events drive the booking and trip states, and nothing else happens. **Production seam:** in Mock mode the database ledger *is* the fictitious money (research 10 §4.1), so holds and releases are posted synchronously. With a licensed partner (`WalletCaps.nativeHold`), each hold, release and refund becomes a `wallet_instructions` row sent by an Edge Function worker, and the journal is posted when the partner confirms (not built in v1; the interface exists).

### 3.10 Late arrival (Core marks since S0-58, build step B38c; the refunds X6)

**Scope:** `to_campus` trips with `latest_arrival_at`, at whichever campus the trip goes to, and the bookings on board at the arrival at the trip's campus (completed by the trip-level « Arrived », the geofence or the auto-close; not dropped early, not `no_show`, not cancelled).

**The arrival instant `A`** (DL-12, OQ-1), by source priority:
1. a geofence event at the trip's campus (`trips.campus_id`; an event for any other campus's zone, even one 300 m away on Rue de Damas, never counts): `A = effective_ts − evidence.dwell_s` (the moment the car entered that campus's zone);
2. otherwise the driver's trip-level « Arrived » tap: `A = effective_ts`; *(as built Tue 22 Dec 2026, B38c: also the driver's list of « Dropped off » seats that arrives the trip, `A` = that call's `effective_ts`, unless its events carry the `far`, `mocked` or `teleport` flag: such a list is a drop-off along the way and leaves the trip unmeasured; amends the «trip-level» wording above and the scope's «not dropped early» only for the seats of that last call)*
3. otherwise (passenger taps only, or an auto-close) the trip is **not measured** (`late_status = 'not_measured'`); from X6 a passenger may still contest with subject `payment` (reason `late_not_measured`) inside the release window, and an admin decides.

Events received within `late.reevaluate_window` (15 min) after the first arrival event at the trip's campus may replace `A` with a higher-priority source; after that `A` is final. A recorded lateness only rises: a replacement may raise `late_status` and `late_by_s`, never lower them, on the trip or any booking, and never voids or shrinks the mark; the driver's contest (below) is the remedy. *(As built Thu 24 Dec 2026, B38c: `report_arrival` takes a trip-level call on an arrived `to_campus` trip within the window of `arrived_at` when it outranks what `A` came from (a clean geofence over anything else; the driver's tap or a flagged geofence over a `not_measured` trip); a replacing geofence must carry the detector's evidence (`dist_bucket` `le150`, `acc_bucket` `le20`/`le50`, `mocked_seen`, `teleport_seen`) and a device time received within `arrival.client_ts_trust_s` of its stamp (none, or an older one, is `invalid_state`), all of which a client can still make up (accepted limit); after the auto-close, an event with no believed device time (§3.9) is stored but measures nothing, and not once the mark is disputed or decided; status, `arrived_at` and `arrival_source` stay. After a passenger's tap the trip is measured, but that seat still carries no figure, so no mark follows: the scope above does not list it.)*

**Rule** (`late_s = A − latest_arrival_at`):
| `late_s` | `late_status` | Driver's share per on-board passenger (X6) | Mark |
|---|---|---|---|
| ≤ 300 | `on_time` | `price_final` | — |
| 301–900 | `half` | `floor_to_5(price_final × 50 %)`; the passenger gets the rest back | one `late_arrival` mark (role `driver`) per trip, `pending` 24 h |
| > 900 | `full` | 0 (full refund) | same |

- Boundaries (tests T-LATE-1..4): 300 s → on time; 301 s → half; 900 s → half; 901 s → full.
- A stop that the driver accepted despite the warning changes nothing: "the late penalty still applies".
- `latest_arrival_at` cannot be edited from `boarding` on (§3.8), so the promise cannot move during the trip.
- **Contest:** the driver calls `open_contest(subject = 'late_arrival')` within 24 h (reason code `accident_or_emergency`, `road_closure`, `police_check`, `other` + a note). One trip-level dispute covers every affected booking; their holds wait. The admin either voids the mark (every passenger's share back to `price_final`) or confirms it.
- Notifications: `late_arrival.marked` to the driver (push "Action needed on a trip") and to each affected passenger (push "Trip update"; in-app "Your driver arrived at CST Mar Roukoz 12 min late: 50 % will be refunded", naming the trip's campus).
- Without the wallet: the mark only; the passengers' in-app line then ends at "…12 min late", with no refund sentence (S0-58).

### 3.11 No-shows

**Passenger no-show** (« Absent », APP-CONCEPT: 100 % to the driver):
1. The driver should signal « I'm here » for the booking (`signal_at_pickup`, or the `at_pickup` quick reply in the chat, which calls the same function); the trip-day screen offers it first. The passenger gets `driver.at_pickup` (push "Your driver is at the pickup point").
2. From `pickup_at + 5 min` (APP-CONCEPT §2), and while the booking is `confirmed` (not boarded), the driver may call `mark_absent` (BK-7), whether or not « I'm here » was signalled; the dispute timeline shows whether it was (section 06 §9.4).
3. Effects: `no_show`; the stop is removed; a `no_show` mark (role `passenger`) `pending` until `+24 h`; the hold is scheduled 100 % to the driver at `+24 h`; `noshow.marked` (push "Action needed on a trip", in-app with a « Contest » button).
4. The passenger contests within 24 h → dispute (§3.12). Otherwise, at the window's end, the mark is confirmed and the release job pays the driver.

**Driver no-show** ("driver didn't come"):
1. From `pickup_at + 15 min`, while the booking is `confirmed` (not boarded) and no arrival event covers it, the passenger may call `report_driver_no_show` (BK-8).
2. Effects: `driver_no_show`; the stop is removed; a `no_show` mark (role `driver`) `pending` until `+24 h`; the hold is scheduled for a full return at `+24 h` (DL-5); `driver_no_show.reported` (push to the driver "Action needed on a trip").
3. The driver contests within 24 h → dispute. Otherwise the mark is confirmed and the passenger is refunded in full.

**Conflicting claims** open a system dispute at once (BK-13): « Absent » on a `driver_no_show` booking, "driver didn't come" on a `no_show` booking, or a driver « Arrived » that covers a `driver_no_show` booking.

### 3.12 Contests and disputes (`disputes`)

| Subject | Opened by | Window (from the mark's `received_at`) | Blocks |
|---|---|---|---|
| `passenger_no_show` | Passenger | 24 h | That booking's hold |
| `driver_no_show` | Driver | 24 h | That booking's hold |
| `late_arrival` | Driver | 24 h | Every affected booking's hold |
| `payment` (X6; reasons `trip_did_not_happen`, `dropped_elsewhere`, `wrong_amount`, `late_not_measured`, `other`) | Passenger | until the hold settles (T1 60 min, T2 24 h) | That booking's hold |
| `conflicting_no_show` | System (BK-13 conflicting claims) | — | That booking's hold |
| `interrupted_trip` | System (TR-7) | — | The on-board bookings' holds |

- States (02 `dispute_status`): `open` → `decided` | `withdrawn` (`withdraw_contest`, the opener). Reason codes: 02 §6.8.2 `disputes.reason_code`. At most one open dispute per booking (partial unique index); a trip-level `late_arrival` dispute links its bookings through `dispute_id` on each hold.
- Opening: booking → `disputed` (keeping `status_before_dispute`), hold → `disputed`, the linked mark becomes `disputed`, the conversation gets `legal_hold = true`, `contest.opened` goes to the other side (push) and to the admin queue (in-app for every admin). *As built Tue 22 Dec 2026 (B38c part 2b-1):* a `late_arrival` contest is one trip-level dispute (`booking_id` null) on the trip's mark: the bookings stay `completed` (no hold exists before X6), no conversation is put on `legal_hold` (the evidence is the arrival events and the stored late figures), `contest.opened` is not sent to the passengers while nothing is held for them (X6 adds it), and the admin queue is told `staff.contest_new`. *Resolution as built (part 2b-2):* staff decide it with `admin_resolve_dispute` (`uphold` confirms the mark, `void` voids it; no booking state is fixed, so `p_booking_status` is null, and `p_marks` lists exactly the disputed mark); only the driver is sent `contest.resolved`.
- **Resolution** (`admin_resolve_dispute`, section 06: a moderator when no money is held, an admin when money is held; reason ≥ 10 chars, audited): staff record a `decision` (02 `dispute_decision`) and set the booking's final state (`completed`, `no_show`, `driver_no_show`, `cancelled_by_system`), the driver's amount (0 … held), and confirms or voids each pending mark. The hold settles in the same transaction; both sides get `contest.resolved` (push). Target: 5 working days (the console shows the age).
- A window that closes with no contest: `private.job_close_contest_windows` confirms the mark and leaves the hold to the release job.
- A complaint after settlement is a `reports` row with category `payment` (moderation); money moves back only through an audited `admin_wallet_adjustment`.

### 3.13 Reliability events (`reliability_events`)

Section 02 §6.8.1 stores a mark as `kind` (`late_cancel`, `no_show`, `late_arrival`) + `role` (`driver`, `passenger`).

| `kind` + `role` | Created by | Initial status |
|---|---|---|
| `late_cancel` + `passenger` | BK-9 late | `confirmed` |
| `late_cancel` + `driver` | BK-10 late, TR-5 late, TR-7 `other` (one per call and occurrence) | `confirmed`, with the `reason_text` shown to the passengers |
| `no_show` + `passenger` | BK-7 | `pending` (24 h) |
| `no_show` + `driver` | BK-8 | `pending` (24 h) |
| `late_arrival` + `driver` | §3.10 (one per trip) | `pending` (24 h) |

- `pending` → `confirmed` when the window closes without a contest, or by staff; → `disputed` while a dispute is open; → `voided` by staff.
- Ride cards (X4) show the **counts** of `confirmed` events in the last 12 months, by kind (APP-CONCEPT: counts only, no automatic penalty). The core records the events from day one.
- **The Verified mark** (identity rules, Fri 2 Oct 2026; DL-19; a milestone since S0-38): no reliability event, of any kind, role or status, removes it once earned; these events stay the X4 counts above. A `no_show` or `driver_no_show` booking simply earns nothing, because it never entered `completed`. Nothing is written to the mark here: only the completion transitions set it (BK-6, BK-14, TR-8; 02 §5.5).

### 3.14 Ratings (X4)

- The window opens when the booking becomes `completed` and closes 7 days later. Bookings that were never `completed` (no-show, driver no-show, cancelled) cannot be rated; a disputed booking can, if it was `completed` before the dispute.
- Each side rates the other once per booking: 1–5 stars plus positive tags only. Tags for a driver: `punctual`, `safe_driving`, `friendly`, `clean_car`; for a passenger: `punctual`, `friendly`.
- **Double-blind:** both ratings stay hidden until both exist, then are revealed together (`revealed_at`). A one-sided rating at the window's end stays hidden for good (PLAN §9 L9 default).
- The average appears once a member has ≥ 3 revealed ratings.
- *As built Sat 26 Dec 2026 (B76, the card reads; decisions log):* what **other members** see is not the live average. It is a copy (`profile_private.public_rating_avg`, `public_rating_count`) that moves only when at least three more revealed ratings exist than it covers, so three or more move it together and no change of it is one member's stars; with no removal that is every full group of three, oldest first. The member's own average, tags and export are the same grouped copy (the student, 27 Dec 2026: a member reads totals only); their own count and the staff detail stay live. No screen or help text says the count is up to the minute. **Known limits:** a rater with two of a group's three ratings can work out the third, as "the average after 3" already allows; a group of equal extremes (5.00 or 1.00) says each of its stars.
- *As built Sat 26 Dec 2026 (B76, the search and request reads):* the same copy and counts also come with a search row's `driver` (a prospect's card is built from the row) and with `other_member` of a seat request or invite **while it is pending**, in `get_ride_request` and `list_ride_requests`. A closed request, and a member the read shows as null, carry neither.
- A rating of 1–2 stars makes the RPC return `offer_report = true`, and the app offers a private report.
- `rating.requested` at arrival + 30 min (push, moved out of quiet hours).

### 3.15 Conversation lifecycle (1:1 chat)

- One conversation per booking (driver ↔ passenger), created at BK-1 (and at each renewal). Group chat is X7.
- *As built Sun 27 Dec 2026 (B92, the trip group, `features.group_chat`):* `send_message_to_group`, `list_group_conversations`, `list_group_messages` and `mark_group_read`, with §4.8's rules for a line; read-only after `read_only_at` and at once when the trip is cancelled; `message.new` `{group_id}` to every other current member not across a block, with the generic push line.
- *As built Sun 27 Dec 2026 (B92, reporting a group line):* `create_report` with `message` takes a line its caller could read when it was sent, whatever a later block or lost seat says; staff see the frozen snapshot (with the yes, at most 10 lines each side under the same rule), never the group, and can remove only a snapshot line.
- Writable until `read_only_at`: `arrived_at + 24 h` (or `planned_arrival_at + 24 h` if the trip never arrived); on a booking cancellation `least(read_only_at, now + 2 h)`; on a block `now`; for a suspended member, read-only for them only.
- **Amended (S0-126, Fri 16 Oct 2026):** `read_only_at` = `arrived_at + 7 days` (or `planned_arrival_at + 7 days`), was 24 h; the cancellation and block rules above are unchanged; deletion stays 30 days after the trip unless under report.
- Purged at the trip's reference time + 30 days (`private.job_privacy_retention`), unless `legal_hold` (an open report or dispute).
- Quick replies (fixed codes, 02 `messages.quick_reply_code`): driver `at_pickup` ("I'm at the pickup point", also the « I'm here » signal of DL-1), `running_5_late`, `running_10_late`, `on_my_way`, `cant_find_you`; passenger `at_pickup`, `running_5_late`, `running_10_late`, `cant_find_you`, `boarded`.
- **Amended Sat 28 Nov 2026 (B35):** the passenger set also holds `on_my_way` ("On my way"), as 05 §13.4's table gives it to both sides and the student's locked S10-Conversation board (S0-120) draws it on a passenger's trip day; `send_message`'s check of the code against the sender's role (§4.8) uses this set. 02's CHECK already lists the code.

### 3.16 Live session (Core since S0-58, build step B38a; metadata only)

`live_sessions`: `active` → `ended`.
- **A condition to offer rides** (amended Thu 8 Oct 2026, S0-58): every trip, in either direction, shares the driver's live position with its booked passengers from the driver's Start trip tap until the trip ends. Publishing needs a current `live_location@v2` consent (§4.2 step 11). Withdrawing it in the privacy centre blocks future publishes; a trip already sharing keeps sharing to its end; a published trip not yet started asks again at Start trip (`start_live_session` answers `live_consent_required` and the app shows M38). The legal basis is "necessary to run the trip the driver offers" (02 §6.10.1; section 08's DPIA note). If USJ refuses (index OQ-EB-12), sharing becomes optional again.
- `start_live_session`: the driver; trip `in_progress` with `driver_started_at` set (the app calls it right after `start_trip`, TR-3, so from `departure_at − 15 min`); `features.live_location` on (the core privacy kill switch, §1.6); a current `live_location` consent; one active session per trip; `expires_at = least(coalesce(latest_arrival_at, planned_arrival_at) + 30 min, started_at + 2 h)` (section 02 §6.10.1, research 09 §3.4).
- End reasons (02 `live_end_reason`): `driver_stop`, `trip_completed`, `trip_cancelled`, `campus_reached`, `last_dropoff`, `cap`, `app_closed`, `roster_changed`. A roster change ends the session with `roster_changed`, and the driver's app starts a new one on a new UUID topic (instant revocation, research 09 §3.2).
- **No Stop or Pause mid-trip** (S0-58): sharing ends only by the stop rules: the arrival at the campus (the geofence or the driver's « Arrived » tap, `campus_reached`, through `report_arrival`), the last drop-off (`last_dropoff`), a cancel or an interrupt (`trip_cancelled`, TR-5, TR-7), the trip's completion (`trip_completed`), or the cap `expires_at` (`cap`; the app shows "Sharing ended (time limit)"); and the privacy kill switch: turning `features.live_location` off ends every active session at once (`switched_off`, 06 §9.10), as before S0-58. `driver_stop` and `app_closed` are not written in v1: a closed app or a lost signal leaves the session active until a stop rule ends it.
- **Nobody left, from a campus** (as built Thu 24 Dec 2026, live location review): when a roster change leaves a `from_campus` trip with no confirmed or boarded seat whose passenger can watch (the last one cancels, is marked absent or is removed; or a block with the driver or a suspension, which keep the seat of a running trip), the session ends as `roster_changed`, no `live.restart` is sent (a suspension or ban may still send one, since it ends the session before it marks the account) and `start_live_session` answers `invalid_state` (`rule: nothing_to_share`, neutral so that the driver cannot tell a block from a cancel): the rest of the drive is usually home (08 L-5). A `to_campus` trip goes on sharing until the campus, where the arrival is detected.
- **Without sharing, the trip still runs** (S0-58): if the driver never taps Start trip, refuses the phone's permission or loses signal, passengers see "Ride hasn't started yet", "Live location not shared for this trip" or "Last position 3 min ago". None of these is penalised; only the arrival promise counts (§3.10).
- Positions are never stored (Realtime Broadcast only, research 09 §3); only start, stop and arrival events are kept (APP-CONCEPT §2).

### 3.17 Moderation ladder, reports and blocks

**Reports** (`reports.status`): `open` → `in_review` (a moderator claims it) → `actioned` | `dismissed`. The reporter gets `report.received` and `report.closed` (in-app, generic outcome).
- `create_report` stores an **evidence snapshot** (for a message: the message and, if the reporter agreed, the 10 messages before and after it; for a user or trip: the fields the reporter could see), sets `legal_hold` on the conversation, and dedupes an identical open report by the same reporter.

**Actions** (`moderation_actions.action`, 02 enum): `warn`, `suspend` (7 or 30 days), `ban`, `lift`, `remove_content` (a message or, from X1, a profile photo), `security_cancel` (section 06). Each needs a reason (≥ 10 chars), links the report when there is one, and writes `audit_log`.
- **Ladder** (APP-CONCEPT: warn → suspend → ban, always a human decision): the console suggests the next step from the member's actions in the last 12 months (none → warn; warn → suspend 7 d; suspend 7 d → suspend 30 d; suspend 30 d → ban). The moderator may choose any step; `ban` requires the admin role (DL-10). Nothing is automatic.

| Action | Effects |
|---|---|
| `warn` | `moderation.warned` (push "Account notice", in-app text with the reason) *(as built Thu 17 Dec 2026, B40 part 3: the notice carries the staff's optional `user_message`, never the internal reason (06 R-3), and no category)* |
| `suspend` | Until `ends_at`: `assert_active_member` fails with `suspended`. Future trips as a driver departing before `ends_at` → `cancelled_by_system` (passengers refunded, no marks); the driver's series → `paused` until `ends_at`; bookings as a passenger before `ends_at` → `cancelled_by_system`; a standing booking as a *driver* follows its series (→ `paused`), one as a *passenger* is left as it is (B37 part 8h); pending requests, invites and pins → `cancelled`; live sessions ended. A trip already `in_progress` may finish. Read, export, delete and withdraw stay possible. Each recipient gets one push for the whole sanction (DL-17); if a seat or trip of the member appears while the call waits for its locks, it stops whole with `invalid_state` (`seat_appeared`) and staff try again *(as built Thu 24 Dec 2026, B40)* |
| `ban` | As `suspend` without an end; series and standing bookings → `ended`; the RPC signs the member out in its own transaction (`private.end_user_sessions`, 08 §5.8; *as built Wed 23 Dec 2026, B40: a suspension too; no event or Edge Function*); a `banned_subjects` row stores `hmac(tid ‖ oid)`, so the Before-User-Created hook refuses a new sign-up even after the account is deleted |
| `lift` | Ends a suspension early (appeal); paused series resume with the standing bookings that wait on them (a suspended passenger's seat was never paused) |
| `remove_content` | The message (or photo) is hidden from both participants (`messages.hidden_at`) and kept only in the report evidence |

- **The Verified mark** (identity rules, Fri 2 Oct 2026; DL-19; a milestone since S0-38): no action removes it, and a `lift` has nothing to restore (OQ-14, withdrawn): a warned member keeps it, and a suspended or banned member keeps it too but is out of every ride context while the sanction lasts, so nobody sees it then. The console shows staff the date it was earned (06 `admin_get_user`, from 02's `profiles.verified_at`).

**Blocks** (`block_user`): the pair can no longer see each other's trips, pins or requests (RLS and every RPC check `is_blocked_between`); DL-9 cancels their shared future active bookings as `cancelled_by_system` (no fee, no mark, logged for moderators), cancels pending requests and invites between them, ends their standing bookings, and makes their conversations read-only now. `unblock_user` removes the row and restores nothing.

### 3.18 Account deletion ("settle first, then delete")

**Amended (S0-143, Fri 16 Oct 2026):** account deletion **can always be started**, after Apple's guideline 5.1.1(v) ("apps that make it unnecessarily difficult for someone to delete their account will not pass review", research 13): on M61 **Delete my account** is no longer disabled by blockers, only by the typed USJ e-mail (S0-126); after the step-up sign-in the deletion starts at once; what settles on its own (a trip in progress, an open dispute, an unsettled hold, a pending top-up or withdrawal) **schedules** the deletion, which then completes automatically when the last of them clears; the page shows the **expected completion date** where one is known (`release_at`, `clears_at`); a **confirmation** is given when the deletion is done; the "what is kept" text (`deletion.confirm`) also names the ratings given (kept without the rater) and the pseudonymised trips and bookings (03 §3.18 step 3). **Open, settled when M61 is redrawn on the S11-Privacy board before B43:** how the member's upcoming seats and trips as a driver are handled (cancelled at once under the normal cancellation rules, with the fee or mark shown before confirming, proposed; or the deletion waits for them); a remaining wallet balance (X6); what the member sees and can still do between the start and the completion (signed out at once, or a "deletion scheduled" page; whether a driver can still finish a trip in progress, with live sharing kept until it ends (S0-58), and whether a party can still answer an open dispute, since 03 §3.18 step 3's `deleting` status refuses every RPC); the confirmation's channel for a scheduled deletion; how the existing bounds apply (08 §20.11: disputes decided within a 5-working-day target, every blocker cleared within the 10 days of Law 81 Art. 101, which also bound the "deletion waits for them" option). The blockers below become the things that **schedule** a deletion (or are settled by it), not things that refuse it; T-DEL-1 changes accordingly at B43 (each kind schedules or settles the deletion, none refuses it), and the scheduled state is added to 02 and to this section at B43.

**Amended Wed 23 Dec 2026 (the student's decision of the same day; B43 part 5a):** the five open points above are settled. (1) **Upcoming seats and trips end at once**, under no fee and no mark: the member's trips not yet started are cancelled as the driver's own doing (`cancel_reason_code = 'other'`, never late: passengers can read a trip's reason and it must say nothing about the account; the passengers and requesters get the usual `trip.cancelled` notice) and their seats on trips not yet started end as the passenger's own (`member_choice`; the driver gets the usual notice); pending requests, open pins and series end too. A **trip in progress** (and a seat on one, and a trip still boarding with someone on board; an arrived trip has nothing to finish) is kept: the member keeps every trip-day call until it is over (`private.running_trips`), and live sharing is not touched. A scheduled account loses its staff powers at once (`has_role`), and the last admin who can act cannot schedule (`last_admin`). (2) **No wallet balance blocks** in v1 (MockWallet is a test balance). (3) **The member is signed out everywhere at once** (`auth.sessions` rows deleted); the app shows a "deletion scheduled" page, and the calls that finish a trip in progress or answer a dispute stay open (`assert_not_deleted`), while everything that starts something is refused once no trip is running (`private.assert_active_member` reason `deletion_scheduled`; `private.is_active_member` is false); a member with a trip running keeps both until it is over (a trigger on trips, series, bookings, requests and pins refuses any new row for a scheduled member, so nothing new starts even then). (4) **The scheduled state** is `profile_private.deletion_requested_at is not null` (02 §6.1.10, already returned by `get_my_account_state` with `deletion_due_at`); the account status stays what it was until completion, when `deleting` refuses every RPC. The completion date is **ten days after the request** (Law 81, article 101), whatever is left. (5) **The confirmation** is a goodbye message on the last screen, never an e-mail; at day 10 the deletion completes anyway: an **open dispute is kept without the name** (pseudonymised, under a legal hold). `get_deletion_blockers()` returns `[{kind, id, action}]` with kinds `trip_in_progress` (action `finish_trip`) and `open_dispute` (action `wait_for_staff`); no label or date is sent, the app words each. **No push** reaches the member after the request: their push tokens are deleted and queued pushes cancelled, except while a trip of theirs runs (then they stay, `private.emit` queues pushes for them only while it runs, and `svc.outbox_claim` cancels, instead of claiming, any due push of theirs once it is over); the goodbye is a screen, never a push. `request_account_deletion()` (a client RPC, step-up) answers `{requested_at, due_at, blockers}` and is idempotent. *As built (part 5a, the request; the completion is parts 5b to 5d).* *(Wed 23 Dec 2026, part 5b, the completion: `svc.delete_account(uid, now)`, service only, runs when `private.deletion_ready` says so: a deletion was requested, no trip of the member is running (never mid-trip, even after the tenth day), and before the tenth day no open dispute is left. It ends what is still ahead (`private.deletion_effects`), purges the idempotency keys, rate-limit counters and route quotes, writes a withdraw row for each consent still granted, deletes the profile (02's cascades and set nulls) and writes the audit row `account.deleted` (counts only). `trips_driver_chk` was widened by one state (a trip with no driver may be `arrived`, as well as over) so a driver can go while a contest on their trip stays open for staff; `bookings_passenger_chk` was not (a disputed seat keeps its passenger, 02 §6.4.5), so a member whose seat is under a contest waits for staff to decide it (`seat_in_contest`), and one with a mark still open to contest (a mark open to contest, as the seat's passenger or as the driver of the trip, arrived or interrupted) waits for the contest window (`mark_pending`): the later contest or counter-claim needs the other side's id. The student chose both waits on Wed 23 Dec 2026 (they depart from "at day 10 the deletion completes anyway" for these two cases). A suspension still running (`suspended`) or a report still open against the member (`open_report`) holds the completion back until the tenth day, and not beyond it (the student, 24 Dec 2026); a suspension that outlasts the tenth day leaves a one-way code of the identity (`private.banned_subjects`, the ban's keyed hash, with `until` set to the suspension's end) until it ends, so the member cannot return as a fresh, active account meanwhile and the privacy notice says so; a report still open then stays for staff with no target id, and the same code is kept for it until the report is closed (decided by the PC manager on the student's delegation, 24 Dec 2026), or until the suspension it leads to ends (`admin_sanction_departed` decides such a report: the account is gone, so `admin_apply_sanction` cannot), or as a ban's stands. The driver's full name is removed from the passengers' reminders (`ctx.driver_name`) with the driver. A seat still active on an arrived trip is ended with the member (boarded: completed, by the system; confirmed: cancelled), and a contest's link to the member's mark is set null before the marks go (the contest stays open for staff). `account_status = 'deleting'` is not set: the completion is one transaction, so no session sees the in-between state, and the member row is read again under its lock, so a second call finds nobody. A report's evidence snapshot is frozen (06 §9.3) and keeps the name as filed until the report's retention ends. The sign-in account (`auth.users`, with its sessions and identities) is deleted in the same transaction, so step 4's `auth.admin.deleteUser` after the commit is not used (it left a gap in which a token could sign the member in again and make a fresh empty profile under the same id); the member no longer calls an Edge Function: the day-10 job does.)*

**Amended Thu 24 Dec 2026 (decided by the PC manager on the student's delegation of 24 Dec; B43 part 6):** a requested deletion **never completes before the seventh day and always completes by the tenth** (what holds a member back, a trip in progress or a seat under contest, stays as decided on 23 Dec). The member is signed out at once and nothing new can start, as since the request; the scheduled page shows the date plainly, so nobody thinks it is done the same minute. The delay is deliberate. The earliest moment is one named value, `private.deletion_earliest_at(requested)` (request plus 168 hours), beside `private.deletion_due_at` (240 hours); the deletion job (every ten minutes, so never more than ten minutes past the tenth day for a member nothing holds) completes only members past the first and not held. What holds a member back stays as decided on 23 Dec and can outlast the tenth day: a trip in progress, a seat under contest, an open mark, a missing identity or a missing key (the job reports an overdue member in `job_runs`). The privacy notice's « within 10 days of the request » keeps its meaning.

**Blockers** (`get_deletion_blockers()`; the privacy centre lists them with an action):
| Blocker | Clears when |
|---|---|
| `upcoming_booking` (active, as a passenger) | The member cancels it (the normal rules apply, including a late fee) |
| `upcoming_trip_with_passengers` (as a driver) | The member cancels it (the normal rules apply, including the late mark) |
| `trip_in_progress` | The trip arrives |
| `open_dispute` (either side) | An admin resolves it |
| `unsettled_hold` (as payer or payee) | The release job settles it (the list shows `release_at`) |
| `wallet_balance` (`available > 0`) | The member withdraws it |
| `pending_withdrawal`, `pending_topup` | The provider confirms or fails it |

*(Notes as built, B43 part 5b, Thu 24 Dec 2026: a block hides a pair's thread, seat and exact locations while its row exists; when the blocker is deleted the row goes and the other id on those rows becomes null, so the completion keeps a thread a block closed, and the seat a block ended, hidden for the blocked member, and takes the deleted member's own exact locations off the rows that stay: the pin and the route line of their trips, the stops they own, and the ride requests they made as the passenger. Their trips' labels stay for a trip somebody rode (a completed seat); the words they wrote always go, and the place names they typed go from a trip nobody rode and from a seat that never completed (B43, 24 Dec 2026: `private.clear_member_free_text`, the one character `—` for a typed place name, also on the stops they own; B43, 25 Dec 2026: the old and new notes and place names in the history of edits to their trips, `trip_changes.fields`, go too, whether or not somebody rode, by the same trigger).)*

**Handled automatically at deletion:** pending requests, invites and pins (withdrawn); trips with no active booking (cancelled, no mark); series and standing bookings (ended); push tokens; blocks; consents (one withdrawal-proof row kept); vehicles and Storage objects; the member's own messages.

**Flow:**
1. `get_deletion_blockers()` returns an empty list.
2. The app forces a fresh sign-in (step-up, §4.10) and calls the Edge Function `delete-my-account`. *(Superseded Thu 24 Dec 2026, B43 as built: the app calls `request_account_deletion()` after the step-up; the day-10 job (a later part) calls `svc.delete_account`; there is no `delete-my-account` function, and no `account_status = 'deleting'` is set before the completion. See the amendment of Wed 23 Dec above.)*
3. The function calls `svc.delete_account(uid)`, one transaction: lock the member's remaining trips (level 3, ascending id), then take the member's advisory lock (level 4); re-check the blockers; set `profile_private.account_status = 'deleting'` (every RPC then refuses the member); run the automatic steps; **pseudonymise** what must stay: `bookings.passenger_id` and `trips.driver_id` → `null` (02: no pseudonym column; the null id is the pseudonymisation), `wallet_accounts.owner_id` → `null` (the ledger is untouched and still balances), ratings given by the member keep `rater_id = null` (other members' averages stay right), reports against the member stay under legal hold with the id set null, `audit_log` keeps the UUID only; delete `profiles`, `profile_private`, `attestations`, `reliability_events` about the member.
4. After commit, the function deletes the Storage objects and calls `auth.admin.deleteUser(uid)`, then writes an `audit_log` row without personal data. *(Superseded Wed 23 Dec 2026, B43 part 5b: `svc.delete_account` deletes `auth.users` and any half-done sign-in flow itself, in the same transaction, driven by the day-10 job; no Edge Function or `auth.admin.deleteUser` is used. See the amendment above.)*
5. A later SSO sign-in creates a new, empty account, unless `banned_subjects` holds the identity.

### 3.19 Wallet (X6, MockWallet in « MODE TEST »)

**Accounts** (`wallet_accounts`, one row per owner, kind and currency; v1 currency USD, cents):
| Kind (02 `wallet_account_kind`) | Owner | Sign rule |
|---|---|---|
| `user_available` | member | ≥ 0 (CHECK) |
| `user_held` | member (as payer) | ≥ 0 (CHECK) = Σ of the member's open holds |
| `user_withdraw_pending` | member | ≥ 0 (CHECK) |
| `user_receivable` | member | **Reserved, not used in v1** (critic pass): a driver's debt after a reversal belongs to a licensed partner's go-live; v1 corrects money only with `admin_wallet_adjustment` |
| `ext_topup_clearing`, `ext_withdraw_clearing` | system, per provider | any sign |
| `platform_suspense`, `platform_writeoff` | system | any sign; every use has a reason |

**Journals** (`wallet_journals` header + `wallet_ledger` lines, both append-only: `UPDATE`/`DELETE` revoked plus a raising trigger; a deferred constraint trigger checks Σ lines = 0 per journal; `idempotency_key` unique):
| Journal kind | Lines |
|---|---|
| `topup_credit` | `ext_topup_clearing −x`, `P.user_available +x` |
| `hold` | `P.user_available −h`, `P.user_held +h` |
| `release` | `P.user_held −h`, `D.user_available +s`, `P.user_available +(h − s)` (lines with 0 are omitted): an arrival settlement, or the staff amount after a dispute |
| `no_show_capture` | as `release` with `s` = 100 % of `price_final` |
| `late_arrival_refund` | as `release` with `s` = the late-arrival share (§3.10) |
| `late_cancel_split` | as `release` with `s` = the late fee |
| `hold_return` | `P.user_held −h`, `P.user_available +h` (`s = 0`) |
| `withdrawal_request` | `D.user_available −w`, `D.user_withdraw_pending +w` |
| `withdrawal_complete` / `withdrawal_fail` | `D.user_withdraw_pending −w`, `ext_withdraw_clearing +w` / the reverse of `withdrawal_request` |
| `reversal` | **Reserved, not posted in v1** (critic pass; the enum value stays for the go-live seam) |
| `admin_adjust` | against `platform_suspense` or `platform_writeoff`, reason required; above US$20 a second admin approves (section 08 §10.8) |

Journal kinds are 02's `wallet_journal_kind`; "the settlement journal" below means `release`, `no_show_capture`, `late_arrival_refund` or `hold_return`, chosen by the hold's `rule`.

**Posting** (`private.post_journal(kind, idem_key, ref, lines)`): return the existing journal if `idem_key` is known; check Σ = 0; lock the involved `wallet_accounts` rows in ascending `id` order (`FOR UPDATE`); insert the header and lines; update the balances. The no-overdraft CHECK is the last line of defence: a violation (`23514`) is turned into `insufficient_funds` by the caller. *(As built Sat 26 Dec 2026, B82: the ledger's advisory lock is taken before any wallet account lock and before the audit log's lock, and both are held to commit; a path that posts takes it after its trip and booking locks, and a bulk path locks all its bookings before its first post. `private.post_journal` refuses a used key whose legs differ.)* **Invariants** (nightly job and pgTAP): every journal sums to 0; no member account below 0; for every hold `released_minor + returned_minor ≤ held_minor` and, when settled, `=`; Σ open holds per payer = that payer's `held` balance; every balance = Σ of its ledger lines.

**Holds** (`wallet_holds.status`, one hold per booking):
| # | From → To | Trigger | Journal |
|---|---|---|---|
| WH-1 | ∅ → `held` | BK-1, BK-3 | `hold` |
| WH-2 | `held` → `scheduled` | BK-6, BK-7, BK-8 (sets `release_at`, `rule`) | — |
| WH-3 | `held`/`scheduled` → `disputed` | BK-12, BK-13 | — |
| WH-4 | `disputed` → `settled` | BK-14 | the settlement journal (staff amount) |
| WH-5 | `scheduled` → `settled` | `job_release_due` | the settlement journal |
| WH-6 | `scheduled` → `release_blocked` | `job_release_due` over a limit | — |
| WH-7 | `release_blocked` → `settled` | `job_release_blocked_retry` (limit now fine) · `admin_retry_release` (action `retry` or `return`) | the settlement journal |
| WH-8 | `held` → `settled` | BK-9 (late: split; early: returned), BK-10, BK-11, TR-5, kill switch | `late_cancel_split` or `hold_return` |

**Top-up** (`wallet_topups.status`, 02 enum): `pending` → `completed` | `failed` (including over a limit at credit time, `failure_reason = 'over_limit'`) | `expired` (no event within 30 min) | `cancelled`.
- `start_topup` checks: wallet on; amount ≥ US$1.00 (presets US$5/10/20 or a custom amount); `total balance + amount ≤ max_balance`; `this month's inflow + amount ≤ max_inflow_month`; ≤ 3 pending top-ups.
- The money is credited only by a **signed provider event** (`wallet-webhook`, HMAC over the raw body, 5-minute timestamp tolerance, dedupe on `(provider, event_id)`; research 08 §4.3, 10 §4.5), which re-checks the limits at credit time (a race between two top-ups ends in `failed` (`over_limit`) and a provider refund).
- After a credit, `private.retry_unfunded_for_user(uid)` retries that member's `awaiting_funds` bookings.

**Withdrawal** (`withdrawals.status`, 02 enum): `requested` → `completed` | `failed` | `cancelled`.
- `start_withdrawal` checks: a fresh sign-in (step-up); amount ≥ US$1.00 and ≤ `available`; one pending withdrawal at a time. Allowed even when the wallet is switched off.
- The destination (Whish, OMT or a bank account) is chosen on the **partner's hosted page**; the app stores only the kind and the partner's opaque reference, never an account number.

**Limits** (`private.wallet_limits(uid)` = the minimum of legal, provider and product):
- balance: `available + held + withdraw_pending ≤ max_balance` (US$3,000 by default), checked at top-up and, for the payee, at every release;
- monthly inflow (Beirut calendar month, non-revolving: outflows never free room): Σ of `topup_credit` plus the payee side of the settlement journals ≤ `max_inflow_month` (US$10,000);
- paid trips per driver per day ≤ 2 (checked at accept; `wallet.max_paid_trips_per_driver_day`, admin-configurable; confirmed by the student, 28 Sep 2026).

**Kill switch** (`admin_set_wallet_enabled(false, reason)`):
1. takes `FOR UPDATE` on the `wallet.enabled` settings row (accepts in flight hold `FOR SHARE`, so they finish first or see the new value);
2. settles every hold not yet settled (`held`, `scheduled`, `disputed`, `release_blocked`) as `returned` in the same transaction (at USJ scale a few thousand rows at most), with one `audit_log` row for the bulk action and one `hold_return` journal per hold;
3. sets `payment_mode = 'none'` on the active bookings, which continue as free rides (DL-15);
4. refuses new top-ups and holds (`wallet_disabled`); withdrawals stay open;
5. pushes `wallet.disabled` to every member with a returned hold.
Switching it back on affects new acceptances only.

### 3.20 Notification outbox

**Rows** (`notification_outbox.status`, 02 enum `outbox_status`): `pending` → `sending` → `sent` | `failed` (→ `pending` again after a back-off) | `dead` (after 6 attempts) | `cancelled` (the event no longer applies, for example a reminder for a cancelled booking).

**Dispatch:**
1. `private.emit` inserts the in-app `notifications` row and, when the event pushes, a `notification_outbox` row (`dedupe_key` unique, `not_before`, `priority`, `collapse_key`, the generic text key).
2. An `AFTER INSERT` statement trigger on the outbox calls `net.http_post` to the `notify-dispatch` Edge Function; pg_net starts the request only after the transaction commits [V], so a rolled-back event never pushes.
3. `notify-dispatch` claims rows through `svc.outbox_claim(100)` (`status = 'pending' and not_before <= now()`, `FOR UPDATE SKIP LOCKED`, sets `sending`, `attempts += 1`), sends them to Expo Push in batches of ≤ 100 (the documented maximum per request [V]), and records the tickets through `svc.outbox_mark`. *Amended Fri 13 Nov 2026 (B13a review round 1): each claimed row carries its `attempt`, the claim's token, and each result given to `svc.outbox_mark` names it; a row moves only while it is still `sending` under that attempt, so the late result of a claim the sweep reset (step 5) and another dispatcher took again is skipped.* *Amended Fri 13 Nov 2026 (B13b): a row is `sent` when at least one of its tokens got an ok ticket (with those tickets), so a retry never pushes twice to a device that already has it; otherwise `failed` with a retry when any token's failure was retryable, else `dead`. A row whose generic key has no text in `packages/i18n` sends nothing and is `dead` (`unknown_key`). A response lost after Expo accepted is the one case that pushes twice: the row fails as a network error and is sent again (measured end to end in B13b; at least once, as step 5 says).*
4. Failures (network, HTTP 429, 5xx; *B13b: and the ticket error `MessageRateExceeded`*) go back to `pending` with `next_attempt_at = now + 2^attempts min` (Expo recommends exponential back-off [V]); a ticket error `DeviceNotRegistered` deletes that push token (Expo: stop sending to it [V]). *Amended Fri 13 Nov 2026 (B13b review round 1): each row is marked on its own `svc.outbox_mark` call, tried up to three times (a repeated mark changes nothing), with only the tickets that call takes (its id form, at most 100), so one failed call or one refused row never leaves the rest of the claim `sending` for the sweep to push again; the dead tokens are pruned even when a mark fails. A request Expo refuses as a whole with a 4xx other than 429, 401 and 403 is split in halves and sent again until the refused message is alone, so only that message's row is `dead`. A 401 or 403 (the access token) stays `dead` as this step says: whether it should be retried is open for the student.* *Amended Fri 13 Nov 2026 (B13b review round 2): only a 400 or a 413 is split; any other whole-request 4xx (401, 403, 404, 405, 408) is the same for every part, so it is not split and the claim's rows are `dead` in one request. A token whose message is refused alone after a split, while Expo took another message of the same request, is deleted like a `DeviceNotRegistered` one, so the split is paid once; when every part is refused, nothing is deleted. A mark retried after a call whose answer was lost counts by its own outcome, and each dead token's deletion is tried on its own.* *Amended Fri 13 Nov 2026 (B13b, cross-check of the round 2 fixes): a taken request-mate alone does not prove the lone refusal is that token's own, since a request-level 400 (a proxy or gateway glitch) can clear partway through the split. The lone refused message is sent alone once more after the split, and its token is deleted only if that resend is refused with a 400 or a 413 too; a resend Expo takes sends the row.*
5. `outbox-sweep` (every minute) re-sends due rows and resets rows stuck in `sending` for more than 5 minutes. `push-receipts` (every 15 min) reads receipts ≥ 15 min old (Expo's recommended delay; receipts expire after 24 h [V]). *Amended Fri 13 Nov 2026 (B13a): `svc.push_receipts_due()` returns the tickets of rows sent 15 to 35 minutes ago, with no stored "checked" mark. Each run's window is set by when it reaches the function, after pg_net and a cold start, so the windows of two runs in a row overlap by 5 minutes (review round 1): a run up to 5 minutes later after its tick than the one before still reads every ticket, and a ticket in the overlap is read twice, which changes nothing (reading a receipt has no effect and `svc.prune_push_token` is idempotent). A missed run, or one more than 5 minutes later than the one before, leaves tickets unread, and the 90-day unseen rule still removes a dead token.* *Amended Thu 24 Dec 2026 (B13a): the window is 15 to 65 minutes, so the run after one that Expo failed still reads its tickets.*
6. Expo's limit is 600 notifications per second per project [V]; USJ-scale volume is far below it.

*Amended Thu 24 Dec 2026 (B43 part 1b):* a member who asked to delete their account gets no push (§3.18): `private.emit` queues none unless a trip of theirs is running (the in-app notice is still stored), and `svc.outbox_claim` cancels, instead of claiming, a due push of such a member once no trip of theirs runs.

*Amended Tue 15 Dec 2026 (B89, the X7 design pass): X7's events and rules are in `docs/design/review-log.md`: `booking.instant_created` (X7-1), the saved-ride alert's daily cap and generic push (X7-2), group chat's fan-out and role-free text (X7-3), and the event types each M65 switch mutes, the inbox row always kept (X7-4).*

**Reminders** are **scanned, not pre-scheduled** (`private.job_enqueue_reminders(p_now)`, every minute): for each active booking and each trip with an active booking, when `pickup_at − 60 min` (passenger) or `departure_at − 60 min` (driver) is in `(p_now − 10 min, p_now]`, emit `reminder.t60` with `dedupe_key = 'reminder.t60:' ‖ booking_or_trip ‖ ':' ‖ epoch(that time)`; the same for 15 min. An edited time produces a new key, so the reminder follows the edit; a reminder whose window passed more than 10 min ago is skipped (no late "in 60 min" pushes), and a booking accepted 30 min before departure gets only the T−15 one. Likewise a trip published less than 60 min ahead (the publish lead is 30 min, DL-16) simply has no T−60 reminder: the T−15 one is its first (student answer, 28 Sep 2026).

**Bulk operations** (DL-17): the functions listed there pass one `operation_id` to `private.emit`, which writes every inbox row but inserts the outbox row with `dedupe_key = '<operation>:<operation_id>:<recipient>'`, so each recipient gets one push per operation (the inbox lists each affected occurrence). Test T-OUT-5: a Mon–Fri series edit with `p_apply_to_materialised` gives a standing passenger 5 inbox rows and 1 push. *As built Sat 26 Dec 2026 (B34 follow-up): the one push is queued by the operation's first event, so its text used to name that event's trip. When a second event arrives under the same push key `private.emit` marks the outbox row `bulk`, and `svc.outbox_claim` gives a bulk row no `trip_at` and no `role`: the lock screen then shows the generic line, not one trip's day and time. A recipient whom the operation reaches through one event keeps that trip's time.*

**Lock-screen text is always generic** (APP-CONCEPT §2). The push carries no name, place, amount or message text; `data` holds only `{type, trip_id | booking_id | conversation_id}` for the deep link. The in-app inbox shows the details. *Amended Sat 28 Nov 2026 (B25): the push `data` that `notify-dispatch` sends (B13b) is `{type, id, url?}`: `id` is the notification's id, `url` the row's `deep_link` when it has one (02's CHECK allows any of the three schemes; the app accepts only its own). Besides `url`, whose path can name the target's id, it holds no id. The app reads the trip, booking or conversation id from the inbox row's `ctx` by that `id`, and the screen from the type and those ids (05 §11).*

**Amended (S0-122, Fri 16 Oct 2026):** the lock-screen push says **what happened and the trip's time, never a name, a place, an amount or message text** (L2): a short title and one line, for example "Request accepted" / "Your Mon 07:30 trip is booked", "Pickup in 15 minutes" / "Be at your pickup by 07:39", "New message" / "From your driver, Mon 07:30 trip"; the server renders the generic key with the parameters `{title_kind, day, time, role}` only, so the privacy rule (APP-CONCEPT §2) holds; the inbox row keeps the full text. The texts below become the fallback when a parameter is missing; the title per event is `notifications.push.<event>.title` (i18n).

*As built (Wed 23 Dec 2026, B34):* `svc.outbox_claim` hands `notify-dispatch` two more values for an event whose inbox `ctx` names a trip (`trip_id`, or for a message the trip of its `conversation_id`), the trip's `departure_at` (`trip_at`) and the recipient's `role` (`driver` or `passenger`), and nothing else of the `ctx`. The function draws the day and time in business time (Asia/Beirut) and renders `push.title.<kind>` and `push.at.<kind>` (the `push.*` generic key is the kind; `push.message` also says whose message it is by `role`; a passenger's reminder says "Pickup in about 15 minutes, Mon 07:30 trip" (the reminder runs from the pickup, which can differ from the departure time named); `push.wallet`, `push.account` and `push.staff` carry no time). The title is per kind (the generic key), not per event: "Trip update" / "Your Mon 07:30 trip has an update" covers accepted, declined, cancelled and edited alike, so the lock screen never says more than the key; the wording per event above is not built. With no trip or no valid time the line is the generic one above.

**Amended (S0-122b, Fri 16 Oct 2026):** **messages push like WhatsApp**: the title is the sender's first name, the body the message text (the newest one when they collapse per conversation, 03 §3.20), for example "Karim" / "I'm at the gate, 2 min"; every other push keeps S0-122 (the kind and the time, no names or places); `push.message` is the one exception to APP-CONCEPT §2's generic lock-screen rule, and the phone's own setting can still hide previews until it is unlocked. *Not applied (S0-160): APP-CONCEPT §2 ranks above this decision, so `message.new` keeps S0-122's generic text ("New message" / "From your driver, Mon 07:30 trip") until APP-CONCEPT §2 itself is amended. (§2 was amended Thu 24 Dec 2026 to allow the trip's day and time and the sender's side, but still no name and no message text, so this paragraph's sender name and message text stay not applied.)*

**In-app texts name the campus** (campus update, Fri 2 Oct 2026). A member may have trips to several campuses, so every in-app trip text (the inbox row of every `trip.*`, `request.*`, `invite.*`, `booking.*`, `series.*`, `series_booking.*`, `reminder.*`, `late_arrival.*` and `arrival.*` event) names the trip's campus by `campuses.code` with the direction: "to CST" / "from CST" (for example the second line "Mon 12 Oct · to CST"), except where the S10-Inbox board draws a sentence with no campus (`trip.edited` with its times, `reminder.t60` to campus with the driver). *Amended Wed 23 Dec 2026 (B47): the code, as the board draws it, not the short name. As built Fri 25 Dec 2026: two rows with names in their ctx still name no campus and are owed a fix, `reminder.t15` to campus to a passenger and a `trip.edited` whose departure did not change.* The campus is a place, so it never appears in the lock-screen text above (T-CAMP-9). `private.emit` puts `campus_id` in `ctx` for these events, and the app renders the code. *As built Sat 28 Nov 2026 (B25): the inbox reads eight ctx names, so the steps that emit these events write them: `member_name` and `driver_name` (full names), `campus_id`, `direction` (`to_campus` or `from_campus`), and the instants `departure_at`, `pickup_at` (the promised pickup), `old_departure_at` and `new_departure_at` (ISO strings); a missing value gives the generic row or drops the second line (05 M43). The ids keep 05 §11's names.* *As built Thu 24 Dec 2026 (B36; decisions log): `private.emit` fills what an emitter's ctx lacks from the trip it names (`ctx.trip_id`): `campus_id`, `direction` and `departure_at` on these events, and on `trip.edited`, `trip.route_changed` and `trip.cancelled` the `driver_name`, with `trip.edited`'s `old_departure_at` and `new_departure_at`. The inbox titles the last two with the driver and the day and shows the driver's late cancel reason on the second line. Deleting a driver's profile removes their name from other members' notices.*

| Generic key | Lock-screen text (EN) |
|---|---|
| `push.request` | "You have a new ride request" |
| `push.invite` | "A driver invited you to a ride" |
| `push.trip_update` | "Your trip has an update" |
| `push.reminder_60` | "Trip reminder: departure in about 60 minutes" |
| `push.reminder_15` | "Trip reminder: departure in about 15 minutes" |
| `push.message` | "You have a new message" |
| `push.action_needed` | "Action needed on a trip" |
| `push.wallet` | "Wallet update" |
| `push.account` | "Account notice" |
| `push.rating` | "How was your trip?" |
| `push.staff` | "CoUSJ staff: an item needs review" (section 06 §12) |
| `push.saved_search` | "A ride matches a saved ride" (X7, B91: no day or time) |

**Event catalogue** (push = P, in-app only = I; every event also lands in the inbox):
| Event | Recipient | P/I | Generic key | Priority |
|---|---|---|---|---|
| `request.created` | driver | P | `push.request` | high |
| `request.accepted`, `request.declined`, `request.expired`, `request.cancelled` (trip cancelled) | passenger | P | `push.trip_update` | high |
| `request.withdrawn`, `request.auto_withdrawn` (the notification type for a system withdrawal; the row's status is `withdrawn` with `closed_reason`) | counterpart | I | — | — |
| `request.needs_funds` | passenger (P), driver (I) | P/I | `push.action_needed` | high |
| `invite.created` | passenger | P | `push.invite` | high |
| `invite.accepted`, `invite.declined`, `invite.expired` | driver | P | `push.trip_update` | normal |
| `trip.edited`, `trip.route_changed`, `trip.cancelled`, `trip.started` (only on the driver's `start_trip`, S0-58) | passengers (and requesters for edits/cancels) | P | `push.trip_update` | high |
| `trip.materialised`, `series.holiday_skipped`, `series.conflict_skipped` | driver (and standing passengers for skips) | I | — | — |
| `trip.holiday_prompt` | driver | P | `push.action_needed` | normal |
| `booking.cancelled_by_passenger`, `booking.removed_by_driver` | the other side | P | `push.trip_update` | high |
| `booking.cancelled_by_system` *(added Wed 16 Dec 2026, B39 part 1: BK-11's neutral notice, never why or who)* | the other member of a booking a block cancels (DL-9) | P | `push.trip_update` | high |
| `booking.renewed` | passenger | I (P if the price rose or funds are missing) | `push.trip_update` / `push.action_needed` | normal |
| `booking.renewal_needs_funds` | passenger | P | `push.action_needed` | high |
| `series_booking.ended` | the other side | P | `push.trip_update` | normal |
| `booking.renewal_skipped` *(added Fri 25 Dec 2026, B37 8e-2: a week the renewal could not book, in words that name no cause)* | passenger | P | `push.trip_update` | normal |
| `series_booking.week_skipped` *(added Fri 25 Dec 2026, B37 8e-2)* | driver | I | — | — |
| `reminder.t60`, `reminder.t15` | driver and passengers | P | `push.reminder_60` / `push.reminder_15` | high |
| `driver.at_pickup` | passenger | P | `push.trip_update` | high |
| `noshow.marked`, `driver_no_show.reported`, `late_arrival.marked` (driver) | the marked side | P | `push.action_needed` | high |
| `arrival.recorded` (confirm or contest) | passenger | P | `push.trip_update` | normal |
| `late_arrival.marked` (passengers) | passengers | P | `push.trip_update` | normal |
| `contest.opened`, `contest.resolved` | the other side / both | P | `push.action_needed` / `push.trip_update` | high |
| `message.new` | the other participant | P, collapsed per conversation, at most one per 5 min until read | `push.message` | normal |
| `rating.requested` | both | P, never in quiet hours | `push.rating` | low |
| `rating.revealed` | both | I | — | — |
| `wallet.topup_completed`, `wallet.topup_failed`, `wallet.released`, `wallet.refunded`, `wallet.release_blocked`, `wallet.withdrawal_completed`, `wallet.withdrawal_failed`, `wallet.disabled` | the member | P (refunded: I) | `push.wallet` | normal |
| `moderation.warned`, `moderation.suspended`, `moderation.banned`, `moderation.lifted` | the member | P | `push.account` | high |
| `report.received`, `report.closed` | the reporter | I | — | — |
| `export.ready` | the member | P | `push.account` | normal |
| `content.removed` (a moderator removed a message, or X1 a photo; section 06 §9.3) | its author | P | `push.account` | normal |
| `trip.security_cancelled` (section 06 `admin_security_cancel`) | passengers and the driver | P | `push.trip_update` | high |
| `live.started` (Core since S0-58; the push is `trip.started`) | passengers | I | — | — |
| `vehicle.review_decided` (X3) | the driver | P | `push.account` | normal |
| `wallet.hold_created` (X6, at acceptance) | the passenger | I | — | — |
| `saved_search.match` (X7) | the passenger | P | `push.saved_search` | normal |
| Staff events: section 06 §12 owns them (`staff.report_new`, `staff.report_escalated`, `staff.contest_new`, `staff.admin_granted`, X3 `staff.fuel_price_pending`, X6 `staff.release_blocked`, `staff.wallet_invariants_red`) | staff, never the involved ones | P (digest, at most one per 10 min per type) | `push.staff` | normal |

*As built (Mon 28 Dec 2026, B84):* `wallet.hold_created` is emitted by the booking's hold trigger, in app only, and only when money was held. The one who acts is never told (§1.7), so a passenger who accepts an invite gets no notice.

*Amended Sat 28 Nov 2026 (B25): the staff list above lacks `staff.fuel_price_failed`, which 06 §9.12 (S0-139) sends to every admin when a fetched fuel price fails the hard checks; it is an X3 staff event like `staff.fuel_price_pending`, with the same recipient rule, push digest and key. 06 §12's own table does not list it yet either. Like every `staff.*` type, the app opens the inbox for it (05 §11).*

*Amended Sat 26 Dec 2026 (B70): the price rise of §3.6 step 4 is its own event, `booking.renewed_price_up` (passenger, P, `push.trip_update`, high), sent beside `booking.renewed`, which stays in-app (x3-pricing-impact §3.3). The seat is free to cancel until the departure.*

*Amended Sat 26 Dec 2026 (B70): the list also lacks `staff.settlement_failed`, sent to every admin, the one acting included, when a seat's final price cannot be settled (x3-pricing-impact §3.3). Same recipient rule, push digest and key as the other staff events; 06 §12's table does not list it either.*

*Amended Thu 17 Dec 2026 (B47): the staff list above also lacks `staff.core_invariants_red`, which the nightly `core-invariants` job (§6, RC-23) sends to every active admin, once per kind of drift per Beirut day, with the same push digest and generic text as `staff.wallet_invariants_red`. Its `ctx` is `{check, rows}` and nothing else.*

*Added Thu 24 Dec 2026 (B93 database part; X7; decisions log):* while `features.notification_preferences` is on, the recipient's switch for an event type skips its outbox row, never its inbox row (`private.push_muted`, read by `private.emit`). Requests and invites: `request.created`, `invite.created`, `invite.accepted`, `invite.declined`, `invite.expired`. Trip changes and cancellations: `request.accepted`, `request.declined`, `request.expired`, `request.cancelled`, `trip.edited`, `trip.route_changed`, `trip.cancelled`, `trip.started`, `booking.cancelled_by_passenger`, `booking.removed_by_driver`, `booking.cancelled_by_system`, `booking.renewal_skipped`, `booking.renewed_price_up` (B70), `series_booking.ended`, `driver.at_pickup`, `arrival.recorded`, `contest.resolved`, `late_arrival.marked` to a passenger. Reminders: `reminder.t60`, `reminder.t15`, `rating.requested`. Messages: `message.new`. Saved rides: `saved_search.match`. Every other event is never muted. `booking.instant_created` (X7-1) joins Requests and invites in the step that adds it to the catalogue (B90). A switch acts when the event is emitted: a push already waiting in the outbox (a rating request held by quiet hours) is still sent.

Quiet hours (22:00–07:00 Beirut) delay only `low` events. Trip events are time-critical and always go out.

---

## 4. Operation catalogue

Format of each entry: **inputs** (PostgREST JSON body; coordinates always as `lat`/`lng` numbers), **returns**, **auth**, **validation** (checked in this order; the first failure wins), **effects**, **errors**, **idempotency**, **notifications**. Every client RPC follows §1.1, and "lock trip" and the like follow §1.8. Inputs are trimmed, control characters are stripped from text, and lengths are counted in Unicode characters.

### 4.1 Onboarding, attestations, consents, push tokens (P1/Core)

| RPC | Inputs | Auth | Validation → effects | Errors | Idempotency |
|---|---|---|---|---|---|
| `confirm_age_18` + `accept_legal_document` (02 names; `complete_onboarding` sets `profile_private.onboarded_at` once both exist) | `confirm_age_18(p_is_adult boolean)`; `accept_legal_document(p_kind` ∈ `charter`, `privacy_notice`, `p_version text)` | signed in (the sign-in hook created the `profiles` row) | `p_is_adult` must be true (otherwise the app shows the 18+ refusal screen); the versions must be the current ones → `attestations(kind = 'age_18_plus')`, `consents` rows `charter` and `privacy_notice` (02 `consent_purpose`) | `invalid_input` (`must_be_adult`, `stale_version`) | natural: the same versions again is a no-op |
| `attest_driver` | `p_has_licence boolean`, `p_has_insurance boolean`, `p_version text` | active member | Both true; current version → `attestations(kind = 'driver_licence_insurance')`. No document is stored (APP-CONCEPT §1) | `invalid_input` | no-op on repeat |
| `withdraw_driver_attestation` | `p_ack_late boolean default false` | driver | Future trips → TR-5 as a driver cancellation (late rules; needs `p_ack_late` if any would be late); series → SE-4 | `late_fee_not_acknowledged` | — *Not built (S0-81, Sun 11 Oct 2026): the app has no Withdraw (00 S0-81); a member who stops driving simply stops publishing trips.* |
| `record_consent` | `p_purpose` ∈ `location_pin`, `notifications`, `live_location`, `wallet_terms` (02 `consent_purpose`); `p_text_version text`; `p_action` ∈ `grant`, `withdraw` | not deleted | Append a `consents` row (a withdrawal is a new row). Withdrawing `live_location` blocks future publishes (§4.2 step 11); a trip already sharing keeps sharing to its end, and a published trip not yet started asks again at Start trip (§3.16; amended Thu 8 Oct 2026, S0-58). *Amended Sat 28 Nov 2026 (B24, as built): a grant names the purpose's current version (`private.consent_version`: `location_pin@v1`, `notifications@v1`, or the newest published `live_location_notice` or `wallet_terms` text), else `invalid_input` (`stale_version`); a withdrawal records the version of the grant it closes; 20 grants a Beirut day (08 §14.2 `limits.consents_per_day`), withdrawals never limited* | `invalid_input` (`stale_version` among the rules), `rate_limited` | natural: a repeat of the current state is a no-op (*amended Sat 28 Nov 2026, B24*) |
| `register_push_token` | `p_token text` (Expo token format), `p_platform` ∈ `android`, `ios`, `p_app_version text` (x.y.z; *added Fri 13 Nov 2026, B13a: 02 §6.6.3's `app_version` is not null*) | not deleted | Upsert by token; 10 a Beirut day (08 §14 `limits.push_tokens_per_day`); a token already owned by another member moves to the caller (shared device); `last_seen_at = now()`. *Amended Fri 13 Nov 2026 (B13a review round 1): the limit counts a new token or one moved from another member; a refresh of the caller's own token (the app re-registers at each boot, 05 §10.2) is not counted* | `invalid_input`, `rate_limited` (*amended Wed 9 Dec 2026, B25, as built: B13a raises it at the limit above; "not deleted" is `account_inactive`, §1.2*) | natural (unique token) |
| `unregister_push_token` | `p_token text` | own token | Delete (called at logout) | `invalid_input` (*amended Wed 9 Dec 2026, B25, as built: a null token or one over 255 characters*) | natural |

**The onboarding gate is only these three facts** (18+, charter, privacy notice) on top of the USJ sign-in (campus update, Fri 2 Oct 2026; S0-19, S0-20). There is no faculty step in this server gate (the app asks for faculty and campus right after it, S0-124b), no role step and no badge step: `complete_onboarding` and `assert_active_member` never read a faculty or a role. The app requires the faculty at first run (05 M06b, S0-124b) and the member may change it on their own profile (05 M44); it is never returned by the card DTOs of §4.4; where it shows at all is the person card and the member's own profile (05). Whether the role that the USJ sign-in may carry is stored at all is OQ-11 (settled Fri 2 Oct 2026, S0-37: stored for the console totals only, never per member and never to members). Campuses are not a step of this server gate either (the app asks for the home campus with the faculty): a member picks a campus per trip ("Where to?", S0-31).

### 4.2 Publishing and managing trips (Core)

#### `publish_trip` (client RPC)
- **Inputs:** `p_direction` ∈ `to_campus`, `from_campus`; `p_campus_id uuid` (any active campus: the one the driver picks under "Offer a ride", S0-31; one campus per trip or series, DL-18); `p_pin_lat`, `p_pin_lng double precision` (the driver's departure pin, or the destination pin when leaving the campus); `p_pin_label text` (≤ 80, optional); `p_departure_at timestamptz` (one-off only); `p_latest_arrival_at timestamptz` (one-off `to_campus` only); `p_repeat jsonb` (null for a one-off) = `{weekdays: int[] (1 = Mon … 7 = Sun, distinct), local_departure_time: "HH:MM", local_latest_arrival_time: "HH:MM" | null, starts_on: date, ends_on: date | null, skip_holidays: boolean (default true)}`; `p_seats smallint`; `p_notes text` (≤ 300); `p_price_mode` ∈ `auto`, `lowered`, `free` (X3; default `auto`); `p_price_cap_minor bigint` (for `lowered`); `p_vehicle_id uuid` (X1); `p_instant_booking boolean` (X7, default false); `p_route_quote_id uuid`; `p_client_request_id uuid`.
- **Returns:** `{series_id: uuid | null, trip_ids: uuid[], first_departure_at}`.
- **Auth:** `assert_driver`.
- **Validation:**
  1. idempotency (§1.4);
  2. the campus exists and is active (`campuses.active`; a missing or closed campus → `not_found`, campus); the direction is valid;
  3. the quote: `mode = 'publish'`, `requested_by` = the caller, the same pin (≤ 1 m), campus and direction, not expired (so a quote computed for another campus never passes); *Amended Tue 15 Dec 2026 (B28 quote-departure check, from the security review of B15 part 3d; decisions log): the quote is also for this departure, its first stop's `eta_at` within a second of `departure_at`, checked after step 6 (else `invalid_input` `quote_mismatch`), since the drive depends on the departure's time of day and holidays (04 §3.4); a series quotes its first departure (B29)*;
  4. the pin is inside Lebanon's bounding box and 1–100 km from the chosen campus's point (`campuses.location`; `pin_out_of_area`);
  5. `p_seats` 1–4 (review-log X1-6: no other limit from the car); text lengths;
  6. one-off: `departure_at` in `[now + trip.publish_min_lead (30 min), now + 7 days]` (else `horizon_exceeded` with `detail.rule = 'min_lead'`, DL-16) and its Beirut local time in 05:00–22:59; `to_campus` needs `latest_arrival_at ≥ departure_at + quote.duration_s` (the free-flow drive from the pin to the chosen campus; else `promise_impossible`), `≤ departure_at + 3 h` and a Beirut local time ≤ 22:59 on the same local date (DL-6); `from_campus` must not send one; *Amended Sat 28 Nov 2026 (B28 part 2a; decisions log): a departure or a promise outside the window is `invalid_input` with rule `local_time_window`, a span over `trip.max_promise_span` rule `max_promise_span`; `horizon_exceeded` carries `minutes` and `earliest` (`min_lead`) or `days` and `latest` (`horizon`), `promise_impossible` carries `minutes` and `earliest` (05 M18's copy); the quote's ETA chain is shifted to `p_departure_at`*; *Amended Sat 28 Nov 2026 (B28 part 2a, review round 1; decisions log): the horizon is `trip.publish_horizon` × 24 h, a fixed duration whatever the session's zone (`private.publish_horizon_end`); the promise keeps the table's bounds whatever the quote or the setting says (at least 60 s, at most 3 h); a table CHECK fault is `invalid_input` (`trip`, `check`), never the raw row; the pin is rounded to 5 decimals (02 §1.2); the label and the note follow 08 §15.2's normalisation (`private.clean_text`)*; *Noted Tue 8 Dec 2026 (B28, round 2 of the cloud lane's review): `earliest` and `latest` are timestamps with seconds (`earliest` for `min_lead` is `now()` + the lead, not rounded), so the app that shows them formats them to a Beirut `HH:MM`, `earliest` rounded up to the next minute so that the named minute is accepted, before `errorText`; U+2028 and U+2029 count as line breaks*;
  7. repeat: valid weekdays; both local times in 05:00–22:59; `local_latest_arrival_time` required for `to_campus`, later than the departure time by at least the quote's duration; `starts_on ≥ today (Beirut)`; `ends_on` null or ≥ `starts_on`;
  8. one-off: no overlapping active trip or booking of the driver in `[departure − 30 min, planned arrival + 30 min]`, at any campus (a series checks this per date at materialisation, §3.2; DL-18); *Amended Sat 28 Nov 2026 (B28 part 2a; decisions log): the planned arrival is the quote's drive shifted to the departure; the driver's own bookings join with B33; the overlap exclusion (23P01) is caught as `booking_conflict` too; `detail = {"trip_id", "departure_at"}` of the trip it meets*; *as built Tue 15 Dec 2026 (B33 part 3a; decisions log): the driver's live seats as a passenger are read as its own trips are, the seat's trip's drive (departure to planned arrival) against that range, naming the seat's trip*;
  9. ≤ 10 publishes per Beirut day, all campuses together (a series counts once);
  10. X3: `auto` needs a vehicle with a `vehicle_models` row; `lowered` needs `100 ≤ price_cap_minor ≤ seat_price(1 passenger)` in US$0.05 steps (lower only, never raise; below US$1.00 the only choice is `free`, section 04 N5); X1: the vehicle belongs to the caller;
  11. a current `live_location` consent at `live_location@v2` or later (`private.has_consent`), in **either direction** (else `live_consent_required`, 04 §1.4; the app shows M38 inside the publish flow). Live sharing is a condition to offer rides (§3.16; amended Thu 8 Oct 2026, S0-58). *Amended Sat 28 Nov 2026 (B28 part 2a; decisions log), the student's answer "Keep 8 Oct rule": the current version exactly (`private.consent_version('live_location')`), read through `private.has_consent(uid, purpose, p_version)`; a null version is never consented.*
- **Effects:** a `trips` row (one-off) or a `trip_series` row plus inline materialisation (SE-1), each carrying `campus_id` and `direction` (a series' occurrences inherit them, §3.2); stops (origin + destination, the campus end at that campus's point) and the route line from the quote; `route_version = 1`; `seats_booked = 0`; `audit_log` (*Amended Sat 28 Nov 2026 (B28 part 2a; decisions log): `trip.publish` {campus_id, direction}, suggested, waits for the student, doc item 15*); X7 saved-search alerts (`saved_search.match`, one per search per day; *as built, B91:* sent by the job `saved-search-match` of §6, not by publishing itself).
- **Errors:** `invalid_input`, `horizon_exceeded`, `promise_impossible`, `booking_conflict`, `rate_limited`, `driver_attestation_required`, `vehicle_required`, `quote_expired`, `not_found` (campus), `live_consent_required` (S0-58); *Amended Sat 28 Nov 2026 (B28 part 2a; decisions log): also `pin_out_of_area` (step 4), `idempotency_key_reused` (step 1) and `account_inactive` (Auth)*.
- **Idempotency:** `p_client_request_id`.
- **Notifications:** none at publish (X7 alerts only).

#### `update_trip` (client RPC)
- **Inputs:** `p_trip_id uuid`; `p_expected_edit_seq integer` (the `edit_seq` the app displayed; mismatch → `version_conflict`); `p_patch jsonb` (only the keys of §3.8: `departure_at`, `latest_arrival_at`, `pin` `{lat, lng, label}`, `seats_total`, `notes`, `price_mode`, `price_cap_minor`, `vehicle_id`, `instant_booking`); `p_scope` ∈ `occurrence`, `series_future` (default `occurrence`); `p_route_quote_id uuid` (required when the patch has `departure_at`, `latest_arrival_at` or `pin`); `p_ack_late_risk boolean default false`; `p_client_request_id uuid`. A moved `departure_at` must stay ≥ `now + trip.min_lead` (15 min). The edit refreshes `trips.window_end_at` but not the bookings' window copies (02 §6.4.5).
- **Returns:** `{trip_ids: uuid[], edit_seq, notified: int}`.
- **Auth:** the trip's driver; `assert_driver`.
- **Validation:** idempotency; lock the series (for `series_future`), then the trips in id order; each field allowed in the trip's state (§3.8; else `invalid_state` with `detail.field`); the same value rules as `publish_trip`; `seats_total ≥ seats_booked` (`invalid_input`, rule `seats_below_booked`); price lower only (`invalid_input`, rule `price_increase`); the quote (`mode = 'edit'`, same trip, same `route_version`, the same patch hash, not expired); `breaks_promise` → `p_ack_late_risk`.
- **Effects:** §3.8 steps 1–7; `series_future` also updates the series template (future materialisation), all or nothing.
- **Errors:** `invalid_state`, `invalid_input`, `horizon_exceeded`, `promise_impossible`, `route_changed`, `quote_expired`, `late_risk_not_acknowledged`, `version_conflict`, `booking_conflict` (the driver's own overlap), `rate_limited` (`limits.trip_edits_per_day`).
- **Notifications:** `trip.edited` (push) to every active passenger and pending requester of each edited occurrence; with `series_future`, one push per recipient for the whole call (DL-17).

*As built Sun 27 Dec 2026 (B90 part 1; decisions log):* instant booking is not a patch key. `publish_trip` takes `p_instant_booking` while `features.instant_booking` is on, and the driver changes it later with `set_instant_booking(p_instant, p_trip_id, p_series_id)`: one scheduled trip, or the dates a weekly trip still makes. It moves no `edit_seq` and tells nobody, since no seat held changes.

#### `cancel_trip` (client RPC)
- **Inputs:** `p_trip_id uuid`; `p_scope` ∈ `occurrence`, `series_future`; `p_reason_code` ∈ `schedule_change`, `car_problem`, `illness`, `emergency`, `holiday`, `other`; `p_reason_text text` (≤ 140, shown to the passengers); `p_ack_late boolean default false`; `p_client_request_id uuid`.
- **Returns:** `{cancelled_trip_ids, late: boolean, refunded_bookings: int}`.
- **Auth:** the trip's driver; `assert_not_deleted` (a suspended driver's trips were already cancelled by the system).
- **Validation:** idempotency; lock series and trips; each trip `scheduled` or `boarding` (an `in_progress` trip uses `interrupt_trip`); **late** = `now > departure_at − 12 h` and ≥ 1 active booking and not (`holiday` on a `holidays` date of the trip's campus, `private.is_holiday(local date, trips.campus_id)`); a late cancel needs `p_ack_late = true` and a `p_reason_code` (`p_reason_text` optional, ≤ 140; `late_fee_not_acknowledged` with `detail.counts_as_late = true`).
- **Effects:** TR-5 per trip; `series_future` also runs SE-4; route and live session closed; conversations read-only at `now + 2 h`.
- **Errors:** `invalid_state`, `late_fee_not_acknowledged`, `invalid_input`.
- **Notifications:** `trip.cancelled` (push) to passengers and pending requesters, with the reason (the code's label and any text) when late.

*As built Wed 23 Dec 2026 (B36 follow-up; decisions log): the `holiday` exemption applies in `cancel_trip` and, before the trip is in progress, `remove_passenger`. `get_cancel_terms` does not know the reason yet, so on a holiday it still warns that the cancel counts as late.*

#### `remove_passenger` (client RPC)
- **Inputs:** `p_booking_id uuid`; `p_scope` ∈ `occurrence`, `weekly`; `p_reason_code`, `p_reason_text` (as `cancel_trip`); `p_ack_late boolean`; `p_client_request_id uuid`.
- **Auth:** the driver of the booking's trip.
- **Validation:** lock trip, passenger, booking; the booking active and not boarded; the late rule of `cancel_trip` (12 h, one mark per call).
- **Effects:** BK-10; the stop is removed and `route.recompute` emitted; `weekly` → SB-4.
- **Errors:** `invalid_state`, `late_fee_not_acknowledged`. **Notifications:** `booking.removed_by_driver` (push).

#### Series management (client RPCs, the driver of the series)
| RPC | Inputs | Effects | Errors |
|---|---|---|---|
| `pause_trip_series` | `p_series_id`, `p_until date` (null = until resumed), `p_cancel_materialised boolean`, `p_reason_code`, `p_reason_text`, `p_ack_late boolean` | SE-2 (plus TR-5 per materialised occurrence when asked) | `invalid_state`, `late_fee_not_acknowledged` |
| `resume_trip_series` | `p_series_id` | SE-3 plus inline materialisation | `invalid_state` |
| `end_trip_series` | `p_series_id`, `p_cancel_materialised`, `p_reason_code`, `p_reason_text`, `p_ack_late` | SE-4 | as above |
| `update_trip_series` | `p_series_id`, `p_patch` (weekdays, local times, seats, notes, price, pin, `ends_on`, `skip_holidays`), `p_apply_to_materialised boolean`, `p_route_quote_id`, `p_ack_late_risk` | The template is updated; optionally the `update_trip` logic runs on each future occurrence (all or nothing). Removing a weekday ends the standing bookings on it (SB-4, notified) | as `update_trip` |
| `skip_series_date` | `p_series_id`, `p_local_date` | Not yet materialised → a `skip` exception; materialised → the `cancel_trip` logic for that occurrence (normal late rules) | `invalid_input` (not a series weekday) |
| `restore_series_date` | `p_series_id`, `p_local_date` | Removes a `skip`, or adds `holiday_override` on a holiday; materialises now if inside the horizon | `invalid_input` |

*As built Wed 23 Dec 2026 (B29; decisions log):* `update_trip_series(p_series_id, p_expected_edit_seq, p_patch, p_client_request_id)` changes only the template's `departure_time`, `latest_arrival_time`, `seats_total` and `notes`, and answers `series_id`, `edit_seq` and `made_trip_ids` (the dates still to leave, edited one at a time with `update_trip`). A refused time is named `repeat.local_departure_time` or `repeat.local_latest_arrival_time`, as publishing names it. It takes `limits.trip_edits_per_day` changes a day, counted on the series (B47; before, it shared a per-driver counter with `update_trip`). The days, the pin, the price and `ends_on` wait.

*As built Wed 23 Dec 2026 (B29 series management part a; decisions log): `pause_trip_series`, `resume_trip_series` and `end_trip_series` also take `p_client_request_id` (§1.4). Pause takes `p_reason_code`, which a late cancel needs. `p_until` is the Beirut date the series runs again from, after today; with `p_cancel_materialised`, a pause that has an end date cancels only the occurrences before it. A bulk cancel sends one push per passenger (DL-17). A suspended driver may end (the suspension has already paused the series). Resume needs a member who can drive and holds the live-location consent, and refuses a series past `ends_on`. The series row is locked `FOR NO KEY UPDATE`: a cancel that updates a trip twice re-checks its series key (`FOR KEY SHARE`), which `FOR UPDATE` would block, a deadlock proved in two sessions.*

*As built Wed 23 Dec 2026 (B29 part b; decisions log): `skip_series_date` also takes `p_reason_code`, `p_reason_text`, `p_ack_late` and `p_client_request_id`; the date is today or later, on a series weekday, at most a year ahead. A date whose trip is already cancelled cannot be restored (`invalid_state`), a holiday's cancelled trip included; nor can a date leaving within the publish lead. `restore_series_date` answers the date's own `trip_id`, or null.*

*As built Fri 25 Dec 2026 (B29 series reads; decisions log): `list_my_series()` returns `driving` (the caller's weekly trips that have not ended: rule with `home_label`, weekdays, times, seats, status) and `riding` (their own weekly seats that have not ended: `series_booking_id`, `status`, `weekday`, `pickup_label`, the driver as `member`, the trip's campus, direction, departure time and status; nothing of the driver's label, days or seats). `get_trip_series(p_series_id)` is for its driver alone (anyone else `not_found`): the rule with `notes`, `starts_on`, `edit_seq`; `next`, the dates from today to the publishing horizon with `trip_id`, `status`, `skipped` and `holiday` (a date with no trip only while one could still be made, and none while paused); and `passengers`. A seat across a block is left out of both. No coordinate is returned. No screen reads either yet (M33 is retired, S0-111).*

#### `admin_security_cancel` (client RPC, moderator; section 06 §10 owns the contract)
- **Inputs:** as section 06 §10: `p_trip_id`, `p_scope` (`occurrence`, `series_future`), `p_reason text` (≥ 10 chars), `p_user_message`, `p_report_ids`, `p_client_request_id` *(amended Wed 23 Dec 2026 (B40): the earlier bulk `p_trip_ids` list gave way to 06's contract)*.
- **Effects:** TR-5 with `cancelled_by_system` (no marks, full refunds), one `audit_log` row per trip. **Notifications:** `trip.security_cancelled` (§3.20).

### 4.3 Route quotes (P1 rail, used from Core)

#### Edge Function `trip-quote`
- **Input:** `{mode, trip_id?, request_id?, passenger_request_id?, point?: {lat, lng}, direction?, campus_id?, departure_at?, patch?}`; modes `publish`, `insert` (a request), `invite` (an invite and its acceptance re-quote), `edit`, `recompute` (stored, 02 `route_quotes.mode`), and `refine` and `pin` (not stored; `pin` checks one point for the pin picker, section 05 M17: `pin_out_of_area`, then OSRM `nearest` → `pin_off_road`; it returns the snapped point, `snap_m`, the nearest curated `places` label and the drive time to the chosen campus). `publish` and `pin` need `campus_id` (and `publish` a `direction`); every other mode takes the campus from the trip, so a quote is always for one campus. *Amended Wed 23 Dec 2026 (B30 part 1b-ii): `refine` takes the body `{mode, campus_id, direction, point, trip_ids}` (one to ten distinct trip ids, nothing else); it is the search's, with the member's token, not a driver's.*
- **Auth (JWT verified):** `publish` = a driver; `insert` / `invite` = the trip's driver, or the requester or invitee of the linked request; `edit` = the trip's driver; `recompute` = the service (called by pg_net with a service token); `refine` and `pin` = any active member. *(Amended Tue 15 Dec 2026, B15 part 3c: `publish` = any active member; `publish_trip` checks the attestation.)*
- **Steps:** load the trip snapshot through `svc.get_trip_for_quote(trip_id)` (stops, `route_version`, times); call OSRM (3 s timeout per call) and the traffic adapter; run §3.7; store the result through `svc.store_route_quote(jsonb)` (not for `refine`); return `{quote_id, route_version, detour_s, detour_m, new_stop_eta_at, campus_eta_at, breaks_promise, late_by_s, shifts: [...], estimated, expires_at, price_preview_minor (X3)}`.
- **Limits:** 30 quotes per minute per member (`rate_limited`). **Privacy:** it never logs a coordinate (research 09 §3.5), and OSRM is reached only on the private Docker network with its access log off (01 AR-6, §4 row 17; amended Wed 7 Oct 2026, ADD-SEC-RECON: there is no OSRM proxy).

| Service RPC | Called by | Does |
|---|---|---|
| `svc.get_trip_for_quote(trip_id)` | `trip-quote` | Returns the stops, times and `route_version` |
| `svc.refine_context(p_caller, p_campus_id, p_direction, p_pin_lat, p_pin_lng, p_trip_ids)` | `trip-quote` (`refine`) | Returns the campus end, the settings and the stops (points only: area centres for riders' stops, no leg, planned time or promise) of the visible trips among at most ten ids (B30 part 1a) |
| `svc.store_route_quote(jsonb)` | `trip-quote` | Validates the shape and inserts the immutable quote *(as built Sat 28 Nov 2026, B33 part 2a: modes `publish` and `insert`; an insert quote names a trip at its current route version, a pending request on it, the trip's live stops in order with their ids plus one new stop of the trip's passenger kind, and shifts of existing stops; it writes the request's quote columns. `private.check_insert_quote` is the committing check: `quote_unknown`, then `route_changed`, then `quote_mismatch`, then `quote_expired`)* |
| `svc.store_edit_quote(jsonb)` | `trip-quote` (`edit`) | Validates and inserts the immutable edit quote of a scheduled trip's live stops (as built Tue 22 Dec 2026, B36 part 3c; see below) |
| `svc.apply_route_recompute(trip_id, quote_id)` | `trip-quote` (`recompute`) | Applies a recompute (after a removal or a renewal, §3.6–§3.7) only if `route_version` is unchanged; never moves a `promised_at` earlier; a move later by more than 5 min follows DL-3 *(as built: not applied, reason `promise_later`, the route stays `stale` for the driver's edit)*; an estimate does not replace an estimate (`estimate_over_estimate`); a quote whose first stop is not the departure is refused (`origin`) |
| `svc.store_recompute_quote(jsonb)` | `trip-quote` (`recompute`) | Validates and inserts the immutable recompute quote of a scheduled or boarding trip's live stops (as built Wed 23 Dec 2026, B36 part 5a: the shape rules of `svc.store_edit_quote`, one shared `private.store_trip_quote`; the requester is the trip's driver) |
| `svc.recompute_context(trip_id)` | `trip-quote` (`recompute`) | The trip's live stops, campus, settings and holidays (the edit context at the trip's own departure, scheduled or boarding) with its `driver_id` and `route_status` (as built Wed 23 Dec 2026, B36 part 5b) |
| `svc.recompute_candidates(limit)` | `trip-quote` (`recompute`) | The ids (at most 20, soonest departure first) of future scheduled or boarding trips whose route is `stale` or `estimated`, or was made on another OSRM dataset than `route.osrm_dataset_version` says (as built Wed 23 Dec 2026, B36 part 5b) |

- *As built Sun 27 Dec 2026 (B90 part 2a; decisions log):* `public.begin_book_quote(p_trip_id)` (an active member, not the driver, an instant trip with a free seat, the quote limit) and `svc.book_quote_context(p_trip_id, p_pin_lat, p_pin_lng, p_pin_label)` serve the passenger's booking quote; `svc.store_route_quote` takes an `insert` quote with no `subject_request_id` for an instant trip from anyone but its driver.
- *As built Wed 23 Dec 2026 (B36 part 5a; decisions log):* `svc.apply_route_recompute` takes the trip's lock, then answers `{applied: true, route_version}` or `{applied: false, reason}` and never raises for a quote that merely lost: `trip_not_open` (the trip is not scheduled or boarding), `stale` (the route version moved since the quote, T-ST-6), `expired`, `estimate_over_estimate` (an estimate does not replace one: the route stays as it was until a real answer), `origin` (the quote's first stop is not the departure, to within a second), `stops` (not the live stops in order), `pickup_earlier` (a pending pickup would be planned before its promise, DL-2), `promise_later` (a pending pickup would pass its promise by more than `route.shift_notify_threshold_s`: DL-3 needs the driver's own edit, which tells the passenger and frees the cancel, so the route stays stale), `overlap` (a trip without a promise, from a campus, would grow its window into another trip of the driver, one they drive or a seat they hold, DL-18: checked under the driver's lock, 03 §1.8 level 4). A recompute may plan the arrival at a campus after the promise without the driver's acknowledgement, which `update_trip` asks for: the driver did not choose it, and the late-risk is shown on the trip as it is for any late arrival. An unknown trip or a quote that is not this trip's recompute quote is `not_found`. It writes the route line, distance, duration, planned arrival, each pending stop's time and legs, `route_status` (`ready`, or `estimated` for a straight-line quote), the dataset version and `route_version + 1`; `promised_at`, `edit_seq` and the passengers' free-cancel dates stay. It broadcasts `trip.updated`.
- *As built Wed 23 Dec 2026 (B36 part 5b, the read side of the recompute sweep; decisions log):* `svc.recompute_context(trip_id)` is `svc.edit_quote_context` for the trip's own departure on a scheduled or boarding trip (one shared `private.trip_quote_context`; any other state is `invalid_state`, an unknown trip `not_found`) plus `driver_id` and `route_status`. `svc.recompute_candidates(limit)` gives the sweep its work: future scheduled or boarding trips whose route is `stale` or `estimated`, or whose OSRM dataset differs from the setting (never while the setting is `unset`), soonest first, at most 20 a call, leaving out a trip whose route as it stands has a recompute quote under 30 minutes old (the apply dropped it; the same inputs would be dropped again), except a straight-line fallback quote, which does not hold it back (OSRM's return changes the answer). `trip-quote`'s mode `recompute` (`recompute.ts`) is the edit computation at the trip's own departure with every pickup's `promised_at` kept in the ETA chain (DL-2), the requester the trip's driver; the Edge Function runs it, for the trips `svc.recompute_candidates` names, only on a request carrying a valid `x-internal-auth` (`verifyInternal(header, 'trip-quote', INTERNAL_FUNCTIONS_SECRET)`, the wake of `private.call_function`, part 5c): a bad or missing secret is 500 `not_configured`, any other bad header 403 `forbidden`, and a request with the header never falls through to the member modes. Per trip: context, quote, store, apply (an estimate only replaces a `stale` route: over an `estimated` one it changes nothing but the version, over a `ready` one it would be a downgrade, so those wait for OSRM, and once OSRM is found down the wake does not ask it again for them; with OSRM down a leg after a removed stop (a gap in the live `seq`s) or after a stop with no legs of its own (a renewed seat's) is the straight line of 04 §3.7, since its stored leg was measured from the stop that is no longer before it); one trip's failure leaves the others; no new trip starts after 40 s of a wake; the answer and the log line are counts only (`candidates`, `applied`, `dropped`, `skipped`, `failed`).

- *As built Tue 15 Dec 2026 (B15 part 3c, the database side of `publish`; decisions log):* the function first calls `public.begin_trip_quote(p_mode, p_campus_id, p_direction, p_pin_lat, p_pin_lng)` with the member's own token, so PostgREST checks the token and the caller is `auth.uid()`: an active member (`account_inactive`), the mode (`publish` for now, else `invalid_input` `mode`), an active campus (`not_found`), the direction, the pin's numbers rounded to 5 decimals and E11 (`pin_out_of_area`), then `limits.quotes_per_min` (30) a minute (`rate_limited`); it answers only `{requested_by}`. Any active member may quote: `publish_trip` still checks the driver's attestation, so M16 can quote before M08. The function then reads `svc.quote_context(campus_id, pin_lat, pin_lng, departure_at)` with the service key: the campus end (its point and short name), the settings (`eta.*`, `trip.pickup_dwell_s`, `route.max_snap_m`, `route.min_distance_m`, `route.simplify_tolerance_m`, `route.osrm_dataset_version`, "unset" until the first OSRM build), the all-campus public and USJ days from the Beirut day before the departure to two days after, and the label of the driver's end (the locality of the nearest active place within 5 km, else the district of the nearest within 20 km, else Lebanon).
- *As built Tue 15 Dec 2026 (B15 part 3d, the `trip-quote` Edge Function, mode `publish`; decisions log):* `POST {mode, campus_id, direction, point {lat, lng}, departure_at}` with the member's token, no other key, at most 4 KiB, the departure from a day ago to 31 days ahead (else `invalid_input`, `field: departure_at`). The function rounds the pin to 5 decimals, calls `begin_trip_quote` (its error goes back unchanged), reads `svc.quote_context`, snaps the pin with OSRM `nearest` (farther than `route.max_snap_m` → `pin_off_road`, 04 §1.4) and routes the two ends with `route` (2 s and one retry, 04 §3.1, not the 3 s above). OSRM down or unset gives 04 §3.7's straight-line estimate (`estimated`, provider `fallback`); OSRM's `NoRoute` gives `pin_off_road`; so `route_unavailable` is never raised in this mode. A route shorter than `route.min_distance_m` → `route_too_short` (`field: pin`, `min_m`). The times come from `_shared/eta-model.ts` with the context's holidays; the line, simplified by `route.simplify_tolerance_m`, is stored as GeoJSON through `svc.store_route_quote`. It answers `{quote_id, expires_at, distance_m, duration_s, arrival_at, campus_eta_at (null from a campus), estimated, route}` (encoded polyline, precision 5); `@cousj/api-client`'s `quotePublish` calls it and `@cousj/schemas` parses the answer. The gateway's `verify_jwt` is off: PostgREST checks the token in `begin_trip_quote` before any route or service call. It logs one line, the outcome and the status, never a point.
- *As built Tue 15 Dec 2026 (B15 part 5a, the database side of `insert`; decisions log):* the function first calls `public.begin_insert_quote(p_request_id)` with the member's own token: an active member (`account_inactive`); the request on a trip the caller drives, never across a block either way, else `not_found` (`field: request_id`), as `accept_ride_request` answers, so only the driver starts an insert quote (#216; the Auth line's requester and invitee wait for B32's invite mode); the request `pending` and the trip `scheduled` (`invalid_state`); a free seat (`seat_unavailable`, as accept answers); then `limits.quotes_per_min`, the counter publish quotes use (`rate_limited`). It answers `{requested_by, trip_id}`. The function then reads `svc.insert_quote_context(request_id)` with the service key: the trip (`route_version`, direction, departure, promise, current route distance and duration), its live stops in order (id, seq, kind, point, label, planned time, promise, stored leg), the request's own pin and label (the store compares the new stop with them to 1 m), and `svc.quote_context`'s campus end, settings and holidays.
- *As built Thu 17 Dec 2026 (B15 part 5b, the insert computation, `insertQuote` in the `trip-quote` Edge Function; decisions log):* it snaps the request's pin with OSRM `nearest` (farther than `route.max_snap_m`, or `NoRoute` on every position → `pin_off_road`), then tries the pin at every position between the first and the last live stop with one OSRM `route` through all the stops each (§3.7 step 2's first form, in parallel; a position with no route drops out), plus one `route` pin ↔ campus for `direct_distance_m`. OSRM down or unset gives 04 §3.7's straight line for the two legs that touch the pin and the stored legs elsewhere (`estimated`, provider `fallback`). Each candidate's times come from `_shared/eta-model.ts` with the existing promises (the driver waits) and the holidays; the winner is the earliest last arrival (from a campus too, where §3.7 says the total duration: only the time-of-day factor can order the two differently), then the smallest largest shift, then the earliest position. `detour_s` and `detour_m` are against the trip's current totals, never below zero; `breaks_promise` and `late_by_s` to a campus only; a shift for every existing stop that has a planned time. The stored row's `inputs_hash` is a SHA-256 of the mode, trip, route version, request, pin, departure, dataset version and the requester. The handler's mode comes next.
- *As built Thu 17 Dec 2026 (B15 part 5b, the handler's mode `insert`; decisions log):* `POST {mode: "insert", request_id}` with the member's token, no other key. The function calls `begin_insert_quote` (its error goes back unchanged), reads `svc.insert_quote_context` with the service key (only that function's own `PT404` or `PT409` after a race goes back the same way; anything else is a 500) and checks that it names the trip and request begin checked. The store's `stale` route version becomes 409 `route_changed`, a request no longer pending 409 `invalid_state`, any other refusal a 500. The answer is `{quote_id, expires_at}` plus the computation's view, which adds `route` and `stops [{seq, kind, stop_id, eta_at}]` to this section's list for 05 M29.
- *As built Thu 24 Dec 2026 (B15; decisions log):* one more `route`, through the live stops as they are, runs beside the positions, and `detour_s` and `detour_m` are the winner's legs minus that route's legs, not the trip's stored totals, which keep a removed stop. With OSRM down, or no route through those stops, both sides use the legs: a stored leg counts only when its `seq` follows the previous live stop and the stop before it is the origin or has legs of its own (a renewed seat's stop is inserted with none, `private.renew_series_bookings`, so the leg after it was measured from another stop), else the straight line; the edit and recompute quotes have the same rule.
- *As built Thu 17 Dec 2026 (B15 pin mode, the pin picker's check, 05 M17; decisions log):* `POST {mode: "pin", campus_id, direction, purpose, point {lat, lng}}` with the member's token, no other key (no departure: nothing is timed); the mode picks the body's keys, so `purpose` is refused outside `pin`; `purpose` is one of `departure`, `pickup` (to the campus) or `destination`, `dropoff` (from it), and must agree with the direction (else `invalid_input`, `field: purpose`, rule `direction`). The function rounds the pin to 5 decimals before any call, calls `begin_trip_quote` in mode `pin` (the same caller, campus, direction, E11 and `limits.quotes_per_min` checks, the limit shared with `publish`), then reads `svc.pin_context(campus_id, pin_lat, pin_lng)` with the service key: the campus end, the label of the pin's area (quote_context's rule), `route.max_snap_m` and 04 §3.3.6's nearby places (`pin.nearby_places_radius_m`, 1,500 m). OSRM `nearest` farther than `route.max_snap_m`, or no road, is `pin_off_road`; one `route` without geometry gives the drive between the pin and the campus in the trip's direction; each place gets its own drive time inside a 3 s budget, left out (`null`) when it fails or runs late. Only the places share that budget: the snap and the pin's own drive each keep the OSRM client's 2 s and one retry, so a slow OSRM can make a check take about 8 s, as in `publish`. OSRM down or unset gives 04 §3.7's straight-line estimate (`estimated`), no snapped point and no place times. It answers `{snapped {lat, lng} | null, snap_m | null, place_label, drive_to_campus_s, drive_to_campus_m, estimated, places [{place_id, name, point {lat, lng}, distance_m, drive_to_campus_s | null}]}` (05 M17's names, in both directions) and stores nothing; it logs one line (`pin_ok`, `pin_ok_estimated` or the refusal) and never a point. Not yet: the `route_cache` read for a seeded place ↔ campus pair (04 §3.3.6), which waits for the cache's key function; until then every place time is an OSRM call.
- *As built Fri 18 Dec 2026 (B32 part 4, the `invite` mode: database side and Edge Function; decisions log):* `public.begin_invite_quote(p_trip_id, p_passenger_request_id)` is called with the member's token. An active member; two askers, the trip's driver for an open, unexpired pin (its owner active, accepting invites, outside a block either way, not the driver) and the pin's owner for the pending, unexpired invite it holds on that trip from that pin; anyone else, an unknown trip or pin, or a block either way gets the one `not_found` (`field: passenger_request_id`), so a trip id cannot be probed; the trip `scheduled` (`invalid_state`); for the driver the pin must match the trip as `create_invite` requires (campus, direction, day, `match.time_window_min`, `match.corridor_radius_m`: `invalid_input` `no_match`, so a quote never prices a pin the driver could not invite) a free seat (`trip_full`; the owner gets `seat_unavailable`, as accept answers) and, last, in `create_invite`'s order, no live seat of the passenger's for the same need or on a window that meets the trip's (03 §4.5 step 8: `not_found` with `field: passenger_request_id`, so the driver learns nothing of where else the member rides); then `limits.quotes_per_min`. It answers `{requested_by, trip_id, pin_id}`. `public.begin_invite_quote_for_request(p_request_id)` is the invite's passenger's form, since the app holds the invite's request id and not the pin's: only the pending passenger of an invite, else `not_found` with `field: request_id`; it resolves the trip and the pin and takes the same checks and limit. `svc.invite_quote_context(trip, pin)` (service key) reads the trip, its live stops, the pin as the new stop (its point, and the pin's area locality as its label, never the label the passenger typed: S0-96), the context and `match.detour_bucket_s`. `svc.store_route_quote` takes `invite`: it names an open pin of the trip's campus and direction in `subject_passenger_request_id` and no request, its new stop is within 1 m of the pin, and it changes no `ride_requests` row (`create_invite` and the acceptance link the quote). The computation is `insert`'s, with the pin as the new stop, in the `trip-quote` Edge Function's mode `invite` (the same body keys: `{mode, trip_id, passenger_request_id}`, or `{mode, request_id}` for the invite's passenger); a store that finds the route moved is 409 `route_changed` (`field: trip_id`), one that finds the pin no longer open 404 `not_found` (`field: passenger_request_id`), any other refusal a bare 500. The stored quote keeps the exact numbers; the answer is narrowed, because the driver has not been given the pin's exact point before the passenger accepts (S0-96, V-3) and the route, the stops and the shifts would give it back: `{quote_id, expires_at, route_version, detour_s, pickup_window, arrival_at, latest_arrival_at, breaks_promise, late_by_s, estimated}`, the detour rounded up to a whole `match.detour_bucket_s`, `pickup_window` the 4-minute range around the pickup ETA (to a campus; `null` from one), `arrival_at` the campus arrival (from a campus the drop-off time) in whole minutes (30 s rounds up), `latest_arrival_at` the driver's promise, `late_by_s` up to the next minute. `@cousj/api-client`'s `quoteInvite` calls it and `@cousj/schemas`'s `parseInviteQuote` parses the answer. The cross-trip narrowing of V-3's residual (a driver with several trips comparing buckets) is not closed by this: the answer is bucketed, no finer than the search's own `est_detour_s`, but it is the real point's detour, so it stays open with the search's refine item.
- *As built Wed 23 Dec 2026 (B32 part 5a, the database side of `refine`'s second form, one trip and up to ten pins; decisions log):* `public.begin_pin_refine(p_trip_id, p_passenger_request_ids)` is called with the driver's token (an active member, the trip's driver, the trip scheduled, one to ten distinct ids, the shared `trip_quote` limit) and answers `{requested_by, trip_id}`; `svc.refine_pins_context(p_caller, p_trip_id, p_ids)` (service key) answers the trip with its live stops (exact, the driver's own) and, for each asked pin that `search_passenger_requests` would list for the trip, `{passenger_request_id, point}` with the point the CENTRE of the pin's V-9 area, never its true point (student decision 17 Dec 2026: a driver with several trips cannot narrow a pin below its area). Whether a pin is present still depends on the corridor test at its true point, as in the search itself; a trip with a live stop that has no point gives no trip and no pin.
- *As built Tue 22 Dec 2026 (B36 part 3c, the database side of `edit`; decisions log):* the function first calls `public.begin_edit_quote(p_trip_id)` with the member's own token: an active member (`account_inactive`); the trip's driver, else `not_found` (`field: trip_id`; a missing trip answers the same); the trip `scheduled` (`invalid_state`, `field: trip`); then `limits.quotes_per_min`, the counter publish quotes use (`rate_limited`). It answers `{requested_by, trip_id}`. It then reads `svc.edit_quote_context(trip_id, departure_at)` with the service key: the trip (route version, direction, current departure, promise, current route totals), its live stops in order with their stored legs and planned times, and `svc.quote_context`'s campus end, settings and holidays around the **new** departure. `svc.store_edit_quote(jsonb)` stores the quote: it is not `svc.store_route_quote`, because an edit quote has no request, no pin and no new stop, so its shape is its own. It holds the trip's live stops, each by its id, in their order, the origin first and the destination last, each stop within 1 m of its own point (fail closed), times that never go back and every leg after the origin; the route version is the trip's (`invalid_input`, `field: route_version`, rule `stale`, when it is not); the requester is the trip's driver; the trip is `scheduled`. It stores `shifts` empty: `update_trip` works the shifts out from the stored stops. The row is `mode = 'edit'`. `private.check_edit_quote` still decides at commit.
- *As built Tue 22 Dec 2026 (B36 part 3c, the Edge Function's mode `edit`, `edit.ts`; decisions log):* `POST {mode: "edit", trip_id, departure_at}` and, when the driver moves the trip's point, `pin: {lat, lng}` (nothing else in it, rounded to five decimals; a promise is not quoted), with the member's token, no other key (the departure is from a day ago to 31 days ahead, else `invalid_input`, `field: departure_at`; `update_trip` checks the real lead and horizon). The function calls `begin_edit_quote` (its error goes back unchanged), checks that it named the body's trip, reads `svc.edit_quote_context` with the new departure (only that function's own `PT404` or `PT409` goes back the same way), routes the trip's own stops in their order with one OSRM `route` (OSRM down, unset or without a road gives the stored legs, `estimated`, provider `fallback`: the trip already runs on these stops), and runs the ETA chain again from the new departure **with no promise to wait for**, since an explicit edit may move a pickup earlier (§3.8 step 4). *A moved pin (B36 pin edit, as built Sun 27 Dec 2026):* the driver's end, the first stop to a campus and the last stop from it, takes the pin unless it is within a metre of the stored point (then nothing moved and no base keys are stored). The pin is snapped as a publish pin is (`max_snap_m`, else 400 `pin_off_road`, `field: pin`; a pin with no road to the campus is the same), the stops are routed through it, the base route is the pin and the campus in the trip's direction (a distance under `min_distance_m` is 400 `route_too_short`), and the stored quote gains `base_distance_m` and `base_duration_s`; OSRM down gives straight-line estimates for the leg at the pin and for the base. `private.store_trip_quote` accepts a stop away from its stored point only for that end in `edit` mode, and then requires both base keys (and refuses them without a moved end); `private.update_trip_core` writes them on the trip when the pin moved more than a metre (04 §3.3.3), and refuses `quote_mismatch` a quote that lacks them. The pin's box (E11, Lebanon) is checked at the quote too (400 `pin_out_of_area`, `field: pin`, before any OSRM call); its distance to the campus (`trip.pin_distance_km`) is checked only at `update_trip`, as the new departure's lead and horizon are, so the quote answers 200 for a pin the save then refuses. A base route that OSRM measured is kept even when only the stops' route failed; a base estimated because OSRM was down stays until a later edit that moves the pin by more than a metre (an edit of the time alone sends no base, and the recompute sweep does not refresh `base_*`). The stored quote is `svc.store_edit_quote`'s shape: every live stop by its id, the first at the new departure, the campus time (to a campus) the last stop's to the instant, `shifts` left to `update_trip`. A store that finds the route moved is 409 `route_changed` (`field: trip_id`), a trip no longer scheduled 409 `invalid_state`, any other refusal a 500. The answer is `{quote_id, expires_at, route_version, departure_at, arrival_at, campus_eta_at, breaks_promise, late_by_s, estimated, shifts [{stop_id, shift_s}], route, stops [{seq, kind, stop_id, eta_at}]}`; the app asks for `p_ack_late_risk` when `breaks_promise` is true. The context reader allows six stops (two ends and four passengers); the insert and invite readers still allow five, since the request or pin is the sixth.

### 4.4 Passenger pins and search (Core)

| RPC | Inputs | Auth | Validation → effects | Errors |
|---|---|---|---|---|
| `create_passenger_request` | `p_direction`, `p_campus_id`, `p_pin_lat`, `p_pin_lng`, `p_pin_label` (≤ 80), `p_local_date date`, `p_local_time time`, `p_note` (≤ 200), `p_client_request_id` | active member | PR-1 (`p_campus_id` = the campus picked in "Where to?"; one campus per pin, DL-18) | `invalid_input` (incl. `pin_out_of_area`), `not_found` (campus), `horizon_exceeded`, `booking_conflict`, `rate_limited` |
| `cancel_passenger_request` | `p_passenger_request_id` | its passenger | PR-3 | `invalid_state` |

#### `search_trips` (client RPC, read; 02 §7.1) and the Edge Function `search-trips`
- **Inputs:** `p_direction`, `p_campus_id` (required: the campus picked in the Home "Where to?" card, S0-31), `p_pin_lat`, `p_pin_lng`, `p_local_date date`, `p_local_time time` (arrive-by for `to_campus`, departure for `from_campus`), `p_limit int default 20` (≤ 20: the section 08 V-1 cap holds even for a direct call).
- **Auth:** active member. A missing or closed campus → `not_found` (campus).
- **Filter (SQL, index-backed):** `status = 'scheduled'`; `campus_id = p_campus_id and direction = p_direction` (never another campus, not even a neighbour on the same street, DL-18; T-CAMP-1); `departure_at − 15 min > now` (`request.expiry_before_departure`, DL-11); `seats_booked < seats_total`; not the caller's own trip; not blocked either way; the caller has no pending request or booking on it; **time fit** `|latest_arrival_at − needed_at| ≤ 30 min` (`to_campus`) or `|departure_at − needed_at| ≤ 30 min` (`from_campus`); **corridor** `ST_DWithin(route_line::geography, pin::geography, 3000)` on the GiST index (the geo section may tune the radius).
- **Cheap ranking:** `est_detour_s = 2 × ST_Distance(route_line, pin) × 1.4 ÷ 8.33 m/s` (30 km/h), then `|time_delta|`.
- **Returns per trip:** trip id, direction, departure, the time promise, seats left, the full route line and ~~**every stop point** (APP-CONCEPT: routes are open inside USJ before acceptance, without passenger names)~~ the stops *(amended Sat 28 Nov 2026, B30 part 1a; S0-95, 08 V-9, the stops' privacy decided Tue 13 Oct 2026: the trip's two ends exact, the driver's start under `visibility.departure_pin_before_acceptance` = `exact` (S0-100) and the campus's public point; each pickup or drop-off as an area `{kind, centre, radius_m, count, locality}` under `visibility.stops_before_acceptance` = `area` (the cell rule of 08 V-9 as built), or `{kind, point, locality}` under `snapped` or `exact`, from part 1b; never a passenger's exact point under the default `area` or under `snapped`, and never an owner, label or times)*, the driver's full name (ride context only) and the driver's `verified` boolean (the earned mark, DL-19; identity rules, 2 Oct 2026: S0-35 retired the "USJ verified" label every member had), `est_detour_s`, `time_delta_s`; X1 car, X3 price preview (`seat_price(active + 1)`), X4 rating average and reliability counts. No role, faculty or badge is returned (S0-19, S0-20, S0-36; T-ONB-1).
- **`search-trips`** calls the RPC with the member's JWT, refines the top `match.refine_top_n` with `trip-quote` (`refine`, in parallel, 4 s budget; the estimates stay on a timeout), drops candidates with `detour_s > match.max_detour_s`, and returns at most 20, sorted by **detour, then time fit** (APP-CONCEPT §2). For `to_campus` each result also carries the caller's estimated pickup `pickup_eta_at`, the new pickup stop's ETA from the refine quote (`stop_eta_at`, 04 §2.5), for the card's 4-minute range (§3.7; S0-58); section 04 §2.5 owns the estimate of a result the refine did not reach. *Amended Wed 23 Dec 2026 (B30 part 1b-ii; decisions log): the `refine` answer carries no `stop_eta_at`, nor any exact number (08 V-9: they would locate another rider's stop), only the detour in whole `match.detour_bucket_s`, `detour_min_display` and `breaks_promise`; so the card's pickup range keeps coming from `search_trips`'s own `est_pickup_eta_at` (04 §2.5). A trip missing from the answer (over `match.max_detour_s`, unroutable, no longer visible) is dropped from the ranked list by part 2; a refine fault or `estimates_only` keeps every row with today's estimate and order.* The passenger's card no longer shows the detour, but the list stays ranked by it. *Amended Sat 28 Nov 2026 (B30 part 1a; decisions log): since the RPC returns areas, not stops, *(superseded Wed 23 Dec 2026: `refine` reads public points through `svc.refine_context`, never the real stops; 04 §2.5)* `search-trips` reads the real stops of its first `match.refine_top_n` candidates through `svc.get_trip_for_quote` with the service key, and never returns them.* *As built Wed 23 Dec 2026 (B30 part 1a; decisions log): the read is `svc.refine_context` (04 §2.2), which re-applies the visibility rules of the search for the caller and gives a rider's stop as the centre of its V-9 area.*
- *As built Thu 24 Dec 2026 (B101; decisions log):* a `search_trips` call or answer that runs past the function's 2 s limit is `504 upstream_timeout` (before, the catch-all turned it into `500 internal`: 3 of the 20 searches of the 04:57Z staging burst); any other fault stays `500 internal`. The one log line names the outcome only: `upstream_timeout`, or `internal_<kind>` with the error's class (`TypeError`) or `rows` / `row` for an answer that is not the list the function expects, never an error text, a value, a pin or a token. The app (`searchTrips`, api-client) reads the direct RPC after any other failure of the function, but not after its own 504 `upstream_timeout`: the database was just too slow for the function, and asking it again at once, from every member of a burst, doubles the load that caused it. The member sees `errors.upstream_timeout` and retries when they choose.
- *As built Sat 28 Nov 2026 (B30 part 1a; decisions log):* the checks run in this order, the first failure wins: the caller (`account_inactive`); the campus (`not_found`, `field: campus_id`); the direction (`invalid_input`, `one_of`); the pin's numbers (`invalid_input`, `field: pin`, `lat_lng`), rounded to 5 decimals; E11 (`pin_out_of_area`, through `private.check_pin_area`, the rule publish_trip's step 4 also applies); the day and the time (`invalid_input`, `required`, and the time inside `trip.local_time_window`, DL-6); `needed_at = (p_local_date + p_local_time) at time zone 'Asia/Beirut'` inside `[now, now + trip.publish_horizon × 24 h]` (`horizon_exceeded`, `field: local_date`, rule `past` or `horizon`; never `min_lead`, which is M16's sentence; a day before yesterday or after the horizon's Beirut day plus one is refused first, so no date outside the timestamp range reaches the instant, review round 2); `p_limit` null → 20, outside 1–20 → `invalid_input` (`field: limit`, `1_to_20`), then lowered to `match.max_results` (whose schema stops at 20); the two limits of 08 §14.2 (`limits.search_per_10min` 60, `limits.search_per_day` 400; `rate_limited`). It returns a JSON array of rows `{trip_id, route_version, direction, campus_id, departure_at, latest_arrival_at (null from a campus), seats_left, home_label, route (encoded polyline, precision 5, as get_trip), driver {first_name, last_name, verified}, est_detour_s, time_delta_s, route_fraction, est_pickup_eta_at, stops[]}` (the two ends `{seq, kind, label, point {lat, lng}}`, and between them each pickup or drop-off as `private.stop_view` gives it in the `visibility.stops_before_acceptance` mode, 08 V-9 as built; B30 part 1b), ordered by `est_detour_s`, `|time_delta_s|`, `departure_at`, `trip_id`. No driver id: a stable id would link a member's searches to one person, and M35 opens from the cached row by the trip id (suggested; waits for the student, doc item 19). `est_pickup_eta_at` (to the campus; null from it) is `departure_at + route_fraction × route_duration_s`, the estimate of a row `refine` did not reach (04 §2.5). To a campus, the redundant bound `departure_at ∈ [needed − 30 min − 3 h, needed + 30 min]` lets `trips_search_idx` serve the time fit; from a campus the bound is the time fit itself, `departure_at ∈ [needed − 30 min, needed + 30 min]` (review, Tue 8 Dec 2026).
- *As built Wed 2 Dec 2026 (B33 part 2b; decisions log): interim, fail closed; waits for the student (doc item 19 (f)); for `search_trips`, replaced by part 2d below (the full route line of "Returns per trip" is `route_parts` since then):* a trip whose line is no longer the one its driver published (route version above 1, or any pickup or drop-off ever written, removed ones included) is not returned at all until 19 (f) is answered. Hiding `route` alone was not enough: a row's `est_detour_s`, `route_fraction` and `est_pickup_eta_at`, its rank and the corridor test itself all measure the searcher's pin against the line, so probing pins would trace it through a rider's pickup (`time_delta_s` does not: it is `latest_arrival_at`, or `departure_at` from a campus, minus the needed time). A trip still returned keeps its published line in `route` and those fields, and has no pickup or drop-off, so no stop area reaches a searcher until then (B30 part 1b's `stops` carry the two ends only). The driver, never a searcher (E8), reads its line through `get_trip`. For the same reason `get_trip` gives a pending requester no `est_pickup_eta_at` once the line has changed (same condition; `20261128235950`), since a request made, read and withdrawn could trace the bend toward the accepted rider's pickup. Residual, the student's (who sees which data): a requester still reads `route_distance_m`, `route_duration_s` and `planned_arrival_at` through the `trips` column grant, which after an accept give the detour's size, not its place.
- *As built Wed 9 Dec 2026 (B33 part 2d; decisions log; doc item 19 (f), the cut):* the interim above is replaced for `search_trips`. A trip whose line a rider's stop changed is returned again, but its line only outside every stop circle (`private.stop_view`'s area circles, in every visibility mode, each widened by 25 m), as `route_parts` (an array of encoded polylines, precision 5, in order) in place of `route`; the corridor, `est_detour_s`, `route_fraction` (the visible length before the pin's nearest visible point over the whole visible length, so no hidden length shows) and so `est_pickup_eta_at` are measured on that cut line. A trip with a removed or pointless pickup or drop-off has no circle to cut and stays out of search. `get_trip`'s interim for a pending requester is unchanged.
- *As built Thu 24 Dec 2026 (B30; decisions log):* a trip with a removed pickup or drop-off (a cancel, a block, a removal or a no-show) stays in `search_trips` with its free seat. While `route_status = 'stale'` the stored line and drive time still run through that stop, so the search uses instead the straight line between the trip's two ends (its drive time estimated from its length, as the detour is, and capped by the promised arrival), for the corridor, `route_parts`, `est_detour_s`, `route_fraction` and `est_pickup_eta_at`. Once a new line is stored (an accept or an edit), that line is used. Only a live stop with no point still keeps a trip out. This replaces the sentence above on removed stops.

#### `search_passenger_requests` (client RPC, read)
- **Inputs:** `p_trip_id uuid`. **Auth:** the trip's driver; the trip `scheduled`.
- **Returns:** open pins with the trip's campus, direction and local date (pins for any other campus are never listed, DL-18; T-CAMP-5); time fit ±30 min against the trip's promise or departure; inside the corridor; not blocked; passenger active; no pending or accepted link with this trip. For each: the pin point and label, `needed_at`, the note, the passenger's full name and `verified` (the earned mark, DL-19; S0-35), `est_detour_s`; no role, faculty or badge (S0-19, S0-20, S0-36). Sorted by detour, then time fit. The app refines with `trip-quote` (`refine`) and takes an `invite` quote before inviting.
- *As built Tue 15 Dec 2026 (B32 part 2; decisions log):* the checks: an active member; the trip exists and the caller drives it, else `not_found` (`field: trip_id`, as an unknown trip); `scheduled`, else `invalid_state` (`detail.status`); `limits.pin_search_per_10min` (30) and `limits.pin_search_per_day` (200), `rate_limited` (08 §14.2). Past the trip's invite cut-off (departure − `request.expiry_before_departure`, DL-11), or without a route, it returns `[]`. The filters: the pin `open` and before its own `expires_at`; the trip's campus, direction and `occurrence_date`; `|needed_at − promise|` (to a campus) or `|needed_at − departure|` (from one) within `match.time_window_min`, inclusive; `ST_DWithin(route_line, pin, match.corridor_radius_m)`; not the caller's pin; the passenger active, `accept_invites` on (08 §9.1), outside the caller's block set either way (V-5); no pending or accepted request or invite and no live seat of the passenger on the trip. At most `match.max_results` (≤ 20). Each row is `{passenger_request_id, passenger {first_name, last_name, verified}, area {centre, radius_m, locality}, time_kind, needed_at, note, est_detour_s, time_delta_s}`: the area is 08 V-9's `area` cell of the pin (`private.point_area`, private.stop_view's rule for one point, never merged across people since each row names one), never the point or the label (S0-96; 04 §2.6's "pin label" is the area's `locality`), and no passenger id. `est_detour_s` is 04 §2.2's cheap estimate rounded up to whole `match.detour_bucket_s` buckets, the unit 04 §2.6 ranks by, so the answer does not measure the pin's distance from the line to the metre; `time_delta_s` is `needed_at` minus the promise or departure. Order: the bucket, `|time_delta_s|`, the pin's `created_at`, its id. A full trip still lists pins (the invite checks the seat).
- *As built Fri 18 Dec 2026 (B32 part 3a; decisions log; coordinator decision):* the live-seat rule is `create_invite`'s step 8: a pin is also left out when its owner holds a confirmed or boarded seat on the same direction on the same Beirut date (any campus), or on a trip whose window meets this trip's, since `create_invite` answers such a pin `not_found` and a listing would tell the driver that the member rides that day.
- *As built Fri 18 Dec 2026 (B32 part 3a, B2; decisions log):* each row also carries `invited`, a boolean: true exactly when the caller has a `pending` invite on this trip from this very pin. Such a pin stays in the list (the one exception to "no pending or accepted request or invite of the passenger on the trip"), so M28's row can read "Invited" instead of vanishing when the driver taps Invite; another driver, another trip, another pin of the same member, and a withdrawn, declined, expired or accepted invite never set it, and every other filter (an inactive or blocked member, a pin no longer open or not accepting invites, a live seat) still removes the pin. The flag shows the driver only their own invite, so it adds nothing to what the driver knows.

### 4.5 Requests and invites (Core)

#### `create_ride_request` (client RPC)
- **Inputs:** `p_trip_id uuid`; `p_pickup_lat`, `p_pickup_lng` (the pickup pin for `to_campus`, the drop-off pin for `from_campus`); `p_pickup_label text` (≤ 80); `p_note text` (≤ 200); `p_scope` ∈ `occurrence`, `weekly`; `p_passenger_request_id uuid` (optional, links a pin); `p_expected_price_minor bigint` (the price the app displayed; X3); `p_client_request_id uuid`.
- **Returns:** `{request_id, expires_at, price_seen_minor}`.
- **Auth:** active member; not the trip's driver.
- **Validation:**
  1. idempotency; lock the trip; take the caller's advisory lock;
  2. the trip is visible to the caller (`scheduled`, not blocked; else `not_found`);
  3. `expires_at = least(departure_at − 15 min, now + 12 h) > now` (else `too_late`, DL-11);
  4. a free seat (`trip_full`);
  5. `weekly` only on a series occurrence (*as built, B37 part 8d-2:* the series must be `active`, the trip not `detached` and its Beirut weekday one the series runs, else `invalid_input` (`scope`, `not_available`); and the caller must hold no `active` or `paused` standing seat of the series on that weekday, else `booking_conflict`; see §3.6);
  6. the pin is inside `trip.pin_distance_km` (1–100 km) of the trip's campus, the same rule as every other pin (`pin_out_of_area`, 04 §1.4);
  7. no pending or accepted request or invite for this pair (`duplicate_request`);
  8. no active booking of the caller with the same direction and local date, at any campus, and no overlapping trip the caller drives (`booking_conflict`; DL-18); *as built Tue 15 Dec 2026 (B33 part 3a; decisions log): also a live seat on a trip whose window meets this one's, as accept would refuse it; the detail names the seat's trip*;
  9. ≤ 5 pending and ≤ 20 created today (`rate_limited`);
  10. X3: `price_seen = seat_price(trip, seats_booked + 1)`; if `p_expected_price_minor` is given and the server price is higher → `price_changed` (409, `detail.price_minor`) and the app asks again; a lower server price is simply used;
  11. X6 (wallet on, price > 0): the caller's `available ≥ price_seen` (else `insufficient_funds`, 402; the app offers « Top up »).
- **Effects:** the `ride_requests` row (`kind = 'request'`, `pending`); an async insertion quote (pg_net → `trip-quote`), so the driver sees the detour and the new ETA (APP-CONCEPT §2). X7 instant booking: the Edge Function `request-ride` wraps this call, computes the quote synchronously and, when it keeps the promise, accepts on the driver's behalf in the same flow.
- **Errors:** as listed. **Idempotency:** `p_client_request_id`. **Notifications:** `request.created` (push to the driver).
- *Amended Sat 28 Nov 2026 (B31 part 1b; decisions log):* the trip's driver gets `invalid_input` with rule `own_trip`, as 05 §4.4 maps it (*Amended Sat 28 Nov 2026 (B31 part 1b, review round 1; decisions log): was `forbidden`, but 05's row already named `own_trip`*); the cheap input checks run first (the pin's numbers, the label ≤ 80 and the note ≤ 200 after 08 §15.2's normalisation, the scope); `weekly`, a passenger pin and an expected price are `invalid_input` (`not_available`) until B29, B32 and X3 (the weekly scope has been built since B37 part 8d-2: see §3.6, its as-built paragraph); the pending cap raises `rate_limited` with `detail = {"limit": "request.max_pending_per_passenger", "max"}` (as 05 §4.4 expects), the daily cap `rl_hit`'s `{limit, retry_after_s}`; `too_late` carries `closed_at`; the overlap checks the trips the caller drives, its bookings with B33; no async quote until B33 (`trip-quote`'s insert mode is B33's); a 23505 on the pending key is `duplicate_request`, and any other CHECK fault `invalid_input` (`request`, `check`) with no row (*Amended Sat 28 Nov 2026 (B31 part 1b, review round 1; decisions log)*); the note's limit is `least(request.note_max_chars, 200)`; the area refusals name the field `pin` (§1.3); `request.created` and `request.withdrawn` carry `campus_id` and `direction` (§3.20).

#### `create_invite` (client RPC)
- **Inputs:** `p_trip_id`, `p_passenger_request_id`, `p_note` (≤ 200), `p_route_quote_id` (an `invite` quote for the pin), `p_ack_late_risk boolean`, `p_client_request_id`.
- **Auth:** the trip's driver; `assert_driver`.
- **Validation:** the trip `scheduled` with a free seat; the pin `open`, with the trip's campus, direction and local date (DL-18) and a time fit of ±30 min; not blocked; the passenger active; no pending link with this trip; ≤ 8 pending invites per trip and ≤ 20 per day; the quote valid for this trip, pin and `route_version`; `breaks_promise` → `p_ack_late_risk`; `expires_at = least(departure − 15 min, now + 12 h, pin.expires_at) > now` (DL-11).
- **Effects:** `ride_requests` (`kind = 'invite'`, `pending`, `price_seen_minor = seat_price(seats_booked + 1)`, `invite_quote_id`).
- **Notifications:** `invite.created` (push to the passenger).
- *As built Fri 18 Dec 2026 (B32 part 3a; decisions log):* no `price_seen_minor` until X3 (`null` in the answer); the row's `pickup_point` is null and its `pickup_label` the pin's area locality until the passenger accepts (S0-96); `invite.max_created_per_day` (20, new) caps the driver per day beside `invite.max_pending_per_trip`, and `invite.max_pending_per_passenger` (5, new) the unexpired pending invites one passenger holds (`rate_limited`, `detail = {"limit", "max"}`); an invitee with a live seat for the same need (the direction on the same Beirut date, or a window meeting the trip's, 03 §4.5 step 8) is `not_found` with no detail, so the driver learns nothing of where else the member rides; the 7-day decline cool-down (`request.decline_cooldown_days`, 08 §9.2) counts a decline in either direction, a request's or an invite's, and `create_ride_request` takes it in part 3b. Order of the first failure: the caller's trip, the pin (`not_found` for an unknown, closed, own, blocked or non-accepting one), the trip's state, `no_match`, `too_late`, `trip_full`, `duplicate_request`, the invitee's live seat (`not_found`, no detail), the cool-down, the three caps (the trip's pending invites, the invitee's, the driver's day), the quote (`no_match` past `match.max_detour_s`), the late risk. The trip's cap also counts a pending invite past its expiry that the tick has not yet closed, the invitee's does not (it fails closed for under a minute). The pin's removal cancels its pending invites (`closed_reason = 'pin_cancelled'`, PR-3).

#### `accept_ride_request` (client RPC, the core transaction)
- **Inputs:** `p_request_id uuid`; `p_route_quote_id uuid` (a fresh `insert` quote, or `invite` for an invite); `p_ack_late_risk boolean default false`; `p_client_request_id uuid`.
- **Returns:** `{outcome: 'accepted' | 'insufficient_funds' | 'invite_stale' | 'expired' | 'unavailable', booking_id?, conversation_id?, price_locked_minor?, hold_id?}`. Outcomes other than `accepted` commit their side effects (a state change, a notification) and are returned, not raised (§1.3).
- **Auth:** the driver for a `request`; the passenger for an `invite`. Anyone else gets `not_found`.
- **Algorithm:**
```sql
v_prior := private.idem_begin(v_uid, 'accept_ride_request', p_client_request_id, v_args);
if v_prior is not null then return v_prior; end if;
perform private.assert_active_member(v_uid);
select trip_id, passenger_id, kind into v_trip_id, v_pax, v_kind
  from public.ride_requests where id = p_request_id;                 -- no lock yet (immutable columns)
if not found then perform private.raise('not_found', 'PT404'); end if;
if private.feature('wallet') then                                    -- lock level 1
  perform 1 from public.app_settings where key = 'wallet.enabled' for share;
end if;
select * into v_trip from public.trips where id = v_trip_id for update;              -- level 3
perform pg_advisory_xact_lock(private.lock_key('user', v_pax));                      -- level 4
perform private.assert_active_member(v_uid);                         -- re-check after the lock (RC-18)
select * into v_req from public.ride_requests where id = p_request_id for update;    -- level 5
if (v_kind = 'request' and v_trip.driver_id <> v_uid) or (v_kind = 'invite' and v_pax <> v_uid) then
  perform private.raise('not_found', 'PT404'); end if;               -- do not reveal the request
if v_req.status <> 'pending' then perform private.raise('invalid_state', 'PT409', v_req.status); end if;
if now() >= v_req.expires_at then                                     -- commit the expiry, then return
  perform private.expire_request(v_req.id, 'expiry');
  return private.idem_finish(v_uid, p_client_request_id, '{"outcome":"expired"}'); end if;
v_other := case v_kind when 'request' then v_pax else v_trip.driver_id end;
if not private.is_active_member(v_other) or private.is_blocked_between(v_trip.driver_id, v_pax) then
  perform private.cancel_request(v_req.id, 'unavailable');
  return private.idem_finish(v_uid, p_client_request_id, '{"outcome":"unavailable"}'); end if;
if v_trip.status <> 'scheduled' then perform private.raise('invalid_state', 'PT409', v_trip.status); end if;
if v_trip.seats_booked >= v_trip.seats_total then perform private.raise('seat_unavailable', 'PT409'); end if;
if private.user_has_booking_same_need(v_pax, v_trip) or private.user_has_overlap_as_driver(v_pax, v_trip) then
  perform private.raise('booking_conflict', 'PT409'); end if;
v_quote := private.check_quote(p_route_quote_id, v_trip, v_req);    -- raises route_changed / quote_expired
if v_quote.breaks_promise and v_kind = 'request' and not p_ack_late_risk then
  perform private.raise('late_risk_not_acknowledged', 'PT409', private.late_detail(v_quote)); end if;
if v_kind = 'invite' and private.invite_is_stale(v_req, v_quote) then   -- DL-13
  perform private.expire_request(v_req.id, 'route_changed');
  return private.idem_finish(v_uid, p_client_request_id, '{"outcome":"invite_stale"}'); end if;
v_price := least(v_req.price_seen_minor, private.seat_price_amount(v_trip.id, v_trip.seats_booked + 1));
if private.wallet_on() and v_price > 0 then
  if not private.trip_has_paid_booking(v_trip.id)
     and private.driver_paid_trips_on_date(v_trip.driver_id, private.local_date(v_trip.departure_at))
         >= private.setting_int('wallet.max_paid_trips_per_driver_day') then
    perform private.raise('wallet_limit_exceeded', 'PT409', '{"limit":"paid_trips_per_day"}'); end if;
  if private.wallet_available(v_pax) < v_price then
    perform private.emit('request.needs_funds', v_pax, …);
    perform private.emit('request.needs_funds', v_trip.driver_id, …);
    return private.idem_finish(v_uid, p_client_request_id, '{"outcome":"insufficient_funds"}'); end if;
end if;
v_booking := private.insert_booking(v_trip, v_req, v_price);         -- confirmed, rules_snapshot, conversation
perform private.apply_insertion_quote(v_trip, v_quote, v_booking);   -- §3.7; seats_booked + 1; route_version + 1
if private.wallet_on() and v_price > 0 then
  perform private.place_hold(v_booking, v_pax, v_trip.driver_id, v_price);   -- post_journal('hold'), level 8;
end if;                                                              -- a 23514 here (race) re-raises as insufficient_funds
update public.ride_requests set status = 'accepted', booking_id = v_booking, decided_at = now() where id = v_req.id;
perform private.withdraw_siblings(v_pax, v_trip, v_req.id);           -- RQ-4 + PR-2
if v_req.scope = 'weekly' then perform private.create_series_booking(v_booking, v_req.id); end if;   -- SB-1
perform private.emit(case v_kind when 'request' then 'request.accepted' else 'invite.accepted' end, v_other, …);
perform private.audit(v_uid, 'booking.create', 'bookings', v_booking, …);
return private.idem_finish(v_uid, p_client_request_id,
         jsonb_build_object('outcome', 'accepted', 'booking_id', v_booking, 'price_locked_minor', v_price));
```
- **Errors:** `not_found`, `invalid_state`, `seat_unavailable`, `booking_conflict`, `route_changed`, `quote_expired`, `late_risk_not_acknowledged`, `wallet_limit_exceeded`, `account_inactive`.
- **Idempotency:** `p_client_request_id`, plus the natural guard "one booking per request" (`bookings.ride_request_id` unique).
- **Notifications:** `request.accepted` / `invite.accepted` (push); `trip.route_changed` to shifted passengers (DL-3); `request.auto_withdrawn` (in-app) to the siblings' counterparts.
- *As built Tue 1 Dec 2026 (B33 part 2b; decisions log):* requests only (invites with B32), no price, hold or conversation yet (X3, X6, B35); `assert_active_member` before `idem_begin` (B31's order); a caller who is not the trip's driver gets `not_found` before any lock and again under them; an inactive passenger's request is cancelled (`party_inactive`) and nobody is told (`unavailable`); across a block, either way, it is `not_found`, as every read of the request, and nothing is cancelled (the part 2c review); the siblings are withdrawn before the booking and the stops (§1.8 levels 5-7); DL-3 reads the quote's `shifts`; a from-campus window that grows is checked again for the passenger's overlaps; `booking_conflict` never names the passenger's other plans.
- *As built Fri 18 Dec 2026 (B32 part 3b, accept; decisions log):* the invite branch. The invite's passenger is the counterpart (the driver and anyone else get `not_found` before any lock); the passenger sends a fresh invite quote it asked for itself (`private.check_invite_quote` with the passenger as asker; its new stop within 1 m of the pin) and acknowledges no late risk, the driver having done so when inviting. The pin is locked before the invite (as the pin's own removal does, so the two cannot deadlock). Only now does the invite take the pin's exact point and label (S0-96), which the booking, the new stop and the driver's view then carry. A fresh quote that newly breaks the promise to a campus, or a detour grown by more than `invite.max_detour_growth_s` over the invite's own, ends it: `expired` with `closed_reason = 'route_changed'`, the driver told `invite.expired`, the outcome `invite_stale` (DL-13, T-ST-7). The driver no longer active, or the pin no longer open (a race: the pin's removal cancels its invites), cancels the invite (`party_inactive`, `pin_closed`) and returns `unavailable`. On `accepted`, for a request as well as an invite, the passenger's open pins for the same direction and Beirut day become `matched` with the booking (PR-2), its pending invites from them are withdrawn (`pin_matched`, the drivers told `request.auto_withdrawn` in-app) and every other pending request or invite of the same need goes with `sibling_accepted`; the driver is told `invite.accepted`. An expired invite returns `expired` to its passenger and tells the driver `invite.expired`, as a request's expiry tells its passenger. The trip-quote invite mode that stores the passenger's quote is part 4's (the `invite` bullet of §4.3); left for the app: the passenger's invite reads.
- *As built Fri 18 Dec 2026 (B32 part 3b, decline and withdraw; decisions log):* `decline_ride_request` takes an invite from its passenger (the driver and anyone else get `not_found` before any lock and again under the locks, as does a block either way); the driver is told `invite.declined`, the pin stays open, and the pair is kept apart for `request.decline_cooldown_days` (`private.decline_cooldown_until`). `withdraw_ride_request` takes an invite from its driver (the passenger and anyone else get `not_found`); the passenger is told `request.withdrawn` in-app, the pin stays open. Either call on an invite past its expiry expires it and returns `expired` (the driver is told `invite.expired` by a decline; a withdrawal by the driver tells nobody, the caller being the driver). The other member no longer active cancels the invite on a decline (`party_inactive`, nobody told). `create_ride_request` takes the same cool-down before its caps (`rate_limited`, detail `request.decline_cooldown_days` and `retry_after_s`), as `create_invite` does. The inbox shows `request.withdrawn` as "Request withdrawn" to the passenger of an invite. *(Amended Fri 18 Dec 2026, B32 part 3b3; decisions log: the passenger's `request.withdrawn` for a withdrawn invite carries ctx `kind` = `invite` (a seat request's notice to its driver has no `kind`), and the inbox titles it "Invite withdrawn".)*

| RPC | Inputs | Auth | Validation → effects | Notifications |
|---|---|---|---|---|
| `decline_ride_request` | `p_request_id`, `p_reason_code` (optional: `no_seats`, `route`, `time`, `other`; kept private) | the counterpart | `pending` → RQ-3 *(as built Tue 1 Dec 2026, B33 part 2c: no `p_reason_code` (waits for the student, doc item 21); an expired request expires and an inactive passenger's is cancelled, as accept; across a block it is `not_found` (the part 2c review); returns `{request_id, status}`)* | `request.declined` / `invite.declined` (push, generic "can't take this request") |
| `withdraw_ride_request` | `p_request_id` | the creator | `pending` → RQ-4 | `request.withdrawn` (in-app) |

### 4.6 Bookings (Core)

#### `cancel_booking` (client RPC, passenger)
- **Inputs:** `p_booking_id uuid`; `p_scope` ∈ `occurrence`, `weekly`; `p_ack_late boolean default false`; `p_client_request_id uuid`.
- **Returns:** `{late: boolean, fee_minor, refund_minor}`.
- **Auth:** the booking's passenger; `assert_not_deleted`.
- **Validation:** idempotency; lock trip, passenger, booking; the booking in `confirmed` or `awaiting_funds`, not boarded; the trip not `arrived` or `completed`; compute **late** (BK-9: `now > departure_at − 2 h`, `free_cancel_until is null or now >= free_cancel_until`, outside the grace); a late cancel without `p_ack_late` → `late_fee_not_acknowledged` with `detail = {fee_minor, counts_as_late: true}` (the app shows "Cancelling now counts as a late cancellation and sends $0.80 to the driver").
- **Effects:** BK-9 (with the X6 split or return); the stop removed and `route.recompute`; `weekly` → SB-4; the conversation read-only at `now + 2 h`.
- **Errors:** `invalid_state`, `late_fee_not_acknowledged`. **Notifications:** `booking.cancelled_by_passenger` (push to the driver).

| RPC | Inputs | Auth | Effects |
|---|---|---|---|
| `end_series_booking` | `p_series_booking_id` | its passenger or the series' driver | SB-4, always free; `series_booking.ended` (push to the other side) |
| `get_cancel_terms` (read; section 05 M31) | `p_booking_id` (passenger) or `p_trip_id` (driver); `p_scope` ∈ `occurrence`, `weekly`, `series_future` | the booking's passenger or the trip's driver | No effect. Runs the same late computation as `cancel_booking` (BK-9) or `cancel_trip` (TR-5) and returns `{free, reason ∈ window · trip_edited · late, counts_as_late, fee_pct, fee_minor (X6), reason_required, passengers_affected, weekly}`, where `weekly` is `{series_booking_id, weekday}` for the `weekly` scope on a booking with a live standing seat and null otherwise (B37); the cancel call recomputes and still needs `p_ack_late` when late |

### 4.7 Trip day (Core, with live sharing, the geofence source and the late marks since S0-58; X6 adds the money)

| RPC | Inputs | Auth | Guard (§3) | Effects | Idempotency |
|---|---|---|---|---|---|
| `start_trip` | `p_trip_id` | driver | TR-3: `now ≥ departure_at − 15 min`, ≥ 1 active booking; or the trip already `in_progress` (the clock started it) with `driver_started_at` null (S0-58) | TR-3: `driver_started_at` and `trip.started` (on an `in_progress` trip, only these two) | natural (`driver_started_at` is set once; a repeat changes nothing) |
| `signal_at_pickup` | `p_booking_id`, `p_client_event_id` | driver | trip `boarding`/`in_progress` (a `scheduled` trip past T−15 is advanced first); booking `confirmed`; `now ≥ pickup_at − 15 min` | `arrival_events(at_pickup)`; `bookings.at_pickup_at` set once; `driver.at_pickup` (push to the passenger) | `client_event_id` |
| `mark_boarded` | `p_booking_id`, `p_client_event_id` | driver or the passenger | BK-5 | BK-5 without code: the passenger's « I'm on board », or the driver's « Picked up without code » (never verifies) | `client_event_id` |
| `get_pickup_code` (read; *Wed 16 Dec 2026*) | `p_booking_id` | the booking's passenger only (anyone else `not_found`) | booking `confirmed`/`boarded` | Makes the booking's 4-digit code on first use (`private.pickup_codes`, random, kept) and returns `{booking_id, code, code_state ∈ open · used · locked, tries_left}`; the code only while `open` | natural |
| `submit_pickup_code` (*Wed 16 Dec 2026*) | `p_booking_id`, `p_code` (4 digits), `p_client_event_id` | driver | BK-5 by code (`invalid_state` with `detail.state` `locked` after 5 wrong codes, or `boarded_without_code`) | A match: BK-5 by code, `pickup_code_at`; a wrong code is **returned** `{matched: false, tries_left}` so that its try commits (§1.3); a malformed code (`invalid_input`) or a refused call costs no try | `client_event_id` (a repeated wrong guess costs one try) |
| `mark_absent` | `p_booking_id`, `p_client_event_id` | driver | BK-7 and DL-1 (else `too_early` with `detail.opens_at`); a seat boarded by code or by the driver → `invalid_state` | BK-7; on a `driver_no_show` booking, or (*Wed 16 Dec 2026*) a seat only its passenger's « I'm on board » boarded → BK-13 and `{outcome: 'disputed'}` | `client_event_id` |
| `report_driver_no_show` | `p_booking_id`, `p_client_event_id` | passenger | BK-8 (else `too_early` with `detail.opens_at`) | BK-8; on a `no_show` booking → BK-12 and `{outcome: 'disputed'}` | `client_event_id` |
| `interrupt_trip` | `p_trip_id`, `p_reason` ∈ `breakdown`, `accident`, `emergency`, `other`; `p_note` (≤ 500); `p_client_event_id` | driver | trip `in_progress` | TR-7 | `client_event_id` |

#### `report_arrival` (client RPC, driver)
- **Inputs:** `p_trip_id uuid`; `p_booking_ids uuid[]` (null = the trip-level « Arrived »: every booking still on board; a list = « Dropped off »); `p_source` ∈ `driver_tap`, `geofence`; `p_client_event_id uuid`; `p_client_ts timestamptz`; `p_evidence jsonb default '{}'` (the research 12 §5.3 whitelist); `p_confirm_early boolean default false`.
- **Returns:** `{completed_booking_ids, disputed_booking_ids, trip_status, late_status}`.
- **Auth:** the trip's driver; `assert_not_deleted` (a trip in progress can always be finished).
- **Validation:** `geofence` needs `features.live_location` (the core privacy kill switch, §1.6); the evidence passes `arrival_evidence_ok` (else `invalid_input`); `now ≥ departure_at` (else `too_early`); lock the trip, then the bookings; the trip `in_progress` (a `boarding` trip past its departure is advanced first; on an `arrived` `to_campus` trip only the replacement of §3.10); each listed booking belongs to the trip; flags (§3.9); a `driver_tap` that is `too_early` without `p_confirm_early` → `confirm_early_required` (nothing is stored); a geofence event is stored with the flag and never asks.
- **Effects:** (on a trip already `arrived`, the call only replaces the arrival evidence within 15 minutes, §3.10) for each booking in `confirmed`/`boarded`: an `arrived` event, BK-6, `settlement_retier`; a `driver_no_show` booking in the list → BK-13 (disputed); others are skipped; TR-6 when no booking remains on board; the late-arrival evaluation (§3.10) for a trip-level event at the trip's campus *(as built Tue 22 Dec 2026, B38c: also for a list that arrives a to_campus trip by the driver's tap, measured from that call's seat events; no trip-level event is stored for it, so the end reason below stays `last_dropoff`)*; the live session ends (`campus_reached` or `last_dropoff`).
- **Errors:** `not_found`, `invalid_state`, `too_early`, `confirm_early_required`, `invalid_input`.
- **Idempotency:** `unique (booking_id, client_event_id)` in `arrival_events`; a replay returns the current state.
- **Notifications:** `arrival.recorded` (push to each passenger: "confirm or contest"); `late_arrival.marked` (§3.10).

#### `confirm_arrival` (client RPC, passenger, « Bien arrivé(e) »)
- **Inputs:** `p_booking_id`, `p_client_event_id`, `p_client_ts`.
- **Auth:** the booking's passenger; `assert_not_deleted`.
- **Validation:** the booking `confirmed`, `boarded` or `completed`; `now ≥ departure_at`. *(Amended Thu 24 Dec 2026, the PC manager's decision on the student's delegation:)* while the driver never tapped Start trip (`trips.driver_started_at` null), a booking still `confirmed` or `boarded` is refused (`invalid_state`, `detail.rule = driver_not_started`) unless its pickup code boarded it (`pickup_code_at`; the passenger's own « I'm on board » and « Picked up without code » do not count). A booking already `completed` is confirmed as before.
- **Effects:** a `passenger_confirmed` event; BK-6 if not yet completed; tier T0 (`release_at = now`, never before a pending late-mark window, §3.9); TR-6 if it was the last booking on board **and the driver started the trip**. On a trip never started only that booking completes and the trip stays `in_progress`, even with no seat left on board; the driver's « Arrived » or the auto-close (§6) ends it.
- **Returns:** `{release_at}`. **Idempotency:** `client_event_id`.

#### `open_contest` (client RPC)
- **Inputs:** `p_booking_id uuid`; `p_subject` ∈ `passenger_no_show`, `driver_no_show`, `payment` (X6), `late_arrival`; `p_reason_code` (§3.12 lists); `p_note text` (≤ 500); `p_client_request_id uuid`.
- **Auth:** `passenger_no_show`, `payment` → the passenger; `driver_no_show`, `late_arrival` → the driver. `assert_not_deleted` (a suspended member may still contest).
- **Validation:** the booking in the matching state (`no_show`; `driver_no_show`; `completed` with its hold not yet settled (X6); a trip with a pending `late_arrival` mark); inside the window (else `too_late` with `detail.closed_at`); no open dispute on the booking (`invalid_state`).
- **Effects:** a `disputes` row; BK-12; WH-3; a `contest_opened` event; the conversation's `legal_hold`.
- **Notifications:** `contest.opened` (push to the other side), `staff.contest_new` (section 06 §12).

| Read RPC | Inputs | Auth | Returns |
|---|---|---|---|
| `get_navigation_stops` | `p_trip_id` | the trip's driver | The pending stops in order, with coordinates, for the « Naviguer » deep link to Waze or Google Maps (APP-CONCEPT §2); also the hour's `tod_factor` and `dwell_s` for the live arrival times (B38b, 04 §5.6). Nothing is logged |
| `get_trip_wrap_up` | `p_trip_id` | the trip's driver (every live seat, with its rider), or a booked passenger (their own seat) | Once the trip runs, has arrived or has ended (`invalid_state` before; a trip the driver interrupted, now `cancelled`, answers only for a live seat that carries a no-show mark, so the contest of 24 h stays reachable, or that completed before the interrupt (TR-7), to the driver or to that seat's passenger, B38 as built, Thu 24 Dec 2026): per seat `arrival {at, source}`, `late` (`minutes`, `mark`, `mark_status`, `contest_until`; null when the seat was not measured) and `no_show {by, at, contest_until, status}` (05 M40; the X6 `money` and X4 `rating` keys come with those extras). Nothing is logged |
| `get_trip_share_card` (X5) | `p_trip_id` | a participant | Driver name, car model and colour, plate (X1; in full, as X1-2), departure, promised arrival, the route's start label → the trip's campus (`short_name`, e.g. "CST Mar Roukoz"; reversed for `from_campus`), the booking status, and the Urgence numbers from `app_settings['urgence.numbers']` (112, 140, 125 [V, research 09 §7.1]) for the OS share sheet |

*As built (B79, Thu 24 Dec 2026):* the card is read for a scheduled, boarding or running trip by its driver or a passenger whose seat is confirmed or boarded, never across a block. It answers `ref` (the first four characters of the trip id), `direction`, `campus_short_name`, `area_label`, `departure_at`, `latest_arrival_at`, `numbers`, and `relation`; a passenger also gets `driver_name`, `booking_status`, `pickup_label`, `dropoff_label`, `pickup_at` (from campus: `pickup_label` is the campus, `dropoff_label` the rider's own end and `latest_arrival_at` null; `driver_name` is null when the driver is hidden as suspended, banned or deleting); a driver gets `passenger_names`. With `features.vehicles` on, `car` (make, model, category, colour, plate) is what `get_trip_vehicle` answers the same caller; the key is absent when the flag is off, the trip has no car or that function refuses (B57).

| RPC (Core since S0-58, B38a) | Inputs | Auth | Effects |
|---|---|---|---|
| `start_live_session` | `p_trip_id` | driver | §3.16 → `{session_id, topic: 'live:<uuid>', expires_at}`; `live.started` (in-app; the passengers' push is `trip.started`) |
| `stop_live_session` | `p_session_id`, `p_reason` ∈ `last_dropoff` (S0-58: no Stop button, so `driver_stop` and `app_closed` → `invalid_input`) | driver | Ends it; passengers see "Sharing ended" |

### 4.8 Chat, inbox and ratings

#### `send_message` (client RPC, Core)
- **Inputs:** `p_conversation_id uuid`; `p_body text` or `p_quick_reply text` (exactly one); `p_client_msg_id uuid`.
- **Returns:** `{message_id, created_at}`.
- **Auth:** a participant; `assert_active_member` (a suspended member reads only).
- **Validation:** `now < read_only_at` and not blocked (`invalid_state`, `detail.reason` = `read_only` or `blocked`; *as built Tue 15 Dec 2026, B35 part 2a: a thread a block hides answers `not_found`, and one closed by moderation or by a lifted block answers `read_only` alone, 08 AZ-9; decisions log*); the body 1–1000 characters after trimming; the quick-reply code valid for the sender's role (§3.15); ≤ 30 messages per minute per conversation per sender and ≤ 300 a day (`rate_limited`).
- **Effects:** insert the message (`kind` = `text` or `quick_reply`), rendered as plain text by the app; the driver's `at_pickup` quick reply also runs `signal_at_pickup`; the keyword filter of 08 §9.4 refuses visibly and never blocks silently (its count and automatic report: the B39 note below) (research 04 §5.4); a Realtime broadcast to the conversation topic (trigger).
- **Notes as built (B35 part 2c, Tue 15 Dec 2026):** the keyword filter is 08 §9.4's `moderation.denylist`: a text line holding a listed term is refused with `invalid_input` (`field: body`, `rule: community_rules`), visibly, and nothing is stored; the hit counter and the `auto_flag` report after three hits in 24 h come with B39's reports table (decisions log).
- **Notes as built (B39, Wed 23 Dec 2026):** the refusal is returned, not raised, so that its count commits: HTTP 400 with PostgREST's error body (`code` `PT400`, `message` `invalid_input`, the same `details` and `hint`). Each refused line is one hit (a resend with the same `client_msg_id` and text is the same one); the third in 24 h files an open report on the sender with no reporter (`inappropriate_message`, `source` `chat`, `evidence.automatic`, no refused text), at most one a day and none while one is open; after the tenth, free text answers `rate_limited` until the oldest hit is 24 h old, and quick replies still go. Request and invite notes are filtered the same way (`field` `note`, `source` `trip`), after the call's state checks and before its caps (an invite's quote, detour and late-risk checks come after the filter).
- **Idempotency:** `unique (conversation_id, sender_id, client_msg_id)`.
- **Notifications:** `message.new` (push `push.message`, collapsed per conversation; `dedupe_key = 'msg:' ‖ conversation ‖ ':' ‖ recipient ‖ ':' ‖ floor(epoch / 300)`).

| RPC | Inputs | Auth | Effects |
|---|---|---|---|
| `mark_conversation_read` | `p_conversation_id`, `p_last_message_id` | participant | Updates the member's read marker (the badge) |
| `mark_notifications_read` | `p_ids uuid[]` (null = all) | own rows | `read_at = now()` |

- **Notes as built (B35 part 2b, Tue 15 Dec 2026):** `mark_conversation_read` returns `{ read_at }`, moves the marker to the message's time and never back, and answers `not_found` for a thread the caller cannot read or a message of another thread; a suspended member may call it (a read). `list_conversations()` and `list_messages(p_conversation_id, p_before, p_after, p_limit)` are the reads of 05 M14 and M42; a removed message (`hidden_at`) comes with `removed: true` and no body.
- *As built, noted Thu 24 Dec 2026 (B35):* `list_conversations`, `list_messages` and `mark_conversation_read` admit any onboarded member whose account is `active` or `suspended` without the other checks of `assert_active_member`, so a member whose account deletion is scheduled can still read their own threads and move their read marker; §3.18 refuses only what starts something.

#### `submit_rating` (client RPC, X4)
- **Inputs:** `p_booking_id`, `p_stars smallint` (1–5), `p_tags text[]` (≤ 4, from the ratee's list, §3.14), `p_client_request_id`.
- **Auth:** the booking's driver or passenger.
- **Validation:** the booking reached `completed`; `now ≤ completed_at + 7 days` (`too_late`); one rating per `(booking, rater)` (`duplicate_request`).
- **Effects:** insert a hidden rating; if the counterpart already rated, reveal both and refresh both members' aggregates (`rating_avg` and `rating_count` over revealed ratings; the average shows from 3).
- **Returns:** `{revealed: boolean, offer_report: p_stars <= 2}`. **Notifications:** `rating.revealed` (in-app) to both when revealed.
*As built Thu 24 Dec 2026 (B75 part 1; decisions log):* the window is `completed_at + ratings.window`; across a block, either way, the ride answers `not_found` and is not listed; `rating.revealed` reaches the first rater (the second has the answer); with `features.ratings` off, `submit_rating` answers `invalid_input` (`not_available`) and `list_pending_ratings` is empty.

### 4.9 Safety and moderation (Core)

| RPC | Inputs | Auth | Validation → effects | Errors |
|---|---|---|---|---|
| `block_user` | `p_user_id` | active member | Not self; a shared ride context exists (trip, request, invite, pin match or conversation), else `not_found` (no directory, research 05 AC-08) → a `blocks` row and the DL-9 effects (§3.17) *(as built Tue 15 Dec 2026, B39 part 1: the shared history is `private.report_context`'s, a request in any state or a conversation, whatever a block says, so a member can block back; invites and pin matches join with B32; `p_client_request_id` (03 §1.4); `limits.blocks_per_day` (08 §14) → `rate_limited`; an existing block is a success with no second effect; returns `{blocked, cancelled_bookings, cancelled_requests}`; the other member gets `booking.cancelled_by_system` (a new neutral event, in-app and push, BK-11) per cancelled booking and, as a passenger, `request.cancelled` in-app (RQ-6); audit 08 §13.4's `block.system_cancel {trip_id, booking_id}` per cancelled booking and no row for the block itself (the pair lives only in `blocks`, until the unblock); a member seen only in a search result cannot be blocked yet, since nothing stores a search view (rebuilt Wed 16 Dec 2026). `get_block_effects(p_user_id)` (05 M63, read): the same caller and target checks, `{bookings: [{trip_id, departure_at, direction, campus_short_name}]}` by departure, from `private.block_shared_bookings`, the predicate `block_user` cancels by; `list_blocked_users()` (05 M63b, not deleted): `[{user_id, display_name, blocked_at}]`, newest first)* | `not_found`, `invalid_input`, `rate_limited` |
| `unblock_user` | `p_user_id` | the blocker | Delete the row; nothing is restored *(as built Tue 15 Dec 2026, B39 part 1: not deleted, so a suspended member may unblock; idempotent, returns `{unblocked: true}`)* | — |
| `create_report` | `p_target_kind` ∈ `member`, `trip`, `message`, `rating` (02 `reports.target_kind`); `p_target_id`; `p_category` ∈ 02 enum `report_category` (`harassment`, `inappropriate_message`, `unsafe_driving`, `asked_for_cash_or_fare`, `fake_identity`, `discrimination`, `spam`, `low_rating_followup`, `payment`, `charter`, `other`); `p_source` (02 `report_source`); `p_note` (≤ 1000); `p_include_conversation boolean`; `p_client_request_id` | not deleted *(amended Thu 17 Dec 2026, B39 follow-ups, the student's decision: a SUSPENDED member may report; a banned member stays refused, and so does one still in first run)* | A ride context with the target, or, for `p_target_kind = 'trip'`, a trip the caller could see in search right now (`scheduled`, active driver, not blocked either way), so a prospect can report an offensive trip note (critic pass; 05 M26/M35); *(amended Tue 15 Dec 2026, the student: a block, either way, never stops a report, so the ride context ignores blocks (02 §5.3), and a block changes the answer of nobody without history; the trip seen in search still needs no block)*; ≤ 10 a day; an identical open report returns the existing id → report + evidence snapshot + `legal_hold` | `not_found`, `rate_limited` |
| `admin_assign_report` | `p_report_id`, `p_assignee` | moderator | `open` → `in_review`, `assigned_to` | `invalid_state` *(as built Thu 17 Dec 2026, B40 part 2: `p_assignee` null releases an `in_review` report to `open`; a moderator takes an open report or releases their own, an admin assigns any open, in_review or escalated report to an active staff member who is no party and releases anyone's; no reason; `report.assign` audited; `forbidden`, `invalid_input`, `involved_party`, `self_action_forbidden`)* |
| `admin_get_report` | `p_report_id` | moderator | Returns the report DTO with its `reports.evidence` snapshot; **every access writes `audit_log`** (research 05 AC-13); *(as built Thu 24 Dec 2026, B43 part 5d)* a report with no target id (the member's account is gone) also carries `departed: {code_waiting, ban_in_force}` | `forbidden` |
| `admin_apply_sanction` | `p_user_id`, `p_action` ∈ `warn`, `suspend_7d`, `suspend_30d`, `ban` (section 06 §9.3; stored as `moderation_action_kind` `suspend` with `ends_at`); `p_reason` (≥ 10 chars); `p_user_message`; `p_report_ids uuid[]`; `p_client_request_id`; `p_reason_code` (for suspend and ban, refused for a warn; required by the server since Thu 24 Dec 2026; 02 §6.7.3's list, S0-82, added Wed 23 Dec 2026) | moderator (`ban`: admin) | §3.17 effects; the linked reports → `actioned`; the audit row keeps the ladder suggestion the moderator saw *(as built Thu 17 Dec 2026, B40 part 3: `warn`, `suspend_7d` and `suspend_30d`; `ban` answers `invalid_input` (`not_available`) until its own part, with the identity row and the sign-out. A suspension cancels, for `moderation` and by the system, the trips and confirmed seats departing before its end, withdraws pending requests and pins, pauses active series to the day after the end and ends live sharing: `trip_cancelled` with a cancelled trip, `switched_off` for a trip of the member that goes on, `roster_changed` for a trip that goes on where the member holds a confirmed or boarded seat. Returns `{action_id, action, ends_at, status, trips_cancelled, bookings_cancelled, reports_actioned}`; the reports must be about the member, in review or escalated (an escalated one: admin); `admin_preview_sanction(p_user_id, p_action)` (moderator, no write) returns the 06 counts and `suggested`; `forbidden`, `invalid_input`, `invalid_state`, `not_found`, `involved_party`, `self_action_forbidden`, `reason_required`)* | `forbidden`, `invalid_input` |
| `admin_sanction_departed` | `p_report_id`, `p_action` (as `admin_apply_sanction`), `p_reason` | moderator with MFA (a ban: admin with a fresh sign-in; an escalated report: admin) | *(as built Thu 24 Dec 2026, B43 part 5c)* decides a report about a member whose account was deleted while it was open: the code kept for it takes the sanction's end (a ban takes a fresh action id and no end; a suspension is refused while a ban stands), the report closes as actioned, one audit row `moderation.departed` (section 06 §9.3) |
| `admin_lift_departed_ban` | `p_report_id`, `p_reason` | admin with a step-up (10 minutes) | *(as built Thu 24 Dec 2026, B43 part 5d)* takes back the ban decided on a departed member's report: the code is deleted (the person may sign up again), an ordinary ban that was under it comes back, a code other open reports wait for becomes a kept code again; one audit row `moderation.departed_lift`; the answer carries `still_banned` (another decision, or the ordinary ban that was under it, still holds the identity); never a party to the report |
| `admin_remove_content` | `p_kind` ∈ `message`, `profile_photo` (X1); `p_target_id`; `p_reason`; `p_user_message`; `p_report_ids`; `p_client_request_id` | moderator | A `remove_content` action; `messages.hidden_at` set or the photo deleted | `forbidden` |
| `admin_dismiss_report` | `p_report_id`, `p_reason` | moderator | → `dismissed`; the legal hold is lifted if nothing else holds it *(amended Fri 25 Dec 2026, B40: no call clears `legal_hold` when a report closes, by dismissal or action. The hold ends in `private.job_retention_chat`, which deletes the thread at the later of `purge_after` and 30 days after its last report closed, once no report or contest on it is open. Clearing the flag at the close would delete a late-reported thread the next night, against 02 §6.5.1's 30 days)* *(as built Thu 17 Dec 2026, B40 part 2: the flag is not touched. 02 §6.5.1 keeps a closed report's hold until the retention job, which lets the thread go 30 days after the last report closes, and the flag does not say who set it, so a contest's hold on the booking stays too, #406. An escalated report is dismissed by an admin only; the reporter gets `report.closed`; `invalid_state`, `forbidden`, `reason_required`, `involved_party`, `self_action_forbidden`)* | — |
| `admin_lift_sanction` | `p_moderation_action_id`, `p_reason`, `p_client_request_id` | moderator (a ban: admin) | A `lift` row (`lifts_action_id`) ends a suspension or a ban early; paused series resume, and with them their standing bookings *(as built Thu 17 Dec 2026, B40 part 3: a suspension; Fri 18 Dec 2026, B40 part 5: a ban too, by an admin with a step-up of 10 minutes, which deletes the identity's `banned_subjects` row, recomputes the account from the suspensions that still stand and restores no trip, series or role; for a suspension: the account is recomputed from the suspensions that remain; the series that suspension paused are resumed (a paused series is matched by the date its suspension set; one paused for another reason keeps its date), and the member is told only once the account is active again; returns `{action_id, lifts_action_id, status, suspended_until}`; `forbidden`, `not_found`, `reason_required`, `self_action_forbidden`, and, since Fri 18 Dec 2026 (B40 L1), `involved_party` for a member the lifter filed a report about or shares a trip with)* | `invalid_state` |
| `admin_grant_role` / `admin_revoke_role` | `p_user_id`, `p_role` ∈ `moderator`, `admin`; `p_reason` | admin (step-up) | Cannot revoke the last admin (`last_admin`); `audit_log` | `invalid_state` |

These moderation and role RPCs are specified in full by section 06 §10; the names above are 06's.

*As built Thu 24 Dec 2026 (B47):* a suspension or a ban can commit while the member's own publish, request or pin call waits for the member's lock, so before an insert into `trips`, `trip_series`, `ride_requests` or `passenger_requests` a trigger (`private.refuse_inactive_author`) checks the signed-in author again (`account_inactive`).

#### Cars (extra X1; client RPCs, as built Fri 25 Dec 2026, B57 piece 2)
Each checks the caller first, then `features.vehicles`: while it is off it answers `invalid_input` (`field: vehicles`, `rule: not_available`). `publish_trip` takes `p_vehicle_id`, the caller's own active car (else `invalid_input`, `field: vehicle_id`, `rule: not_found`; off: `not_available`), and a series' trips take the series' car (piece 8). `update_trip` takes `vehicle_id` in its patch (own active car or null, `scheduled` only), and `update_trip_series` sets it for the dates still to be made; the made dates are edited one at a time.

| Operation | Inputs → returns | Auth | Rules | Errors |
|---|---|---|---|---|
| `search_vehicle_models` | `p_q`, `p_year` (optional) → at most 20 `{id, make, model, variant, model_year_from, model_year_to, powertrain, category, consumption_source, l_per_100km, kwh_per_100km, co2_g_per_km}` | active member | 2 to 60 characters; active models (the category rows excluded) whose make and model hold the text or come close to it (trigrams), the text never a pattern; a year must be inside the model's range; an alias keeps its name and id and answers with its twin's powertrain, category and figures | `account_inactive`, `invalid_input` (`q`) |
| `list_my_vehicles` | → `[{id, vehicle_model_id, make, model, variant, category, powertrain, model_year, colour, plate, seats_max, is_default}]` | active member | The caller's cars not archived, the default first; the full plate | `account_inactive` |
| `upsert_vehicle` | `p_id` (null: a new car), `p_vehicle_model_id` or `p_fallback_category` (exactly one), `p_model_year`, `p_colour`, `p_plate`, `p_is_default`, `p_client_request_id` → the owner's row | active member | Idempotency (the stored replay holds the id only, so no copy of the plate); the caller's lock (§1.8 level 4); an edit only of the caller's active car; a car that a ride not yet over (or over for less than an hour, while riders still read its plate), or a series not ended, uses keeps its model and plate (`vehicle_in_use`), its year and colour may change; the model active, the category's default row for a fallback; the year in the model's range; the twelve colours; the plate without spaces, upper-cased, `^[A-Z][0-9]{1,6}$` (X1-1); at most three active cars; then `limits.vehicle_saves_per_day`. The first car is the default; `p_is_default` true moves the default, false leaves it | `invalid_input`, `not_found`, `vehicle_in_use`, `limit_reached`, `rate_limited`, `idempotency_key_reused` |
| `delete_vehicle` | `p_id` → `{id}` | the owner, active | Archives. Refused while a trip `scheduled`, `boarding` or `in_progress`, or a series not `ended` (a paused one included), uses it. A repeat on an archived car answers the same; a deleted default passes to the oldest car left | `not_found`, `vehicle_in_use` |
| `get_trip_vehicle` | `p_trip_id` → `{make, model, category, colour, plate}`, or null when the trip has no car, or a deleted car's plate may no longer be read (riders then see no car) | the trip's driver, or a member linked to the trip (`private.rls_trip_linked`) | X1-2: `plate` only to the driver and a `confirmed`, `boarded` or `completed` seat, while the trip is `scheduled`, `boarding` or `in_progress`, or up to 1 h after `arrived_at` (else `completed_at`); null otherwise. A suspended or banned caller or driver, and a blocked pair, get `not_found` | `not_found` |

### 4.10 Privacy centre and account deletion (Core)

**Step-up (fresh sign-in).** Withdrawal and deletion need a sign-in less than `wallet.step_up_max_age` (10 min) old: the RPC or Edge Function calls `private.assert_recent_sso(wallet.step_up_max_age)`, which reads `session_sso.sso_at` for the caller's session (08 §5.9, the one step-up rule; amended Wed 7 Oct 2026, ADD-AUTH). The earlier design that follows is kept as the record and is withdrawn: Supabase documents `amr` as the list of authentication methods with their timestamps [V], but whether a token refresh keeps the original timestamp is not documented [U]; the P1 identity spike checks it. Fallback: the app starts a new sign-in (`prompt=login`) and the Edge Function checks the new session's creation time through the Auth admin API [I].

| Operation | Kind | Auth | Behaviour |
|---|---|---|---|
| `get_deletion_blockers` | client RPC (read) | not deleted | Returns `[{kind, id, action}]` (§3.18, as built B43 part 5a) |
| `request_account_deletion` | client RPC | not deleted + step-up | Ends the member's upcoming seats, trips, requests, pins and series, signs them out, sets `deletion_requested_at`; answers `{requested_at, due_at, blockers}` (§3.18, B43 part 5a) |
| `export-my-data` | Edge Function | JWT; once per 24 h (`rate_limited`, via `data_exports.next_allowed_at`) | Calls `svc.export_account(uid)`, builds one zip synchronously (JSON + a readable HTML summary, ≤ 20 MB: profile, attestations, consents, vehicles, trips, bookings, requests, pins, the messages of the member's own conversations, ratings given and the aggregate received, reports filed with their status, reliability events, wallet history, the last 90 days of notifications, and "who accessed my data": the dates, the staff **role** (moderator or admin) and the stated reason of each staff read of the member's data, never the staff member's name or id), stores it in the private `exports` bucket (`{user_id}/{export_id}.zip`, deleted after 24 h), marks the `data_exports` row `ready` and returns a 15-minute signed URL; the app saves the file through the OS share sheet. `export.ready` is written in-app for the case the app was closed. One design across 01 §11, 02 §6.1.10 and 08 §20.10 (critic pass) |
| `delete-my-account` *(not built: superseded by `request_account_deletion()` and the day-10 job, B43)* | Edge Function | JWT + step-up | `svc.delete_account(uid)` (the §3.18 flow in one transaction; `deletion_blocked` with the list if anything is left), then the Storage clean-up and `auth.admin.deleteUser` |

*As built Thu 17 Dec 2026 (B43 part a; decisions log):* `list_my_consents()` (client RPC, read; not deleted) returns one entry per purpose in M59's order, `{purpose, state: granted | withdrawn | none, version, at, current_version, up_to_date}`, the wallet terms only with `features.wallet` on; withdrawals go through `record_consent` (§4.1).

*As built Tue 22 Dec 2026 (B43 part 1; decisions log):* `request_data_export()` (client RPC; not deleted; suspended and banned members included) returns `{export_id, status: preparing, requested_at, next_allowed_at}`, audited `export.requested`; one per 24 h (`limits.exports_per_day`, `rate_limited` with `retry_after_s`), a failed export not counted, the attempts of a day capped at the limit plus two. `get_data_export(export_id?)` returns `{export: {export_id, status: preparing | ready | expired | failed, requested_at, ready_at, expires_at} | null, next_allowed_at}` (an export unfinished 15 minutes after its request reads `failed`; another member's id is `not_found`). `svc.export_mark_ready(export_id, path)` (only from `building` and within the 15-minute build window, only at `{user_id}/{export_id}.zip`, ready for 24 h, sends `export.ready`) and `svc.export_mark_failed(export_id, code)` close it. Not built yet: `svc.export_account` (the content, and the step from `requested` to `building`), the `export-my-data` function and M60.

*As built Tue 22 Dec 2026 (B43 part 2; decisions log):* `svc.export_account(export_id)` (service role only) takes an export from `requested` to `building` once and returns `{export_id, user_id, data}`: `not_found` for an unknown export, `invalid_state` for one that is not `requested` or was asked more than the 15-minute build window ago (it reads `failed`), `account_inactive` for an account being deleted; suspended and banned members are exported. `data` is `private.export_data(uid)`, format `cousj-export/1`: `account` (name, sign-in e-mail, faculty, home campus code, the date of the Verified mark, status, preferences), `staff_roles` (role and date only), `attestations`, `consents`, `blocks` (dates only: who was blocked would name another member), `trips` (as the driver, with the driver's own start and the campus as stops, and the trip's change log), `trip_series` with its exceptions, `live_sessions` (when and how they ended, never a position), `requests` (requests and invites as the passenger), `pins`, `bookings` (as the passenger; the driver is not named, and the driver's reason for a cancellation stays out), `arrival_events` (the member's own), `conversations` (both sides' messages, each marked `mine`, the other member not named; a conversation past its purge date is left out, as in the app, and so are its read-only and purge dates, since a block sets them; a message the other member sent and a moderator hid is left out), `notifications` (last 90 days; the context is cut to the member's own ids, instants and plain codes, by an allow-list, so another member's name or id and text another member wrote stay out and a new key stays out until it is listed), `reliability_events`, `disputes` (every contest the member is a party to, as 02 §6.8.2 shows them, the ones the system opened included, `as` opener, against or party; the opener's note only to the opener), `reports_filed` (status only), `moderation_actions` (the target's columns of 02 §6.7.3) and `staff_access` (08 §20.10: the time, the staff role and the stated reason (none of the read codes asks for a reason today, so it reads null) of each staff read of the member's page, each search that listed the member, each read of the search flag list that named the member (B50), and each read of a contest the member is in or of a report the member filed; never the staff member). For an invite, `requests[].note` is the driver's text, which the passenger sees. Vehicles, ratings and the wallet history join with their steps; a new staff-read code in the audit catalogue is added to `staff_access` by hand. No other member's account id, e-mail or identity id appears in any export (proved for every persona by `supabase/tests/database/52-export-account.test.sql`).

*Added Sat 26 Dec 2026 (B93; X7; decisions log):* the export also holds `notification_preferences`: the member's own switches and when they were last saved, or null while none was saved.

*As built Tue 22 Dec 2026 (B43 part 3b; decisions log):* the `export-my-data` function (`verify_jwt = false`, like trip-quote: the member's token goes to PostgREST first). `POST` asks for the export as the member (`request_data_export`, public key), builds it with `svc.export_account` (it refuses unless the returned `user_id` and `export_id` are the token's member and the new export), zips `cousj-export.json`, `summary.html` and `README.txt`, stores the file at `{user_id}/{export_id}.zip`, calls `svc.export_mark_ready` and answers `{export_id, status: ready, url, url_expires_at, expires_at}` with a 15-minute link on the public address (`SUPABASE_PUBLIC_URL`, https; `COUSJ_PUBLIC_API_URL` for a local run). A refusal of the request is the RPC's own (`rate_limited` with `retry_after_s`, `account_inactive`); an expired token is `401 unauthenticated`. A failed build answers `{export_id, status: failed}` with the export closed as `build_failed`, `upload_failed`, `too_large` (JSON over 12 MB, zip over 20 MB) or `ready_refused` (and the stored file removed). A ready export whose link could not be signed answers `502 upstream_error`: the app then reads `get_data_export()` and uses `GET ?export_id=` (the member's read decides; ready and unexpired only; the link never outlives the export). A log line holds no id, token, link or name (one word of outcome, such as `ready_refused_file_left`). When the ready mark's answer is lost and neither closing the export nor the member's read settles it, the file is kept and the answer is `502 upstream_error` (the retention job (B43 part 7) will sweep a file that never got ready, by listing the bucket, since such a row has no `object_path`). `COUSJ_PUBLIC_API_URL`, when set, is read before `SUPABASE_PUBLIC_URL`, and http is accepted only while `APP_ENV` is `local`.

### 4.11 Wallet (X6)

| Operation | Kind | Inputs | Auth | Validation → effects | Errors |
|---|---|---|---|---|---|
| `start_topup` | client RPC, wrapped by the Edge Function `wallet-topup` | `p_amount_minor bigint`; `p_channel` ∈ 02 `topup_channel` (`mock_card`, `mock_wallet`, `mock_cash`; a licensed partner adds its own values); `p_client_request_id` | active member | The §3.19 top-up checks → `wallet_topups` (`pending`); the Edge Function then calls `WalletProvider.topUp` and stores the provider reference through `svc.attach_topup_ref`; it returns `{topup_id, hosted_url}` (the MockWallet page, opened in the system browser, never a WebView) | `wallet_disabled`, `wallet_limit_exceeded`, `invalid_input`, `rate_limited` |
| `wallet-webhook` | Edge Function (`--no-verify-jwt`) | the provider event, raw body | HMAC-SHA256 over the raw body, constant-time compare, a 5-minute timestamp tolerance (else 400 and an `audit_log` security event) | `svc.apply_wallet_event(provider, event_id, type, payload)`: dedupe on `(provider, event_id)` in `wallet_provider_events`; `topup.completed` → limits re-checked → `topup_credit` → `retry_unfunded_for_user`; `topup.failed`; `withdrawal.completed` / `failed` → journals; states only move forward, and stale events are recorded and ignored; answers 200 within about 100 ms | — |
| `start_withdrawal` | client RPC, wrapped by the Edge Function `wallet-withdraw` | `p_amount_minor`; `p_destination_kind` ∈ 02 `withdrawal_method` (`whish`, `omt`, `bank_account`); `p_client_request_id` | not deleted + step-up | The §3.19 withdrawal checks → the `withdrawal_request` journal and a `withdrawals` row (`requested`); the Edge Function calls `WalletProvider.withdraw` (MockWallet: a `completed` or `failed` scenario) | `reauth_required`, `insufficient_funds`, `invalid_input`, `invalid_state` (one pending) |
| `get_wallet_summary`, `list_wallet_holds`, `list_wallet_history(p_cursor)` (02 §7.1 names) | client RPCs (read) | — | own | `{available, held, withdraw_pending, limits_remaining: {balance, monthly_inflow}, test_mode: true}` (the « MODE TEST » banner data); the holds (`booking_id`, trip label, amount, status, `release_at`); the history pages of ledger lines | — |
| `admin_set_wallet_enabled` | client RPC | `p_enabled boolean`, `p_reason`, `p_confirm_text` | admin + step-up | The §3.19 kill switch; on needs `features.pricing`, `features.wallet` and green wallet checks | `reason_required`, `reauth_required`, `invalid_input` |
| `admin_resolve_dispute` | client RPC | `p_dispute_id`, `p_decision` (02 `dispute_decision`), `p_booking_status`, `p_driver_amount_minor`, `p_marks jsonb` (a list of `{event_id, decision}`, decision `confirm` or `void`), `p_reason`, `p_user_message`, `p_client_request_id` | moderator; admin when money is held (06 AC-9) | The §3.12 resolution; `p_driver_amount_minor` between 0 and the hold (ignored without a wallet); a trip-level late-arrival dispute applies to each linked booking | `invalid_state`, `invalid_input` |
| `admin_retry_release` | client RPC | `p_hold_id`; `p_action` ∈ `retry`, `return`; `p_reason` | admin | WH-7 | `invalid_state` |
| `admin_wallet_adjustment` / `admin_approve_wallet_adjustment` | client RPCs | `p_user_id`, `p_amount_minor` (signed); `p_counter` ∈ `platform_suspense`, `platform_writeoff`; `p_reason`; `p_client_request_id` / `p_adjustment_id`, `p_reason` | admin + step-up; above `wallet.adjust_second_approval_minor` (US$20) a **different** admin approves (section 08 §10.8, 02 `wallet_adjustments`) | A mirror-ledger correction (`admin_adjust` journal); never below 0; `audit_log` | `insufficient_funds`, `self_action_forbidden` |

*As built Sun 27 Dec 2026 (B83):* the three reads are `{eligible, paid_rides, available_minor, held_minor, currency, test_mode}`, the open holds `{booking_id, trip_id, departure_at, direction, campus_code, driver_name, amount_minor, state}` (`driver_name` null across a block, for a driver who is suspended, banned or leaving, or to a caller not in good standing, DM-7, DM-8) and history pages `{items: [{id, at, kind, amount_minor, trip_id}], next_cursor}`. A suspended or banned member may read their own (DM-8). No `withdraw_pending`, limits or `release_at` yet: nothing sets them.

### 4.12 Admin configuration

| RPC | Inputs | Auth | Effects |
|---|---|---|---|
| `admin_update_settings` (section 06 §10–§11) | `p_changes jsonb` (`[{key, value, expected_version}]`), `p_reason` | admin | Validates against the key's schema (type, range; wallet limits ≤ the legal rows; `wallet.legal.*` immutable); `version += 1`; `audit_log` with before and after |
| `admin_upsert_holiday` | `p_holiday jsonb` (`id` for an update; `local_date`, `campus_id` (null = all), `name`, `kind`, `confirmed`, `source_url`, `note`), `p_cancel_booked boolean default false`, `p_reason`, `p_dry_run boolean` (06 §9.8 owns the contract; aligned Wed 23 Dec 2026) | admin | Upsert; the §3.2 "holiday added after materialisation" rule, limited to trips of that campus (all campuses when the row's `campus_id` is null). The date and campus of a row never change |
| `admin_delete_holiday` | `p_id`, `p_reason` | admin | Delete; the `holiday_skip` exceptions for that date are removed for the series of that campus (every series when the row's `campus_id` is null), unless another holiday row still covers the date for that campus, and the date is materialised now if it is inside the horizon |
| `admin_upsert_campus` (section 06 §9.7 owns the contract) | as section 06 | admin | Opening or closing a campus is configuration (S0-30). This section adds **no limit on the number of active campuses** (the old `single_campus_v1` refusal is retired, §1.6). A closed campus (`active = false`) refuses new trips, series, pins and searches (`not_found`, campus); 06's `campus_in_use` refuses closing a campus that still has future trips, active series or open pins (06 §9.7; OQ-12, pending 02 DQ-7) |

### 4.13 Service RPCs (`svc`, service role only)

| Function | Caller | Purpose |
|---|---|---|
| `svc.get_trip_for_quote`, `svc.store_route_quote`, `svc.apply_route_recompute` | `trip-quote` | §4.3 |
| `svc.outbox_claim(batch int)`, `svc.outbox_mark(results jsonb)`, `svc.push_receipts_due()`, `svc.prune_push_token(token)` | `notify-dispatch`, `push-receipts` | §3.20 |
| `svc.ops_health(p_now)` (*added Tue 15 Dec 2026, B16a*) | `ops-health` | 01 §14.5: counts and times only (outbox lag, dead push rows of 24 h, each pg_cron job's schedule, last success in `job_runs` and failures of 24 h); the function decides what is stale |
| `svc.attach_topup_ref`, `svc.apply_wallet_event`, `svc.attach_withdrawal_ref` | the wallet Edge Functions | §4.11 (`svc.statement_rows` is go-live only, with reconciliation) |
| `svc.export_account(uid)`, `svc.delete_account(uid)` | the privacy Edge Functions | §4.10 |

---

## 5. Concurrency and race cases

The tools: the lock order (§1.8), row locks (`SELECT … FOR UPDATE`), per-user advisory locks, `CHECK` constraints as the last line of defence, unique indexes for natural idempotency, `route_version` for optimistic checks on quotes, and `SKIP LOCKED` in jobs. Every function re-checks the state it read **after** taking its locks.

| # | Race | Closed by | Test |
|---|---|---|---|
| RC-1 | Two passengers accepted into the last seat (the driver taps two requests at once, or on two devices) | Trip row `FOR UPDATE`, then `seats_booked < seats_total`, plus `check (seats_booked <= seats_total)` | T-RACE-1: 20 parallel accepts on a 1-seat trip → exactly 1 `accepted`, 19 `seat_unavailable` |
| RC-2 | A double tap on « Accept » | `idempotency_keys` (§1.4) and `bookings.ride_request_id` unique | T-RACE-2: the same key twice in parallel → 1 booking, 1 hold, identical responses |
| RC-3 | Two drivers accept the same passenger's two sibling requests at the same moment | The passenger's advisory lock is taken **before** the request row lock, so the second transaction waits, then sees its request `withdrawn` (`invalid_state`) | T-RACE-3 |
| RC-4 | A driver accepts the passenger's request while the passenger accepts another driver's invite | The same advisory lock | T-RACE-4 |
| RC-5 | Accept vs the creator's withdrawal | The request row lock; whichever commits first wins, the other gets `invalid_state` | T-RQ-6 |
| RC-6 | Accept vs trip cancellation | Both lock the trip first; a cancel that wins makes the accept fail (`invalid_state`); an accept that wins is refunded by the cancel | T-RACE-5 |
| RC-7 | Accept vs the expiry job | The job uses `SKIP LOCKED` and re-checks; the accept checks `expires_at` itself and commits the expiry | T-RQ-5 |
| RC-8 | Accept vs a trip edit or another insertion (the route changed under the quote) | `quote.route_version = trips.route_version` under the trip lock (`route_changed`) | T-ST-3 |
| RC-9 | A stale background recompute overwrites a newer route | `svc.apply_route_recompute` applies only on an unchanged `route_version`; a stale one is dropped and re-emitted | T-ST-6 |
| RC-10 | **Double spend:** two holds for the same passenger on two trips with money for one | The passenger's advisory lock serialises accepts; `post_journal` locks the wallet accounts in ascending id order and the no-overdraft CHECK rejects the second | T-RACE-6: US$3.00 balance, two US$1.65 seats accepted concurrently → exactly one hold (research 10 §4.5) |
| RC-11 | A withdrawal and a hold at the same time | Both lock the member's wallet accounts in id order; CHECK | T-W-9 |
| RC-12 | Duplicate, late or out-of-order provider events | `unique (provider, event_id)`; states only move forward; ambiguous → `getOperation()` | T-W-6 (Deno: replay, duplicate, reorder, bad signature, stale timestamp) |
| RC-13 | The release job vs a contest | The contest locks the hold `FOR UPDATE`; the job takes rows `FOR UPDATE SKIP LOCKED` and re-checks `status = 'scheduled'` and "no open dispute" after the lock | T-DSP-2 |
| RC-14 | The release job overlapping itself | pg_cron runs one instance per job and queues the next [V]; `SKIP LOCKED`; journal key `settle:<hold_id>` | T-JOB-2 |
| RC-15 | « Arrived », « Absent », "driver didn't come" and a cancel on the same booking | The booking row lock plus the state guards; a conflicting claim opens a dispute (BK-13) instead of overwriting | T-NS-5, T-NS-6 |
| RC-16 | Materialisation running twice, or two job runs overlapping | One instance per job; `unique (series_id, occurrence_date)` with `ON CONFLICT DO NOTHING`; the series row `FOR NO KEY UPDATE SKIP LOCKED` | T-SE-2 |
| RC-17 | A new occurrence requested before the standing passengers are renewed | Renewal runs in the materialisation transaction; the occurrence is invisible to others until commit (DL-8) | T-SB-1 |
| RC-18 | Account deletion vs an incoming accept or invite | Deletion takes the member's advisory lock and sets `account_status = 'deleting'`; every RPC re-checks `is_active_member` after its own advisory lock | T-DEL-4 |
| RC-19 | The kill switch vs an accept in flight | The accept holds the `wallet.enabled` row `FOR SHARE`; the kill switch needs `FOR UPDATE`, so it waits, then returns the new hold too | T-W-11 |
| RC-20 | Driver cancels the trip while a passenger cancels the booking | Both lock the trip first; the second sees the final state (`invalid_state` or a no-op) | T-RACE-7 |
| RC-21 | A block vs an accept | The block collects the shared trips, locks them (level 3), then both users' advisory locks in ascending id order; the accept checks `is_blocked_between` after its locks | T-MOD-6 |
| RC-22 | A retried push or reminder | `notification_outbox.dedupe_key` unique; reminder keys include the scheduled instant | T-OUT-3 |
| RC-23 | The seat counter drifting from reality | Changed only in the booking state functions; the nightly `core-invariants` job compares it with `count(*)` and raises a console alert | T-INV-1 |
| RC-24 | A device clock set in the past or future | `effective_ts = least(coalesce(client_ts, received_at), received_at)`; windows start at `received_at` | T-ARR-8 |
| RC-25 | A deadlock despite the order (`40P01`) | PostgREST returns 500; the app retries once with the same `client_request_id` (safe by §1.4) | T-RACE-8 (forced deadlock) |

---

## 6. Scheduled jobs (pg_cron)

All schedules are **UTC** (pg_cron's default is GMT [V]); every job computes Beirut time itself (§1.5). Supabase recommends at most 8 jobs running at once and at most 10 minutes each [V], so the sub-hourly jobs are staggered by minute offset, and at most 4 start in any minute. Every job function takes `p_now`, is `SECURITY DEFINER` owned by a dedicated role, is not executable by `authenticated`, wraps each sub-step in its own `BEGIN … EXCEPTION` block (one failing step never blocks the others), and writes a `job_runs` row (name, start, end, rows, error). The console shows the last successful run; `ops-health` reports a job that has not succeeded for three periods (`cron_stale`), and the watchdog probe alerts (01 §14.4–§14.5; Uptime Kuma is optional since the student answers of 28 Sep 2026).

**Missed daily runs (verifier fix, 28 Sep 2026; only if Azure since the hosting order of 28 Sep).** Staging runs first on Oracle's A1, up 24/7 (01 §5.4.1, option a), where no slot is missed, so this rule is built only if Azure hosts staging (option b; B34 builds it then, or before any later move to (b)). Option (b)'s staging host is off 21:00–05:00 UTC (01 §5.4.1), which holds every daily slot below, and pg_cron does not replay a slot missed while the database was down [I]. So `trip-tick` also runs `private.job_catch_up_daily(p_now)`: it calls each daily job (`privacy-retention`, `wallet-invariants` from X6, `dst-reanchor`, `core-invariants`) whose last successful `job_runs` row is older than 25 h, once. Each of them is safe to run late and twice (age-based purges, read-only checks, and `dst-reanchor` recomputes from the series' local times). On a host that is always up it never fires (T-JOB-3).

| Job | Schedule (UTC) | Function | Does | Tag |
|---|---|---|---|---|
| `trip-tick` | `* * * * *` | `private.job_trip_tick(now())` → `job_advance_trips` (TR-2, TR-3, TR-4), `job_expire_requests` (RQ-5, PR-4), `job_enqueue_reminders` (§3.20), `job_close_contest_windows` (§3.12), `job_complete_trips` (TR-8), `job_stop_expired_live_sessions`, `job_catch_up_daily` (missed daily runs, above; only if Azure) | The trip clock | Core |
| `release-due` | `* * * * *` | `private.job_release_due(now())` | WH-5, WH-6; no-op while the wallet is off | X6 |
| `route-retry` | `8-59/10 * * * *` | `private.job_route_retry(now())` | Section 04 §3.3.4: re-emits `route.recompute` for future trips whose route is `stale` or `estimated` or built on an old OSRM dataset, at most 20 per run. *(As built Wed 23 Dec 2026, B36 part 5c: the job wakes the Edge Function `trip-quote` through `private.call_function('trip-quote')` only while `private.recompute_candidates(p_now, 20)` names a trip, so a quiet system sends nothing; the function does the 20-per-run work (§4.3); a wake that cannot be queued is `wake: not_configured` in `job_runs`, and a wake for a route that has been stale for over an hour with no recompute quote stored in it, in every run of the last hour (five earlier runs or more), is `backlog`, since the function's own answer never reaches the job.)* | Core |
| `outbox-sweep` | `* * * * *` | `private.job_outbox_sweep(now())` | Pokes `notify-dispatch` (pg_net) when due rows exist; resets rows stuck in `sending` > 5 min; marks rows `dead` after 6 attempts | P1 |
| `auto-close` | `2-59/5 * * * *` | `private.job_auto_close(now())` | The driver reminder at planned arrival + 30 min; the auto-close at + 2 h (TR-6, T2) | Core |
| `moderation-expiry` | `4-59/5 * * * *` | `private.job_moderation_expiry(now())` | Lifts suspensions whose `ends_at` passed; resumes their series (their standing bookings follow the series) | Core |
| `topup-expiry` | `3-59/10 * * * *` | `private.job_topup_expiry(now())` | Pending top-ups older than 30 min → `expired` | X6 |
| `renewal-funds` | `10-59/15 * * * *` | `private.job_retry_unfunded_renewals(now())` | BK-3 / BK-4 | X6 |
| `push-receipts` | `11-59/15 * * * *` | pg_net → Edge Function `push-receipts` | Reads Expo receipts ≥ 15 min old; prunes dead tokens | P1 |
| `materialise-series` | `5 * * * *` | `private.job_materialise_series(now())` | §3.2 (SE-3 resumes, SE-4 `ends_on` passed, TR-1, §3.6 renewals) | Core |
| `ratings-prompt` | `3-59/5 * * * *` | `private.job_ratings_prompt(now())` | *(Replaces `ratings-close`, Thu 24 Dec 2026, B75 part 2; decisions log.)* Sends `rating.requested` once to each side of a completed seat from `ratings.prompt_after_arrival` until the window closes. Nothing needs closing: the window is read by `submit_rating` and a one-sided rating stays hidden | X4 |
| `saved-search-match` | `4-59/5 * * * *` | `private.job_saved_search_match(now())` | *(Added Sat 26 Dec 2026, B91; behind `features.saved_searches`.)* Tells a member about a new trip their search would show that serves one of their saved rides, at most once a day per saved ride (review-log X7-2). *As built Sun 27 Dec 2026:* at most 1000 searches a run, the rides in a new order each run. | X7 |
| `release-blocked-retry` | `35 * * * *` | `private.job_release_blocked_retry(now())` | WH-7 when the driver's limits allow it again | X6 |
| `privacy-retention` | `15 0 * * *` (02:15 / 03:15 Beirut) | `private.job_privacy_retention(now())` | Purges: messages and conversations at trip + 30 days unless `legal_hold`; `arrival_events` and `live_sessions` at trip + 30 days unless a dispute or report holds them; passenger and driver pin coordinates (`trip_stops.point` for pickups, drop-offs and the driver's pin, `ride_requests` and `passenger_requests` pins) nulled at trip + 30 days (distances kept for Impact USJ); `route_quotes` older than 1 day; `idempotency_keys` older than 7 days; outbox rows `sent`/`dead`/`cancelled` older than 7 days; `notifications` older than 90 days; closed reports and `audit_log` older than 12 months (unless on hold); bookings and trips older than 12 months pseudonymised (research 05 §4.6). Money records are never purged | Core |
| `export-sweep` | `20 * * * *` | `private.job_export_sweep(now())` | *(Added Tue 22 Dec 2026, B43 part 7.)* Wakes the Edge Function `export-sweep`, which removes the files of the `exports` bucket that belong to no ready export and are at least an hour old, so an export file is removed within about an hour after its 24 h (01 §11); the nightly job above only marks exports expired and deletes their rows. A wake that cannot be queued is an error in `job_runs` (`wake: not_configured`), and so is a file of the bucket over 26 h old that no ready export names (`files_overdue`) | Core |
| `media-sweep` | `*/5 * * * *` | `private.job_media_sweep(now())` | *(Added Thu 24 Dec 2026, B58.)* Wakes the Edge Function `media-sweep` when a photo is due for deletion (queued, or an orphan over 1 h old); at most 100 a run; every run writes its row, idle ones too (01 §10.1) |
| `complete-deletions` | `*/10 * * * *` | `private.job_complete_deletions(now())` | *(Added Wed 23 Dec 2026, B43 part 6.)* Completes each account deletion, from the seventh day after the request, that `private.deletion_ready` allows (nothing running, no seat in a contest, no mark open to contest and, before the tenth day after the request, no open dispute) with `svc.delete_account`, each in its own block, oldest request first, at most 200 a run; the sign-in account goes in the same transaction. One `job_runs` row: the count completed and an error of counts and SQLSTATEs only (`deletions_failed: n (state)`; `deletions_overdue: n` for a member still there a day after the tenth day) | Core |
| `wallet-invariants` | `45 0 * * *` | `private.job_wallet_invariants(now())` | §3.19 invariants → console alert on any failure | X6 |
| ~~`wallet-reconcile`~~ | — | — | **Not built in v1** (critic pass): in Mock mode the database ledger *is* the money (§3.9), so a MockWallet statement diff would compare the ledger with itself. It returns with a licensed partner at go-live, with `wallet_recon_exceptions`; `wallet-invariants` stays | go-live |
| `dst-reanchor` | `45 1 * * *` | `private.job_dst_reanchor(now())` | Recomputes each future scheduled occurrence's instant from its series' local time; a moved one is applied as a system edit with `trip.edited` (§1.5) | Core |
| `impact-steps` | `25 0 * * *` | `private.job_close_impact_steps(now())` | *(Added Thu 24 Dec 2026, B72.)* Closes the next step of USJ's Impact totals once every member who drove or ever had a booking on one of its trips, a cancelled one too, has 5 different passengers in it on other trips; deletes past semesters' days (02 §6.11.7) | X3 |
| `core-invariants` | `15 2 * * *` | `private.job_core_invariants(now())` | Seat counters; one open hold per booking; every active booking has a pending stop; no live session past `expires_at`; no active booking on a `cancelled` or `lapsed` trip | Core |
| `fuel-price-fetch` | `0 * * * *` (*as built, B69 part 4:* the job itself wakes only from 07:00 to 22:00 in Beirut, while `features.pricing` is on) | pg_net → Edge Function `fuel-price-fetch` | Owned by the pricing section (research 11 §1.6) | X3 |

---

## 7. Sequence diagrams

Actors: **D** driver app · **P** passenger app · **EF** Edge Function · **DB** Postgres RPC (one transaction per call) · **JOB** pg_cron · **OUT** outbox → `notify-dispatch` → Expo Push · **OSRM** routing · **MW** MockWallet service. Amounts are fictitious (« MODE TEST »). Times are Beirut local.

**The example campus.** Every diagram uses **CST Mar Roukoz** as the trip's campus (campus update, Fri 2 Oct 2026). Any other active campus runs exactly the same flow with its own point and geofence; nothing below depends on CST. Every call carries the campus (`campus_id`), and search, pins and invites stay inside it (DL-18).

### 7.1 Publish → search → request → accept → trip day → arrival → release
```
PUBLISH
 1. D  → EF trip-quote        {mode: publish, pin Kaslik, campus CST, to_campus, Mon 07:25}
 2. EF → OSRM route           pin → CST = 20.3 km, 22 min;  EF → DB svc.store_route_quote → Q0
 3. D  → DB publish_trip      (campus CST, to_campus, repeat Mon–Fri 07:25, latest 07:55, 3 seats, Q0, key k1)
 4. DB   trip_series (campus CST) + materialise ≤ 7 days: trips 'scheduled' (campus CST), stops [origin, CST]; COMMIT
SEARCH
 5. P  "Where to?" → CST Mar Roukoz → EF search-trips {campus CST, pin Jounieh exit, to_campus, Mon, arrive by 08:00}
 6. EF → DB search_trips   campus CST only + corridor 3 km + time fit ±30 min → 12 candidates (cheap estimate)
 7. EF → OSRM                 refine top 10 in parallel → P: ranked by detour, then time fit
REQUEST
 8. P  → DB create_ride_request(trip, pin, note, scope weekly, expected 1.40 $, key k2)
 9. DB   price_seen = seat_price(1) = 1.40; available 20.00 ≥ 1.40; ride_request 'pending';
         emit request.created; COMMIT
10. OUT → D push "You have a new ride request"     (after commit, via pg_net)
11. DB trigger → pg_net → EF trip-quote (insertion) → Q1 stored (detour +4 min, CST ETA 07:51)
ACCEPT
12. D opens the request → EF trip-quote (fresh insertion) → Q2 (route_version 1, promise kept)
13. D  → DB accept_ride_request(req, Q2, ack=false, key k3)
14. DB   lock wallet.enabled (share) → trip → advisory(Maya) → request; checks pass;
         price_locked = min(1.40, seat_price(1)) = 1.40
15. DB   booking 'confirmed'; stop inserted (pickup 07:37 promised); route_version 2;
         journal 'hold' (Maya available 18.60 / held 1.40); siblings withdrawn;
         series_booking (Mondays); conversation; emit request.accepted; COMMIT
16. OUT → P push "Your trip has an update"   (inbox: "Karim Haddad accepted · to CST Mar Roukoz · Mon 07:25 · pickup 07:37")
TRIP DAY
17. JOB trip-tick 06:25 (D) and 06:37 (P): reminder.t60 → "Trip reminder: departure in about 60 minutes"
18. JOB trip-tick 07:10: trip → 'boarding' (TR-2); 07:10 / 07:22 reminder.t15
19. D  → DB start_trip 07:24 → 'in_progress', driver_started_at 07:24; OUT → P "Your trip has an update" (only on this tap)
20. D  → DB start_live_session → topic live:<uuid>; P subscribes (Realtime, never stored);
         P's card: "On the way · live", pickup 07:35 – 07:39 (centre max(ETA, promised 07:37), §3.7; thin spaces around the dash since S0-63, Fri 9 Oct 2026; was 07:35–07:39)
21. D  → DB signal_at_pickup 07:36 → OUT → P "Your trip has an update" (inbox: driver at the pickup)
22. P shows her pickup code; D → DB submit_pickup_code 07:38 (boarded by code, the proof DL-19 needs; was mark_boarded, optional, until Wed 16 Dec 2026)
ARRIVAL
23. phone geofence (the trip's campus, CST, only): CST entered 07:51:10, 60 s dwell → D app → DB report_arrival(null, geofence,
         evidence {dist_bucket le150, dwell_s 60}); otherwise D taps « Arrived » (driver_tap)
24. DB   booking 'completed'; trip 'arrived'; final_paid_seats = 1; late: A = 07:51:10 ≤ 07:55 → on_time;
         tier T1 → release_at = 08:52; ratings open; emit arrival.recorded; COMMIT
25. OUT → P "Your trip has an update" (inbox: "Arrived at CST Mar Roukoz. 1.40 $ (test) goes to Karim Haddad at 08:52. Contest?")
26. (optional) P → DB confirm_arrival → T0 → release_at = now
RELEASE
27. JOB release-due 08:52: hold 'scheduled' → price_final = min(1.40, seat_price(1)) = 1.40;
         Karim's limits OK → journal 'release' (Maya held −1.40, Karim available +1.40) →
         hold 'settled/released'; emit wallet.released; COMMIT → OUT → D "Wallet update"
28. JOB trip-tick at arrived + 24 h: trip 'completed' (TR-8); impact figures frozen (X3)
29. JOB/OUT arrival + 30 min: rating.requested → both rate → revealed together (X4)
```

### 7.2 Invite flow
```
 1. P  → DB create_passenger_request(to_campus, campus CST, pin Jounieh, Tue, arrive by 08:00) → pin 'open'
 2. D  → DB search_passenger_requests(trip Tue 07:20 to CST, latest 07:55) → Maya's pin (est. detour 5 min);
         a pin for another campus on the same road is not listed (DL-18)
 3. D  → EF trip-quote (insertion, pin) → Q (detour +6 min, CST ETA 07:58 → breaks promise by 3 min)
 4. D app: "Arrival at CST Mar Roukoz about 07:58, 3 min after your promise. The late rules still apply." → confirm
 5. D  → DB create_invite(trip, pin, note, Q, ack_late_risk = true) → invite 'pending',
         price_seen 1.40, expires_at = least(07:05, now + 12 h, pin 07:45); emit invite.created; COMMIT
 6. OUT → P "A driver invited you to a ride"
 7. P opens → EF trip-quote (insertion, fresh) → Q' (same route_version, detour +6 min)
 8. P  → DB accept_ride_request(invite, Q')            -- the passenger is the acceptor
 9. DB   DL-13: Q'.detour − Q.detour ≤ 300 s and the promise break was already acknowledged → OK;
         hold (X6); booking; pin 'matched'; other invites on the pin withdrawn; emit invite.accepted; COMMIT
10. OUT → D "Your trip has an update"
STALE VARIANT (step 8): another passenger joined in between, and Q' now breaks the promise where Q did not
    (or the detour grew by more than 5 min) → invite 'expired' (route_changed), outcome 'invite_stale',
    both told; D may invite again with a fresh quote.
```

### 7.3 Late cancel (passenger, 06:10, departure 07:25; Rami also booked, so two passengers)
```
 1. P  → DB cancel_booking(b, occurrence, ack_late = false, key k4)
 2. DB   06:10 > 07:25 − 2 h and no free_cancel_until → late;
         price_current = min(1.40, seat_price(2)) = 1.10; fee = floor_to_5(0.55) = 0.55
         → RAISE late_fee_not_acknowledged {fee_minor: 55, counts_as_late: true}   (rolled back, key not kept)
 3. P app: "Cancelling now counts as a late cancellation and sends 0.55 $ (test) to Karim Haddad." → Confirm
 4. P  → DB cancel_booking(b, occurrence, ack_late = true, key k4)
 5. DB   booking 'cancelled_by_passenger' (late_cancel = true); reliability late_cancel (passenger) 'confirmed';
         journal 'late_cancel_split' (Maya held −1.40, Karim available +0.55, Maya available +0.85);
         hold 'settled/split'; stop 'removed'; seats_booked − 1; route_version + 1; emit route.recompute
         and booking.cancelled_by_passenger; COMMIT
 6. OUT → D "Your trip has an update";  EF trip-quote (recompute) → DB svc.apply_route_recompute
         (Rami's pickup keeps its promised time, DL-2; the ETA at the trip's campus, CST here, may improve)
```

### 7.4 No-show (passenger « Absent »), and the driver-no-show mirror
```
 1. 07:36 D → DB signal_at_pickup(b) → OUT → P "Your trip has an update" (driver at the pickup; promised 07:37)
 2. 07:41 D → DB mark_absent(b) → RAISE too_early {opens_at: 07:42}      (pickup 07:37 + 5 min, DL-1)
 3. 07:42 D → DB mark_absent(b) → booking 'no_show'; stop removed; no_show mark (passenger) 'pending'
         until tomorrow 07:42; hold 'scheduled' (100 % to the driver, release_at + 24 h);
         emit noshow.marked; COMMIT
 4. OUT → P "Action needed on a trip" (inbox: "Marked absent at 07:42. Contest before tomorrow 07:42.")
 5a. No contest: JOB close windows (+24 h) → mark 'confirmed'; JOB release-due → price_final =
     min(1.40, seat_price(final_paid_seats)) (Maya counts as a no-show) → Karim credited; notifications
 5b. Contest: P → DB open_contest(b, no_show, 'i_was_there', note) → booking 'disputed', hold 'disputed',
     OUT → D "Action needed on a trip", admin queue → admin_resolve_dispute(booking_status, amount, marks, reason)
     → hold settled with the admin's amount; both told
MIRROR (driver no-show): 07:52 (pickup + 15 min), no « I'm here » needed, not boarded:
     P → DB report_driver_no_show(b) → 'driver_no_show'; driver_no_show mark pending; hold 'scheduled'
     for a full return at + 24 h (DL-5); OUT → D "Action needed on a trip"; D may contest within 24 h.
     If D later reports « Arrived » covering b → system dispute (BK-13).
```

### 7.5 Late arrival (Core marks since S0-58, X6 money; latest arrival 07:55; Maya and Rami on board; wallet on)
```
 1. 08:08:30 the car enters the geofence of the trip's campus (CST here); after a 60 s dwell the phone emits the event at 08:09:30
 2. D app → DB report_arrival(null, geofence, evidence {dist_bucket le150, dwell_s 60})
 3. DB   A = 08:09:30 − 60 s = 08:08:30; late_s = 810 → 'half';
         both bookings 'completed'; trip 'arrived'; late_arrival mark (driver) 'pending' until + 24 h;
         each hold's release_at = max(T1 time, mark end) = tomorrow 08:09:30;
         emit late_arrival.marked (D: "Action needed on a trip"; P: "Your trip has an update"); COMMIT
 4. 08:10 D also taps « Arrived » (within 15 min) → a lower-priority source, so A stays 08:08:30
 5a. No contest: + 24 h → mark 'confirmed'; release-due: price_final = seat_price(2) = 1.10 per seat →
     driver share floor_to_5(0.55) = 0.55; each passenger gets 0.55 + (1.40 − 1.10) = 0.85 back
 5b. D → DB open_contest(b, late_arrival, 'accident_or_emergency', note) within 24 h → one trip-level dispute; holds wait;
     admin voids the mark → driver gets 1.10 per seat, each passenger 0.30 back; or confirms it → as 5a
 VARIANT: late_s = 1,000 s (> 900) → 'full' → driver share 0, each passenger gets 1.40 back.
```

---

## 8. Acceptance checks

pgTAP files live in `supabase/tests/<area>/*.test.sql` and run with `supabase test db` (research 12 §5.7 [V]); jobs are called with an explicit `p_now`. Concurrency checks (T-RACE-*) are integration tests (`tests/integration/concurrency/*.test.ts`, Deno or Node) with N parallel supabase-js clients signed in as fictitious personas, because one pgTAP session cannot race itself. Every PR runs the whole suite (the regression rule, APP-CONCEPT §1).

### 8.1 Security template
- **T-SEC-1** every function in `public` is `SECURITY DEFINER` with `search_path = ''` (catalogue query on `pg_proc.proconfig`).
- **T-SEC-2** `anon` has no `EXECUTE` on any `public` function; `authenticated` has none on `svc.*` or `private.*` (`has_function_privilege`).
- **T-SEC-3** `authenticated` has no `INSERT/UPDATE/DELETE` on the state tables listed in §1.1.
- **T-SEC-4** each client RPC called by a non-participant returns `not_found` (sample of 20 RPCs × 3 personas).

### 8.2 Time
- **T-TIME-1** a Mon–Fri 07:25 series: Fri 23 Oct 2026 → `04:25Z`; Mon 26 Oct 2026 → `05:25Z`.
- **T-TIME-2** the same series: Fri 26 Mar 2027 → `05:25Z`; Mon 29 Mar 2027 → `04:25Z`.
- **T-TIME-3** `(date '2026-10-24' + time '23:30') at time zone 'Asia/Beirut'` = `2026-10-24 21:30Z` (standard time); `(date '2027-03-28' + time '00:30') at time zone 'Asia/Beirut'` = `2027-03-27 22:30Z` (documents §1.5).
- **T-TIME-4** publishing at 23:30 or 04:30 local, or a `to_campus` trip (any campus; the fixture uses CST) whose latest arrival is 23:30 local → `invalid_input` (DL-6).
- **T-TIME-4b** publishing 29 min before departure → `horizon_exceeded` (`min_lead`); 31 min → accepted and requestable until 15 min before departure; a trip published 45 min ahead and booked gets `reminder.t15` only, no `reminder.t60`; with `profile = 'demo'`, 3 min → accepted and requestable until 1 min before departure (DL-16; values from the student answer, 28 Sep 2026: were 89 / 91 min).
- **T-TIME-5** at `2026-10-25 22:30Z` the local date is 26 Oct (the "today" helper never uses the session zone).
- **T-TIME-6** reminders for the 26 Oct occurrence fire at `04:25Z` (T−60) and `05:10Z` (T−15).

### 8.3 Trips and series
- **T-TR-1…8** each transition of §3.1 with its guard; illegal ones raise `invalid_state`.
- **T-TR-9** a trip with no booking at departure → `lapsed`; with one → `in_progress`.
- **T-SE-1** materialisation creates exactly the occurrences whose departure is in `(now + trip.publish_min_lead, now + 7 days]` (30 min by default, DL-16).
- **T-SE-2** running it twice creates nothing new.
- **T-SE-3** a holiday date is skipped and recorded once; `holiday_override` materialises it (per campus: T-CAMP-3).
- **T-SE-4** a holiday added after materialisation cancels the empty occurrence and prompts the driver of the booked one (only at that campus: T-CAMP-4).
- **T-SE-5** pause → nothing materialised; `paused_until` passed → resumed.
- **T-ED-1** edits allowed and refused per state (§3.8 table, every cell).
- **T-ED-2** an edit sets `free_cancel_until` on every active booking and notifies them; a following cancel is not late.
- **T-ED-3** `latest_arrival_at` cannot change once `boarding`.
- **T-ED-4** a price edit lowers `price_locked_minor` and never raises it.

### 8.4 Requests, bookings, stops
- **T-RQ-1** `expires_at = least(departure − 15 min, created + 12 h)`; creating within 15 min of departure → `too_late` (DL-11).
- **T-RQ-2** accepting one request withdraws the same-day, same-direction siblings and matches the pin.
- **T-RQ-3** ≤ 5 pending; ≤ 20 a day.
- **T-RQ-4** a blocked pair: the trip is invisible (`not_found`).
- **T-RQ-5** accept after `expires_at` → outcome `expired`, and the row is `expired`.
- **T-RQ-6** withdraw after accept → `invalid_state`.
- **T-RQ-7** `price_changed` when the server price exceeds the displayed one; the lower server price is used silently.
- **T-BK-1…14** each booking transition of §3.5 with its guard.
- **T-BK-15** late passenger cancel: needs the ack; the fee = `floor_to_5(50 % of the current share)`; the mark is created.
- **T-BK-16** driver cancel 11 h 59 min before → late mark with reason; 12 h 01 min → no mark; passengers always fully refunded.
- **T-SB-1** a renewal happens in the materialisation transaction; an unfunded one becomes `awaiting_funds`; still unfunded at T−12 h → `cancelled_by_system`; two in a row → the standing booking ends.
- **T-SB-2** a renewal whose price rose sets `free_cancel_until` and pushes.
- **T-ST-1** insertion picks the smallest campus ETA; ties by the smallest shift.
- **T-ST-2** `breaks_promise` without the ack → `late_risk_not_acknowledged`; with it → accepted.
- **T-ST-3** a quote on an old `route_version` → `route_changed`; an expired quote → `quote_expired`.
- **T-ST-4** a shift > 5 min on an existing pickup → `trip.route_changed` and a free cancel for that passenger.
- **T-ST-5** removing a stop never moves a later `promised_at` earlier.
- **T-ST-6** a stale recompute is ignored.
- **T-ST-7** an invite whose fresh quote newly breaks the promise → `invite_stale`.

### 8.5 Trip day, arrival, late arrival, no-shows, disputes
- **T-ARR-1** « Arrived » before departure → `too_early`; too early after departure → `confirm_early_required`, then flagged T2.
- **T-ARR-2** clean tap → T1, `release_at − received_at = 60 min`; passenger confirm → T0.
- **T-ARR-3** a new red flag after T1 → `release_at = now + 24 h`; a clean tap after an auto-close moves it earlier.
- **T-ARR-4** evidence with `lat`/`lng`, a coordinate-looking `app_version`, or a non-multiple-of-10 `dwell_s` → rejected (research 12 P-24/P-24b).
- **T-ARR-5** the trip-level « Arrived » closes every on-board booking but not a `no_show` one.
- **T-ARR-6** auto-close at planned arrival + 2 h 01 min → `auto_closed`, T2; the + 30 min driver reminder fires once.
- **T-ARR-7** `final_paid_seats` is frozen at `arrived` and later disputes do not change it.
- **T-ARR-8** a device timestamp in the future is clamped to `received_at`.
- **T-LATE-1…4** 300 s → on time; 301 s → half; 900 s → half; 901 s → full.
- **T-LATE-5** a geofence event within 15 min (15:00 included) replaces a tap's `A` when it raises the recorded lateness; after 15 min it does not; an earlier `A` leaves `late_status`, `late_by_s` and the mark unchanged.
- **T-LATE-6** without a geofence or a driver tap → `not_measured`.
- **T-LATE-7** an upheld driver contest voids the mark and restores the full share.
- **T-START-1** (S0-58) `start_trip` sets `driver_started_at` and sends `trip.started` once; the clock's advance at `departure_at` sets `started_at` but neither `driver_started_at` nor a push; a later `start_trip` on that `in_progress` trip sets both with no state change and no mark; a repeat changes nothing.
- **T-START-2** (S0-58) `publish_trip` without a current `live_location@v2` consent → `live_consent_required`, for `to_campus` and `from_campus`; after a withdrawal an already-sharing session keeps running, and on a published trip not yet started `start_live_session` → `live_consent_required` while the trip itself still runs; `stop_live_session` with `driver_stop` → `invalid_input`. *Amended Sat 28 Nov 2026 (B28 part 2a; decisions log): the publish part is built and tested in B28 part 2a (19-publish-trip); B38a keeps the Start-trip part.*
- **T-START-3** (S0-58; app unit test, section 05) the pickup range: ETA 07:41, promised 07:37 → 07:39 – 07:43; ETA 07:30, promised 07:37 → 07:35 – 07:39; ETA 07:40:30 → centre 07:41 (30 s rounds up); ETA 07:40:29 → centre 07:40. Amended Fri 9 Oct 2026 (S0-63): the ranges are written with a thin space on each side of the en dash (07 §8); they were "07:39–07:43" and "07:35–07:39".
- **T-NS-1** « Absent » before `pickup + 5 min` → `too_early`; at `pickup + 5 min` → accepted, with or without a prior « I'm here » (the timeline records which).
- **T-NS-2** « Absent » → 100 % to the driver after 24 h without a contest.
- **T-NS-3** "driver didn't come" before pickup + 15 min → `too_early`; after → full refund after 24 h.
- **T-NS-4** a contest inside 24 h → disputed; after 24 h → `too_late`.
- **T-NS-5** « Absent » on a `driver_no_show` booking → system dispute.
- **T-NS-6** a driver « Arrived » covering a `driver_no_show` booking → system dispute.
- **T-DSP-1** a non-admin cannot resolve (`forbidden`); a resolution without a reason → `invalid_input`; an amount above the hold → `invalid_input`.
- **T-DSP-2** an open dispute keeps the hold past `release_at` (`job_release_due(now + 25 h)` leaves it).

Build steps (`BUILD-STEPS.md`, S0-58): T-START-1 and T-START-2 in B38a; T-START-3 in B38b; T-LATE-1…6 in B38c; T-LATE-7's mark part in B45, its share part in B85 (X6).

### 8.6 Ratings, chat, moderation, deletion, outbox
- **T-RAT-1** one-sided ratings stay hidden; the second rating reveals both; the average shows from 3.
- **T-RAT-2** rating a `no_show` booking → `invalid_state`; after 7 days → `too_late`.
- **T-CHAT-1** a message after `read_only_at`, from a blocked pair, or by a suspended member → refused.
- **T-CHAT-2** 31 messages in a minute → `rate_limited`; a replayed `client_msg_id` → one row.
- **T-MOD-1** a moderator cannot ban; an admin can; every action has a reason and an audit row.
- **T-MOD-2** a suspension cancels the future bookings and trips before `ends_at` (refunds, no marks) and pauses the series; lifting resumes them.
- **T-MOD-3** a banned identity cannot sign up again after deleting its account (`banned_subjects`).
- **T-MOD-4** every evidence read writes `audit_log`.
- **T-MOD-5** a block cancels shared future bookings as `cancelled_by_system` with no fee or mark.
- **T-MOD-6** block vs accept race (integration).
- **T-DEL-1** each blocker kind schedules or settles the deletion, none refuses it: `request_account_deletion` answers with the list left (`supabase/tests/database/80-account-deletion-request.test.sql`; amended Wed 23 Dec 2026).
- **T-DEL-2** after deletion: no row references the member except pseudonymised money, booking and report rows; the ledger still balances.
- **T-DEL-3** a suspended member can export and delete.
- **T-DEL-4** deletion vs accept race (integration).
- **T-OUT-1** a rolled-back transaction leaves no outbox row and no push.
- **T-OUT-2** lock-screen payloads contain no name, place, amount or message text (snapshot test of every template).
- **T-OUT-3** the same `dedupe_key` twice → one row; a T−60 reminder past its 10-minute window is not sent.
- **T-OUT-4** failures back off exponentially; `DeviceNotRegistered` deletes the token; 6 failures → `dead`.
- **T-OUT-5** (critic pass, DL-17) a Mon–Fri series edit with `p_apply_to_materialised = true` gives a standing passenger 5 inbox rows and exactly 1 push; a suspension that cancels 3 bookings of one passenger gives that passenger 1 push.
- **T-BK-17** (critic pass) a booking with `free_cancel_until` null, cancelled 1 h before departure, is late; with `free_cancel_until = departure_at`, the same cancel is free.

### 8.7 Wallet (X6)
- **T-W-1** every legal hold transition (WH-1…8) and a sample of illegal ones.
- **T-W-2** every journal sums to 0; no member account below 0 (CHECK); `UPDATE`/`DELETE` on journals and ledger raise.
- **T-W-3** the hold equals `price_locked_minor`; a later passenger lowers the final charge, never raises it.
- **T-W-4** late cancel split, no-show 100 %, driver no-show 0 %, late arrival 50 % / 0 %: amounts exactly as §2 and §3.10 (golden values from §7).
- **T-W-5** a release over the payee's balance or monthly limit → `release_blocked`; after a withdrawal the retry settles it.
- **T-W-6** (Deno) the webhook rejects a bad signature and a stale timestamp; a replayed or reordered event changes nothing.
- **T-W-7** top-up limits: under US$1.00 → refused; over the balance or monthly inflow → `wallet_limit_exceeded`; two racing top-ups → the second ends `failed` (`over_limit`).
- **T-W-8** withdrawal needs the step-up; ≤ available; one pending at a time.
- **T-W-9** a withdrawal racing a hold → exactly one succeeds when the funds cover only one (integration).
- **T-W-10** the kill switch returns every open hold in one audited action, keeps bookings as free rides, refuses top-ups, allows withdrawals.
- **T-W-11** the kill switch vs an accept in flight (integration).
- **T-W-12** the daily invariants job reports a crafted mismatch.

### 8.8 Races and jobs (integration)
- **T-RACE-1…8** as listed in §5.
- **T-JOB-1** each job with `p_now` far in the future processes everything due, exactly once.
- **T-JOB-2** two concurrent runs of `job_release_due` settle each hold once.
- **T-JOB-3** (verifier fix, 28 Sep 2026; only if Azure: written with `job_catch_up_daily`, §6) with the last successful run of a daily job (`dst-reanchor` when B34 lands; each later daily job adds its own case) 26 h old, one `trip-tick` runs it once and the next tick does not; with it 23 h old, nothing runs (§6 missed daily runs).
- **T-INV-1** a crafted seat-counter drift is reported by `core-invariants`.

### 8.9 Campuses and onboarding (campus update, Fri 2 Oct 2026)
The fixture activates at least three campuses at once: CST, CSM and CSH (CSM and CSH about 300 m apart on Rue de Damas), plus CLN and CLS for the distance cases. Coordinates come from the `campuses` seed.
- **T-CAMP-1** a CSM search never returns a CST trip, even when the corridor and the time fit both match, and the reverse; a CSH trip whose route passes CSM is not returned by a CSM search (DL-18).
- **T-CAMP-2** publishing to an inactive campus → `not_found` (campus); after `admin_upsert_campus` activates it (configuration only, no code) the same publish succeeds and the trip is found by a search for that campus; several campuses active at once is accepted (replaces the old `single_campus_v1` proof of B47).
- **T-CAMP-3** a `holidays` row with `campus_id` = CST skips a CST series on that date and not a CSM series; a row with `campus_id` null skips both; `holiday_override` on the CST series materialises it while the row stands.
- **T-CAMP-4** a CST-only holiday added after materialisation cancels the empty CST occurrence, prompts the driver of the booked CST occurrence, and leaves every CSM occurrence on that date untouched; a CSM driver cancelling with reason `holiday` that day gets the normal late rule (it is not a holiday at CSM).
- **T-CAMP-5** `search_passenger_requests` for a CST trip never lists a CSM pin; `create_invite` from a CST trip to a CSM pin is refused (`invalid_input`) and creates no invite.
- **T-CAMP-6** the pin distance is measured to the trip's campus: a pin near Tripoli is accepted for CLN and refused for CLS (`pin_out_of_area`, more than 100 km).
- **T-CAMP-7** the time promise is checked on the chosen campus's route: the same pin, departure and latest arrival are accepted for a near campus and refused (`promise_impossible`) for a campus whose free-flow drive is longer than the gap.
- **T-CAMP-8** late arrival is measured only at the trip's campus: a geofence event recorded for a CSH trip uses CSH's zone; the phone's watcher for a CSH trip does not fire inside CSM's polygon (app unit test, section 04's watcher); with no event at the trip's campus and no driver tap → `not_measured`.
- **T-CAMP-9** every in-app text of the §3.20 trip events names the trip's campus code and direction (except the two board sentences with no campus, §3.20); no lock-screen payload contains a campus name (extends T-OUT-2).
- **T-CAMP-10** `update_trip` or `update_trip_series` with a campus or direction in the patch → `invalid_input` (§3.8); the person-level checks ignore the campus: a passenger with a confirmed Monday-morning CST booking cannot create a CSM request for the same direction and date (`booking_conflict`); with two pending requests, one to CST and one to CSM, for the same direction and date, accepting one withdraws the other as a sibling.
- **T-ONB-1** a member with only the 18+ attestation and the charter and privacy consents, and no faculty, passes `assert_active_member`; the `search_trips` and `search_passenger_requests` rows contain no role, badge or faculty field (S0-19, S0-20); they carry the boolean `verified` and nothing else about the mark (identity rules, 2 Oct 2026: DL-19, T-VER-10).

### 8.10 The earned Verified mark (identity rules, Fri 2 Oct 2026; DL-19; a milestone since S0-38)
pgTAP on the shared personas of 02 §12.1 (U-DRV Karim Haddad, U-ACC Maya Khoury, U-PAST Léa Azar, U-SUS Tarek Daher, U-REQ Jad Tannous, U-UNR …) plus rows each test inserts and rolls back; `private.is_verified` and `profiles.verified_at` are read as the owner, the reads as the personas; times are back-dated fixtures and `p_now`, never `now()` races. Build steps (`BUILD-STEPS.md`): T-VER-1..4, T-VER-9, T-VER-10 and T-VER-5's no-show and late-cancel parts in B38, with the first completion transitions (T-VER-2's BK-14 part in B42); T-VER-6 in B40 (its rating part in B75, X4); T-VER-5's `late_arrival` part in B38c (S0-58; was B65, X2); T-VER-5's dispute part (BK-12, then BK-14) in B42, with `admin_resolve_dispute`; T-VER-7 in B43, with the retention jobs and deletion; T-VER-8 in B42, once every caller exists. *(Rewritten Fri 2 Oct 2026 (S0-38) under the same ids: the S0-35 versions tested the read-time removal by confirmed no-shows and sanctions, the tie rule, the 12-month lapse and `private.verified_state`, and are withdrawn.)*
- **T-VER-1** fixtures: U-DRV → true, `verified_at` = T3's `completed_at` (his first completed drive with a completed booking; T0 qualifies later, T4 never); U-ACC → true (B3); U-PAST → true (her completed T0 booking; the confirmed no-show RE1 on T4 leaves it); U-SUS → true (his completed T0 booking; the suspension MA1 leaves it); U-REQ, U-INV, U-PIN, U-UNR, U-BLK, U-CXL, U-NEW, U-BAN, MOD and ADM → false, `verified_at` null (no completed trip).
- **T-VER-2** a ride earns it: a booking moved to `completed` by BK-6, through each of `report_arrival`, `confirm_arrival` and `job_auto_close`, sets its passenger's `verified_at` to that instant in the same transaction (an error that rolls the transition back leaves it null); BK-14 to `completed` sets it; BK-14 to `no_show`, `driver_no_show` or `cancelled_by_system` sets nothing; a `boarded` booking of an interrupted trip (TR-7) earns nothing unless BK-14 makes it `completed`.
- **T-VER-3** a drive earns it: TR-8 on a trip with at least one `completed` booking sets the driver's `verified_at` to the trip's `completed_at`; a trip that is only `arrived` (contest window open) has not set it yet; a trip whose every booking ended `no_show` (the T4 pattern) reaching `completed` sets nothing (index OQ-ST-23); a lapsed (TR-4), cancelled (TR-5) or interrupted (TR-7) trip never sets it; a `confirmed` `no_show` with role `driver` on one booking does not stop a trip on which another passenger completed from earning it.
- **T-VER-4** set once: a second qualifying completion (another ride, another drive, a later BK-14) leaves `verified_at` unchanged; two calls of `private.mark_verified` keep the first instant; a member who first drove and later rode keeps the first instant.
- **T-VER-5** reliability never clears it: once earned, a `no_show` mark in either role and any status (`pending`, `disputed`, `confirmed`, `voided`; RE1 on U-PAST), a `confirmed` `late_cancel` in either role, a `late_arrival` mark (Core since S0-58) and a dispute that moves the earning booking out of `completed` (BK-12, then BK-14 to `cancelled_by_system`) → still true, `verified_at` unchanged.
- **T-VER-6** moderation never clears it: a `warn`, a `suspend` (MA1 on U-SUS), a `ban`, a `lift`, a `remove_content` and a `security_cancel` → `verified_at` unchanged; while suspended, U-SUS's own `get_my_profile` still returns `verified = true`, and no other member sees him (no ride context); a report against the member, a block in either direction and a 1-star rating (X4) change nothing either.
- **T-VER-7** retention and deletion: after `job_pseudonymise_history` nulls the member's id on the only booking or trip that earned the mark (12 months, `p_now`) → still true, `verified_at` unchanged; `job_retention_reliability` and `job_retention_moderation` change nothing; `svc.delete_account` removes it with the `profiles` row, and a new account for the same identity starts with `verified = false`.
- **T-VER-8** only the transitions write it: `profiles.verified_at` is written only inside `private.mark_verified`, whose callers are exactly the functions that perform BK-6, BK-14 and TR-8 (a `pg_proc` source check); no function sets it to null, and no `admin_*` RPC sets or clears it.
- **T-VER-9** before the first completion: a member whose bookings are only `confirmed`, `boarded`, `no_show`, `driver_no_show`, `disputed` from a no-show, or `cancelled_*`, and whose driven trips are only `scheduled`, `boarding`, `in_progress`, `arrived`, `lapsed` or `cancelled`, → false; every read returns `verified = false` and nothing else about the mark (no "New" key).
- **T-VER-10** no leak: as U-DRV, `get_person_card(U-PAST)` and `get_person_card(U-REQ)` return `verified` true and false with the same set of keys (no date, reason, event or "new" key), and the value is the same for every viewer who may see the person; `search_trips` and `search_passenger_requests` rows carry `verified` only (02 §12.3 lists the per-read expectations); `get_my_profile` returns the caller's own boolean and no date; `profiles.verified_at` selected as any persona → `42501`; `authenticated` cannot execute `private.is_verified` or `private.mark_verified`.
- **T-VER-11** *(Wed 16 Dec 2026, the pickup code)* a booking boarded by code (`submit_pickup_code`) and then completed, by « Arrived », « I've arrived safely » or the auto-close, marks its passenger at the completion; one boarded by « Picked up without code » never does.
- **T-VER-12** the gap closed: a booking completed without the code (only `confirmed`, or boarded only by the passenger's « I'm on board ») by `report_arrival`, `confirm_arrival` or `job_auto_close` is `completed` and earns nothing (through `confirm_arrival` only on a trip the driver started; on a trip never started such a seat is refused, 88-arrived-needs-code).
- **T-VER-13** a drive earns its driver the mark at TR-8 only with a completed booking boarded by code.
- **T-PC-1** `get_pickup_code`: only the booking's passenger reads the code (the driver and others `not_found`), only while the seat is live; a new code is 4 random digits, kept; once used or locked, no code is returned.
- **T-PC-2** `submit_pickup_code`: only the trip's driver; a code not of 4 digits is `invalid_input`; before the pickup − 15 min `too_early`; a refused call costs no try.
- **T-PC-3** the right code boards a confirmed seat by code (`boarded_at`, `pickup_code_at`, one `boarded` event); a replay changes nothing.
- **T-PC-4** a wrong code returns `{matched: false, tries_left}` and keeps its try; a repeated `client_event_id` costs no second try; after 5 wrong codes even the right code is `invalid_state` (`locked`), and the driver can still use « Picked up without code ».
- **T-PC-5** after « Picked up without code » the code is `invalid_state` (`boarded_without_code`); after the passenger's « I'm on board » the code still boards the seat by code, with no second `boarded` event.
- **T-PC-6** « Absent » after the passenger's « I'm on board » (from the pickup + 5 min) opens a system `conflicting_no_show` dispute: the seat `disputed` from `boarded`, given back, a passenger `no_show` mark frozen as `disputed`, both sides told; on a seat boarded by code or by the driver, `invalid_state`.

---

## 9. What each build step introduces

| Step | Functions and jobs from this section | New tables from this section's list |
|---|---|---|
| **P1** | §1 helpers (`assert_*`, `idem_*`, `emit`, `audit`, `broadcast`, `setting`, `lock_key`); `register/unregister_push_token`; `confirm_age_18`, `accept_legal_document`, `attest_driver`, `record_consent`; `trip-quote` (`publish` mode) and `svc.store_route_quote`; `notify-dispatch`, `push-receipts`, `outbox-sweep`; `job_runs` | `idempotency_keys`, `route_quotes`, `job_runs` (+ the shared outbox, notification and push tables) |
| **Core** | §4.2–§4.10 except the X-tagged parts; `trip-tick`, `auto-close`, `moderation-expiry`, `materialise-series`, `privacy-retention`, `dst-reanchor`, `core-invariants`; the arrival taps, auto-close and the passenger confirm (no money); no-show and late-cancel **recording** (APP-CONCEPT §5 "recording cancellations and no-shows"); the Verified milestone (DL-19, S0-38: 02 §5.5's `profiles.verified_at` and `private.is_verified` from build step B26, where `get_person_card` and `get_my_profile` first return `verified`, false for everyone until a completion writes it, with no stub; `private.mark_verified` in BK-6 and TR-8 from B38 and in BK-14 from B42; §8.10 schedules T-VER-1..10); since S0-58, build steps B38a–B38c: `start_live_session`, `stop_live_session`, `job_stop_expired_live_sessions`, the `live_location` publish condition, `driver_started_at` and the pickup range inputs (§3.7), the `geofence` source (the trip's own campus, §3.9), the late-arrival evaluation and marks (§3.10; the refunds stay X6) | `series_bookings`, `trip_series_exceptions`, `holidays`, `disputes`, `banned_subjects` |
| **X1** | `vehicle_id` in publish and edit; the car on the trip page (M26), the M36 peek, the person card (M35) and the share card, never on the TripCard or search results (amended Thu 8 Oct 2026, S0-58; was also on search results) | — |
| **X2** | the traffic adapter in `trip-quote` (amended Thu 8 Oct 2026, S0-58: live sessions, the `geofence` source and the late-arrival marks moved to Core) | — |
| **X3** | `private.seat_price` wired into request, accept, renewal and settlement; price edits; `fuel-price-fetch` | — |
| **X4** | `submit_rating`, `ratings-prompt`, reliability counts on cards | — |
| **X5** | `get_trip_share_card` | — |
| **X6** | §3.19, §4.11; `release-due`, `renewal-funds`, `topup-expiry`, `release-blocked-retry`, `wallet-invariants` (`wallet-reconcile` is go-live only, critic pass); the money columns of §3.5 | `wallet_journals`, `wallet_topups`, `wallet_provider_events` |
| **X7** | instant booking (`request-ride`), saved-search alerts, group chat, per-type notification settings | — |

*Amended Tue 15 Dec 2026 (B56, the X1 design pass): X1's RPC contracts are in `docs/design/review-log.md` X1-7 (`search_vehicle_models`, `list_my_vehicles`, `upsert_vehicle`, `delete_vehicle`, `get_trip_vehicle`, `p_vehicle_id` in publish and edit), with two new codes, `limit_reached` and `vehicle_in_use`; §3.1 step 5's "≤ the vehicle's seats − 1" is dropped (X1-6); `get_trip_share_card` gives a confirmed passenger the full plate inside X1-2's window (05 P4); removal of a photo per X1-10.*

---

## Appendix A. Columns this logic relies on (for the data-model section)

> **Superseded (integration pass, 27 Sep 2026).** This appendix was the input to section 02. Section 02 §2–§6 holds the final tables, columns and enum values (for example `profile_private.account_status` instead of `deletion_state`, no `*_pseudonym` columns, `reliability_events.kind` + `role`, `banned_subjects.subject_hash`). Build from section 02; the mapping is in `00-DESIGN-INDEX.md` §11.

Names are proposals where the shared list does not fix them; types are Postgres types; every table also has `id uuid` (or `bigint` for append-only logs) and `created_at timestamptz`.

| Table | Columns this section reads or writes |
|---|---|
| `profiles` / `profile_private` | `deletion_state text null` (`deleting`); `suspended_until timestamptz null`; `banned_at timestamptz null` (derived from `moderation_actions`, maintained by the moderation RPCs); `rating_avg numeric(3,2)`, `rating_count int` (revealed only) |
| `attestations` | `user_id`, `kind` (`age_18_plus`, `driver_licence_insurance`), `version`, `attested_at`, `revoked_at` |
| `consents` | `user_id`, `kind` (`charter`, `privacy`, `location`, `notifications`, `live_location`), `version`, `granted boolean`, `at` (append-only) |
| `trip_series` | `driver_id`, `vehicle_id`, `campus_id`, `direction`, `origin_point geography(Point,4326)`, `origin_label`, `weekdays smallint[]`, `local_departure_time time`, `local_latest_arrival_time time null`, `tz text default 'Asia/Beirut'`, `seats_total smallint`, `price_mode`, `price_cap_minor bigint`, `notes`, `instant_booking`, `starts_on date`, `ends_on date null`, `skip_holidays boolean`, `status`, `paused_until date null`, `materialised_through date`, `route_line geography(LineString,4326)`, `route_distance_m int`, `route_duration_s int` |
| `trip_series_exceptions` | `series_id`, `local_date date`, `kind` (`skip`, `holiday_skip`, `holiday_override`, `conflict_skip`), `created_by`; `unique (series_id, local_date, kind)` |
| `trips` | `series_id null`, `occurrence_date date null` (`unique (series_id, occurrence_date)`), `driver_id`, `vehicle_id`, `campus_id`, `direction`, `departure_at`, `latest_arrival_at null`, `planned_arrival_at`, `seats_total`, `seats_booked` (CHECK), `status`, `route_line`, `route_distance_m`, `route_duration_s`, `route_version int`, `edit_seq int`, `price_mode`, `price_cap_minor`, `instant_booking`, `notes`, `started_at`, `arrived_at`, `arrival_source`, `final_paid_seats smallint`, `late_status` (`on_time`, `half`, `full`, `not_measured`), `late_by_s int`, `cancelled_at`, `cancel_reason_code`, `cancel_reason_text`, `late_cancel boolean`, `completed_at`, `driver_pseudonym uuid null` |
| `trip_stops` | `trip_id`, `seq`, `kind` (`origin`, `pickup`, `dropoff`, `destination`), `booking_id null`, `point geography(Point,4326)` (nulled by retention), `label`, `planned_eta_at`, `promised_at null`, `leg_distance_m`, `leg_duration_s`, `status` (`pending`, `done`, `removed`) |
| `passenger_requests` | `passenger_id`, `campus_id`, `direction`, `pin`, `pin_label`, `local_date`, `time_kind`, `local_time`, `needed_at`, `note`, `status`, `expires_at`, `matched_booking_id` |
| `ride_requests` | `kind` (`request`, `invite`), `trip_id`, `passenger_id`, `driver_id` (denormalised), `passenger_request_id null`, `pickup_point`, `pickup_label`, `note`, `scope` (`occurrence`, `weekly`), `status`, `closed_reason`, `price_seen_minor`, `expires_at`, `invite_quote_id null`, `latest_quote_id null`, `booking_id null`, `decided_at` |
| `bookings` | `trip_id`, `passenger_id` (null after deletion) + `passenger_pseudonym`, `ride_request_id unique`, `series_booking_id null`, `status`, `status_before_dispute null`, `pickup_stop_id`, `pickup_offset_s`, `payment_mode` (`none`, `wallet`), `price_locked_minor`, `price_final_minor null`, `currency`, `fuel_price_id`, `pricing_settings_version`, `rules_snapshot jsonb`, `free_cancel_until null`, `at_pickup_at null`, `boarded_at`, `completed_at`, `cancelled_at`, `cancel_reason_code`, `cancel_reason_text`, `late_cancel boolean`, `leg_duration_s` |
| `series_bookings` | `series_id`, `passenger_id`, `weekday smallint`, `pickup_point`, `pickup_label`, `pickup_offset_s`, `status`, `ended_reason`, `consecutive_unfunded smallint`, `created_from_request_id` |
| `route_quotes` | `trip_id null`, `route_version`, `mode`, `subject_request_id null`, `subject_passenger_request_id null`, `inputs_hash`, `stops jsonb`, `route_line`, `distance_m`, `duration_s`, `detour_s`, `detour_m`, `campus_eta_at`, `breaks_promise`, `late_by_s`, `shifts jsonb`, `provider`, `estimated`, `requested_by`, `expires_at` |
| `conversations` / `messages` | `booking_id unique`, `trip_id`, `driver_id`, `passenger_id`, `read_only_at`, `legal_hold boolean`; messages: `conversation_id`, `sender_id`, `kind` (`text`, `quick_reply`, `system`), `body`, `quick_reply_code`, `client_msg_id` (`unique (conversation_id, sender_id, client_msg_id)`), `hidden_at` |
| `arrival_events` | `booking_id`, `trip_id`, `kind`, `source`, `actor_id`, `client_event_id` (`unique (booking_id, client_event_id)`), `client_ts`, `received_at`, `effective_ts` (generated), `flags text[]` (CHECK list), `evidence jsonb` (CHECK `arrival_evidence_ok`) — append-only |
| `reliability_events` | `user_id`, `role`, `kind`, `trip_id`, `booking_id null`, `status`, `contest_until`, `reason_text`, `resolved_at`, `resolved_by` |
| `disputes` | `booking_id null`, `trip_id`, `subject`, `opened_by`, `opened_role` (`passenger`, `driver`, `system`), `reason_code`, `note`, `status`, `opened_at`, `resolved_at`, `resolved_by`, `decision jsonb`, `reason`; partial unique `(booking_id) where status = 'open'` |
| `ratings` | `booking_id`, `rater_id` (null after deletion), `ratee_id`, `ratee_role`, `stars smallint`, `tags text[]`, `revealed_at null`; `unique (booking_id, rater_id)` |
| `reports` / `moderation_actions` / `blocks` | reports: `reporter_id`, `target_kind`, `target_id`, `target_user_id`, `category`, `note`, `evidence jsonb`, `status`, `assigned_to`, `legal_hold`, `closed_at`, `resolution_reason`; actions: `report_id null`, `moderator_id`, `target_user_id`, `action`, `starts_at`, `ends_at null`, `message_id null`, `reason`, `suggested_action`; blocks: `blocker_id`, `blocked_id` (unique pair) |
| `notifications` / `notification_outbox` / `push_tokens` | notifications: `user_id`, `type`, `ctx jsonb`, `deep_link`, `read_at`; outbox: `notification_id`, `recipient_id`, `event_type`, `generic_key`, `priority`, `collapse_key`, `dedupe_key unique`, `not_before`, `status`, `attempts`, `next_attempt_at`, `claimed_at`, `ticket_ids jsonb`, `last_error`, `sent_at`; tokens: `user_id`, `token unique`, `platform`, `provider`, `last_seen_at` |
| `live_sessions` | `trip_id`, `driver_id`, `started_at`, `expires_at`, `ended_at`, `end_reason`; partial unique active per trip |
| `wallet_accounts` / `wallet_journals` / `wallet_ledger` / `wallet_holds` | accounts: `owner_id null`, `kind`, `currency`, `balance_minor bigint` (CHECK ≥ 0 for member kinds), `version`; journals: `kind`, `idempotency_key unique`, `ref_type`, `ref_id`, `actor_id`, `reason`; ledger: `journal_id`, `account_id`, `amount_minor`, `currency`; holds: `booking_id unique`, `payer_id`, `payee_id`, `currency`, `held_minor`, `released_minor`, `returned_minor`, `status`, `outcome`, `rule` (`arrival`, `no_show`, `driver_no_show`, `admin`), `tier`, `release_at`, `dispute_id null`, `settled_at`; CHECK `released_minor + returned_minor <= held_minor` |
| `wallet_topups` / `withdrawals` / `wallet_provider_events` | topups and withdrawals: `user_id`, `amount_minor`, `currency`, `channel` or `destination_kind`, `status`, `provider`, `provider_ref`, `idempotency_key unique`; events: `provider`, `event_id` (`unique (provider, event_id)`), `signature_ok`, `payload jsonb`, `processed_at` |
| `holidays` | `local_date date`, `campus_id null` (null = every campus), `name`, `kind` (`public`, `usj`, `closure`), `confirmed boolean`, `source_url`; `unique nulls not distinct (local_date, campus_id)` *(corrected Wed 9 Dec 2026, B23 part b1: 02 §6.2.3 is the source)* |
| `app_settings` | `key text primary key`, `value jsonb`, `version int`, `updated_by`, `updated_at`, `reason`, `editable boolean` (false for `wallet.legal.*`) |
| `idempotency_keys` | `user_id`, `key uuid`, `rpc text`, `args_hash text`, `response jsonb`; `primary key (user_id, key)` |
| `banned_subjects` | `subject_hmac text primary key`, `banned_at`, `action_id` |
| `job_runs` | `job`, `started_at`, `finished_at`, `rows int`, `error text` |

---

## Open questions

Only items this design cannot settle alone. Each has a default that applies until someone answers.

| # | Question | Who | Recommended default |
|---|---|---|---|
| OQ-1 | ~~Late arrival without live location~~ **Decided (critic pass): DL-12** | — | Geofence first; else the driver's « Arrived » tap; never the passenger's tap. Otherwise `not_measured`, and (X6) a passenger can contest with subject `payment`, reason `late_not_measured` |
| OQ-2 | ~~Driver-no-show refund timing~~ **Decided (critic pass): DL-5** | — | After the 24 h window; the hold stays so a contested case can still go either way |
| OQ-3 | ~~Fresh sign-in check~~ **Withdrawn Wed 7 Oct 2026 (ADD-AUTH):** step-up reads `session_sso.sso_at` (08 §5.9), so the `amr` question no longer matters (index OQ-SP-4). Was: does the Supabase JWT `amr` timestamp keep the original sign-in time across refreshes? | P1 identity spike | Require an `amr` entry ≤ 10 min old; if the spike shows refreshes rewrite it, force `prompt=login` and check the new session's creation time server-side |
| OQ-4 | **Which USJ calendar days count as holidays** (go-live question for STI, OQ-EB-33; the competition build uses the default) for skipping repeating trips? Offices stay open on "pas de cours" and exam days, and PSG staff and some teachers commute then; the law faculty (FDSP) has its own calendar | USJ (e-mail follow-up) | Skip the national and religious holidays and the 24 Dec – 3 Jan congé only; drivers can override any date; FDSP differences handled by drivers skipping dates. Campus update (2 Oct 2026): these rows are seeded for every campus (`campus_id` null); a closure announced for one campus only is entered with that campus's `campus_id` (§3.2) |
| OQ-5 | ~~Should « Absent » also require « I'm here » first?~~ **Decided (critic pass): no, APP-CONCEPT's rule (DL-1)** | — | « Absent » opens at pickup + 5 min; the dispute timeline shows whether « I'm here » came first. The stricter `max(pickup, I'm here) + 5 min` guard is a v2 candidate (a one-line change plus T-NS-1) |
| OQ-6 | ~~Legal ceiling vs the US$1.00 floor~~ **Decided: IX-19** | — | The legal ceiling wins (the law is a hard limit); the seat may then cost under US$1.00 |
| OQ-7 | **The licensed partner's primitives** (a hold or escrow, its expiry, payee rejection, per-operation OTP) [U, research 10 §2.3] | USJ + partner at go-live | Build on MockWallet semantics (holds never expire, ledger-synchronous); the `wallet_instructions` seam and `WalletCaps` flags absorb the partner's answers |
| OQ-8 | **Retention periods** to declare under Law 81 Art. 90 (trip + 30 days for chat, events and pins; 12 months for trips, reports and the audit log; money per the partner's legal retention) | USJ (research 05 Q9) | As in §6 `privacy-retention` |
| OQ-9 | **Drop-off and pick-up point at each campus** (campus update; `ui-design/docs/design/campuses.md` Q1). Which gate is the stop, given no-stopping zones and car parks? None of the researched points is a gate, while 02 §6.2.1 calls `campuses.location` "the reference point (main gate)" | USJ (STI / campus services); 02 owner for the column note | No gate: the campus stop of every trip is `campuses.location` (the researched reference point); a `places` row of kind `campus_gate` only labels a nearby point (the CLS mapped gate is a hint only). If USJ names a gate, it becomes that campus's `location` (configuration). **Note (Fri 2 Oct 2026, cross-check):** the data part is settled by 02: §6.2.1 now calls `location` "the reference point", not a gate, and a gate, once known, is a `places` row of kind `campus_gate` (02 §6.2.2). Which gate is the stop at each campus stays open (USJ) |
| OQ-10 | **Campus geofence when no outline exists** (Q9: none for CFDSS, CLN, CZB-TAA; a building only for CZB). 02 has `campuses.geofence` NOT NULL, while 04 plans a circle when it is null. Also: CSM, CSH and CIS are about 300 m apart, so their zones must not overlap | 02 and 04 owners | 03 reads only the trip's own campus zone (§3.9, §3.10). Until 02 and 04 decide: the zone is the OSM outline + 50 m, or a 300 m circle around `location` where no outline exists, clipped so that two campus zones never overlap; with no usable zone the trip falls back to the driver's « Arrived » tap (DL-12). **Note (Fri 2 Oct 2026, cross-check):** the data part is settled by 02: §6.2.1 now has `campuses.geofence` nullable, null = no outline, and section 04's 300 m circle around `location` applies (seeded null for CFDSS, CLN, CZB and CZB-TAA). Keeping the zones of CSM, CSH and CIS from overlapping stays open (02 and 04 owners); 06 OQ-C8 still proposes NOT NULL with a stored circle, which its owner aligns with 02 |
| OQ-11 | **Is the role carried by the USJ sign-in stored?** (S0-19) | The student | Kept for console statistics only, never shown to members: no member RPC or DTO in this section returns it, and no rule reads it (T-ONB-1). **Settled Fri 2 Oct 2026 (S0-37):** stored for console totals only (Stats aggregates through `admin_stats()`), never per member, never to members; no rule of this section reads it, DL-19 included |
| OQ-12 | **Closing a campus that still has active series or open pins.** 06's `campus_in_use` refuses closing a campus with future trips; series that would materialise later, and open pins, are not covered | 06 owner | Treat an active series or an open pin like a future trip: closing is refused (`campus_in_use`) until the drivers end their series and the pins expire or are cancelled; no automatic cancellation by this section. **Note (Fri 2 Oct 2026, cross-check):** answered by 06 §9.7, whose rule now covers future trips, series and open pins: closing is refused with `campus_in_use` (`detail.count`) while any of them exists. Final once 02 DQ-7 (which still lets scheduled items run to their end) and 06 AC-19 (future trips only) are aligned with it |
| OQ-13 | **Neighbouring campuses as one destination?** (Q5: CSM, CSH and CIS within about 300 m on Rue de Damas) | The student | **Settled Fri 2 Oct 2026 (S0-47, index OQ-ST-14), on this default.** Three separate destinations for matching (a CSM search never shows a CSH trip, DL-18); the "Where to?" list may group them under "Rue de Damas" (05), which changes nothing here |
| OQ-14 | **A sanction lifted on appeal** (identity rules, Fri 2 Oct 2026). Under DL-19 (e), a lifted warning, suspension or ban still hides the Verified mark until the member's next clean completed trip, even when the lift says the sanction was wrong. Should such a lift restore the mark at once? | The student | No, as DL-19 says: only a clean completed trip after the sanction earns the mark back; meanwhile nothing shows, as for a new member, so nothing is revealed. If the answer is yes, 02 §5.5 ignores a sanction that a `lift` row points to (`lifts_action_id`), a one-line change, and T-VER-6 changes with it. 06 OQ-C11 asks the same question for the console (same default; index OQ-ST-18). **Withdrawn Fri 2 Oct 2026 (S0-38):** moot, because sanctions never touch the mark (a milestone kept for good, DL-19), so a lift has nothing to restore (DL-19 (e) now says so); 06 OQ-C11 and index OQ-ST-18 fall away with it |

---

## New names proposed

**Tables** (the data-model section confirms or renames):
| Name | Purpose |
|---|---|
| `series_bookings` | A passenger's standing "every Monday" booking on a `trip_series` (§3.6) |
| `trip_series_exceptions` | Skipped, holiday-skipped, holiday-overridden and conflict-skipped dates of a series |
| `holidays` | Public and USJ holiday dates (per campus or all), admin-maintained |
| `route_quotes` | Immutable server-computed route and ETA quotes between "look" and "commit" (§3.7) |
| `disputes` | Contests of no-shows, late-arrival marks and (X6) releases, decided by staff (§3.12) |
| `idempotency_keys` | Stored responses for client retries (§1.4) |
| `banned_subjects` | HMAC of a banned identity (`tid ‖ oid`), kept after account deletion |
| `job_runs` | One row per job run, for monitoring |
| `wallet_journals` | Header of each balanced ledger journal (`wallet_ledger` holds its lines) |
| `wallet_topups` | Top-up operations (pending → completed/failed) |
| `wallet_provider_events` | Signed provider events, deduplicated (the webhook inbox) |
| `wallet_recon_exceptions` | Nightly reconciliation mismatches (X6) |
| `wallet_instructions` | Go-live only, not built in v1: hold/release/refund instructions for a licensed partner |

**Schemas:** `svc` (exposed, service role only) and `private` (not exposed).

**New state values and columns:** `trips.status` `lapsed`; `bookings.status` `awaiting_funds`, `driver_no_show`, `cancelled_by_system` (alongside the given `confirmed`, `boarded`, `completed`, `no_show`, `disputed`, `cancelled_by_passenger`, `cancelled_by_driver`); `wallet_holds.status` `held`, `scheduled`, `disputed`, `release_blocked`, `settled` with `outcome` `released`, `split`, `returned`; `ride_requests.kind` `request`, `invite`; `trips.route_version`, `trips.final_paid_seats`, `trips.seats_booked`, `trips.edit_seq`, `trips.late_status`; `trip_stops.promised_at`; `bookings.price_locked_minor`, `bookings.rules_snapshot`, `bookings.free_cancel_until`, `bookings.status_before_dispute`, `bookings.payment_mode`, `bookings.at_pickup_at`; `ride_requests.price_seen_minor`; `profiles.deletion_state`.

**Edge Functions:** `trip-quote`, `search-trips`, `request-ride` (X7), `notify-dispatch`, `push-receipts`, `wallet-topup`, `wallet-withdraw`, `wallet-webhook`, `wallet-reconcile`, `export-my-data`, `delete-my-account` (`fuel-price-fetch` belongs to the pricing section).

**RPCs and jobs:** every name in §4 and §6.

**Campus update (Fri 2 Oct 2026):** no new table, column, enum value, RPC or error code. Decision `DL-18` and test ids `T-CAMP-1..10`, `T-ONB-1` are added; the setting `campus.multi_enabled` and the error `single_campus_v1` are retired (§1.6). Every name used is 02's (`campuses`, `campus_id`, `trip_direction` `to_campus`/`from_campus`, `places` kind `campus_gate`, `holidays.campus_id` null = every campus).

**Identity rules (Fri 2 Oct 2026, S0-34..S0-37):** decision `DL-19`, test ids `T-VER-1..10` (§8.10) and open question `OQ-14` are added. The read-model field `verified` (boolean) and the helpers `private.verified_state(uuid)` and `private.is_verified(uuid)` are 02's (§5.5, §7.1); the fixtures they use (`T3`, `T4`, `B3`, `B4`, `RE1`) are 02 §12.1's. No new table, column, enum value, RPC, job or error code.

**Verified as a milestone (Fri 2 Oct 2026, S0-38):** DL-19 and `T-VER-1..10` are rewritten in place under the same ids, and `OQ-14` is withdrawn. The column `profiles.verified_at` and the helper `private.mark_verified(uuid, timestamptz)` are 02's (§5.5); 02 retires `private.verified_state` and keeps `private.is_verified` as a reader of the column. Lock level 10 (`profiles`) is added to §1.8. No new table, enum value, RPC, job or error code.

---

## Sources

Verified in this pass (27 Sep 2026):
- PostgreSQL, handling of invalid or ambiguous timestamps (standard time preferred in both DST cases): https://www.postgresql.org/docs/current/datetime-invalid-input.html [V]
- PostgreSQL, `SELECT` locking clause (`SKIP LOCKED` for queue-like tables): https://www.postgresql.org/docs/current/sql-select.html [V]
- PostgREST errors (`PTxyz` custom status, SQLSTATE mapping, JSON body): https://docs.postgrest.org/en/v12/references/errors.html [V]
- pg_cron (GMT unless `cron.timezone`; one instance per job, the next run queued; `[1-59] seconds`): https://github.com/citusdata/pg_cron [V]
- Supabase Cron (≤ 8 concurrent jobs, ≤ 10 min each): https://supabase.com/docs/guides/cron [V]
- Supabase pg_net (requests start only after commit; responses kept 6 h): https://supabase.com/docs/guides/database/extensions/pg_net [V]
- Supabase JWT fields (`amr`, `aal`, `session_id`, `iat`): https://supabase.com/docs/guides/auth/jwt-fields [V]
- Expo, sending notifications (100 per request, receipts after 15 min, expire at 24 h, `DeviceNotRegistered`, 600/s, exponential back-off): https://docs.expo.dev/push-notifications/sending-notifications/ [V]
- Lebanon DST 2026 (ends Sun 25 Oct 2026 00:00 → Sat 23:00): https://www.timeanddate.com/time/change/lebanon/beirut [V]; cross-checked against the tzdata on this machine (Node 24 ICU: 2026-10-24T21:00Z = 23:00 EET; 2027-03-27T22:00Z = 01:00 EEST) [V]

Project sources (reference; APP-CONCEPT v2 wins where they differ): `APP-CONCEPT.md` v2; `00-brief-verbatim.md`; `research/03-stack-architecture.md` §5; `04-geo-realtime-push.md` §3.3–§3.4, §5–§6; `05-security-privacy.md` §3.3, §4.6–§4.7, §6, §7.4; `07-synthesis.md` A.4, B.2; `08-payments.md` §5; `09-live-location-safety.md` §1.5, §3; `10-wallet.md` §1.3, §4; `11-pricing-data.md` §1.6, §3; `12-arrival-detection.md` §0–§5; `02-usj-context.md` §4 (the 2026-27 calendar); `PLAN.md` v4 (W3.1–W6.8, PAY-*, PRC-*, §2.3 traps F5, F6, F14, F23–F26, F34, §9 defaults).
