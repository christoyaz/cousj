# b43-demo-texts-fresh

A new staging host ended with no charter and no privacy notice: the migrations run before `app.env` is set.

Left, low (the student read it, 24 Dec): the check in `deploy.sh` that keeps a first text from going over a later one looks at the charter and the privacy notice, not at the live-location notice.

## CHANGELOG

### Fixed

- B43: a newly built staging host gets the demo's charter and privacy notice; production still gets none.

## AI-USAGE

| Date            | Step | What was done                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B43  | Cloud thread (Claude Sonnet): deploy.sh publishes the demo legal texts after the settings exist. |
