# b05b-android-session-store

Sign-in could not finish on Android: the session store handed expo-crypto text where its Android code takes bytes.
On Android 8 and 9, expo-crypto 57 also hands over extra zero bytes after a decrypted value.

## CHANGELOG

### Fixed

- B05b: sign-in can finish on Android. What the app stores encrypted, the sign-in's PKCE verifier among it, is read back
  again.

## AI-USAGE

| Date            | Step | What was done                                                                                   |
| --------------- | ---- | ----------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B05b | Cloud thread (Claude Sonnet): found why Android never exchanged the sign-in code, and fixed it. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                      | Recorded in full                            |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Thu 24 Dec 2026 | B05b | Decided by Claude: the session store decodes its base64 text to bytes before `AESSealedData.fromCombined`. A test that expected the text to be passed on now expects bytes: it had asserted the fault. Trailing NULs are dropped from a read value (expo-crypto 57 on Android 8 and 9; fixed in 59). Not yet run on a device. | `apps/mobile/src/lib/large-secure-store.ts` |
