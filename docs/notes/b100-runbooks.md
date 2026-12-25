# b100-runbooks

The operational runbooks of B100.

## CHANGELOG

### Added

- B100: the operational runbooks of the index are written (rotation, incident, MFA reset, deletion requests, map files and routing graph, patching, upgrades, certificates, calendar and campuses, jobs, disk, scale-out, client ID stub), and the maintenance calendar points at them.

## AI-USAGE

| Date            | Step | What the AI did                                                                                                                                                                                                              |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B100 | Claude Sonnet wrote the runbooks from the scripts, the deployment guide and the design. The job, MFA and overdue-deletion statements were run on a local test stack; nothing was run on staging. Claude Opus was the critic. |

## decisions-log

| Date            | Id      | Decision                                                                                                                                                                                                              | Recorded in full        |
| --------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Fri 25 Dec 2026 | B100-RB | Each runbook gives the trigger, the order of work and the checks, and links to the deployment guide's tables instead of copying them. A runbook that has not been run says so at its top. `release.md` stays planned. | docs/runbooks/README.md |

## steps-status

```yaml
steps:
  B44:
    status: in-progress
    notes: 'Campuses, gates and the calendar (page C08 and the holiday calls) are built. Missing: places other than campus gates.'
  B100:
    status: in-progress
    notes: 'Edge rate limit module, preflight, the runbooks and the maintenance calendar exist; most runbooks have never been run. Missing: release.md, production-mode smoke, scans, staging walk-throughs.'
```
