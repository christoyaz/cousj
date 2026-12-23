# Security clip: script (draft)

Draft for the student. 60 to 90 seconds, English with captions, recorded from a terminal running
`security/demo-attacks.sh` on the **local** stack. The script is not on `main` yet (step B50); the scenes below follow
what its builder says it shows, and are checked against its real output before recording.

**Differs from design 08 §25.7 and demo script §6:** both say the clip runs against our own staging and includes a
`security:all` summary. The script runs on the local stack only, so no line or caption here says staging. Changing the
design and the script's wording, or the script, is the student's decision before recording.

Every attempt is made with fictitious personas, and each refusal is shown beside the rightful request that works.

| #   | On screen (what is tried)                            | Narration and caption                                                 |
| --- | ---------------------------------------------------- | --------------------------------------------------------------------- |
| 0   | Title card                                           | "Seven things an attacker might try on CoUSJ, on our test stack."     |
| 1   | A visitor with no account reads a trip               | "Without signing in, you cannot read trips."                          |
| 2   | One member reads another passenger's seat            | "A member sees their own seats, not other people's."                  |
| 3   | A driver writes their trip's status directly         | "No app writes a table directly. Every change goes through a check."  |
| 4   | A member gives themselves an admin role              | "Nobody can make themselves an administrator."                        |
| 5   | Someone joins the live car of a trip they are not on | "Only the booked passengers can follow a car."                        |
| 6   | An arrival report that carries a position            | "An arrival says 'arrived', never where you are."                     |
| 7   | A client sends its own price                         | "Prices are worked out by the server, never taken from a phone."      |
| 8   | The two wallet lines, printed as NOT BUILT           | "The test wallet is not built, so its two attacks are not shown yet." |

End card: "Seven refused, each next to the request that is allowed."

## Before recording

- `security/demo-attacks.sh` on `main`, and one full run whose output matches the table.
- `pnpm security:all` summary: add a closing shot only when it exists and passes.
