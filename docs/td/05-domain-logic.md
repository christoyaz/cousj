# 05 · Domain logic

> Sources: design 03. Written at: B51 (core), B105 (complete); a PR that changes a state updates its state-machine section (09 §3.6). Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

The rules live in PostgreSQL functions; the app only asks. The design is [03](../design/03-domain-logic.md). This chapter describes what the migrations do.

## State machines

Allowed moves are held in `private.check_transition`, enforced by a trigger on `trips`, `trip_stops`, `ride_requests`, `bookings`, `reports`, `trip_series`, `series_bookings` and `data_exports` (latest version: `20261224211000_b37_series_bookings.sql`). Any other move raises `invalid_state`. `passenger_requests` and `disputes` have no such trigger; their functions check the state.

### Trip

```mermaid
stateDiagram-v2
  [*] --> scheduled
  scheduled --> boarding: T-15 with a booking
  scheduled --> in_progress: start
  boarding --> in_progress: start or departure time
  scheduled --> lapsed: departure, no booking
  boarding --> lapsed
  scheduled --> cancelled
  boarding --> cancelled
  in_progress --> arrived: arrival or auto-close
  in_progress --> cancelled: interrupted
  arrived --> completed: contest window over
```

A trip is completed only when the contest window has passed, no booking is still open, and no dispute is open or reliability record pending.

### Booking

| From                               | To                                                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| confirmed                          | boarded, completed, no_show, driver_no_show, disputed, cancelled_by_passenger, cancelled_by_driver, cancelled_by_system |
| boarded                            | completed, disputed, cancelled_by_driver, cancelled_by_system                                                           |
| no_show, driver_no_show, completed | disputed                                                                                                                |
| disputed                           | completed, no_show, driver_no_show, cancelled_by_system                                                                 |

### Requests and others

| Object                 | Moves                                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ride request or invite | pending → accepted, declined, withdrawn, expired or cancelled                                                                                           |
| Passenger request pin  | open → matched, cancelled or expired                                                                                                                    |
| Trip stop              | pending → done or removed                                                                                                                               |
| Trip series            | active ↔ paused; active or paused → ended                                                                                                               |
| Report                 | open → in_review or dismissed; in_review → open, actioned, dismissed or escalated; escalated → actioned or dismissed; actioned or dismissed → in_review |
| Dispute                | open → decided or withdrawn                                                                                                                             |
| Data export            | requested → building or failed; building → ready or failed; ready → expired                                                                             |

A suspension pauses a series and a ban ends it; it also ends when its end date passes. An account deletion request ends all of the member's series. The driver can pause, resume or end one of their own series with `pause_trip_series`, `resume_trip_series` and `end_trip_series` (of these the app calls only the last, from the cancel sheet; `supabase/migrations/20261222670000_b29_series_manage.sql`, `supabase/tests/database/80-series-manage.test.sql`). Pausing and ending can also cancel the trips not yet departed, under the late-cancellation rules, with one push per recipient for the whole action. Resuming needs a driver with the current live-location consent and creates the dates inside the publish horizon. Weekly seats on a series are built ([FS-13](../fs/FS-13-weekly-bookings.md)): a standing seat is booked on each new date and follows the series when it pauses, resumes or ends. Edit trip changes a series with `update_trip_series` ("Every Monday"). Skipping or restoring one date (`skip_series_date`, `restore_series_date`) has no screen. The `weekly` and `series_future` scopes of `cancel_trip` are refused.

## Jobs

pg_cron schedules are in UTC. Each job takes its time as a parameter (`p_now`), so tests choose the clock.

| Job                  | Schedule         | Does                                                                                                                                                       |
| -------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trip-tick`          | every minute     | Advances trips, expires requests, queues reminders, closes contest windows, completes trips, stops expired live sessions; each part in its own error block |
| `outbox-sweep`       | every minute     | Wakes the sender for due notifications and retries stuck ones                                                                                              |
| `auto-close`         | every 5 minutes  | Closes a trip still in progress 2 hours after its planned arrival. The arrival reminder is not built (step B38)                                            |
| `moderation-expiry`  | every 5 minutes  | Ends suspensions whose time is over                                                                                                                        |
| `push-receipts`      | every 15 minutes | Reads push receipts and drops dead tokens                                                                                                                  |
| `materialise-series` | hourly           | Creates the dates of weekly trips inside the publish horizon                                                                                               |
| `export-sweep`       | hourly           | Removes export files that are no longer needed                                                                                                             |
| `fuel-price-fetch`   | hourly           | Wakes the reader of the fuel price page, by day and only while `features.pricing` is on (extra X3, off)                                                    |
| `complete-deletions` | every 10 minutes | Completes account deletions that are ready                                                                                                                 |
| `route-retry`        | every 10 minutes | Wakes the route recompute sweep while a future trip's route is stale, estimated or on an old map dataset                                                   |
| `dst-reanchor`       | 01:45 UTC        | Keeps each repeating trip at its Beirut time after a clock-rule change                                                                                     |
| `core-invariants`    | 02:15 UTC        | Checks data invariants                                                                                                                                     |
| `impact-steps`       | 00:25 UTC        | Publishes the next step of USJ's Impact totals (extra X3)                                                                                                  |
| `ratings-prompt`     | every 5 minutes  | Asks each side of a completed seat for a rating once, while `features.ratings` is on (extra X4, off)                                                       |
| `release-due`        | every minute     | Releases or returns the held test money of seats that ended (extra X6, off)                                                                                |
| `wallet-invariants`  | 01:20 UTC        | Checks the test wallet's ledger; a break makes the run fail, which `ops-health` reports (extra X6)                                                         |
| `saved-search-match` | every 5 minutes  | Tells members of new rides that match a saved one, while `features.saved_searches` is on (X7, off)                                                         |
| `media-sweep`        | every 5 minutes  | Wakes the photo sweeper when a photo is due for deletion (extra X1)                                                                                        |
| `privacy-retention`  | 00:15 UTC        | See [04 · Retention](04-data-model.md#retention)                                                                                                           |

Every job records its runs, also while its extra is off, so `ops-health` can tell a stale one.

## Time rules

- Instants are stored as `timestamptz`. No rule depends on the session time zone.
- Local dates and times are computed in `Asia/Beirut`, for example series times, "today" and daily rate-limit windows.
- A wall time becomes an instant with `(date + time) at time zone 'Asia/Beirut'`, never by adding days to an instant.

| Rule (setting)                                      | Default                                                 |
| --------------------------------------------------- | ------------------------------------------------------- |
| Publish horizon; minimum lead to publish            | 7 days; 30 minutes                                      |
| Local departure and arrival window                  | 05:00 to 22:59                                          |
| Boarding opens before departure                     | 15 minutes                                              |
| Request expiry                                      | 12 hours, and at the latest 15 minutes before departure |
| Late cancellation: passenger; driver                | under 2 hours; under 12 hours before departure          |
| Contest window                                      | 24 hours                                                |
| Auto-close after planned arrival                    | 2 hours                                                 |
| Chat read-only after the trip; after a cancellation | 7 days; 2 hours                                         |

The values are rows of `app_settings`; see [12 · Settings and administration](12-settings-and-administration.md).

## Concurrency

Isolation is PostgreSQL's default, read committed. Functions take explicit row locks and per-member advisory locks in the order of [design 03 §1.8](../design/03-domain-logic.md) (series, trips, members, requests, bookings, then later tables). Jobs pick work with `FOR UPDATE SKIP LOCKED` and re-check the state. Exclusion constraints stop overlapping trips and bookings, reported as `booking_conflict`.

## Idempotency

| Case                                                                                                 | Mechanism                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A repeated tap or network retry (publish, request, invite, accept, cancel, report, block and others) | The client sends one UUID per intent. `private.idem_begin` and `idem_finish` store the response in the same transaction and return it on replay; the same key with other arguments is `idempotency_key_reused`. Keys are kept 7 days |
| Trip-day events (boarding, absence, arrival)                                                         | A client event id, so a replay has no second effect                                                                                                                                                                                  |
| Two devices editing one trip                                                                         | The expected `edit_seq`; a mismatch is `version_conflict`                                                                                                                                                                            |
| Notifications                                                                                        | A dedupe key on each outbox row                                                                                                                                                                                                      |

A call that raises an error rolls back its key, so the same key can be used again.

## Rate limits

`private.rl_hit(action, subject, limit, window)` counts hits in `private.rate_limit_counters` and raises `rate_limited` with `retry_after_s`. Day-long windows start at Beirut midnight. Caddy adds per-IP limits in front ([03](03-environments-and-configuration.md#staging)).

## Error model

A function raises `errcode = 'PTxxx'`, a stable `message` code, a JSON `detail` and `hint = 'errors.<code>'`. PostgREST turns `PTxxx` into HTTP status `xxx`. The client reads only catalogued codes; anything else becomes `unknown`, so no internal message reaches the screen (`packages/schemas/src/rpc-error.ts`). `tools/checks/error-catalogue.test.ts` checks that the migrations, the catalogue and the English strings agree.

| HTTP | Codes                                                                                                                                                                                                 |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400  | `invalid_input`, `horizon_exceeded`, `promise_impossible`, `pin_out_of_area`, `gate_too_far`                                                                                                          |
| 401  | `reauth_required`                                                                                                                                                                                     |
| 403  | `account_inactive`, `driver_attestation_required`, `forbidden`, `involved_party`, `self_action_forbidden`, `setting_not_editable`, `mfa_required`                                                     |
| 404  | `not_found` (also for objects the caller may not see)                                                                                                                                                 |
| 409  | `invalid_state`, `booking_conflict`, `duplicate_request`, `trip_full`, `seat_unavailable`, `route_changed`, `quote_expired`, `version_conflict`, `too_early`, `too_late`, and others in the catalogue |
| 422  | `idempotency_key_reused`                                                                                                                                                                              |
| 429  | `rate_limited`                                                                                                                                                                                        |

Edge Functions answer in the same shape and add `pin_off_road`, `route_too_short` and `upstream_timeout`. Each function's codes are listed with the API in [06](06-api.md).
