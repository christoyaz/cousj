# b06-ios-lane-rebuild

B06: the iOS simulator lane on Codemagic, rebuilt on `main` from the old branch `step/b06-ios-lane` (its history is
unrelated to this repository's). Notes as built: the old step record `evidence/steps/b06/record.md` is not carried
over (no new step record files since CLAUDE.md of 15 Dec 2026); its review record is in the pull request. The old
branch named no repository owner anywhere, so the 16 Dec move needs no code change: Codemagic's repository link and
the `CODEMAGIC_APP_ID` variable are the student's to re-check. B06 stays `in-progress`: no Codemagic run has happened.
Known and not fixed here (reviews of 17 Dec): `e2e/maestro/ios-about.yaml` still assumes a cleared e2e install opens on About,
but a signed-out start is now sent to `/welcome` (see `e2e/maestro/launch.yaml`, issue #184), so the first run's flow may fail
after the build itself works; `installMaestro` checks the SHA-256 of the zip only on the first download, not of a cached binary.

## CHANGELOG

### Added

- B06: the iOS simulator lane (ADR 0003): `codemagic.yaml` (`ios-sim-lane`, Xcode 26.6 asserted), `ios-sim.yml` (by
  hand, weekly, the `ios-lane` label) with `tools/ci/codemagic-trigger.ts`, and `tools/ci/ios-sim-run.ts` (the
  PrivacyInfo check, iPhone 17 and the small device, the video and screenshot named with the commit SHA), with the
  first `ios-evidence` flow.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Thu 17 Dec 2026 | B06  | Cloud thread (Claude Sonnet): the old iOS lane branch rebuilt on main (files carried over, labeler, gate-wiring tests and ADR index merged by hand).         |
| Mon 21 Dec 2026 | B06  | Cloud thread (Claude Sonnet): the iOS lane's free-minute budget moved from 500 to 250 a month (Codemagic's change of 16 Dec): docs, comments, a budget test. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Recorded in full         |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Thu 17 Dec 2026 | B06 | Decided by Claude: the lane built on 11 Nov (S0-166, the student's order to build in parallel) is rebuilt on main as one PR: `codemagic.yaml` (`ios-sim-lane`, Xcode 26.6 asserted), `ios-sim.yml` with `tools/ci/codemagic-trigger.ts`, `tools/ci/ios-sim-run.ts`, the `ios-evidence` flow and ADR 0003. Not built: the push trigger (two-day cap) and `ios-fallback.yml` (an Expo account and the EAS CLI). The first real run waits for the student's Codemagic token.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | ADR 0003; 09 §5.5, §5.12 |
| Fri 18 Dec 2026 | B06 | The student delegated the call to Claude, 18 Dec 2026 (D1; typed by the PC manager on the student's instruction): this pull request stays one PR at about 1,750 lines, over the 600-line rule, with one extra review round on its final head before landing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |                          |
| Mon 21 Dec 2026 | B06 | Decided by Claude (technical, from a vendor fact): Codemagic's personal free tier fell from 500 to 250 macOS M2 minutes a month on 16 Dec 2026 (the pricing page, https://docs.codemagic.io/billing/pricing/, read 21 Dec 2026, says 250 and gives no change date; the 16 Dec date is the PC manager's). At about 30 minutes warm and 45 cold a run, about six runs fit (about 200 of 250), so 09 §5.1 and §5.10 now say the merge-triggered run (not built) is at most once a week and counts as that week's run, replacing the two-day cap; the weekly run, the `ios-lane` label and the gates stay. The lane's guards are unchanged: the label gate of `ios-sim.yml` (pinned by test), no push trigger, `max_build_duration: 60`. Risk noted in 09 §5.1: every push to a PR that carries `ios-lane` starts a 30 to 45 minute run, so the label goes on when the PR is ready. New test `tools/ci/ios-lane-budget.test.ts`. The dated research under `docs/design/research` keeps the 500 it recorded on 21 Sep 2026 (past evidence). | ADR 0003; 09 §5.1, §5.10 |

## steps-status

```yaml
steps:
  B06:
    status: in-progress
    notes: 'rebuilt on main (PR open 17 Dec 2026, the student merges: workflow files); the first Codemagic run waits for the student, then the iOS simulator video'
```
