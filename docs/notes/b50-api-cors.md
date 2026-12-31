# b50-api-cors

The local API scan of 31 Dec reported one medium: the gateway allows any origin. Sign-in travels in a header, not a
cookie, so another site could read only what it could ask for without a member's token; still against ASVS 3.4.2,
which design 08 claims. The edge now allows the console's origin only. Not yet seen on staging.

## CHANGELOG

### Security

- B50: only the console's web origin can read the API's answers in a browser.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Thu 31 Dec 2026 | B50  | Cloud thread (Claude Sonnet): the API scan's CORS finding, read and fixed at the edge. |

## decisions-log

| Date            | Step | Decision                                                                               | Why                                                                 |
| --------------- | ---- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Thu 31 Dec 2026 | B50  | Decided by Claude (technical): the API's CORS allow-list is the console's origin only. | ASVS 3.4.2; no other web page of ours calls the API from a browser. |
