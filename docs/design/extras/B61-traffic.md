# X2 · Traffic from our own data: design pass (B61)

Rewritten Sat 26 Dec 2026. The student wants X2, so B64, B66 and B67 stay on the plan. No outside traffic provider:
**nothing here is built until the student says yes to this page.** Where it differs from 04 §3.6, 05 M26 and M36,
06 §9.10 or DS-X2-1, those stay as written until that yes, and are then corrected in the pull request that builds
the part.

**As of Sat 2 Jan 2027:** the student has not said yes to this page, and one thing near it is built: on 27 Dec the
student's side chose a button that opens Google Maps' traffic layer on the trip's campus only (decisions log, B64),
behind `features.live_traffic`, off. Its privacy words were approved on 28 Dec
(`docs/sd/published/approved-words-28dec.md`, T). So part (c) below, with its route view, Waze, `traffic.own` and its
sentence, is only a proposal beyond that button, and build part 3 and question 1 are to be read that way. No
`traffic.*` setting row exists; the code always uses the provider `none`. Sizes, dates and "the wallet is being built"
are those of 26 Dec and are not re-estimated.

## Why no outside provider

Terms as read on 26 Dec 2026 by the person acting for the student (Mapbox Product Terms of 20 Oct 2026), and not
re-read here: Mapbox §2.9.1 allows only its own mobile SDKs in mobile apps (they send location data to Mapbox),
§2.10.1 forbids storing results, and §1.2.2 asks a paid licence for vehicle use. Google forbids use with a
non-Google map and asks for a billing card. The repo's study of 16 Oct 2026
(`docs/design/research/map-traffic-feasibility-2026-10-16.md`) had found the same main blocker.

## What the student gets

| | What a member sees | Where the number comes from |
| --- | --- | --- |
| a | "Times include about 12 min of usual traffic" on the trip page and the publish summary | Our time-of-day factors (04 §3.4) applied to the route's empty-road times |
| b | "Traffic to CST is slower than usual right now. You may be later than shown.", or "much slower", from one hour before departure | The pace of several CoUSJ drivers on a live trip to the same campus |
| c | A **Check traffic** button that opens Google Maps or Waze | Their live traffic, in their app |
| d | Nothing | The provider slot (`traffic.provider`) stays, set to `none` |

The times shown in the app already contain the usual traffic (`private.plan_stop_times` and the quote apply the
factors), so (a) says what is inside them and never adds to them. (b) is the only figure on top. The factors are
estimates, not measurements (04 §3.4 marks them as seeds to calibrate), so no screen calls (a) measured or live.

### a. Usual traffic

A new read, `get_trip_traffic(p_trip_id)`: it walks the trip's stops, applies `private.eta_leg_end` to each stored
`leg_duration_s` from `departure_at`, and returns the difference from the empty-road total (no dwell, no waiting). It
must not tell anyone more than `get_trip` does: a pending requester gets the figure for the driver's own two ends
(`base_duration_s`), and where `get_trip` hides the route the read returns nothing. It also returns nothing when a leg
time is missing or the route is stale. `trip-quote` returns the same figure for the publish summary. Under 3 minutes,
nothing is shown.

### b. Live pace

- The driver's phone measures the pace of the **last 10 minutes of driving** (time taken ÷ empty-road time). Today
  `features/live/live-eta.ts` keeps one average over the whole session, so this window is new code. While sharing,
  and only while `traffic.own_live` is on, the phone sends that **one number** with the session id
  (`report_live_pace`). No coordinate. The server accepts it only from the driver of an active session, at most once
  a minute, and only between 0.8 and 3.
- One row per live session, overwritten each time. A job every 5 minutes takes the rows of the last 10 minutes for
  each campus and direction and stores their median as the **one combined ratio**, only if at least
  `traffic.live_min_drivers` different drivers contributed (default and floor 3). Otherwise it **removes** the
  previous figure. A read ignores a figure older than 10 minutes. The job deletes pace rows older than 15 minutes.
- Members never get the number. `get_trip_traffic` turns it into a word: nothing, "slower than usual" (ratio at least
  1.15 × the factor of the hour) or "much slower than usual" (at least 1.4 ×).
- **What can still leak:** the median is always one driver's own number. Two drivers working together could report
  extreme values so that the figure becomes a third driver's pace. With the words instead of the number, they learn
  only whether that driver was slow, and no position. A higher minimum (5) makes the trick need more people.
- **ETAs and the pickup range do not change.** After 5 minutes each driver's own pace already drives them.
- **Honest limit:** with few members, 3 drivers live to one campus within 10 minutes will be rare outside the morning
  peak of a busy campus. Most of the time the line does not show. A campus is reached from several sides, so the
  figure is rough.

### c. Check traffic

A button on the trip page, and on Trip day before Start trip. It needs its own link builder and wording: the Navigate
one starts turn-by-turn from wherever the phone is and remembers the chosen app. This one opens a **view** of the
route: Google Maps with an origin and a destination and no auto-start (a passenger: own stop to campus, or campus to
own stop; a driver: their own two ends and stops), and Waze showing the far point without starting navigation (Waze
cannot show a route from another origin). No name is sent, and for a passenger no other member's point.

### d. Provider slot

`noneProvider` stays as it is. No `private.traffic_api_usage`, key, quota tile or Mapbox account. If an allowed
provider ever appears, 04 §3.6 applies again.

## Where this differs from the design

`traffic.*` settings are staff-only as designed (06 §9.10); the switches here must be readable by members. CLAUDE.md puts
X2 behind `traffic.provider`; this version needs its own switches. Both are corrected when the first part is built.

## Privacy

A driver's pace sent for other members is a new kind of data and a new use of live sharing, so it is the student's
decision. The current live-location text says the position is sent to the server to work out arrival times for the
booked passengers; it does not cover this.

Two sentences for the privacy notice, each published when its switch is turned on.

With `traffic.own` (a and c):

> **Traffic.** We use no outside traffic service. If you tap Check traffic, Google Maps or Waze receives the points of
> the route you open (for a passenger, your own stop and the campus), and their privacy rules apply.

With `traffic.own_live` (b), also added to the live-location text:

> While you share your position on a trip you drive, your phone also sends our server one number: how slow you have
> been driving compared with an empty road. It holds no position. We delete it from our database within about 20
> minutes; our backup copies may keep it as long as they keep everything else. Other members only see whether traffic
> to a campus is slower than usual, worked out from at least 3 drivers.

Leaving the pace rows out of backups instead would mean changing the nightly backup, the copy taken before each
update, the copy taken before a restore, and the restore drill's row counts. Not worth it for one short-lived number.

## Build parts, in order

Two switches, both off: `traffic.own` (a and c) and `traffic.own_live` (b), plus `traffic.live_min_drivers`. Sizes
are estimates of changed lines. "Critical" means two review rounds.

| # | Step | Part and main files | Lines | Waits for |
| --- | --- | --- | --- | --- |
| 1 | B64 | Usual traffic: `get_trip_traffic`, `traffic.own`, matrices, pgTAP, schema, api-client, the M26 line, `en.json`. Critical | 450 | The student's yes |
| 2 | B64 | The same figure on the publish summary: `trip-quote`, its schema (app accepts the field first), the screen. Critical | 250 | 1 |
| 3 | B64 | Check traffic: a new link builder beside `navigate.ts`, its sheet, the trip page and Trip day | 300 | 1 |
| 4 | B64 | Privacy sentence for a and c, next notice version. **The student approves the text** | 60 | 3; before `traffic.own` is on |
| 5 | B64 | Live pace server: pace table, `report_live_pace`, the snapshot and purge job, `traffic.own_live` and the minimum, inventory, matrices, pgTAP; `get_trip_traffic` gains the word. Critical | 500 | 1 |
| 6 | B64 | Phone: the 10-minute window, sending it, the line on M26 and M36. Critical (live location) | 350 | 5 |
| 7 | B64 | Privacy and live-location texts for b; drivers accept the new version with the built re-ask. **The student approves the text**. Critical | 150 | 6; before `traffic.own_live` is on |
| 8 | B66 | Console: seed the `traffic.*` rows and add labels and range rules in App settings | 80 | 5 |
| 9 | B67 | Mini-gate: core suite green, no new coordinate stored or sent (test), under the minimum shows nothing (test), `deps/g-x2`, docs, clip. The `v0.5.0` tag is the student's | 150 | 1 to 8 |

About 2,300 lines in 9 pull requests, 6 of them critical. **Smaller X2 (a and c):** parts 1 to 4, 8 and 9, about
1,250 lines in 6 pull requests.

**Time:** the feature stop is Mon 4 Jan, and the wallet is being built in the same days. Parts 1 to 4 fit more easily.
(b) is the part most likely to miss it.

## For the student

1. **Build X2?** Recommended: a and c now (the smaller X2). Add b only if a warning that rarely shows is worth a new
   kind of data, drivers accepting a new text, and about 1,000 more lines before 4 Jan.
2. **If b: the pace number and both texts.** Recommended: accept the sentences, and ask drivers to accept the new
   live-location version, because today's text does not cover this use.
3. **If b: how many drivers at least?** Recommended: 3. With 5 the trick above is harder, but the line almost never
   shows.
4. **What B66 and B67 become:** no quota tile and no key, only settings labels and a gate without the 80 % banner.
   Recommended: accept.
5. **Demo scene DS-X2-1** must be reworded: it shows the usual-traffic line and Check traffic; the live line needs 3
   cars at once, so it is told, not shown. Recommended: accept.
