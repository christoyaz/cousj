# b21-stack-ports

The jobs that start the local stack reserve its ports first.

## CHANGELOG

### Fixed

- B21: the database and Android jobs no longer lose a port of the local stack to an outgoing connection of the runner.

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Cloud thread (Claude Sonnet): reserve the stack's ports before it starts. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B21 | The PC manager asked for it after red database jobs ("address already in use" on 54322 and 54324, three of the last 17): ports 54320 to 54329 are reserved on the runner before the stack starts, and what already holds one is printed. No retry is added: the Supabase CLI already waits and retries a registry's "Rate exceeded" on its own (seen in job 159120057196). | this row         |
