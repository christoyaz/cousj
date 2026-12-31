# b21-plugin-mirror

The Android phone run's build was refused (HTTP 429) three tries in a row in run 52118850962, so the retry of PR 1322 is
not enough. The app's generated Gradle settings name no plugin repository, so they ask the plugin portal, which redirects
to Maven Central. Expo's two included plugin builds without a settings file do the same. A second init script, for this
workflow only, asks Google's mirror of Maven Central first for each build that names no plugin repository. Reproduced
and checked on a small Gradle 8.14.9 build in a cloud VM (and again on Gradle 9.3.1 by the reviewer): without the script it sends requests to the portal for
`kotlin-stdlib` from the app's own settings, with it none. Not yet seen on a run.

## CHANGELOG

### Fixed

- B21: the Android phone run's build asks Google's mirror of Maven Central before the Gradle plugin portal.

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the phone run's plugin downloads use a mirror. |
