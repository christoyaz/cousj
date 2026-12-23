# b50-pt-log-01

B50: PT-LOG-01 on the local stack. After a live trip (sign-in, a search and a pin request with coordinates, a chat
message, a position on the live channel) every service's container log is searched for names, e-mails, the message,
the label, tokens and coordinates; a planted line turns it red. Not covered: the edge and WAF logs, the database dump
and a phone golden path (staging).

## CHANGELOG

### Added

- A test that searches every service log after a live trip for data about members.

## AI-USAGE

| Date            | Step | What was done                                                 |
| --------------- | ---- | ------------------------------------------------------------- |
| Thu 24 Dec 2026 | B50  | Cloud thread (Claude Sonnet): the live log check (PT-LOG-01). |
