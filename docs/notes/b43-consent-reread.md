# b43-consent-reread

The consent list stays when the read after a withdrawal fails (B43).

## CHANGELOG

### Fixed

- B43: after a consent is withdrawn, a failed re-read no longer replaces the list with an error page. The row says
  withdrawn, under "Couldn't refresh." with Try again; offline, the offline
  strip alone shows (05 §4.1).

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the consent list after a failed re-read, red first. |
