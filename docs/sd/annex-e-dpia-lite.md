# Annex E · DPIA-lite

> Sources: 08 §24 (annexes); 08 §20.12. Written at: B106 (every chapter and annex; `BUILD-STEPS.md` B106).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

A short impact assessment by the project, not a legal opinion and not approved by USJ's DPO. Design: [08 §4.3, §20](../design/08-security-privacy.md). The data fields are listed in [`data-inventory.yaml`](../data-inventory.yaml) and chapter [06](06-personal-data-protection.md). Demo data is fictitious.

## Processing

A closed carpool service between members' areas and a USJ campus. Data: name and e-mail from single sign-on, trips and pins, requests, chat, reliability marks, reports, notification tokens, and live position while a driver shares it (not stored).

## Necessity

Only what a shared ride needs: no phone number, date of birth, ID document, payment data or location history. Member role is never shown. The app asks for faculty and campus at first run; the database does not require them.

## Main risks and measures

| Risk                                | Measures on `main`                                                                                                                                                      | What remains                                                                                                                                                                                                           |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A member learns where another lives | pins shown under visibility rules, approximate stops to non-riders, advice to pick a corner (chapters [05](05-authorization.md), [10](10-live-location-and-arrival.md)) | a departure pin is visible to signed-in members who search; a passenger could record what they see                                                                                                                     |
| Tracking through live location      | foreground only, shown to booked passengers of that trip, ends with the trip, positions not stored                                                                      | screenshots cannot be prevented; positions come from the driver's phone and can be faked                                                                                                                               |
| Outsider access                     | single sign-on, tenant and domain checks in the database, RLS and functions                                                                                             | depends on USJ's account lifecycle; USJ's tenant is not yet connected                                                                                                                                                  |
| Harassment, stalking                | report, block, sanctions, hidden identity of reporter (chapter [13](13-moderation-and-people-safety.md))                                                                | no USJ escalation procedure yet; a ban ends the member's sessions, and an access token already issued lives up to an hour                                                                                              |
| Staff misuse                        | roles, MFA check, audit of sensitive reads, conflict rules                                                                                                              | database and host administrators can read the data                                                                                                                                                                     |
| Over-retention                      | export of one's own data; expiry of exports and counters; chats deleted after 30 days and member ids removed from trips after 12 months                                 | **there is no web deletion page** (B43); audit log rows are removed at 12 months (money actions and the newest row stay) and the other periods run nightly ([data model, Retention](../td/04-data-model.md#retention)) |
| Transfers                           | push through Expo, then Google or Apple, with generic text and opaque ids; map tiles self-hosted                                                                        | needs the DPO's approval before production (08 §20.6)                                                                                                                                                                  |
| Unfair marks                        | contest within 24 h, decided by a person                                                                                                                                | location evidence is a hint, never proof                                                                                                                                                                               |

## Mandatory live location for drivers (08 §20.12)

Publishing a trip requires the driver's live-location consent. This is a condition of offering a ride, so the consent is not freely optional in the usual sense: a person who refuses cannot drive with CoUSJ, though they can still ride as a passenger. Mitigations: sharing runs only during the driver's own trip, only its booked passengers see it, nothing is stored, the driver is told before consenting and can withdraw. Whether this is proportionate, and lawful under Law 81/2018, is **for USJ's DPO and legal service to decide**. It has not been decided.

## Conclusion

Not suitable for real personal data until, at least: account deletion is checked on a phone and has a web page, the DPO has reviewed this assessment, live location and the transfers, and a support and escalation contact is set.

TODO(docs): DPO outcome at sign-off (B106).
