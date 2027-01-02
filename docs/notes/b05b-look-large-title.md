## CHANGELOG

### Changed

- On Android the Trips, Requests, Chats and Profile tabs open with the large title on its own row under the bell, and
  Requests and Chats now have the bell too.

## AI-USAGE

| Date           | Step | What was done                                                                           |
| -------------- | ---- | --------------------------------------------------------------------------------------- |
| Sat 2 Jan 2027 | B05b | Large-title tab header with the bell on its own row; bell on Requests and Chats, tested |

## decisions-log

| Date           | Id   | Decision                                                                                                                                                                                 | Recorded in full |
| -------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 2 Jan 2027 | B05b | Android draws its own large-title bar (the native stack has none): 64 dp row for the bell, then the title. It does not yet collapse on scroll (S0-62 asks for it; the boards show rest). | this row         |
