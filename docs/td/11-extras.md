# 11 · The extras

> Sources: the extras' designs (X1–X7, listed in 09 §10.8). Written at: each extra's mini-gate, which checks its TD section (B60, B67, B73, B77, B80, B88, B97), B105 (complete). Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

The brief is met by the core. The extras are planned after the core quality gate, one at a time, each behind its own `features.*` flag, which stays off until the extra's mini-gate passes (design 09 §10.8). **On main today no extra is switched on.** Some are partly or wholly built behind their flags; each section says which.

## How the flags stand

- The extra flags are rows of `app_settings`, seeded `false`, most of them in [`20261113100000_b11b_private_helpers.sql`](../../supabase/migrations/20261113100000_b11b_private_helpers.sql). They are read-only until their step opens them ([`20261222100000_b38a_live_switch_on.sql`](../../supabase/migrations/20261222100000_b38a_live_switch_on.sql)); so far `features.urgence` ([`20261225347600_b79_urgence_switch.sql`](../../supabase/migrations/20261225347600_b79_urgence_switch.sql)), `features.ratings` ([`20261225350200_b77_ratings_switch.sql`](../../supabase/migrations/20261225350200_b77_ratings_switch.sql)) and, among the comforts, `admin_stats`, `notification_preferences`, `offline_card` and `place_search` ([`20261225363200_b97_extras_switches.sql`](../../supabase/migrations/20261225363200_b97_extras_switches.sql)) have been. `features.live_traffic` is open too (`20261225367100_b64_live_traffic_switch.sql`).
- One more flag, `features.live_location`, is **not an extra**. Live location is part of the core; the flag is `true` and editable, so an admin can switch sharing off.
- The X2 traffic provider has no flag (`features.live_traffic` is only the See live traffic button, which opens Google Maps on the campus). The design governs it with a setting `traffic.provider`; that row does not exist yet, and the code always uses `none`.
- Why not enabled: the extras start only after the core quality gate (B55), and no mini-gate has passed ([steps.md](../steps.md)).

## X1 · Profile photo and car details

Flag `features.vehicles`. Partly built (B57, the console part of B59), switched off: the car tables and the eight category rows, the car calls, the My cars and Car form screens, the choice of car at publish, changing a ride's car on Edit trip, the car on the passenger's trip page, trip day and driver's card, the car in the emergency share details, and the cars (masked plate) on the console's member page. Not run on a phone. Not built: the full model list, the profile photo (B58: no upload, column or screen), photo removal in the console, and the vehicle review queue (with X3). The mini-gate record is [G-X1](../gates/G-X1.md). Design: 05 (M45 to M47), 08 §6.9, 04 §7.

## X2 · Traffic provider

The code always uses the `none` provider (the setting `traffic.provider` does not exist yet). Partly prepared, not built (steps B61 to B67): the Edge Functions call a provider interface, and only the `none` implementation exists ([`traffic-provider.ts`](../../supabase/functions/_shared/traffic-provider.ts), tested by `traffic-provider.test.ts`). Every ETA comes from the free model (OSRM time × time-of-day factors, [chapter 09](09-matching-maps-routing.md)). No Mapbox call is made. Design: 04 §3.6.

## X3 · Fair pricing and Impact USJ

Flag `features.pricing`. Partly built (B69, B70, B72), switched off: price tables and rules, the fuel price reader with its hourly job and a manual entry call, the seat price formula and price columns, the price choice at publish (database), Impact records and totals, and the Your impact screen. Not built: the other admin calls and the console price page, prices on trip edits, invites, acceptance, renewal and settlement, and the money figures of Impact. Design: 04 §7 and §8.

## X4 · Double-blind ratings and reliability counts on ride cards

Flag `features.ratings`, off; an admin can switch it on from the console ([`20261225350200_b77_ratings_switch.sql`](../../supabase/migrations/20261225350200_b77_ratings_switch.sql)), which waits for the gate. Built (B75, B76), not run on a phone; the mini-gate record is [G-X4](../gates/G-X4.md).

- **Data.** `ratings` ([`20261225347300_b75_ratings.sql`](../../supabase/migrations/20261225347300_b75_ratings.sql)): one row per rater per completed seat, hidden until both sides have rated; no member reads a row ([`20261225366100_b77_own_rating_totals.sql`](../../supabase/migrations/20261225366100_b77_own_rating_totals.sql), pgTAP `84-ratings`). The job `ratings-prompt` asks each side once ([`20261225347400_b75_ratings_prompt.sql`](../../supabase/migrations/20261225347400_b75_ratings_prompt.sql)).
- **What others see** ([`20261225348800_b76_card_ratings.sql`](../../supabase/migrations/20261225348800_b76_card_ratings.sql)): reliability counts, and a copy of the average and count that moves only when at least three more revealed ratings exist, so one person's stars cannot be read from a change (pgTAP `96-card-ratings`). Tags are never on a card. Known limit: two of a group of three may come from one person.
- **Screens.** M48 (rate), M49 (own figures), counts and averages on cards, counts on requests, and the console's member page. Design: 03 §3.13 and §3.14.

## X5 · Emergency screen (« Urgence »)

Flag `features.urgence`, off; an admin can switch it on from the console ([`20261225347600_b79_urgence_switch.sql`](../../supabase/migrations/20261225347600_b79_urgence_switch.sql)), which waits for the gate. Built (B79): the screen, its entry points, the numbers setting `urgence.numbers` and `get_trip_share_card`, which also names the car when `features.vehicles` is on ([`20261225352600_b57_share_card_car.sql`](../../supabase/migrations/20261225352600_b57_share_card_car.sql); pgTAP `87-urgence`, `88-urgence-switch-on`). The flow `e2e/maestro/e5/emergency.yaml` passed on the Android emulator on 26 Dec 2026, on a branch; never run on a phone or iOS. The mini-gate record is [G-X5](../gates/G-X5.md). Design: 05 M50, 03 §9.

## X6 · Wallet in « MODE TEST »

Flag `features.wallet`, off and read-only. Partly built (B82 to B85, B87) on Mon 28 Dec 2026: the ledger and test accounts, holds on a booking, release after arrival, the money rules for late cancellations, no-shows and late arrivals, the kill switch, the member reads and the app's wallet screens. It is for demo members only and no real money moves. Top up, withdraw, the MockWallet provider and the console's wallet pages are not built. Not run on a phone. What is left is listed in [G-X6](../gates/G-X6.md). Design: 03 §3.19, 08 §10.

## X7 · Comforts

Switched off. What is on `main` on Mon 28 Dec 2026, none of it run on a phone; the mini-gate record is [G-X7](../gates/G-X7.md) and the feature card [FS-32](../fs/FS-32-x7-comforts.md).

| Comfort                        | Flag                                   | On `main`                                                           | Where                                                                                                                                                                                                          |
| ------------------------------ | -------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saved rides and alerts         | `features.saved_searches` (read-only)  | database, matching job, app screens                                 | [`20261225354100_b91_saved_rides.sql`](../../supabase/migrations/20261225354100_b91_saved_rides.sql)                                                                                                           |
| Per-type notification settings | `features.notification_preferences`    | database and app                                                    | [`20261225352100_b93_notification_preferences.sql`](../../supabase/migrations/20261225352100_b93_notification_preferences.sql)                                                                                 |
| Place-name search              | `features.place_search`                | database and pin screen; town names not seeded                      | [`20261225355300_b94_place_search.sql`](../../supabase/migrations/20261225355300_b94_place_search.sql)                                                                                                         |
| Statistics page                | `features.admin_stats`                 | database and console page                                           | [`20261225353500_b95_admin_stats.sql`](../../supabase/migrations/20261225353500_b95_admin_stats.sql)                                                                                                           |
| Offline trip card              | `features.offline_card`                | app only, sealed store on the phone                                 | `apps/mobile/src/features/offline-card/`                                                                                                                                                                       |
| Group chat                     | `features.group_chat` (read-only)      | database, app screen, report of a line                              | [`20261225357300_b92_group_chat.sql`](../../supabase/migrations/20261225357300_b92_group_chat.sql), [`20261225359000_b92_group_messages.sql`](../../supabase/migrations/20261225359000_b92_group_messages.sql) |
| Instant booking                | `features.instant_booking` (read-only) | the driver's stored choice and the passenger's quote; nothing books | [`20261225359900_b90_instant_booking_choice.sql`](../../supabase/migrations/20261225359900_b90_instant_booking_choice.sql)                                                                                     |

While a comfort's flag is off, its database calls refuse or answer nothing; deleting one's own saved ride and switching instant booking off on one's own trip still work. A muted notification type skips only the push outbox row. Place search calls no geocoder. The statistics call returns no identifier. In role and kind breakdowns and for one campus it hides counts from 1 to 4, and the figures related to them, in the database; the totals for all campuses are exact when two or more campuses are open.

TODO(docs): one full sub-chapter for each extra that ships, at its mini-gate (B60, B67, B73, B77, B80, B88, B97).
