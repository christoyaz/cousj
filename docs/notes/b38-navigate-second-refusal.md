# b38-navigate-second-refusal

B38, M37 (Navigate with). Found by the sheet thread while reviewing PR 879, the same on main: a saved app is refused, the chooser opens with the sentence, the driver picks a second app and that one is refused too. Choosing hid the sheet while the phone was asked and the refusal showed it again at once; the library reports a close after its animation, so the late report of the first close arrived while the sheet was open again, was taken for the driver closing it and went back, and the sentence was never seen. `NavigateRoute` now keeps the sheet up while an app is being opened (it is busy then), so nothing is closed from code and no late report exists. The test makes the stand-in keep the close until the test releases it, as the real modal does, and it failed before the fix (one back, no sentence). By the stand-in only, not seen on a device.

## CHANGELOG

### Fixed

- Navigate: when a second app also cannot be opened, the message stays on the chooser instead of the page closing.

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38  | Cloud thread (Claude Sonnet): Navigate keeps its sheet up while an app is opened. |
