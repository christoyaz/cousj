# X2 · Traffic from our own data: design pass (B61)

Rewritten Sat 26 Dec 2026. The student wants X2, so B64, B66 and B67 stay on the plan. No outside traffic provider:
**nothing here is built until the student says yes to this page.** Where it differs from 04 §3.6, 05 M26 and M36,
06 §9.10 or DS-X2-1, those stay as written until that yes, and are then corrected in the pull request that builds
the part.

## Why no outside provider

Terms as read on 26 Dec 2026 by the person acting for the student (Mapbox Product Terms of 20 Oct 2026), and not
re-read here: Mapbox §2.9.1 allows only its own mobile SDKs in mobile apps (they send location data to Mapbox),
§2.10.1 forbids storing results, and §1.2.2 asks a paid licence for vehicle use. Google forbids use with a
non-Google map and asks for a billing card. The repo's study of 16 Oct 2026
(`docs/design/research/map-traffic-feasibility-2026-10-16.md`) had found the same main blocker.

## What the student gets

| | What a member sees | Where the number comes from |
| --- | --- | --- |
| a | "Usual traffic at this hour: about 12 min extra" on the trip page and the publish summary | Our time-of-day factors (04 §3.4) applied to the route's empty-road times |
| b | "Slower than usual to CST right now: about 6 min more", from one hour before departure | The pace of several CoUSJ drivers on a live trip to the same campus |
| c | A **Check traffic** button that opens Google Maps or Waze | Their live traffic, in their app |
| d | Nothing | The provider slot (`traffic.provider`) stays, set to `none` |

The factors are estimates, not measurements (04 §3.4 marks them as seeds to calibrate), so the screens never call
(a) measured or live.

### a. Usual traffic

A new read, `get_trip_traffic(p_trip_id)`, for people linked to the trip (same rule as `get_trip`): it walks the
trip's stops, applies `private.eta_leg_end` to each stored `leg_duration_s` from `departure_at`, and returns the
difference from the empty-road total (no dwell, no waiting). `trip-quote` returns the same figure for the publish
summary. Under 3 minutes, nothing is shown.

### b. Live pace

- The driver's phone already measures its pace (time taken ÷ empty-road time, after 5 minutes of driving, kept
  between 0.8 and 3; `features/live/live-eta.ts`). While sharing, and only while `traffic.own_live` is on, it sends
  that **one number** with the session id (`report_live_pace`, driver of an active session only). No coordinate.
- One row per live session, overwritten each time. A job every 5 minutes takes the rows of the last 10 minutes for
  each campus and direction and stores their median, rounded to one decimal, **only if at least 3 different drivers
  contributed**. The job also deletes pace rows older than 15 minutes.
- Members see only that combined figure, through `get_trip_traffic`, and only as minutes, when it adds 5 minutes or
  more to the usual figure. A snapshot every 5 minutes, not a sum computed on request, so one car cannot be singled
  out by asking again as cars join and leave. A driver who is one of exactly 3 learns little: a rounded middle value.
- **ETAs and the pickup range do not change.** After 5 minutes each driver's own pace already drives them, and a new
  ETA source would break the strict parser of older app builds. (b) is a warning line, nothing more.
- **Honest limit:** with few members, 3 drivers live to one campus within 10 minutes will be rare outside the morning
  peak of a busy campus. Most of the time the line does not show. A campus is reached from several sides, so the
  figure is rough.

### c. Check traffic

A button on the trip page (and on Trip day before Start trip) opens the existing map-app sheet (`navigate.ts`).
A passenger's link holds only their own stop and the campus; a driver's holds what Navigate already sends. No other
member's name, and for a passenger no other member's point. Waze takes one point: the campus, or home from campus
(the member's own stop).

### d. Provider slot

`noneProvider` stays as it is. No `private.traffic_api_usage`, key, quota tile or Mapbox account. If an allowed
provider ever appears, 04 §3.6 applies again.

## Privacy

This adds a new kind of data (a driver's pace), so it is the student's decision. Proposed sentence for the privacy
notice, published before `traffic.own_live` is switched on:

> **Traffic.** While you share your position on a trip you drive, your phone also sends our server one number: how
> fast or slow you have been driving compared with an empty road. It holds no position. We delete it within about
> 20 minutes. Others only see one combined figure for a campus and direction, and only when at least 3 drivers
> contributed. We use no outside traffic service; if you open Google Maps or Waze from CoUSJ, they receive the points
> of that route and their own privacy rules apply.

"Within about 20 minutes" is only true if backups leave the pace table's rows out; that is part 4. The existing line
"No traffic, price, payment or advertising service receives your data today" stays true. No new consent is proposed:
the number holds no position and drivers already consent to live sharing.

## Build parts, in order

Two switches, both off: `traffic.own` (a and c) and `traffic.own_live` (b), readable by members; `traffic.own_live`
cannot be set below 3 drivers. Sizes are estimates of changed lines. "Critical" means two review rounds.

| # | Step | Part and main files | Lines | Waits for |
| --- | --- | --- | --- | --- |
| 1 | B64 | Usual traffic: `get_trip_traffic`, `traffic.own`, matrices, pgTAP, schema, api-client, M26 line, `en.json`. Critical | 450 | The student's yes |
| 2 | B64 | The same figure on the publish summary: `trip-quote`, its schema (app accepts the field first), the summary screen. Critical | 250 | 1 |
| 3 | B64 | Check traffic button: `navigate.ts`, `NavigateSheet.tsx`, the trip page and Trip day | 200 | 1 |
| 4 | B64 | Keep pace rows out of backups: the backup script under `infra/scripts/`. Critical, lands alone | 40 | 1 |
| 5 | B64 | Live pace server: pace table, `report_live_pace`, the snapshot and purge job, `traffic.own_live`, inventory, matrices, pgTAP; `get_trip_traffic` gains the live figure. Critical | 500 | 4 |
| 6 | B64 | Phone: report the pace from the live task, show the line on M26 and M36. Critical (live location) | 300 | 5 |
| 7 | B66 | Console: the `traffic.*` rows already appear in App settings; add their labels and the range rule | 80 | 5 |
| 8 | B64 | Privacy notice, next version, with the sentence above. **The student approves the text** | 60 | 6; before anyone switches `traffic.own_live` on |
| 9 | B67 | Mini-gate: core suite green, no coordinate stored or sent beyond what exists (test), fewer than 3 drivers shows nothing (test), `deps/g-x2`, docs, clip. The `v0.5.0` tag is the student's | 150 | 1 to 8 |

About 2,000 lines in 9 pull requests. Parts 1 to 3 are useful on their own if (b) is ever dropped.

## For the student

1. **Build X2 as above?** Recommended: yes for a and c. For b, yes only if the warning that rarely shows is worth
   the new data and about 850 lines; a smaller X2 is a and c (about 900 lines).
2. **The pace number and its privacy sentence** (only with b). Recommended: accept, with no new consent.
3. **What B66 and B67 become:** no quota tile and no key, only settings labels and a gate without the 80 % banner.
   Recommended: accept.
4. **Demo scene DS-X2-1** must be reworded: it shows the usual-traffic line and Check traffic; the live line needs 3
   cars at once, so it is told, not shown. Recommended: accept.
