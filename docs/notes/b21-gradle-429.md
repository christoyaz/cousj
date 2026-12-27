# b21-gradle-429

One of the two jobs of Android run 52095653234 (27 Dec) failed before any flow: Maven Central answered "429 Too Many Requests" to Gradle
fetching its plugins, reached through a redirect of the plugin portal that the mirror script does not cover. The
workflow now builds again after one minute, and once more after three more, before it gives up. No repository is added
or changed. A build that is really broken now fails after three tries instead of one. Not yet seen on a run.

## CHANGELOG

### Fixed

- B21: the Android phone run tries its build again when a download is refused.

## AI-USAGE

| Date            | Step | What was done                                                     |
| --------------- | ---- | ----------------------------------------------------------------- |
| Sun 27 Dec 2026 | B21  | Cloud thread (Claude Sonnet): a retry for the Android lane build. |
