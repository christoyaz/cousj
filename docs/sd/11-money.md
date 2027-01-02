# 11 · Money (X6)

> Sources: 08 §24 (chapter 11); 08 §10. Written at: X6's mini-gate (B88), B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

**Money (X6) is partly built and switched off.** `features.wallet` and `wallet.enabled` are both off, and everything in it is pretend money: the app takes no card, bank or wallet number, and no real money moves. This chapter describes what is on `main` on Mon 28 Dec 2026 (B82 to B85, B87). None of it has been tried on a phone, a simulator or staging.

## What exists

- **Database.** A ledger, accounts and holds in a `wallet` schema that the API does not expose, with row level security on and no policy. Clients have no grant on it.
- **Members.** Three read functions (`get_wallet_summary`, `list_wallet_holds`, `list_wallet_history`) answer only for the caller, only for demo members, and with nothing while `features.wallet` is off. The app has the Wallet, Held amounts and History screens; a Wallet row on Profile opens it, shown only while the wallet is on and the member has one.
- **Staff.** `admin_set_wallet_enabled` is the only way an admin turns paid rides on or off: an admin with two-factor sign-in and a recent sign-in, a reason and a typed confirmation, recorded in the audit log. It refuses to switch on while pricing or the wallet is off or the books do not add up. The console's Wallet page can turn paid rides off.

Not built: top up, withdrawal, a wallet provider and its webhook, payment limits in use, and the console's ledger explorer and blocked releases (the console's Wallet page only shows whether paid rides are on and turns them off). The test money is put there by the server.

## Ledger integrity

Amounts are whole cents in one currency. Money moves only as a journal of two or more lines that sum to zero; lines and journals cannot be updated, deleted or truncated; a balance changes only with a ledger line; a member's account cannot go below zero. Each line carries a hash of the line before it, and the nightly job `wallet-invariants` (01:20 UTC) rechecks the sums, balances, holds and the hash chain and records a break as a failed run. Movements are serialised by one lock. Tests: `supabase/tests/database/110-wallet-ledger.test.sql` to `116-wallet-kill-switch.test.sql`.

## When money is held and paid

A hold is placed when a seat is booked from a request, if `wallet.enabled` is on, the seat has a price and both members are demo members. Each demo member starts with US$20.00 of test money the first time a ride needs their wallet. If the passenger's balance is too low, the booking is refused (`insufficient_funds`). Weekly renewals pay nothing.

The job `release-due` runs every minute and ends a hold by these rules (the numbers are the seeded settings):

| How the seat ended                         | Who gets the held money                                                                                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cancelled in time, by the driver or system | All back to the passenger                                                                                                                              |
| Cancelled late by the passenger            | Half of the price at that moment to the driver, rounded down to 5 cents, never more than was held; the rest back                                       |
| Completed on time                          | The driver gets the final price, never more than was held: when the passenger has confirmed, else 1 hour after a driver's clean arrival, else 24 hours |
| Passenger absent                           | The driver, once the mark can no longer be contested                                                                                                   |
| Driver absent                              | All back to the passenger, once the mark is confirmed                                                                                                  |
| Trip to campus: driver over 5 minutes late | Half back to the passenger; all back over 15 minutes; unless the console removes the mark                                                              |
| Under contest                              | Kept until the contest is decided                                                                                                                      |

A trip to campus pays no sooner than 15 minutes after its arrival, so a late arrival can still be read again. A passenger cannot contest the payment of a completed seat.

## Kill switch and account deletion

Turning `wallet.enabled` off by any route returns every open hold to its payer in the same transaction and notifies them; the seats stay booked, free. When an account is deleted, its open holds are settled as the seats then stand, the remaining test balance is written off and the accounts are closed.

## Owed before the switch can be turned on

Admin-only decisions on contests over held money; a late half share journalled as a release; a rule for weekly renewals; the wallet in the data export and in the backup's row counts; an outside checkpoint of the hash chain; a concurrency test; and the gate's other open lines ([G-X6](../gates/G-X6.md)).

## Design and legal framing

The design is [08 §10](../design/08-security-privacy.md). It says a licensed partner would hold funds in production, never USJ. That is a design statement, not a legal opinion. The go-live conditions are in [the go-live checklist](../dg/12-go-live-checklist.md#6-the-wallet-extra-6).

TODO(docs): the chapter is completed at the gate (B88) and at B106.
