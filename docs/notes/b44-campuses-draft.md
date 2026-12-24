# b44-campuses-draft

C07 part 4c, first piece (design 06 §9.7): the rules of the campus edit form, with no screen yet. `draft.ts` checks
the fields as the server does, sends only the keys that changed (points and outline at 5 decimals), saves a null
outline for "use a circle" and measures how far the reference point moved. Proven by `draft.test.ts`.

## AI-USAGE

| Date            | Step | What was done                                                       |
| --------------- | ---- | ------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B44  | Cloud thread (Claude Sonnet): the draft rules of the C07 edit form. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                   | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B44 | Decided by Claude (process; C07 part 4c): the form lands as its rules first and its screens after, because the whole is about 1,200 lines. | 06 §9.7          |
