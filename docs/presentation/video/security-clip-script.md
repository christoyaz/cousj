# Security clip: script (draft)

Draft for the student. 60 to 90 seconds, English with captions, recorded from a terminal running
`security/demo-attacks.sh` on the **local** stack. The script is on `main` (step B50); check the scenes below against its real output before recording.

Design 08 §25.7 and demo script §6 say the same: the recorded clip runs on the local stack, so no line or caption here
says staging.

Every attempt is made with fictitious personas, and each refusal is shown beside the rightful request that works.

| #   | On screen (what is tried)                            | Narration and caption                                                                          |
| --- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 0   | Title card                                           | "Nine things an attacker might try on CoUSJ, on our test stack."                               |
| 1   | A visitor with no account reads member profiles      | "Without signing in, you cannot read profiles."                                                |
| 2   | One member reads another's private profile           | "A member's private profile is theirs alone."                                                  |
| 3   | A driver writes their trip's status directly         | "No app writes a table directly. Every change goes through a check."                           |
| 4   | A member gives themselves an admin role              | "Nobody can make themselves an administrator."                                                 |
| 5   | Someone joins the live car of a trip they are not on | "Only the booked passengers can follow a car."                                                 |
| 6   | An arrival report that carries a position            | "An arrival says 'arrived', never where you are."                                              |
| 7   | A client sends its own price                         | "A phone cannot send a price: the server refuses it. Pricing is switched off in this version." |
| 8   | The two wallet lines, printed as NOT BUILT           | "The test wallet is only partly built, so its two attacks are not shown yet."                  |
| 9   | A driver reads a single rating about themself        | "A member sees their own totals, never who gave what."                                         |
| 10  | A stranger rates a ride they were not on             | "Only the two people of a ride can rate it."                                                   |

End card: "Nine refused, each next to the request that is allowed."

## Before recording

- The attack list in `tools/security/demo-attacks.ts` has since grown: it also tries
  the statistics, place search and notification switches, added after the last dated run
  (`evidence/security/g-x4-attacks-2026-12-28.md`: nine refused, two NOT BUILT). Run it again and add a row for each
  new line, or say in the clip that it shows a selection.

- One full run of `security/demo-attacks.sh` whose output matches the table.
- `pnpm security:all` summary: the command exists; add the closing shot only when a run passes.
