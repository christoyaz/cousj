# b39-chat-report

B39 part 3b: the chat's ⋯ menu opens the report sheet (05 M42, M62, S0-127; demo scene DS-08).

Notes as built: `⋯` in the chat no longer opens the person card. It opens a menu sheet with one row, "Report <full name>" (`MemberMenuSheet`), then M62's two sheets over the chat (`ReportSheet` in a `ModalSheet`). Send report is one `create_report` on the other member (`targetKind` member, `source` chat, one key per report kept after a failure, `useReportMember`); only after a filed report, and only when "Also block" is ticked, one `block_user` with its own key. A filed report stays filed whatever the block says: the snackbar then reads "Report sent, but <name> couldn't be blocked." A refusal keeps the sheet open (`rate_limited` for the daily limit of 10, `error` for the rest). Step 2 gets one more checkbox, "Attach my messages with <name>", ticked at the start: it is the reporter's yes to attaching the pair's conversation (`p_include_conversation`, 03 §4.9 and the migration call it "the reporter's yes"), and it is what puts the messages in the console's evidence (DS-08). Unticked, the report is filed without the thread. The sheet shows it only when the chat gives it `canAttachConversation`. Not built here: Block's own menu row and M63 (needs the route and `getBlockEffects`), the long-press "Report message", the routes `/report/new` and `/block/:userId` that the person card still pushes, and leaving the chat after a block (the server closes the thread, so the next read shows M68). The hook reads `useWrite` from `trip/request-mutations` directly, since the trip feature's index reaches the chat and a barrel cycle would follow.

## CHANGELOG

### Added

- B39: the chat's ⋯ menu opens "Report <name>", M62's two sheets, and files the report (with the conversation, and a block when ticked).

## AI-USAGE

| Date            | Step | What was done                                                                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Mon 21 Dec 2026 | B39  | Cloud thread (Claude Sonnet): the chat's ⋯ menu, the report sheet wired to create_report and block_user, the attach-conversation choice. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                  | Recorded in full                                              |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Mon 21 Dec 2026 | B39 | Decided by Claude: the report sheet filed from the chat offers "Attach my messages with <name>", ticked at the start, as the reporter's yes to `p_include_conversation` (03 calls it the reporter's yes); ticked, the console's evidence shows the messages (DS-08); no new kind of data. | `apps/mobile/src/features/chat/screens/ConversationRoute.tsx` |

## steps-status

```yaml
steps:
  B39:
    status: in-progress
    notes: "parts 1 (block_user) and 2 (reports) merged; part 3a merged: the report, My reports, block and Blocked members screens, props-fed; part 3b: the chat menu opens the report sheet, wired to create_report and block_user; open: the person card's Report and Block routes (/report/new, /block/:userId), the Block menu row and M63 wiring, the long-press Report message, the `charter` category"
```
