# b43-lock-rule

B43 and B24 (design 03 §1.8): the same cycle as `b43-delete-audit-last`, in two more calls, and the rule written where the next author reads it. (1) `private.job_complete_deletions` completes up to 200 members in one transaction, so from the first completed member on it holds the audit chain's lock until it commits; a block on the next member's trip then made the job and the blocking call wait for each other (a deadlock; the job lost the member to it). From the first completed member on, a wait for a lock now lasts at most 300 ms: the member is skipped for this run (SQLSTATE 55P03 is not counted as a failure) and comes back in ten minutes. The clean-up of the expired codes runs before the members. (2) `public.accept_legal_document` wrote its `consent.grant` audit row and then locked the member's `profile_private` row in `private.complete_onboarding`, while a sanction on the same member updates that row and then audits (`admin_apply_sanction` through `suspend_effects`): it now locks the row first. (3) The comment on `private.audit` and design 03 §1.8 state the rule: every row lock and every `private.emit` before the first audit row. Proved with two sessions in `tools/races/b33-races.int.test.ts`; red outputs in `lanes/B43-deletion/part-10/` (`red-job-batch.txt`, `red-mutant-job-no-timeout.txt`, `red-accept-row-lock.txt`).

Not changed, proved only: a call that writes its audit row and then sends `private.emit` to another member (`admin_dismiss_report` to the reporter, `admin_remove_message` to the sender, `admin_escalate_report`, `admin_reopen_report` and `admin_grant_role` to the other admins) can meet the deletion of that member, which holds the member's row and wants the chain last (replay in `proofs-2-3-4.txt`, third case). Either call fails with `40P01` and is retried (the job retries in ten minutes; a staff call is repeated by its client with the same `client_request_id`); nothing is lost. Reordering those calls (emit before the audit row) is a follow-up per call, each with its own two-session proof.

## CHANGELOG

### Fixed

- B43: the deletion job no longer deadlocks with a call that holds a row the next member needs: after the first member it waits at most 300 ms and tries the member again in ten minutes. Accepting the charter or the privacy notice locks the member's private row before its audit row, so it cannot deadlock with a sanction on the same member.

## AI-USAGE

| Date            | Step | What was done                                                                                                        |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B43  | Cloud thread (Claude Sonnet): job batch and first-run acceptance lock order, proved with two sessions; rule written. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                          | Where                                                       |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Sun 27 Dec 2026 | B43 | The rule for a function that audits: every row lock and every `private.emit` before the first audit row; a job that runs several audited calls in one transaction waits for a lock at most 300 ms after the first (the member comes back in ten minutes). The emit-after-audit calls stay as they are (fail closed, retried), listed in the note. | supabase/migrations/20261225357000_b43_job_lock_timeout.sql |
