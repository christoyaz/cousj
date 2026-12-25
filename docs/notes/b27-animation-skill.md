# b27-animation-skill

The `expo-animation` skill from expo/skills, vendored unedited for B27's motion work.

## CHANGELOG

### Added

- B27: the `expo-animation` skill in `.claude/skills` (expo/skills at a pinned commit, MIT), unedited.

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B27  | Cloud agent (Claude Sonnet 5.6): vendored the `expo-animation` skill, its pins in the test, NOTICE. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Recorded in full                                 |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Fri 25 Dec 2026 | B27 | Decided by Claude: `expo-animation` (expo/skills at 05754e71, Copyright (c) 2026 Emil Kowalski, MIT) is vendored unedited, `agents/openai.yaml` left out, although its last section asks for a feedback command through `@expo/agent-cli`, which CLAUDE.md bans and `.claude/settings.json` denies, the same as `expo-router`. Its `Link.Preview`, package-install and left/right advice also lose to CLAUDE.md (no `Link.Preview`, an ADR for a new dependency, logical styles only). Its curves, reduced-motion and tab-bar advice also lose to design 07 and ADR 0011 | `NOTICE`, `tools/checks/vendored-skills.test.ts` |

## steps-status

```yaml
steps:
  B27:
    status: in-progress
    notes: 'pin-01, priv-01 and map-01 runs owed.'
```
