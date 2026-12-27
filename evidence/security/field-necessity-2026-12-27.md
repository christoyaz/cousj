# S-06: is each stored field needed? Second check, Sun 27 Dec 2026

Scope: `docs/data-inventory.yaml` at `main` commit `b9e813549`, 783 entries; local stack with its migrations. It
follows the check of 24 Dec (`field-necessity-2026-12-24.md`, 515 entries).

## What was checked

1. Every column has an inventory entry with a purpose (`security/inventory-check.ts`, run in CI).
2. The purpose lines of the 268 entries added since 24 Dec were read, and those of the older entries of sensitivity
   R, which the first check had not re-read. The other older lines were read on 24 Dec and not again.
3. The name search of the first check, again, over all columns of `public`, `private` and `wallet` (views included;
   the sign-in service's `auth` columns in the inventory, the client address among them, were not searched):
   columns whose name appears at most once in the database function bodies, views, policies and triggers and in the
   app, package and Edge Function sources (tests and generated types left out). A common name such as `created_at`
   is not tested this way.

## Result

No entry without a stated purpose. The search returned these columns:

| Column                                                                                                          | Judgment                                                                              |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `private.identity_links.email_domain`                                                                           | **Not needed.** A copy derived from `email`; nothing reads it.                        |
| `private.identity_links.first_seen_at`                                                                          | **Not needed.** `profiles.created_at` holds the same moment; nothing reads it.        |
| `private.identity_links.issuer`                                                                                 | The sign-in service that issued the identity; the same for everyone on a host. Kept.  |
| `public.campuses.timezone`, `public.bookings.payment_mode`, `public.trips.payment_mode`                         | A constant, and the test wallet's payment choice; not personal. Kept.                 |
| `public.bookings.cancel_lead_s`                                                                                 | The evidence for a late-cancellation mark (02 §6.4.5). Kept.                          |
| `public.ride_requests.invite_quote_id`                                                                          | Links an invite to its quote. Kept.                                                   |
| `public.series_bookings.consecutive_unfunded`                                                                   | For the test wallet's weekly holds (X6); nothing writes it yet. Kept while X6 stands. |
| `wallet.wallet_holds.released_minor`, `returned_minor`, `settled_at`                                            | The record of how test money was settled. Kept.                                       |
| `private.audit_bridges.checkpoint_id`                                                                           | Which purge run left a gap in the audit chain. Kept.                                  |
| `private.banned_subjects.banned_at`, `private.storage_deletions.queued_at`, `private.route_cache.computed_at`   | The age of a ban, a queued deletion and a cached route. Kept.                         |
| `private.impact_totals.not_answered_rides`                                                                      | A count in a view of totals; names nobody. Kept.                                      |
| `public.fuel_prices.cross_checks`, `price_lbp_per_l`                                                            | Public price data and its provenance; not personal. Kept.                             |
| `public.vehicle_models.slug`, `source_ref`, `source_cycle`, `source_value`, `real_world_factor`, `licence_note` | Public reference data and its licence credit; not personal. Kept.                     |

## Conclusion

Two stored fields are not needed: `private.identity_links.email_domain` and `first_seen_at`. S-06 stays open until
they are dropped (a forward-only migration, not made by this check) or a decision keeps them.
