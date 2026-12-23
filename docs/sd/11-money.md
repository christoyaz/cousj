# 11 · Money (X6)

> Sources: 08 §24 (chapter 11); 08 §10. Written at: X6's mini-gate (B88), B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at 4976485; re-verified at the B105/B106 sign-off.

**Money (X6) is not built.** There is no wallet schema, no MockWallet service, no payment flow, no webhook and no wallet screen on `main`. The settings `features.wallet` and `wallet.enabled` are off. The app takes no card, bank or wallet number, and no real or fictitious money moves.

Some names reserved for it already exist and do nothing on their own: notification types and audit codes, and a `payment` value among the contest subjects, which `open_contest` refuses (`invalid_input`, `not_available`; `supabase/migrations/20261222090000_b38c_late_contest.sql`). A contest decision records marks and the booking's final state only, with no amount (`supabase/migrations/20261217220000_b42_resolve_dispute.sql`).

The design of the extra, for reading only: [08 §10](../design/08-security-privacy.md) (MockWallet boundary, double-entry ledger, limits, provider events, fraud controls). Its framing: a licensed partner would hold funds in production, never USJ. That is a design statement, not a legal opinion.

TODO(docs): the chapter as built (boundary, ledger integrity, concurrency, events, limits, fraud controls, legal framing), B88, only if X6 is built.
