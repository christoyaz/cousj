# b25-notifications-prompt

B25 and B28: the just-in-time notifications sheet (05 M07 as moved by S0-78, S0-95, S0-103; §10.2 step 2). Until now nothing called the registrar's `ask`, so the phone's own prompt never appeared and push was never turned on for anyone. `NotificationsPromptHost` (S0-67's `ConfirmSheet`) shows "Get told when <driver> answers" over M26 after the first request is sent and "Get told when someone asks for a seat" over M21 at the first publish, with "Turn on notifications" and "Not now". `useNotificationsPrompt` decides when it is due and answers: Turn on calls `registrar.ask` (channels, the phone's prompt, the registration); Not now never touches the phone.

Notes as built:

- Due only while the phone's permission is undetermined (a refusal is M64's) and, after a "Not now", only once 7 days have passed (the time is kept in AsyncStorage on the phone, never sent). A phone or storage that fails keeps the sheet away. Decided once per mount.
- Call sites are one line each: `PublishDoneRoute` (shows at once) and `PassengerTrip` (shows after a sent request); `PassengerTrip` gains a `requested` flag and the host line only.
- Not built: B31's post-request sheet is this same sheet over M26; Home's weekly banner for a refusal (§10.2 step 4) and M64's Open settings are outside this piece. Six new i18n rows.
- Not checked on a device: Jest only (the phone's own prompt and iOS need a run).

## CHANGELOG

### Added

- B25: the notifications sheet over a first request and a first publish; Turn on notifications asks the phone for push.

## AI-USAGE

| Date            | Step | What was done                                                                 |
| --------------- | ---- | ----------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B25  | Cloud thread (Claude Sonnet): the notifications sheet and its two call sites. |
