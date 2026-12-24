# b50-demo-attacks

The attack script of design 08 §25.7 and its report, for the local stack.

## CHANGELOG

### Added

- B50: `bash security/demo-attacks.sh` sends refused attempts at the local stack, prints each refusal and archives the run in `security/reports/<date>/demo-attacks.txt`. The two wallet attempts are listed as not built.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B50  | Cloud thread (Claude Sonnet, Opus reviewer): the attack script, its tests, one real run. |

## decisions-log

| Date            | Id     | Decision                                                                                                                                                                                                                                                                        | Recorded in full |
| --------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B50-D1 | The attack script attacks the local stack only and takes no target. A gate run against staging (08 §25.2) is left out: it needs staging keys and accounts, and a target switch can be added with them.                                                                          | 08 §25.7         |
| Thu 24 Dec 2026 | B50-D2 | The logic is in `tools/security/demo-attacks.ts` with tests; `security/demo-attacks.sh`, the name the design gives, only starts it. An attempt counts only for the exact refusal it expects, and, where a wrong request could look like one, only when a control request works. | this note        |
