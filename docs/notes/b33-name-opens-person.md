# b33-name-opens-person

On the request screen (M29), tapping the other member's name opens their person card (DS-04, DS-10).

Notes as built:

- `RequestDetailScreen` takes `onOpenPerson`: the heading (name, mark and "asks for a seat" or "invites you") is one tap target of at least 48 dp that keeps its header role and its spoken sentence, and with a handler it adds the hint "Opens the person card". `RequestAnswer` and `InviteAnswer` pass it through; `RequestRoute` builds it from `otherMember.id` and pushes `/person/[userId]`. The card itself (M35) and its not-found answer for a blocked member are unchanged, so a blocked member is still never named as blocked.
- The tap does nothing while an accept or decline is on its way or sent (an Opus finding: the card would have been pushed over this page and the answer's own replace would then have replaced the card). The heading has a ripple on Android.
- Not checked on a device. The Requests list rows still open M29 as a whole, as before.

## CHANGELOG

### Added

- B33: on a request or an invite, tapping the other member's name opens their person card.

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B33  | Cloud thread (Claude Sonnet): the M29 name opens the person card, with its tests. |
