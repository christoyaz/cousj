# 08 · Realtime and notifications

> Sources: design 01 §10, §12; design 03 §3.20; generated (the notification catalogue, 09 §9.3). Written at: B51 (core), B105 (complete).
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## Channels

All channels are private Realtime broadcast channels. One SELECT policy on `realtime.messages` checks each topic prefix (latest form: `supabase/migrations/20261217210000_b38a_live_topic.sql`). The tenant is set to `private_only` (`infra/realtime/tenant.json`; `12-realtime.test.sql`, `49-live-topic.test.sql`, `tools/realtime/tenant.test.ts`).

| Topic               | Who may join                                           | Events                                                    | Used by the app                                                                                                                   |
| ------------------- | ------------------------------------------------------ | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `user:<uid>`        | that member                                            | `notification.created`, `account.changed`, `live.restart` | `notification.created` (bell and inbox), `live.restart` (driver). `account.changed` makes the app check the account's state again |
| `trip:<id>`         | the driver and booked passengers                       | `trip.updated`, `roster.changed`                          | trip and trip-day screens (`features/trip/useTripTopic.ts`)                                                                       |
| `conversation:<id>` | the two members                                        | `message.created`                                         | the chat screen                                                                                                                   |
| `live:<session>`    | the driver sends; confirmed or boarded passengers read | `pos` (from the driver's phone), `live.ended`             | trip day                                                                                                                          |

Database events go out through `private.broadcast`, which allows only the listed events per topic, checks each payload's keys and types, and refuses any coordinate key (`12-realtime.test.sql`). A payload holds ids and states only; the app reads the data again through an RPC. A broadcast can be lost, so the app also re-reads when it rejoins or comes back into view.

## The driver's position

This is the one message a client sends (policy `realtime_insert`). The `pos` payload is version 2, checked by `packages/schemas/src/live-pos.ts` on both sides: coordinates at 4 decimals, none while the car is still in the start zone. A position is a broadcast only and is never written to a table (`48-live-sessions.test.sql`). A session ends when the driver stops it, at arrival, cancel or interrupt, on a change of the passenger list (the app then starts a new session), when the kill switch `features.live_location` is turned off, or at its time cap (`trip-tick`).

Live ETAs are partly built (step B38b): while sharing, the driver's app asks `eta-live` every 60 s or 500 m and puts each stop's and the campus's arrival time in `pos` (`features/live/live-eta.ts`, `live-eta.test.ts`, `live-task.test.ts`). While the driver's position shows, that screen also tells the passenger that it is shown only for this trip and must not be recorded or shared (`PassengerDayRoute.test.tsx`). The passenger's trip-day screen moves the pickup range with their own stop's time and says "Running late" when the campus time passes the promise (`PassengerDayScreen.tsx`); the trip page, Home and search results keep planned times. The repository holds no record of live sharing seen on a device.

## Notifications

`private.emit` is the normal entry point (`create_report` and the block function write their own inbox row). In the event's own transaction it:

1. skips the person who caused the event, and recipients who blocked them;
2. writes one row in `public.notifications` (the in-app inbox, the source of truth), deduplicated by key;
3. broadcasts `notification.created`;
4. if the event pushes and the member has a token, writes one row in `private.notification_outbox`; low-priority pushes wait out the quiet hours (`notify.quiet_hours`, Beirut time).

```mermaid
sequenceDiagram
  participant DB as PostgreSQL
  participant F as notify-dispatch
  participant E as Expo Push
  DB->>DB: emit: inbox row and outbox row
  DB->>F: pg_net wake after commit
  F->>DB: svc.outbox_claim
  F->>E: generic message per token
  F->>DB: svc.outbox_mark
```

A push holds only a generic text, the event type, the notification id and an optional link (`supabase/functions/notify-dispatch/dispatch.test.ts`). The job `outbox-sweep` (every minute) wakes the function again for retries and resets stuck rows; `push-receipts` (every 15 minutes) removes tokens that Expo reports as gone. The provider sits behind an interface (`packages/push`), with a fake Expo server for tests.

The repository holds no record of a push received on a phone. The Android push credentials are described in [the runbook](../runbooks/push-credentials.md).

## Notification catalogue

[The generated catalogue](../generated/notifications.md) (`tools/docs/notifications.ts`) lists every event type of `private.push_catalogue` with its inbox title, lock-screen text and priority. The table below adds what it cannot: which of them something emits today.

| Family                    | Events in use today                                                                                                                                                                                                                                                                                                                                   | In the catalogue, not yet emitted |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Requests and invites      | `request.created/accepted/declined/cancelled/expired/withdrawn/auto_withdrawn`, `invite.created/accepted/declined/expired`                                                                                                                                                                                                                            | `request.needs_funds`             |
| Trips and series          | `trip.edited/route_changed/cancelled/started/materialised`, `series.holiday_skipped/conflict_skipped`, `series_booking.week_skipped`, `trip.holiday_prompt`, `trip.security_cancelled`, `series_booking.ended`                                                                                                                                        | none                              |
| Trip day                  | `reminder.t60/t15`, `driver.at_pickup`, `booking.cancelled_by_passenger/removed_by_driver/cancelled_by_system`, `arrival.recorded`, `noshow.marked`, `driver_no_show.reported`, `late_arrival.marked`, `contest.opened/resolved`, `live.started`, `booking.renewed`, `booking.renewal_skipped`, `booking.renewed_price_up` (only while pricing is on) | `booking.renewal_needs_funds`     |
| Chat, account, moderation | `message.new`, `export.ready`, `moderation.warned/suspended/banned/lifted`, `report.received/closed`, `content.removed`                                                                                                                                                                                                                               | none                              |
| Staff                     | `staff.admin_granted`, `staff.report_new`, `staff.report_escalated`, `staff.contest_new`, `staff.core_invariants_red`, `staff.fuel_price_failed`, `staff.settlement_failed`                                                                                                                                                                           | other `staff.*`                   |
| Extras                    | `rating.*`, and `wallet.released` and `wallet.refunded` while the test wallet is on, `wallet.disabled` when it is switched off with money held, `saved_search.match` while saved rides are on, `vehicle.review_decided` when staff decide a car review                                                                                                | the other `wallet.*`              |

## Reminders and jobs

`trip-tick` runs every minute. Its reminder step queues `reminder.t60` and `reminder.t15` for passengers with a confirmed seat (before pickup) and for drivers with at least one (before departure), with a 10-minute catch-up window and one row per person, trip and time (`private.job_enqueue_reminders`, `20261216235500_b34_reminders.sql`). The other jobs are in [chapter 05](05-domain-logic.md).
