# b58-photo-app

The app's side of the profile photo, switched off.

## CHANGELOG

### Added

- B58: Edit profile has Change photo: choose from your photos, crop square, upload, replace and remove, behind `features.photos` (off). The picture is made a 512 x 512 JPEG without metadata before it leaves the phone.

## AI-USAGE

| Date           | Step | What Claude did                                     |
| -------------- | ---- | --------------------------------------------------- |
| Sat 2 Jan 2027 | B58  | The profile photo's app side and its two libraries. |

## decisions-log

| Date           | Id         | Decision                                                                                                     | Recorded in full |
| -------------- | ---------- | ------------------------------------------------------------------------------------------------------------ | ---------------- |
| Sat 2 Jan 2027 | B58-APP-01 | Library only until the student answers on "Take a photo"; expo-image is not added; both libraries at 57.0.8. | ADR 0036         |
