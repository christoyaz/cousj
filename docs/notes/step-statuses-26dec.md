# step-statuses-26dec

Statuses and notes set from a check of every open step against main on Sat 26 Dec (read only, no test run).

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                                           |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B21  | Cloud thread (Claude Sonnet, with four Sonnet agents): sorted every open step into ready now, waiting for a phone or the student, or waiting for a date; folded the notes; corrected the step statuses. |

## steps-status

```yaml
steps:
  B05:
    status: in-progress
    notes: 'Token package done. B05b lacks the gallery screenshot flow on main and its font 2.0 run.'
  B05b:
    status: in-progress
    notes: 'Gallery and Inter font on main. Missing: screenshot flow (step/b05b-gallery-shots), a pass at font 2.0, UD-READY item 3.'
  B06:
    status: in-progress
    notes: 'Lane, iOS suites and variables on main; no Codemagic run yet (student). ios-fallback.yml waits for the B06b answer.'
  B08:
    status: in-progress
    notes: 'Code on main; sign-in and sign-out passed on the emulator. Only the phone clip is missing.'
  B08b:
    status: in-progress
    notes: 'Code on main; sign-in and sign-out passed on the emulator. Only the phone clip is missing.'
  B13:
    status: in-progress
    notes: 'Schema and dispatch merged. Only the B13c phone check is left.'
  B13c:
    status: in-progress
    notes: 'Code on main. Missing: push clip, lock-screen shot and p95 from a phone.'
  B14:
    status: in-progress
    notes: 'Map, markers and chips on main. Missing: attribution assertion, third-party-request record, phone and iOS checks.'
  B14b:
    status: in-progress
    notes: 'Chips, numbered stops and clusters on main. Missing: phone and iOS screenshots and checks.'
  B15:
    status: in-progress
    notes: 'Route retry, fetch check, log proof, golden check merged; graph on staging 26 Dec. Left: seeded places and routes.'
  B16:
    status: in-progress
    notes: 'Host and deploy done; only the B16c checks are left.'
  B16c:
    status: in-progress
    notes: 'Staging checks built, not run. Missing: testssl, outsider and rate runs, RAM and S-EDGE-1 records, phone sign-in clip.'
  B17:
    status: in-progress
    notes: 'compose-smoke passes; nightly log search built but off. Missing: alert e-mail record and host restore drill.'
  B19:
    status: in-progress
    notes: 'Code and browser tests on main. Only the staging logout page and session record are missing.'
  B20:
    status: done
    notes: 'Each staff save writes one audit row (pgTAP); member and contest trails on the console.'
  B21:
    status: in-progress
    notes: 'Nightly, compat, pseudo-locale and ADR 0033 on main; Android nightly off. Missing: 3 green nights, iOS video, minutes in the TD.'
  B22:
    status: in-progress
    notes: 'Gate record drafted and out of date; device, staging and iOS checks, sign-off and tag open.'
  B23:
    status: in-progress
    notes: 'Production refusal and nightly reset workflow merged. Missing: pinned route_cache rows, reset key, timed staging reset.'
  B24:
    status: done
    notes: 'onb-01 passed on the emulator, 24 and 25 Dec.'
  B25:
    status: in-progress
    notes: 'link-01 passed on the emulator. Missing: notif-01 run and a staging push on the phone.'
  B26:
    status: in-progress
    notes: 'About has credits, licences, authors and AI line. Missing: TalkBack notes (phone); USJ logo waits for USJ files.'
  B27:
    status: in-progress
    notes: 'pin-01 and map-01 M17 passed 25 Dec. priv-01 has no lane setup and has not run.'
  B28:
    status: in-progress
    notes: 'pub-01 passed on Android for one campus. Missing: second-campus run and the iOS lane run.'
  B29:
    status: done
    notes: 'All series calls and dst-reanchor on main; pub-02 passed on the emulator.'
  B30:
    status: in-progress
    notes: 'Refine mode on main; find-01 and home-01 passed. Missing: p95 record, map-01 M23 run, find-03 search run.'
  B31:
    status: in-progress
    notes: 'find-01 request passed; RU-EXP tested. Missing: map-01 M26 (flow written, no lane setup).'
  B32:
    status: in-progress
    notes: 'Pin refine on main. Missing: find-02 passenger half, find-03 CSM flow setup, both runs.'
  B33:
    status: in-progress
    notes: 'req-01 passed; req-02 written and wired, not yet run.'
  B34:
    status: in-progress
    notes: 'Reminders and lock-screen text on main. Only the phone screenshot is owed.'
  B35:
    status: done
    notes: 'Chat on main. Emulator: chat-01 passed in run 51832363317 (run red on edit-time only), chat-02 in 51526829793 (branch, 24 Dec).'
  B36:
    status: in-progress
    notes: 'All built. trips-01 and trips-02 passed on the emulator; trips-03 has never run.'
  B37:
    status: in-progress
    notes: 'Weekly request, accept, renewal and stop on main. Flow never run and lacks the next-week check.'
  B38:
    status: in-progress
    notes: 'Screens on main; day-02 and arr-01 passed. Owed: day-01, arr-02, map-01 part 2 runs and the S-NAV-1 spike.'
  B38a:
    status: in-progress
    notes: 'Sharing on main; day-03 passed. Owed: log search of route, proxy and database sinks, iOS video.'
  B38b:
    status: in-progress
    notes: 'Live range on trip day, Home and trip page. Missing: ETA source label and airplane-mode check.'
  B38c:
    status: in-progress
    notes: 'Detector and late marks on main. day-04 and day-05 never run; a real geofence run on a phone is owed.'
  B39:
    status: done
    notes: 'Report, block, filter counter, automatic report, send cap and note filter on main; safe-01 passed.'
  B40:
    status: in-progress
    notes: 'Reports, sanctions and safety cancel on main; legal_hold stays by design. Left: console controls to sanction a deleted member and lift that ban.'
  B43:
    status: in-progress
    notes: 'Delete screen, export and retention on main. Missing: delete-settle-first flow, PT-PRIV-02 rest, audit checkpoint, public delete-account page (wording: student).'
  B44:
    status: done
    notes: 'Campuses, gates and calendar pages with their calls and browser specs on main.'
  B45:
    status: in-progress
    notes: 'Rules, settings, reference pages and bounds fixtures on main. Golden changed-setting cases not found.'
  B46:
    status: done
    notes: 'Overview on main; CI runs the seeded console spec.'
  B47:
    status: in-progress
    notes: 'Limits, deep links, T-CAMP tests, search plan, campus sweep done. Owed: off-01, a11y-02, spoofed-header run.'
  B48:
    status: in-progress
    notes: 'G-C record and store checks drafted. Missing: deps/g-c pass, whole verify, iOS evidence, sign-off and tag.'
  B49:
    status: in-progress
    notes: 'Size baseline recorded (JS over budget). No Android nightly yet, no three green nights, iOS videos or timing.'
  B50:
    status: in-progress
    notes: 'Attack script, pentest suites and MobSF on main. Open: partial rows, PT-BOPLA-04, web scan, candidate scan.'
  B50a:
    status: in-progress
    notes: 'WAF lane and weekly job on main; one detection run. Owed: second run, findings, PT-WAF-05, waf staging names.'
  B51:
    status: in-progress
    notes: 'TD and SD drafts on main with TODO(docs) left; student review owed.'
  B52:
    status: in-progress
    notes: 'Guide drafts and console screenshots on main. Missing: member screenshots, index rows, PC install.'
  B53:
    status: planned
    notes: 'Needs testers and a date from the student; no script or findings sheet yet.'
  B55:
    status: in-progress
    notes: 'Core deck is on main; gate record of 24 Dec is stale. Tape, student yes and tag owed.'
  B56:
    status: done
    notes: 'X1 design re-check signed in the review log by Claude under delegation, Tue 15 Dec.'
  B57:
    status: in-progress
    notes: 'Car tables, calls, screens and publish built, switched off. Left: model seed, share card, change car on a ride, e1-01.'
  B58:
    status: in-progress
    notes: 'Only log redaction merged. Upload and photo-link work is on step/b58-photo-db; no M45 screens on main.'
  B61:
    status: planned
    notes: 'Design is on a branch; parked until the student answers on live traffic.'
  B68:
    status: in-progress
    notes: 'Design merged (#1167). Only the sign-off record is left.'
  B69:
    status: in-progress
    notes: 'Tables, settings, fuel reader, hourly job and manual entry built. Left: other admin calls, C12, jump hold, retention.'
  B70:
    status: in-progress
    notes: 'Formula and price columns built (#1172); publish choice in #1174. Left: edit, invite, accept, renewal, settlement.'
  B72:
    status: in-progress
    notes: 'Records, totals and Your impact built, switched off. Left: money and rush-hour figures, console block, demo data.'
  B74:
    status: in-progress
    notes: 'Design pass is on step/b74-x4-design, not on main or signed.'
  B75:
    status: in-progress
    notes: 'Ratings built, switched off. Left: e4-01 has never run; no Rate on past trips.'
  B76:
    status: done
    notes: 'Counts, My ratings, person card, request reads and console ratings built, switched off.'
  B77:
    status: in-progress
    notes: "Gate G-X4 drafted, not passed; needs privacy notice, staging switch, clip and the student's decision."
  B78:
    status: in-progress
    notes: 'Design pass is on step/b78-x5-design, not on main or signed.'
  B79:
    status: in-progress
    notes: 'Screen, share card and switch built. Left: interrupt link, offline share, car on the card, e5-01.'
  B81:
    status: in-progress
    notes: 'Design and boards on a branch; hallway test and signature owed; parked until Sunday.'
  B89:
    status: done
    notes: 'X7 design pass signed in the review log by Claude under delegation, Tue 15 Dec; M69 and M70 boards drawn.'
  B91:
    status: in-progress
    notes: 'Built on unmerged step/b91 branches; nothing on main yet.'
  B93:
    status: in-progress
    notes: 'Built on an unmerged branch; being landed.'
  B94:
    status: in-progress
    notes: 'Built on unmerged step/b94 branches; waits for the saved-places work (same functions).'
  B95:
    status: in-progress
    notes: 'Built on an unmerged branch (step/b95-admin-stats).'
  B96:
    status: in-progress
    notes: 'Built on unmerged step/b96 branches; nothing on main yet.'
  B98:
    status: planned
    notes: 'Not started. The record can be drafted now; final flags and signature come after Mon 4 Jan.'
  B99:
    status: planned
    notes: 'Run waits for the freeze. Open now: WAF blocking mode, Annex J, report skeleton. No report yet.'
  B100:
    status: in-progress
    notes: 'Runbooks and calendar exist, most never run. Open: release.md, Trivy pin, production-mode smoke, scans, walk-throughs.'
  B101:
    status: in-progress
    notes: 'k6 runners and staging reads on main. Open: publish p95, staging run against targets, memory, TD report.'
  B102:
    status: in-progress
    notes: 'Some labelling fixes landed. Missing: full pass, TalkBack and font-scale runs, results table in the TD.'
  B104:
    status: in-progress
    notes: 'Campuses, past commutes, ratings seeded. Open: reset under 30 s, car and price scene data.'
  B105:
    status: in-progress
    notes: 'Chapters drafted. Open: extras FS sections, generated tables, TODOs, PDF builds beyond the docs index, sign-off.'
  B109:
    status: in-progress
    notes: 'User and admin guides drafted. Open: extras sections, screenshots, FAQ match, sign-off.'
  B110:
    status: planned
    notes: "Not started. release.yml and SBOM can be built now; builds and the student's tag come after the freeze."
  B111:
    status: in-progress
    notes: 'Shot list and security clip script drafted. Open: captions, extras in the shot list, recording after the freeze.'
  B112:
    status: in-progress
    notes: 'Deck and question bank on main. Open: update for extras, export, rehearsal log, timed rehearsals.'
  B113:
    status: in-progress
    notes: 'Three handover drafts on main. Open: finish them, walkthrough script and recording.'
  B114:
    status: planned
    notes: "Not started. Drafts can be written now; submission is the student's."
  AT-3:
    status: in-progress
    notes: 'Brand, icon, splash on main. Open: console screenshots and amendment now; member images need an emulator run.'
```
