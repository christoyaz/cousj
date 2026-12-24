# X3, prices and impact: what is still to build (B68 design pass)

Written Thu 24 Dec 2026 for B69 to B73. It covers only what designs 02 to 06 and 08 leave open, or what the built
core and the X3 branches have changed. The designs stay the source for everything else: the formula and golden
values (04 §7), Impact USJ (04 §8), the tables (02 §6.11), the screens (05 M19, M23, M27, M57, M15b) and the console
(06 §9.12 to §9.14). Where this file and one of those disagree on a point below, this file says so and why. The
as-built lines of the X3 branches stay on those branches.

## 1. Where X3 stands

| Part | Where | State |
| --- | --- | --- |
| Price tables, `pricing_settings`, snapshot bucket | `step/B69-price-tables`, `step/B69-price-settings` | built, not on `main` |
| IPT reader, `svc.ingest_fuel_price`, hourly job | `step/B69-fuel-fetch` | built against a synthetic page |
| `private.seat_price_for`, `private.peak_applies` | `step/B70-seat-price` | built (part 1) |
| Impact records, own figures, USJ totals in steps | `step/B72-impact-records`, `-mine`, `-totals` | built |
| M15b "Your impact" and the Profile row | `step/B72-impact-app` | built, own figures only |
| Car tables and car calls (X1) | `step/b57-*` | being built |
| Admin price calls, C12, price wiring, B71, C13, C14, gate | none | designed below |

## 2. B69: what is left

### 2.1 Admin calls

Every call is `security definer`, starts with `private.require_staff('admin')`, takes a reason of 1 to 500 clean
characters when it writes, and writes one audit row. None takes a timestamp from the client.

| Call | Does | Audit action |
| --- | --- | --- |
| `admin_list_fuel_prices(p_before date, p_limit int)` | weeks, newest first (every status, decider's name, reason, notes), plus `health`: last good fetch, last failure, `stale` (over 7 days) | |
| `admin_enter_fuel_price(p_grade, p_price_lbp_per_20l, p_effective_on, p_source_url, p_decision_no, p_reason)` | the manual override; the same hard checks as the reader (one SQL function, called by both), the other grades read from the latest approved rows; supersedes the approved row of that grade and date, then inserts `source = 'admin'` as approved | `fuel_price.enter` |
| `admin_list_electricity_prices()`, `admin_set_electricity_price(p_period_month, p_tier, p_price_lbp_per_kwh, p_source_url, p_reason)` | as 02 §6.11.4; a month in the future is refused | `electricity_price.set` |
| `admin_list_fx_rates()`, `admin_set_fx_rate(p_rate, p_effective_on, p_source_url, p_reason)` | approved on entry; a date in the future is refused | `fx_rate.set` |
| `admin_get_pricing_settings()` | the version in force, with the hidden cap and its source, and the frozen row | |
| `admin_publish_pricing_settings(p_body jsonb, p_expected_version int, p_reason)` | a new version from a closed list of keys, with 06 §9.12's bounds; `effective_from = now()` always; a `frozen_fuel_price_id` must be approved and of `fuel_grade_default`; a stale version is `version_conflict` | `pricing_settings.publish` |
| `admin_preview_seat_share(p_body jsonb, p_sample jsonb)` | runs the production formula with the draft rules | |

- **`admin_approve_fuel_price` and `admin_reject_fuel_price` are not built.** The reader approves or refuses a table
  whole (S0-139), so no `pending` row exists for them to act on, and `rejected` is final. The manual override is
  `admin_enter_fuel_price`. This also makes stale: `staff.fuel_price_pending` (only `staff.fuel_price_failed` is
  sent), 04 §7.10's "approve a pending table" clip, and 08 PR-3's "every new value waits for an admin approval".
- **A second correction of one date** is refused, since `(grade, effective_on, source)` is unique. The admin enters
  it under the next day's date.
- **An admin entry's `raw_sha256`** is the hash of the entry's own canonical text (grade, price, date, URL), since no
  page was read. `source = 'admin'` says so.
- **The preview** needs the formula to take its rules as an argument. `private.seat_price_for` gains
  `p_rules public.pricing_settings default null` (null reads the version in force). Do it on the B70 branch before
  it lands, or in a later migration that drops the old signature.

### 2.2 Page C12 (`/pricing`, admin)

The S13-Ops board: tabs Fuel, Electricity, Exchange rate, Cost-share rules.

- **Fuel:** the price in use with its date, then past weeks, read only. A badge: "Up to date", "Older than 7 days" or
  "Fetch failed since {{date}}". One button, "Enter a price", opens the form of the manual override.
- **Electricity, Exchange rate:** the history and one form each. Electricity warns after 45 days without a new month.
- **Cost-share rules:** 06 §9.12's fields, the preview under them, "Freeze prices" as the frozen-row select, one save
  with a reason.
- No snapshot download in v1: it would need a storage policy on `fuel-snapshots`. The copy stays as evidence.

### 2.3 Before the flag can go on

1. **A real IPT page is read** from a place that can reach it, saved, and replaces the synthetic fixture (the parser
   may refuse the real shape; that is the safe failure). This gives the first fuel table. Without it, the demo and the
   gate use an admin entry with its cited source (§7).
2. Snapshot retention: the retention job deletes objects in `fuel-snapshots` over 13 months old.
3. The User-Agent's contact address (the student's, already asked).

## 3. B70 part 2: after the car tables (B57)

### 3.1 Columns

Nothing is added before something writes it (B70's decision).

| Table | New columns |
| --- | --- |
| `trips`, `trip_series` | `price_mode` (default `auto`), `price_cap_minor` |
| `trips` | `peak_applied`, `final_paid_seats` |
| `ride_requests` | `price_seen_minor` |
| `bookings` | `price_locked_minor`, `price_final_minor`, `pricing_settings_version`, `fuel_price_id`, `electricity_price_id`, `fx_rate_id` |

02's four row-id columns on `trips` are not added: the booking holds the frozen rows. `vehicles.declared_l_per_100km`
is not built: M47 has no such field, and no screen may take a typed consumption (PR-2). Each column gets its
inventory row and matrix cells; a member reads its own booking's amounts only as 02 §5.3 allows the booking.

### 3.2 The two price functions

- `private.seat_price(p_trip_id, p_passengers, p_at, p_booking_id uuid default null)` reads the trip (distance,
  `peak_applied`, mode, cap) and its car's model, and calls `seat_price_for`.
  - Pending review: until B71, a category fallback model (`is_category_default`); after it,
    `vehicles.review_status = 'pending'`.
  - A car with `review_status = 'rejected'` gives 0, `breakdown.unavailable = 'vehicle_rejected'`.
  - **With `p_booking_id`** it prices from the rows named on the booking (approved or superseded), not from the rows in
    force. This is how settlement is deterministic (B70 review L1). It replaces 04 §7.4's `p_at => arrived_at`.
    `seat_price_for` gains the four row ids as optional arguments.
- The car's distance, consumption and the driver's choice are always the trip's current ones; `least(locked, …)` keeps
  an accepted seat from rising.

### 3.3 Wiring: triggers first

Several branches have re-created a function from older text and lost work. So the amounts are written by triggers
wherever one can do it, and only a function whose arguments or answer change is re-created, from `main`'s newest text,
with the two texts compared in its critique.

| Moment | How |
| --- | --- |
| Request or invite | before insert on `ride_requests` with a trip: `price_seen = seat_price(active seats + 1)` |
| Acceptance, instant booking | before insert on `bookings`: `price_locked = least(request's price_seen, seat_price(active seats + 1))`, and the row ids used |
| Weekly renewal | the same trigger (no request: locked = today's price). If it is higher than the last locked price of that passenger on that series: `free_cancel_until = departure_at` and `booking.renewed_price_up` |
| Publish, series materialise | `publish_trip` accepts `p_price_mode` and `p_price_cap_minor` (it refuses them today); `peak_applied = private.peak_applies(...)`; materialised trips copy the series' two columns and compute their own `peak_applied` |
| Edit | `update_trip` and `update_trip_series` accept the two patch keys; a time or pin change recomputes `peak_applied`; then each active booking takes `least(locked, seat_price(active))` (03 §3.8) |
| `price_changed` | `create_ride_request` accepts `p_expected_price_minor` (it refuses it today) and answers `price_seen_minor` |
| Settlement | a **deferred** constraint trigger on `trips` when the status becomes `arrived` (so every seat of the same transaction is final): set `final_paid_seats` once, the count of `completed` and `no_show` seats, then `price_final = least(locked, seat_price(final_paid_seats, p_booking_id))` on those seats |
| Late cancel fee | `private.late_cancel_fee(p_booking_id)` (03 §2), tested with L1; nothing stores or shows it before X6, since no money moves |

- A lowered price is checked at publish and edit: `100 <= cap <= seat_price(1)`, a multiple of the rounding step, else
  `invalid_input` (04 §7.9). Below US$1.00 only `free` is offered.
- With `features.pricing` on, a trip that is not `free` needs the caller's own, live, non-rejected car
  (`vehicle_required`), and `publish_trip` takes the caller's lock before reading it (B57's note).
- **Null and zero:** with the flag off, or an input missing, the triggers store 0, so a seat accepted as free stays
  free. A null from before the columns existed is read as 0, never skipped: `least` ignores nulls and would price it.
- Tests: G1 to G14, L1 to L7, T-PRC-01 to 06, PT-PRICE-01 to 03, one test per row of the table (a weekly renewal and
  an invite included), and settlement run twice after a newer table.

Cut into: (a) columns, `seat_price`, the request and booking triggers; (b) publish, series and edit; (c) settlement
and the fee.

## 4. B71: the price in the app, and the car review

### 4.1 Reads

Two member calls instead of re-creating `search_trips`, `get_trip` and `list_my_trips`:

- `get_trip_prices(p_trip_ids uuid[])`, at most 50, rate limited. One row per trip the caller may see: `trip_id`,
  `state` (`priced` | `free` | `unavailable`), `per_seat_minor`, `per_seat_lbp` (server computed, down to 1,000),
  and `my_locked_minor` when the caller holds a seat or a request. May see: the driver, a linked passenger or invitee,
  or, for a scheduled trip still to leave, any active member with no block between the two. Other ids are left out.
- `get_trip_price_breakdown(p_trip_id)`, same rule: `seat_price`'s breakdown plus the car's model, year and source,
  and the fuel row's source and date. Never the ceiling.
- `preview_seat_share(p_route_quote_id, p_vehicle_id, p_departure_at)` for M19 before publishing: the caller's own
  publish quote and own car; amount and breakdown for 1 passenger. The client sends no price and no consumption.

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

- Columns `vehicles.review_status`, `review_reasons`, `reviewed_by`, `reviewed_at` (02 §6.11.2). A trigger on
  `vehicles` sets `pending` with `category_fallback` when a fallback model is chosen (S0-139: the only reason), so
  `upsert_vehicle` is not re-created.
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
   8.0; the detour from the driver's car; `money_saved_minor` from the booking's `fuel_price_id` and `fx_rate_id`;
   `method_version` 2. Old records are never recomputed. The "How is this calculated?" lines change with it, and the
   footer becomes "Estimated from each ride's distance and car." (S0-130).
3. **C14, Impact block** (below).

No Home figure: Impact is on Profile only (S0-87).

### 5.1 C14 (`/stats`), which had no artboard

```
Stats
Impact USJ · this semester (since 1 Sep 2026) · published up to 27 Dec
[ Rides 42 ] [ Km shared 610 ] [ CO₂ avoided 96 kg, estimate ] [ Money saved US$38 ]
How it's calculated  ▸  method version, factors, sources
```

`admin_stats` (admin, 06 §10) returns, for X3, exactly `private.impact_community(now())` and the closed day, so the
app's figure and the console's are equal by construction (06 §9.14's acceptance). Money with any unpriced ride, and
everything before the first step: "Not available yet". X7 adds the operational tables to the same page.

**Waits for the student (§8, Q2):** 06 §9.14 also gives period presets and a campus filter. A free date range lets two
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
  then `private.job_close_impact_steps(p_now)`: a step needs 5 other passengers for each member who knows a trip, and
  never closes on one driver's trips.

### 7.2 DS-X3-2

The scene expects all-of-USJ figures and "from each ride's distance and car". The built page has neither.

| Option | What | Cost |
| --- | --- | --- |
| A, recommended | build §5 items 1 and 2; the script stays | one app part, one migration after B57 and B70 |
| B | build item 1 only and change the script's sentence to "from each ride's distance" (the student's) | one app part |
| C | keep the script and show neither | the scene stays "not met" |

A is recommended: both are already designed, and the sentence becomes true. Saying "and car" before item 2 is not an
option.

### 7.3 B73

In order: B69 to B72 on `main`; a migration makes `features.pricing` editable (as B38a did for live location) and an
admin turns it on in staging; G1 and G2 reproduced on staging with `admin_preview_seat_share`; `e3-01`
(`e3/price-lower-free.yaml`: suggestion, lower, no raise, breakdown, "Your impact" with the USJ totals); C12 and C13
Playwright and axe; core suite; UG, TD and SD sections; clip; remaining-work note. The tag `v0.6.0` is the student's.

## 8. Questions for the student

| # | Question | Recommended |
| --- | --- | --- |
| Q1 | DS-X3-2: build the missing parts, or change the scene? | build (§7.2 A) |
| Q2 | C14's Impact block: the published semester totals only, or periods and campuses with a new small-group design? | semester only for the competition |
| Q3 | Who reads IPT's real page, and may the demo show an admin-entered table if nobody can? | a PC session reads it; else the admin entry, and M57's line changes in the script |
| Q4 | Legal texts: does the privacy notice mention Impact USJ and the cost share, and does USJ's legal service confirm the ceiling (02 DQ-1)? | add one notice line each; ask USJ, keep "indicative" wording meanwhile |

No new kind of personal data: every column above is in design 02, or is the steps table the student already accepted.
No money moves and no paid service is added.
