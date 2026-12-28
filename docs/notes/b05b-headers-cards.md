# b05b-headers-cards

Issue 1418, system-2, 3, 4, 6 and 8, look only. The Android tab title is 24 sp regular on a flat bar (a
stopgap until AppTopBar), cards cast no shadow as the S8 boards draw them (07 §3.6's level 1 is no longer used
for cards), back arrows are navy on Android, the selected tab label is navy, and the Android switch is drawn as
Material 3's (publish-pin-5).

Also: Requests and Chats section headings are card titles (system-11; a choice the boards make over 07 §5.13);
the outlined 56 dp button is as tall as the filled one (system-12); day chips take no height for their touch
slop, run to the screen's edge and are 14/20 medium on Android (publish-pin-15 to 17); the stepper has stronger
edges and a 22 sp number (day-safety-18, without the divider or the seat disc); dates have no comma
(home-auth-18); the tab badge's text grows to 1.2 at most (requests-chat-21); the car form's fields show no
counter (day-safety-28). Not yet seen on a phone.

Card shadow, stepper, outlined button height and headings change on iOS too (shared parts, meant).

## decisions-log

| Date            | Id   | Decision                                                                                                                | Recorded in full |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Mon 28 Dec 2026 | B05b | Decided by Claude, from issue 1418: cards cast no shadow; Requests and Chats headings are card titles (07 §5.5, §5.13). | issue 1418       |
| Mon 28 Dec 2026 | B05b | Decided by Claude, from issue 1418: the badge on a tab icon grows to 1.2 at most, not 1.5 (07 §3.3).                    | issue 1418       |

## CHANGELOG

### Fixed

- B05b: tab headers, cards, back arrows and the selected tab label follow the approved boards.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B05b | Cloud thread (Claude Sonnet): headers, card shadow, back arrow and tab label tests. |
