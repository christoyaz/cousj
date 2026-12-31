# b50-pt-close

Closes attack-test rows that need no host (design 08 §25.4).

## CHANGELOG

### Security

- The build check now refuses a library that opens a component to other apps or turns Android backup back on.

## AI-USAGE

| Date            | Step | What was done                                                                                                     |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B50  | Cloud thread (Claude Sonnet, Opus reviews): attack-test rows closed: exported components, backup, sign-in bursts. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                          | Recorded in full          |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Mon 28 Dec 2026 | B50 | Decided by Claude (technical, easy to undo): the merged release manifest may export the launcher and two receivers only the system may call (Firebase's, the profile installer's). A row is `proven` when a test or a CI run on main shows all of it; its note says what did not. | security/pt-coverage.yaml |
