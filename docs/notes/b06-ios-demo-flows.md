## CHANGELOG

### Added

- B06: the iOS lane's `ios-evidence` suite takes the first five demo flows (sign in, home, pin, map, chat; DS-12),
  with the iOS answer to the "Open in" question and the passenger persona for the chat.

## AI-USAGE

| Date            | Step | What Claude did                                                             |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B06  | Tagged the first five demo flows for the iOS lane and added their iOS steps |

## decisions-log

| Date            | Decision                                                                                                                            | Why                                                                                                                                                                                  |     |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --- |
| Thu 24 Dec 2026 | The iOS lane films `auth-01`, `home-01`, `pin-01`, `map-01` and `chat-01` first; `pub-01`, `find-01`, `arr-01` and `a11y-01` follow | The five can run on both simulators against one demo dataset, inside the free minutes; publish needs a chosen time, which the iOS wheels do not take, and the others change the data |     |
