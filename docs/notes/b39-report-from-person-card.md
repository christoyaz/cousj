# b39-report-from-person-card

B39: the person card's Report no longer dead-ends. `(app)/report/new?subject=user&id=<id>` (M62) re-exports `ReportRoute`: it reads the member's name through the person card's own read (`usePersonCard`, now exported from `features/profile`), so a member outside the caller's ride context or a blocked one is M68 and the page never says "blocked". It shows the existing two-step `ReportSheet` in a modal sheet over a plain pushed page, files the report with `source: 'profile'` (`useReportMember` takes a source, default `chat`), confirms in a snackbar and goes back when it goes. Step 2 offers "Also block <name>" and no "Attach my messages" (a person card has no chat).

Notes as built:

- A trip or a message to report (`subject=trip|message`), a missing subject and a missing or listed id are M68 with no call, until their own parts exist.
- After a report that also blocked, the card underneath belongs to a member now out of reach: it shows M68 when it is read again. Leaving the card on its own after a block is not built (the chat has the same gap).
- The page is a plain screen, not a `transparentModal`: `ModalSheet` draws in the root host's portal, and on iOS a transparent modal is presented above the whole root view (react-native-screens maps it to an over-full-screen presentation), which would put the sheet under it. The page behind the sheet is therefore an empty surface; showing the card behind it would need a host inside the screen. `usePersonCard` is imported from its own file, not the profile index, to add no barrel cycle.
- Not checked on a device: the sheet over the plain page is proven only by Jest.

## CHANGELOG

### Added

- B39: Report from the person card opens the report sheet (M62), filed as coming from the profile.

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B39  | Cloud thread (Claude Sonnet): the report route from the person card, tests first. |
