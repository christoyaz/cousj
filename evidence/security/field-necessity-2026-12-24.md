# S-06: is each stored field needed? Check of Thu 24 Dec 2026

Scope: `docs/data-inventory.yaml` at `main` commit `a557033bc` that day, 515 entries; local stack with its
migrations. The three entries `main` gained later that day are judged at the end.

## What was checked

1. Every column has an inventory entry with a purpose (`security/inventory-check.ts`, run in CI).
2. The purpose lines of the 455 entries whose sensitivity is not R were read. The 60 R entries were not re-read.
3. A search for columns whose name appears at most once across the database function bodies, views, policies and
   triggers, and the app, package and Edge Function sources. A search by name shows that a column is not read only
   when its name is rare; a common name such as `created_at` is not tested this way.

## Result

No entry without a stated purpose. The search returned these columns, each judged here:

| Column                                                                                  | Judgment                                                                         |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `private.identity_links.email_domain`                                                   | Not read; derived from `email`. Candidate to drop.                               |
| `private.identity_links.first_seen_at`                                                  | Not read; `profiles.created_at` holds the same moment. Candidate to drop.        |
| `public.campuses.timezone`                                                              | A constant held by a CHECK; no personal data. Kept.                              |
| `public.holidays.source_url`                                                            | Provenance of a public date; no personal data. Kept.                             |
| `public.trips.payment_mode`, `public.bookings.payment_mode`, `public.bookings.currency` | For the test wallet (X6). Kept.                                                  |
| `public.trips.detached`                                                                 | Marks an occurrence that series edits must skip. Kept while series edits use it. |
| `public.bookings.cancel_lead_s`                                                         | The evidence for a late-cancellation mark (02 §6.4.5). Kept.                     |
| `public.trip_changes.changed_by`, `shifted_stops`                                       | Who edited and which pickups moved: the history of a change. Kept.               |
| `public.ride_requests.invite_quote_id`                                                  | Links an invite to its quote. Kept.                                              |
| `public.push_tokens.last_seen_at`                                                       | The planned expiry of unused tokens (02 §6.6.3) reads it. Kept.                  |
| `private.route_cache.computed_at`                                                       | Age of a cached route. Kept.                                                     |
| `private.banned_subjects.banned_at`                                                     | When the ban took effect, for review of the ban. Kept.                           |

The two candidates would need a forward-only migration; neither is made by this check.

## Added later that day (518 entries at `main` commit `1f8f457de`)

`private.home_points` came with #796. Its purpose lines were read; the name search above was not repeated.

| Column                                    | Judgment                                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `private.home_points.user_id`, `location` | The member's own optional home point, set by them to pre-fill a start or pickup; removable, and deleted on a deletion request. Kept. |
| `private.home_points.updated_at`          | When the point was last set; returned with the point to its owner. Kept.                                                             |
