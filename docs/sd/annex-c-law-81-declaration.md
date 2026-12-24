**DRAFT, NOT APPROVED**

# Annex C · Pre-filled Law 81 Art. 96 declaration

> Sources: 08 §24 (annexes); 08 §20.2 (Art. 95–96). Written at: B106 (every chapter and annex; `BUILD-STEPS.md` B106).

This is a draft for the project's student, and later for USJ's legal service. Nothing has been filed or sent anywhere. It is not legal advice, no lawyer has reviewed it, and it does not claim that the app complies with any law.

## Before using this draft

- **Whether a declaration is needed is not decided.** Law 81/2018 Art. 94 lists cases that need no permit, including prior consent; USJ's counsel decides which applies (08 §20.2; research 05 §4.1). The competition version is meant to hold invented data only (08 §22).
- **The item list is a summary.** The 14 headings below are the summary of Art. 96 in [research 05 §4.1](../design/research/05-security-privacy.md), made from an unofficial English translation. The repository holds neither the article's wording nor an official form. The exact wording and numbering are to be checked against the Arabic text, which prevails. Only item 12 is numbered by the design (08 §20.2).
- **A declaration for real use must be redone** from the version that will run. The facts below describe the competition version, as in [Annex A](annex-a-privacy-notice.md) and [`data-inventory.yaml`](../data-inventory.yaml).
- **Art. 97** (a licence for data on penal offences, health and some other matters) is a separate open question: harassment reports may count (08 §20.2).

## The 14 items

### 1. Objectives of the processing

Sharing car trips between a member's area and a USJ campus: signing members in, showing trips to people who search, requests and bookings, messages between driver and passenger, running the trip on the day, and handling reports, blocks and disagreements. Counts are used to run the service. No sale of data, advertising, analytics or tracking.

### 2. Data processed, and their sources

- **From the sign-in directory:** name, e-mail address, account identifiers, affiliation (student, teacher or staff; kept for totals), and other account details the sign-in sends. No password is received.
- **From the member:** confirmation of age (18 or older), acceptance of the charter and privacy notice, faculty, home campus, trips, requests and bookings with their points, routes and notes, messages, reports, blocks and contests; for drivers, a statement of licence and insurance (no document) and consent to live location.
- **From the phone:** the point chosen for a pin; a driver's live position during a trip (passed on and sent to the server to estimate arrival times, not stored); rough arrival measures; a push address.
- **Created by the service:** notifications, the "Verified" mark, records of cancellations, no-shows and late arrivals, trip start and arrival records, moderators' decisions, activity and audit records, sessions, server logs.

The column-by-column list is `data-inventory.yaml`. Phone numbers, date of birth, national ID, licence or insurance papers, gender, health data, contacts and photos are not asked for. Free text is stored as typed.

### 3. Categories of persons concerned

Members of the USJ community aged 18 or older (students, teachers and PSG staff), including those who act as moderators or administrators. The competition version uses invented people and test accounts.

### 4. Third parties with access

Other signed-in members (only what Annex A, "Who sees your data", describes); moderators and administrators; the person running the server, who has technical access to everything stored; the outside services of item 10. The public authorities or USJ bodies that may receive data: [to be filled in by USJ legal].

### 5. Retention period

Most data is **not yet removed automatically**, so no complete period can be declared today.

| Data                                                                        | Today                                                                                                                           |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Data download file; its request record                                      | 24 hours; 30 days after that                                                                                                    |
| Short-lived records against abuse and repeated requests                     | About ten days                                                                                                                  |
| Sign-in time records                                                        | Until the session has ended                                                                                                     |
| Conversations and messages                                                  | 30 days after the trip, held longer while a report or disagreement is open                                                      |
| Trips, bookings and requests                                                | Names removed 12 months after the trip, unless a report, disagreement or unfinished seat holds them; some points and notes stay |
| Server log                                                                  | About two weeks; longer on a quiet server                                                                                       |
| Backups                                                                     | Seven daily and four weekly copies; a copy from before each of the last five updates, with no time limit                        |
| Account, reports, decisions, marks, consents, activity records and the rest | No automatic deletion                                                                                                           |

Art. 90 limits retention to the declared period (08 §20.2). The periods to declare: [to be filled in by USJ legal], and the missing removal jobs are to be built before real use.

### 6. Controller: identity and address

CoUSJ student project (competition version). Contact: privacy@demo.usj.test (a made-up address). Postal address: [to be filled in by the project owner]. In real use the design makes USJ the controller and STI the operator (08 §20.1): [to be filled in by USJ].

### 7. Representative, if the controller is abroad

The controller of the competition version names none. [To be confirmed by USJ legal.]

### 8. Processing agencies

The source does not say what this heading covers beyond items 4 and 10. The competition app and server are run by the student who builds them. [To be filled in by USJ legal.]

### 9. Person who handles access requests

Contact: privacy@demo.usj.test. The person or office in real use: [to be filled in by USJ]. In the app a member can download their data once a day, with the limits listed in Annex A. Account deletion **cannot yet be done**: the database records a request, but no screen sends one and nothing completes it.

### 10. Subcontractors

| Service                                                                | What it receives                                    |
| ---------------------------------------------------------------------- | --------------------------------------------------- |
| Google Cloud (competition server)                                      | Everything the server stores and the traffic to it  |
| Microsoft Azure storage (backup copies, can be used)                   | Encrypted backups                                   |
| Expo push service, then Google or Apple                                | Push address, a general sentence, reference numbers |
| OpenFreeMap (emergency map only, when an administrator switches to it) | Network address and map area viewed                 |

The server can also run on the developer's own computer. A map app the driver chooses (for example Google Maps or Waze) receives the trip's stop points without names. Contracts or terms relied on: [to be filled in by the project owner]. USJ's DPO approval for processors is required by the design before real use (08 §20.6); no approval is recorded in the repository.

### 11. Interconnections

The sign-in service (the design connects it to USJ's Microsoft directory; the competition version uses test accounts and does not touch USJ's directory) and the services of item 10. No other database is linked. For real use: [to be filled in by USJ STI].

### 12. Transfers abroad

The competition server is on Google Cloud in a data centre in the European Union, outside Lebanon. Backup copies can be kept in Azure storage, region [to be filled in by the project owner]. The push services and, in an emergency, OpenFreeMap can also process data outside Lebanon. Where real use would be hosted: [to be filled in by USJ STI].

### 13. Integrity and secrecy measures

As built: row-level security on the database and no direct writes by clients; a second sign-in step for staff; an audit record of staff reads and actions; encrypted backups; shortened network addresses in the web server log; no stored live position. These are described, with their gaps, in the other chapters of this dossier and in [known issues](known-issues.md). No independent audit has been made.

### 14. Statement of lawfulness

[To be written and signed by the controller after legal review.] This draft makes no such statement.

## Open points

1. Declare, or rely on an Art. 94 exemption (USJ legal).
2. Check the 14 headings against the official text and any official form.
3. Items 6 to 9, 11, 12, 14 and the authorities of item 4: the bracketed values.
4. Retention periods and the removal jobs not yet built; account deletion.
