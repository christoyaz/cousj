# X3, prices and impact: what is still to build (B68 design pass)

Written Thu 24 Dec 2026 for B69 to B73. It covers only what designs 02 to 06 and 08 leave open, or what the built
core and the X3 branches have changed. The designs stay the source for everything else: the formula and golden
values (04 §7), Impact USJ (04 §8), the tables (02 §6.11), the screens (05 M19, M23, M27, M57, M15b) and the console
(06 §9.12 to §9.14). Where this file and one of those disagree on a point below, this file says so and why. The
as-built lines of the X3 branches stay on those branches.

## 1. Where X3 stands

On `main` on Sat 26 Dec 2026 (the reader's line: 27 Dec), all switched off: the price tables and settings, the fuel reader, ingest and hourly job,
`admin_enter_fuel_price`, the seat formula and rush-hour rule (B70 part 1), the impact records, own figures and USJ
totals with their app screen, and the car tables and calls (X1). Not built: B70 part 2 (§3), the other admin calls and
C12 (§2), B71, C13, C14 and the gate. The reader reads IPT's real page (B69; one week's page, run by hand).

## 2. B69: what is left

### 2.1 Admin calls

Every call is `security definer`, starts with `private.require_staff('admin')`, takes a reason of 1 to 500 clean
characters when it writes, and writes one audit row. None takes a timestamp from the client.

| Call | Does | Audit action |
| --- | --- | --- |
| `admin_list_fuel_prices(p_before date, p_limit int)` | weeks, newest first (every status, decider's name, reason, notes), plus `health`: last good fetch, last failure, `stale` (over 7 days) | |
| `admin_enter_fuel_price(p_grade, p_price_lbp_per_20l, p_effective_on, p_source_url, p_decision_no, p_reason)` | manual entry; the reader's value checks (range, no future date, `ron98_below_ron95`, `diesel_ratio`, the other grades read from the latest approved rows), in one SQL function called by both. It is exempt from `date_decided` and `not_newer` (and from the jump bound): a person correcting a past date is the point. Supersedes the approved row of that grade and date, then inserts `source = 'admin'` as approved | `fuel_price.enter` |
| `admin_approve_fuel_price(p_fuel_price_id, p_reason)`, `admin_reject_fuel_price(p_fuel_price_id, p_reason)` | the decision on a held table (below). One row's id decides every `pending` row of the same date and page hash, since a table is applied whole. Approval supersedes each grade's approved row; a table older than the approved one is refused (`stale_price`, 06 §9.12); only `pending` rows (`invalid_state`); the value checks run again against the prices then in force (`fuel_price_invalid`) | `fuel_price.approve`, `fuel_price.reject` |
| `admin_list_electricity_prices()`, `admin_set_electricity_price(p_period_month, p_tier, p_price_lbp_per_kwh, p_source_url, p_reason)` | as 02 §6.11.4; a month in the future is refused | `electricity_price.set` |
| `admin_list_fx_rates()`, `admin_set_fx_rate(p_rate, p_effective_on, p_source_url, p_reason)` | approved on entry; a date in the future is refused | `fx_rate.set` |
| `admin_get_pricing_settings()` | the version in force and up to 200 versions, newest first, with their authors and reasons; the frozen row is named by its id | |
| `admin_publish_pricing_settings(p_body jsonb, p_expected_version int, p_reason)` | a new version from a closed list of keys, with 06 §9.12's bounds; `effective_from = now()` always; a `frozen_fuel_price_id` must be of `fuel_grade_default` and either approved, or the row the version in force already freezes (superseded since), so that changing another rule keeps the freeze; a stale version is `version_conflict` | `pricing.update` |
| `admin_preview_seat_share(p_body jsonb, p_sample jsonb)` | runs the production formula with the draft rules; adds `ceiling_minor` and `trip_total_minor` (06 §9.12's "trip total vs the legal ceiling") | |

- **A jump beyond the bound (S0-139: "keeps the last price and notifies the admins").** The bound is a change of more
  than 20 % for any grade against its latest approved row (Claude's choice: above the 5 % soft note, below the 25 % jump
  of 06 §9.12's acceptance). The reader then stores the whole table as `pending` rows with the note `jump_over_bound`,
  audits `fuel_price.hold` (a new action in the audit catalogue) and alerts every admin with `staff.fuel_price_failed`
  (check `jump`). No `pending` row prices anything, and the next hourly read of the same values is `unchanged`. An admin
  approves or rejects it. The reader on `step/B69-fuel-fetch` has no such check yet: it is owed before the flag goes on,
  on that branch or in a later migration from the function's newest text.
- **No approval of passing tables** (S0-139): a table that passes every check applies at once;
  `admin_approve_fuel_price` acts only on a held row, and `admin_enter_fuel_price` is the override when the fetch is
  down. `staff.fuel_price_pending` is not sent. 04 §7.10's "approve a pending table" clip shows a held table or a manual
  entry. 08 PR-3 and AC-21 still say "every new value (table) waits for an admin approval": the wording owed in 08 (§9)
  is "a value that passes the hard checks applies automatically; one past the jump bound waits for an admin".
- **Several admin revisions of one date** are allowed: `unique (grade, effective_on, source)` becomes a unique index
  where `source <> 'admin'` (`fuel_prices_approved_key` still allows one approved row per grade and date). Built with `admin_enter_fuel_price`.
- **An admin entry's `raw_sha256`** is the hash of the entry's own canonical text (grade, price, date, URL), since no
  page was read. `source = 'admin'` says so.
- **The preview** needs the formula to take its rules as an argument. `private.seat_price_for` gains
  `p_rules public.pricing_settings default null` (null reads the version in force). A later migration does it and drops the old signature.
- **The ceiling is shown to an admin only.** The formula computes it inline and keeps it out of its breakdown. It
  moves to `private.full_cost_ceiling_minor(p_base_distance_m, p_rules)`, called by the formula and by the preview.
  Only `admin_preview_seat_share` returns it; a test asserts that no key of `get_trip_price_breakdown`,
  `preview_seat_share` or `get_trip_prices` carries it, and that no role but the owner may execute the helper.

### 2.2 Page C12 (`/pricing`, admin)

The S13-Ops board: tabs Fuel, Electricity, Exchange rate, Cost-share rules.

- **Fuel:** the price in use with its date, then past weeks, read only. A badge: "Up to date", "Older than 7 days",
  "Last fetch failed" with its date or "Held for review". A held table is shown above the history with its change in %,
  and **Approve** / **Reject** with a reason. One button, "Enter a price", opens the form of the manual override.
- **No snapshot download** (§8, Q5): the saved page stays in the `fuel-snapshots` bucket as evidence, and no storage
  select policy is added for it.
- **Electricity, Exchange rate:** the history and one form each. Electricity warns after 45 days without a new month.
- **Cost-share rules:** 06 §9.12's fields, the preview under them, "Freeze prices" as the frozen-row select, one save
  with a reason.

### 2.3 Before the flag can go on

1. **A real IPT page is read** from a place that can reach it, saved, and replaces the synthetic fixture (the parser
   may refuse the real shape; that is the safe failure). This gives the first fuel table. Without it, the demo and the
   gate use an admin entry with its cited source (§7).
   *As built (27 Dec 2026):* the page is not kept in the repository; the reader's run on it is recorded in
   `docs/gates/G-X3.md`, and the hand-written pages still test the rules.
2. Snapshot retention: objects in `fuel-snapshots` over 13 months old are deleted. *As built:* `fuel-price-fetch`
   does it after each of its runs (a SQL job cannot: the files go through the Storage API), so it runs while
   `features.pricing` is on. Nothing new is stored while it is off; pages already stored then stay until it is on again.
3. The User-Agent's contact address (the student's, already asked).
4. The jump bound of §2.1 and its held rows.

## 3. B70 part 2: after the car tables (B57)

### 3.1 Columns

Nothing is added before something writes it (B70's decision).

| Table | New columns |
| --- | --- |
| `trips`, `trip_series` | `price_mode` (default `auto`), `price_cap_minor` |
| `trips` | `peak_applied`, `final_paid_seats`, `settle_l_per_100km`, `settle_kwh_per_100km`, `settle_pending_review` |
| `bookings` (settlement) | `price_counted` (boolean, default false): the seat is in the trip's divisor (§3.3) |
| `ride_requests` | `price_seen_minor` |
| `bookings` | `price_locked_minor`, `price_final_minor`, `pricing_settings_version`, `fuel_price_id`, `electricity_price_id`, `fx_rate_id` |

02's four row-id columns on `trips` are not added: the booking holds the frozen rows.
`vehicles.declared_l_per_100km` (02 §6.11.2) is cut (§8, Q5): no member types a consumption, so the column is never
added.

Each column gets its inventory row and matrix cells. Who reads them:

- `bookings` is granted whole, so its new amounts are read by whoever reads the booking (02 §5.3).
- `trips` has column grants: none of its new columns is granted; members read prices through §4.1.
- `trip_series` has a table-wide grant (`grant select on public.trip_series`), so `price_mode` and `price_cap_minor`
  are read by its driver and its standing passengers (the matrix's `trip_series` row, unchanged). That is the choice
  they are priced by; the inventory rows say it.

### 3.2 The two price functions

- `private.seat_price(p_trip_id, p_passengers, p_at, p_booking_id uuid default null)` reads the trip (distance,
  `peak_applied`, mode, cap) and its car, and calls `seat_price_for`. The consumption is the model's figure.
  - Pending review: until B71, a category fallback model (`is_category_default`); after it,
    `vehicles.review_status = 'pending'`.
  - A car with `review_status = 'rejected'` gives 0, `breakdown.unavailable = 'vehicle_rejected'`.
  - *As built (B71, Sun 27 Dec 2026):* a category default still `not_required` stays capped; a trip already
    stopped keeps the figures of its stop. On the breakdown read only the driver gets the reason; anyone else
    gets `not_available` for every missing amount, so a rejection is not named (review log X1-2).
  - **With `p_booking_id`** it prices from the rows named on the booking (approved or superseded), not from the rows in
    force. This is how settlement is deterministic (B70 review L1). It replaces 04 §7.4's `p_at => arrived_at`.
    `seat_price_for` gains the four row ids as optional arguments. **For the member:** a table, rate or rule changed
    after acceptance no longer moves that seat, up or down; only the roster and the driver's own changes do, so a fuel
    drop between acceptance and arrival is not passed on.
  - **Fallback electricity or fuel row:** if the car's energy differs from the rows the booking names (the driver moved
    from a petrol to an electric car, or the reverse), the missing row is the one in force at the booking's
    `confirmed_at`; with none, the seat is free (`unavailable`).
- **In force at a past time `T`** (that fallback, and impact money at arrival, §5). A newer table turns the row that
  was in force into `superseded` (the ingest keeps its `decided_at`), so `status = 'approved'` alone would miss it:
  - fuel: `status in ('approved', 'superseded')`, `decided_at <= T`, `effective_on <=` the Beirut day of `T`; the
    latest `effective_on`, then the latest `decided_at`. When the settings version in force at `T` freezes a row, that
    row;
  - electricity and exchange rate: the same two statuses, with `created_at <= T` for `decided_at` and `period_month`
    or `effective_on` for the day, then the latest `created_at`;
  - settings: the highest version with `effective_from <= T`.
  `seat_price_for` as built on B70 reads `approved` (or the frozen row) only, which is right for "now": the past-time
  read is this rule, in one helper per table. Test: a fuel table landing between arrival and completion leaves the
  impact record on the table of arrival, and the fallback row of an older `confirmed_at` is the one of that day.
- Until the trip stops, the car's consumption and the driver's choice are the current ones; `least(locked, …)` keeps
  an accepted seat from rising. After the trip stops, the frozen figures of §3.3.

### 3.3 Wiring: triggers first

Several branches have re-created a function from older text and lost work. So the amounts are written by triggers
wherever one can do it, and only a function whose behaviour or arguments must change is re-created, from `main`'s newest
text, with the two texts compared in its critique:

| Function | X3's change | Re-created? |
| --- | --- | --- |
| `publish_trip` | accepts `p_price_mode`, `p_price_cap_minor` (today `not_available`); the vehicle rule; `peak_applied` | yes |
| `update_trip` (and `update_trip_series` once it exists; `main` has none) | the two patch keys, `peak_applied`, the lock rule below | yes |
| `create_ride_request` | accepts `p_expected_price_minor` (today `not_available`), raises `price_changed`, answers `price_seen_minor` | yes |
| `create_invite`, `accept_ride_request` | their answers carry `price_seen_minor` / `price_locked_minor` as `null` today | **no**: the triggers write the columns and the app reads them through `get_trip_prices` (03's dated line) |
| `private.push_catalogue` | the entries `booking.renewed_price_up` (push `push.trip_update`, priority `high`) and `staff.settlement_failed` (push `push.staff`) | yes, in a migration after B69's ingest one, which re-creates it for `staff.fuel_price_failed`; with the app's notification string and inbox route |
| `private.freeze_impact` | §5 item 2 | yes |

| Moment | How |
| --- | --- |
| Request or invite | before insert on `ride_requests` with a trip: `price_seen = seat_price(active seats + 1)` |
| Series materialise | before insert on `trips` with a series: copy the series' `price_mode` and `price_cap_minor`, compute `peak_applied` (the job is not re-created) |
| Acceptance, instant booking | before insert on `bookings`: `price_locked = least(request's price_seen, seat_price(active seats + 1))`, and the row ids used |
| Weekly renewal | the same trigger (no request: locked = today's price). If it is higher than the last locked price of that passenger on that series: `free_cancel_until = departure_at` and `booking.renewed_price_up` (needs the catalogue entry above first) |
| Publish | `publish_trip` stores the mode and cap and `peak_applied = private.peak_applies(...)` |
| Edit | a time or pin change recomputes `peak_applied`. **Only when a price input changed** (base distance, `peak_applied`, mode, cap, car) each active booking takes `least(locked, seat_price(1, p_booking_id))`. Never the price for today's roster: that would write the roster's drop into the lock, and golden L4 (A's final 380 after B leaves) would fail |
| `price_changed` | `create_ride_request` accepts `p_expected_price_minor` (it refuses it today) and answers `price_seen_minor` |
| Settlement | two `after update of status` triggers on `trips`: at `arrived`, and at `cancelled` (below) |
| Settlement after a dispute | a plain `after update of status` trigger on `bookings` leaving `disputed` (below) |
| Late cancel fee | `private.late_cancel_fee(p_booking_id)` (03 §2), tested with L1; nothing stores or shows it before X6, since no money moves |

**Settlement.** Both trigger functions are `security definer`, `set search_path = ''`, revoked from `public`, `anon`,
`authenticated` and `service_role`.

- **The divisor.** `trips.final_paid_seats` is set once, when the trip stops running: the count of its seats that are
  `completed`, `no_show` **or `disputed`** at that moment. Then each `completed` or `no_show` seat gets
  `price_final = least(locked, seat_price(greatest(final_paid_seats, 1), p_booking_id))`. One function does both,
  `private.settle_trip_prices(p_trip_id)`. This amends 03 §2's `price_final_minor` row, which counts `completed` and
  `no_show` only: with A completed and B disputed, A would pay the price of one rider and B, resolved later, a second
  amount on top (golden G5: 100 + 65 = 165, over the ceiling of 138; G1: 165 + 100, over the energy cost). With B in
  the divisor both pay the price of two. If B is then resolved as not paying, A keeps the price of two.
- **At arrival**, a plain trigger. `private.arrive_trip` is the one writer of `arrived`; it runs only when no seat is
  `confirmed` or `boarded`, and a conflicting claim opens its dispute before it, so the seats are final.
- **At cancellation**, a constraint trigger, `deferrable initially deferred`, so it runs at commit.
  `interrupt_trip` writes `cancelled` first and ends or disputes the seats afterwards; at commit it sees them as they
  were left. Seats already `completed` or `no_show` settle here (`interrupt_trip`, like the arrival, does not wait for
  anyone). On-board seats are `disputed` (breakdown, accident, emergency: counted) or `cancelled_by_driver` (`other`:
  not counted).
- **The car is frozen when the trip stops.** `upsert_vehicle` blocks a change of model only while a trip is live and for an
  hour after arrival, and never after an interruption, so a later read of the car would let the driver raise a disputed
  seat (G1: A settles at 165 and not 100 after a change to the G2 car; total 265, over the trip's energy cost of 253).
  When the trip stops running, the same function stores on the trip what it read from the car, **whatever the
  divisor, zero included** (a divisor frozen at a later resolution reuses these figures): `trips.settle_l_per_100km`,
  `settle_kwh_per_100km` (both null for no car or a rejected one, which prices at 0) and `settle_pending_review`. None
  is granted to members. Once the trip has stopped, every price of that trip, the settlement and the receipt, uses these
  and never the car. Test: change the car, then reject it, between arrival and resolution; the amounts do not move; and the same with a zero divisor (both riders `driver_no_show` at arrival, contested).
- **A fault never blocks.** Both functions settle each seat inside its own `begin ... exception when others` block:
  `raise warning` with the booking and SQLSTATE (all that `job_complete_trips` does for a trip) and one
  `staff.settlement_failed` to every admin. The seat keeps a null `price_final`, the arrival or interruption goes
  through, and nothing retries it in v1: no money moves before X6, and the repair is a migration.
- **After a dispute.** When a seat leaves `disputed` on a trip that is no longer running (`arrived`, `completed` or
  `cancelled`): to `completed` or `no_show`, a seat that already has a `price_final` keeps it; a null one gets the same
  formula with the frozen divisor. To `driver_no_show` or `cancelled_by_system`, `price_final` is null. The divisor and
  the other seats do not move. On a trip that has not arrived yet, nothing: arrival will count the seat.
- **A contest after arrival** (`completed` or `no_show` back to `disputed`) leaves the amount in place while it is
  open; the resolution then keeps it (`completed`, `no_show`) or clears it (`driver_no_show`, `cancelled_by_system`).
- **Zero or null divisor** at a resolution (a trip cancelled before the columns or with no seat to count): freeze it
  then, as the count of seats `completed`, `no_show` or `disputed`, the one being resolved included.
- **A seat the divisor never counted** (a `driver_no_show` at arrival, contested and resolved as paid). A late
  settlement takes at most what is left: `bound = greatest(least(ceiling, energy cost), d × seat_price(d))`, and the
  seat gets `least(locked, seat_price(d), bound − the other seats' price_final)`, down to the rounding step, never below
  0. The ceiling and the energy cost are those of this seat's rows (energy in cents:
  `floor(energy_cost_lbp × 100 / fx_lbp_per_usd)`). A counted seat is not cut when the seats share their rows. G1: A
  paid 165, B gets 85, not 100.
- **Which seats were counted.** `private.settle_trip_prices` sets `bookings.price_counted` on every seat it puts in the
  divisor, the `disputed` ones included. A zero or null divisor frozen at a resolution marks its seats the same way.
- **What is held back for a counted seat (decided Sat 26 Dec 2026).** A counted seat without a `price_final` whose
  status is `disputed`, `completed` or `no_show` still has its share to come. A seat that was not counted takes that
  into account: its `bound − the other seats' price_final` also subtracts, for each such seat,
  `least(its locked, seat_price(d, its rows))`. Without this, G5 (energy cost 85, ceiling 138, price of two 65, so the
  bound is 130) with A completed, B disputed and a contested `driver_no_show` C resolved before B totalled 195; with it
  C takes 0 and the total is 130, in either order.
- **The bound holds for every late settlement**, counted seats too, so that a seat cleared by one resolution and
  contested again cannot push the total past it once another seat has taken its room. Accepted: when the bookings of
  one trip name different price rows, this can lower a counted seat a little (never raise it).
- **Tests:** for a `passenger_no_show` and for a conflicting claim, resolved to `completed` and to `no_show`, with
  other riders and alone; resolved to `driver_no_show` and `cancelled_by_system` (null); resolved before arrival
  (settled once, at arrival). A completed and B disputed on G1 and G5: the settled total stays at or under the ceiling,
  and on G1 (above the minimum) at or under the energy cost. The `driver_no_show` contest on both, and on G5 with B still disputed, C and B resolved in both orders. An interruption
  with A completed and B on board: `breakdown` settles A at the price of two, then B; `other` settles A at the price of
  one. A seat whose settlement raises leaves the trip `arrived`, the other seats settled and one alert (deferred
  trigger tests use `set constraints all immediate`).
- **Flag off at settlement:** `seat_price` answers 0, so every seat not yet settled settles at 0 for good; turning
  `features.pricing` on again does not restore it. Settled seats keep their amount.

- A lowered price is checked at publish and edit: `100 <= cap <= seat_price(1)`, a multiple of the rounding step, else
  `invalid_input` (04 §7.9). Below US$1.00 only `free` is offered.
- With `features.pricing` on, a trip that is not `free` needs the caller's own, live, non-rejected car
  (`vehicle_required`), and `publish_trip` takes the caller's lock before reading it (B57's note).
- **Null and zero:** with the flag off, or an input missing, the triggers store 0, so a seat accepted as free stays
  free. A null from before the columns existed is read as 0, never skipped: `least` ignores nulls and would price it.
- Tests: G1 to G14, L1 to L7, T-PRC-01 to 06, PT-PRICE-01 to 03, one test per row of the table (a weekly renewal and
  an invite included), and settlement run twice after a newer table.

Cut into: (a) columns, `seat_price`, the request and booking triggers; (b) publish, series and edit; (c) settlement
(with `staff.settlement_failed`'s catalogue entry, unless it is already in) and the fee.

## 4. B71: the price in the app, and the car review

### 4.1 Reads

Two member calls instead of re-creating `search_trips`, `get_trip` and `list_my_trips`:

- `get_trip_prices(p_trip_ids uuid[])`, at most 50. One row per trip the caller may see: `trip_id`,
  `state` (`priced` | `free` | `unavailable`), `per_seat_minor`, `per_seat_lbp` (server computed, down to 1,000),
  `my_locked_minor` when the caller holds a seat or a request (a request: the price seen), and `my_final_minor` once
  the caller's seat is settled. May see: the driver; anyone else (a passenger, requester, invitee, or a member looking
  at a scheduled trip still to leave) only as an active member with **no block** between them and the driver. Other
  ids are left out.
- `get_trip_price_breakdown(p_trip_id)`, same rule: `seat_price`'s breakdown plus the car's model, year and source,
  and the fuel row's source and date. Never the ceiling. A caller holding a seat gets the breakdown from **the
  booking's rows** (`p_booking_id`), so the M57 receipt agrees with the amount locked and settled.
- `preview_seat_share(p_route_quote_id, p_vehicle_id, p_departure_at)` for M19 before publishing: the caller's own
  publish quote and own car; amount and breakdown for 1 passenger. The client sends no price and no consumption.

**The roster `n` both reads price for**, by who asks:

| Caller | `n` |
| --- | --- |
| the driver | active seats, at least 1 |
| a passenger with an active seat | active seats |
| a requester, invitee or any other member | active seats + 1 |
| anyone, once the divisor is frozen (`arrived`, `completed`, or `cancelled` after an interruption) | `greatest(final_paid_seats, 1)`; a settled seat shows its `price_final` |

**Rate limits** (per member, `private.rl_hit`, 08 §14's pattern, numbers as settings): `get_trip_prices` 120 per
10 min; the breakdown and the preview 60 per 10 min each; `admin_preview_seat_share` 60 per 10 min.

*As built Sat 26 Dec 2026 (B71):* a seat holder reads `least(price_locked, price)`, so never more than they can be charged, and no lock reads as free. Before the divisor is frozen, the driver and a seat holder count the riders already set down or marked too (the settlement's own divisor). A finished trip's driver reads it from a settled seat's rows. The car is left out where `get_trip_vehicle` hides it, or when its figure changed after the trip stopped. The preview takes a departure from a day ago to a year ahead.

*As built Sun 27 Dec 2026 (B71), data export:* the file carries `price_mode` and `price_cap_minor` of the member's trips and weekly rides, `price_seen_minor` of their requests, and `price_locked_minor` and `price_final_minor` of their own seats. A driver's file holds no passenger's amount. The file holds what is stored, so until the flag has been on these show 0, null or `auto`.

*As built Sun 27 Dec 2026 (B71), M57:* a sheet over the trip page, opened from the amount under the driver, with no route of its own yet. M19's sheet has the link too: it swaps to the receipt built from `preview_seat_share`'s breakdown, which names no source for the fuel price, so that line has no date. A driver whose car was rejected publishes as `free`, the one mode the server takes.

*As built Sat 2 Jan 2027 (B36, lane 4's finding):* `get_trip_price_breakdown` names the car (`car`: model, year, source) and the working (distance, the car's consumption, its cost) only to the driver and to people linked to the trip (`private.rls_trip_linked`, the audience of `get_trip_vehicle`, a seat cancelled within 24 hours included). The consumption to four decimals names one model in the public vehicle list, so it counts as car data. A member who only looks at a scheduled trip reads the amount, the riders counted and, when there is none, the reason; the fuel row goes too, since an electricity row would say the car is electric; `car` is null and the working is empty, so the receipt shows the amount alone. Accepted: the amount itself, rounded to 5 cents, still narrows the consumption a little for someone who knows the distance (`get_trip_prices` gives it as well). This keeps the approved privacy sentence (only people linked to the trip see the car).

*As built Sun 27 Dec 2026 (B71), `create_ride_request`:* `p_expected_price_minor` is checked against the amount the insert keeps; a dearer one raises `price_changed` with `detail.price_minor` and keeps nothing. With the flag off it stays `not_available` and the answer's `price_seen_minor` is null. A weekly request is checked on its first date.

*As built Sun 27 Dec 2026 (B71):* a live request reads `least(price_seen, price)` the same way, so never more than acceptance can lock, and one that kept no amount reads as free. The breakdown still shows today's working.

With the flag off each answers nothing and the app draws no price element (05 M19 "Accept").

### 4.2 Screens

| Screen | Shows |
| --- | --- |
| M19 | the row "$1.65 per seat" / "Drops as more join" and the sheet (05 M19, as amended by S0-160); no car: "Add a car to share the cost" and Free |
| M20 | the amount or "Free", in the facts rows |
| M23 card, M26 | "US$1.65 · drops if others join · about 147,000 LBP"; M26 has "How is this calculated?" |
| M27 | "at most US$1.65 (locked when accepted)"; on `price_changed`, the new amount and a second tap to send |
| M29, Trips | the locked amount |
| M57 | the receipt sheet (S0-130); "Fuel price" reads "Official fuel price, {{date}}", or "Entered by CoUSJ, {{date}}" for an admin entry |
| Unavailable | "Free (cost share not available)" |

Until X6 every amount carries "Indicative amount: no payment in the app yet". Copy says "cost share", never fare or
price (07 §8.3), and the banned-words check covers the new keys.

### 4.3 Car review (C13)

- Columns `vehicles.review_status` (default `not_required`), `review_reasons`, `reviewed_by`, `reviewed_at`
  (02 §6.11.2). A `before insert or update of vehicle_model_id` trigger on `vehicles` (so `upsert_vehicle` is not
  re-created): a category default model (`is_category_default`; S0-139: the only reason) sets `pending` with
  `category_fallback`; a change to any other model resets to `not_required`, clears the reasons, reviewer and date.
  On an update it acts only when `new.vehicle_model_id is distinct from old.vehicle_model_id` (`upsert_vehicle`
  writes the column on every save), and does nothing when `new.reviewed_at is distinct from old.reviewed_at` (on an
  insert, when it is set): that is the admin's own decision, whose "lower the category" also writes a category default
  model. Tests: an unchanged re-save of an `approved`, a `downgraded` and a `rejected` car leaves its status, reasons,
  reviewer and date as they were.
- The migration backfills: every live car already on a category default becomes `pending` with `category_fallback`
  (cars saved between X1 and this migration). Test: backfill, the trigger on both changes, and a downgrade that stays
  `downgraded`.
- *As built (B59, Sun 27 Dec 2026):* the trigger also watches `plate` and `model_year`, which reopen an approved or
  downgraded car and never lift a rejection; the decide call also takes the model and year the moderator saw (06 §9.13).
- `admin_list_vehicle_reviews()`, `admin_decide_vehicle_review(p_vehicle_id, p_decision, p_category, p_reason)`,
  moderator or admin (06 §9.13); audit `vehicle_review.decide`; the driver gets `vehicle.review_decided`.
- The page: the list (driver, category chosen, year) and the Decide panel. No plate: the decision does not need it.
- A rejected car's upcoming trips price at 0, and accepted seats follow (a lock only goes down).

## 5. B72: what is left

1. **All of USJ this semester on M15b.** The totals branch returns `community`; the app drops it. Parse it and show
   the board's two tiles, rides shared and CO₂ saved; before the first closed step, the heading with "Not available
   yet".
2. **Figures that use the price and the car** (after B70 and B57), one new migration from the newest text of the
   records function: `k` from `trips.peak_applied`; `l_cf` from the passenger's own car (EV: no CO₂ claim), else
   8.0; the detour from the driver's car; `money_saved_minor` from the fuel row (an electric car: the electricity row)
   and exchange rate **in force at arrival** (§3.2's past-time rule), whatever the seat cost, so a free ride saves
   money too (the booking of a free seat names no row); `method_version` `v2`. Old records are never recomputed. A
   `v1` record has no money and counts as unpriced: it stays in rides, km and CO₂, and "Money saved" reads "Not
   available yet" for any total that holds one (the rule as built: shown only when every ride is priced). In "Your
   impact" the member's own total covers every record their bookings still name (12 months, not one semester), so a
   member with one `v1` ride sees no money until it ages out; USJ's semester total shows none if the semester holds
   one. The "How is this calculated?" lines change with it, and the
   footer becomes "Estimated from each ride's distance and car." (S0-130).
   *As built Sun 27 Dec 2026:* the database part is migration `20261225364900`; the app's lines and footer followed in #1354.
3. **C14, Impact block** (below).

No Home figure: Impact is on Profile only (S0-87).

### 5.1 C14 (`/stats`), which had no artboard

```
Stats
Impact USJ · this semester (since 1 Sep 2026) · published up to 27 Dec
[ Rides 42 ] [ Km shared 610 ] [ CO₂ avoided 96 kg, estimate ] [ Money saved US$38 ]
How it's calculated  ▸  method version, factors, sources
```

The block above is a sketch, not an artboard. States: loading (skeleton tiles), error (message and Retry), nothing
published yet (each tile "Not available yet"), and published. Accessibility: a heading for the block; each tile read
as one group, label then value, "estimate" in words; the disclosure is a button that says open or closed; keyboard
order follows the reading order; checked by the page's axe run.

`admin_stats` (admin, 06 §10) returns, for X3, exactly `private.impact_community(now())` and the closed day, so the
app's figure and the console's are equal by construction (06 §9.14's acceptance). Money with any unpriced ride, and
everything before the first step: "Not available yet". X7 adds the operational tables to the same page.

**Per semester only (§8, Q2):** no period presets and no campus filter, unlike 06 §9.14. A free date range lets two
reads be subtracted to one rider's figures, which is what the stored steps prevent.

## 6. Re-check of the boards against the built core

| Board | Finding |
| --- | --- |
| M19 sheet, M19 rows | wording overrides already recorded (screen-map); the car row waits for B57 |
| M57 | "Official price" reads "Official fuel price" (recorded); "Kia Picanto 2019" is 2021 in the seed (demo script §10 #5) |
| M15b | the board shows "fuel shared" as money; as built, "Fuel shared" is litres and "Money saved" is its own figure, shown only when every ride is priced. Kept |
| C12 | sample prices are invented; the "MODE TEST" banner belongs to X6 |
| C14 | no board: §5.1 |

The B68 card's "signed" is the student's (`docs/design/review-log.md`); it is not done by this file.

## 7. Demo scenes and the gate

### 7.1 What the reset must seed

- Karim's car (the 2021 Picanto) and a pin whose base route is the script's 20.3 km to CST.
- A fuel row of 25 Sep 2026 (2,845,000 LBP per 20 L for 95, the figure cited in 04 §7.7.1) as an admin entry with
  IPT's URL, only if no real table was read (§2.3). M57 then says "Entered by CoUSJ", not "Official fuel price": the
  script's line holds only with a real read, or with the seed saying `source = 'ipt'` over a page it never had, which
  is not done.
- `features.pricing` on for the demo profile.
- Completed bookings with impact records on at least two drivers and ten passengers, `created_at` before yesterday,
  written by the `v2` records function (so "Money saved" is not blanked by a `v1` row),
  then `private.job_close_impact_steps(p_now)`: a step needs 5 other passengers for each member who knows a trip, and
  never closes on one driver's trips.

*As built Sun 27 Dec 2026:* `tools/seed/seed-impact.ts` writes the records, the fuel row and the first step. The
past rides' legs are straight-line shares of their seeded route, and they are priced with the rows in force at the
reset, since the database has none as old as the rides. Karim's car, the 20.3 km route and the flag are not seeded
here: the flag stays off until G-X3. A reset in the first days of a semester (1 to 9 September or February) shows
members' own figures and no USJ totals yet: too few rides are in it. The seeded price is also the one the reader's
jump checks compare the first real read with (§2.1).

### 7.2 DS-X3-2

The scene expects all-of-USJ figures and "from each ride's distance and car". The built page has neither.

| Option | What | Cost |
| --- | --- | --- |
| A, recommended | build §5 items 1 and 2; the script stays | one app part, one migration after B57 and B70 |
| B | build item 1 only and change the script's sentence to "from each ride's distance" (the student's) | one app part |
| C | keep the script and show neither | the scene stays "not met" |

**Decided: A** (§8, Q1). Saying "and car" before item 2 is not an option.

### 7.3 B73

In order: B69 to B72 on `main`; a migration makes `features.pricing` editable (as B38a did for live location) and an
admin turns it on in staging; G1 and G2 reproduced on staging with `admin_preview_seat_share`; `e3-01`
(`e3/price-lower-free.yaml`: suggestion, lower, no raise, breakdown, "Your impact" with the USJ totals); C12 and C13
Playwright and axe; core suite; UG, TD and SD sections; clip; remaining-work note. The tag `v0.6.0` is the student's.

## 8. The questions, and their answers

The PC manager answered for the student on Sat 26 Dec 2026 (a comment on PR 1145).

| # | Question | Answer |
| --- | --- | --- |
| Q1 | DS-X3-2: build the missing parts, or change the scene? | Build them (§7.2 A). The script stays. |
| Q2 | C14's Impact block: semester totals only, or periods and campuses with a new small-group design? | Per semester only, no filters. |
| Q3 | Who reads IPT's real page? | The PC manager read it once. Added 27 Dec: the reader reads it (B69; one week's page); an admin entry is the fallback. |
| Q4 | Legal texts and the ceiling | Amounts say "indicative" until the student has an answer on the ceiling. The privacy sentence and the contact with USJ legal are the student's. |
| Q5 | Cut the held-table calls, the snapshot download or the declared consumption? | Keep approve and reject. No snapshot download. No member-typed consumption. |

No new kind of personal data: every column above is in design 02, or is the steps table the student already accepted,
or is `bookings.price_counted`, a settlement mark that the booking's status already implied at the time.
No money moves and no paid service is added.

## 9. Where this file amends the designs

Dated lines added with this file: 02 §6.11.2 and §6.11.3 (the unique key, held rows), 03 §3.8 (the edit's price rule,
settlement, the invite and accept answers), 04 §7.4, §7.7.1 and §8.1, 06 §9.12 and §9.14. The divisor of §3.3 also
amends 03 §2 (`price_final_minor`) and 02 §6.3.3 (`trips.final_paid_seats`).

Owed in design 08, a rule file (its own critical pull request): PR-3 and AC-21 (§2.1's wording) and §14's rows for the
rate limits of §4.1.
