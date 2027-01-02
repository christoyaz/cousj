# b58-photo-app

The app's side of the profile photo, switched off.

## CHANGELOG

### Added

- B58: Edit profile has Change photo: choose from your photos, crop square, upload, replace and remove, behind `features.photos` (off). The picture is made a 512 x 512 JPEG without metadata before it leaves the phone.
- B58: with the switch on, a member's photo shows on the ride screens (search results, trip and trip-day pages, home, requests, two-person chats, rating, the person card); initials everywhere else.

## AI-USAGE

| Date           | Step | What Claude did                                                                                                                    |
| -------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Sat 2 Jan 2027 | B58  | The profile photo's app side and its two libraries; the photo on ride screens; the trip-only link, the editable switch and PT-STO. |

## decisions-log

| Date           | Id         | Decision                                                                                                                                                               | Recorded in full |
| -------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 2 Jan 2027 | B58-APP-01 | Library only until the student answers on "Take a photo"; expo-image is not added; both libraries at 57.0.8.                                                           | ADR 0036         |
| Sat 2 Jan 2027 | B58-APP-02 | A search row's photo is asked by the trip alone and answered as the picture itself, so no driver id reaches a searcher; `features.photos` becomes editable, still off. | design 05 M45    |
| Sat 2 Jan 2027 | B58-APP-03 | The line shown when adding a photo (design 08 §20.8 `photo.explainer`) now names search results too; the student reads it with the notice.                             | design 08 §20.8  |
