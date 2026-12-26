# 12 · Pricing integrity (X3)

> Sources: 08 §24 (chapter 12); 08 §11. Written at: X3's mini-gate (B73), B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

**Fair pricing (X3) is partly built and switched off** (`features.pricing`, `supabase/migrations/20261113100000_b11b_private_helpers.sql`). Price tables, a fuel-price reader with its hourly job, a staff call to enter a price and a server-computed seat price at publishing exist. Editing, invites, acceptance, renewal and settlement are not built (B69, B70).

The one related control that exists: `create_ride_request` has a parameter for an expected price and refuses any value (`invalid_input`, `not_available`), so a client cannot send a price into a request (latest definition: `supabase/migrations/20261221140000_b32_invite_decline_withdraw.sql`).

The design of the extra (server-only computation, a legal ceiling, a price locked at acceptance) is [08 §11](../design/08-security-privacy.md). The rules that keep the service a carpool and not a taxi (08 §11.1) concern trips and requests, not prices: a passenger only joins a trip a driver has published, or accepts a driver's invite to it.

TODO(docs): pricing integrity as built, B73, only if X3 is built.
