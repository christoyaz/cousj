# b21-android11-flows

In the Android 11 run 52243240956 four of the failures were the flows', not the app's (read from the run's pictures by
the PC manager, PR 1305). The system's Home button has the id `com.android.systemui:id/home` and the name "Home", so
`id: 'home'` could pass or fail on it and `tapOn: 'Home.*'` left the app. The Home page's test id is now `home-page`
and the flows tap the tab by its id. Android 11 also says "Deny", and at large text the welcome page's members line is
below the button, so `auth/sign-in` scrolls to it. Not yet seen on a run.

## CHANGELOG

### Fixed

- B21: the phone flows no longer mistake Android's own Home button for the app's Home page.

## AI-USAGE

| Date            | Step | What was done                                                                   |
| --------------- | ---- | ------------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the phone flows work on Android 11's system bars. |
