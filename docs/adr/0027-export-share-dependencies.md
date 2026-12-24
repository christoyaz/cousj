# ADR 0027: the data export is shared from the phone with expo-file-system and expo-sharing (B43)

- **Status:** accepted, Wed 23 Dec 2026 (Claude, technical; design 05 M60 names both packages)
- **Step:** B43, `lib/export-file.ts`. **Design:** 05 M60

## Context

M60 says **Save or share** opens the share sheet. As first built it opened the signed link in the phone's browser to
avoid two native dependencies; the demo script's DS-11 shows the share sheet.

## Decision

`expo-file-system` at Expo SDK 57's pin and `expo-sharing` at 57.0.22 (below). The file is downloaded into the app's cache, handed to the share sheet and
removed: on iOS when the sheet's activity is over; on Android, where the sheet answers before the chosen app has
necessarily read the file, at the next export, visit to the page, start of the app or sign-out. Each export has a folder
of its own. The link itself is never shared or shown. Android's storage permissions that `expo-file-system` declares stay blocked (`app.config.ts`): the
cache needs none.

## Licence and cost

| Dependency         | Version | Used for                       | Licence | Cost |
| ------------------ | ------- | ------------------------------ | ------- | ---- |
| `expo-file-system` | ~57.0.7 | download the file to the cache | MIT     | $0   |
| `expo-sharing`     | 57.0.22 | the system share sheet         | MIT     | $0   |

## Why expo-sharing is pinned at 57.0.22

pnpm's `trustPolicy: no-downgrade` accepts the 57 patches up to 57.0.22 and refuses 57.0.23 and later: Expo
publishes its SDK 57 patches by hand after a stable SDK 58 release used trusted publishing. So the check holds
without an exemption. 57.0.22 is older than the SDK's pin (~57.0.25), and `expo install --fix` would move it to a
version the check refuses, so a dependency pass leaves it. Compared with 57.0.27 (24 Dec 2026), the Android and iOS
code that shares a file out is the same; the later patches change receiving files from other apps, which this app
does not use. Adding `expo-sharing` to `trustPolicyExclude`, as other Expo packages are, loosens the check and is
the student's decision.

## What is not proven

Not run on a phone: a new development build is needed (both are native). That the chosen app can still read the file
is checked in a phone session. `expo-sharing` refuses a second share while one is still open
(`SharingInProgressException`), which the page reports as "couldn't open your file".
