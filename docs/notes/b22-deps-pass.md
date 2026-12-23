# b22-deps-pass

The dependency pass before the foundations gate (B22), and the Expo packages named one by one.

## CHANGELOG

### Changed

- B22: `pnpm-workspace.yaml` trusts 17 Expo packages by exact name instead of every `expo-*` package, so a new
  Expo package gets no exemption from the trust check until a pass lists it. The dependency pass takes the newest
  versions inside the declared ranges for the console, the shared packages and the tools (the supabase client and
  the Expo-pinned app packages are held back; `evidence/deps/g-f.md` says why). The unused `xcode>uuid` override is
  removed, and ADR 0005 rule 1 is corrected to match.

## AI-USAGE

| Date            | Step | What was done                                                                                                       |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B22  | Cloud thread (Claude Sonnet): the grouped dependency pass, the exact Expo names and the two planted-failure proofs. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                   | Ref     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| Wed 23 Dec 2026 | B22 | Decided by Claude (technical; B22, the coordinator's order of 23 Dec). The `expo-*` trust exemption becomes the 17 exact names the lockfile needs it for, found by removing it; supabase-js stays at 2.118.0 in the pass until the console sign-in is re-checked on a newer client; the Expo-pinned mobile packages wait for an Expo pass. | 09 §2.4 |
