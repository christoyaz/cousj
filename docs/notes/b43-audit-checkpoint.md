# b43-audit-checkpoint

B43, the carried item of 12 Nov 2026: the audit log's 12-month removal and the checkpoint that closes the gap B03c
left (a hash chain alone cannot show rows missing from its end).

`private.purge_audit_log` is its own step of the nightly `privacy-retention` job. It removes rows older than 12 months, keeps money
actions (`wallet.*`, none yet) and the newest row, and writes a checkpoint of the chain's head every night. Where it
leaves a gap it records the kept row and the kept row now before it, so `private.verify_audit_chain()` accepts its
own gaps and reports any other, a removed first row and a shortened end (`tail`) included. A chain that does not
verify is left untouched and the run records `retention_audit_log: PT409`, the other steps going on. There is no
repair by hand: the person on call keeps the database and its backups as evidence and asks the student.

Owed by X6: a dispute over held money audits as `dispute.resolve`, which is removed at 12 months; widen the
money exemption then.

The console member page's `system_cancellations` count is read from the audit log, so it now covers about the
last 12 months.

What it cannot see: rows removed from the end since the last nightly checkpoint, and anyone with the database owner's
rights who rewrites the checkpoints too. Backups hold the only copy outside the database.

## CHANGELOG

### Added

- B43: audit log rows are removed after 12 months (money actions stay), with a checkpoint of the hash chain.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the audit log's checkpoint and purge, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                             | Recorded in full                   |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Sat 26 Dec 2026 | B43 | Decided by Claude: money actions are the `wallet.*` codes; the newest audit row is always kept; a broken chain is never purged; a checkpoint is written every night. | docs/notes/b43-audit-checkpoint.md |
