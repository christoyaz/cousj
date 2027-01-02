# ADR 0036: the profile photo is picked and prepared with expo-image-picker and expo-image-manipulator (B58)

- **Status:** accepted, Sat 2 Jan 2027 (the libraries approved by the student Mon 14 Dec 2026, review-log X1-16)
- **Step:** B58, `features/photo`. **Design:** 05 M45, review-log X1-8

## Context

M45 lets a member choose a picture, crop it square, and send a 512 x 512 JPEG without its metadata. The app has no
picker and no image encoder.

## Decision

`expo-image-picker` (the system's photo picker) and `expo-image-manipulator` (crop, resize, JPEG at 0.8), both at
57.0.8. The app picks from the library only: the camera, microphone and photo-library permissions are switched off
in the picker's config plugin, so none is declared or asked. "Take a photo" (05 M45) is not built; whether it is, is
the student's answer.

`expo-image` (named in X1-16) is not added: the avatar uses React Native's image, and a link is kept in memory only.

## Licence and cost

| Dependency               | Version | Used for                    | Licence | Cost |
| ------------------------ | ------- | --------------------------- | ------- | ---- |
| `expo-image-picker`      | 57.0.8  | the system photo picker     | MIT     | $0   |
| `expo-image-manipulator` | 57.0.8  | crop, resize, JPEG encoding | MIT     | $0   |

Both bring `expo-image-loader` (MIT, $0), and the picker brings the Android cropper
`com.vanniktech:android-image-cropper` (Apache-2.0, $0).

## Why 57.0.8, not the SDK's pin

pnpm's `trustPolicy: no-downgrade` refuses the 57 patches published by hand after SDK 58's trusted publishing began
(6 Aug 2026), as for `expo-sharing` (ADR 0027). 57.0.8 is the newest patch of both that passes. The Android source
of the picker and of the manipulator is the same as in the SDK's pins (57.0.21, 57.0.22; compared Sat 2 Jan 2027).
The later changelog entries are iOS fixes: a crash when picking a video, and HDR and scale handling in the
manipulator. The app picks still pictures only. Adding the packages to `trustPolicyExclude` would loosen the check
and is the student's decision.

## What is not proven

Not run on a phone or a simulator: a new development build is needed. On iOS, a HEIC HDR picture may fail to encode
with 57.0.8.
