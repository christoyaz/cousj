# b52-step-status-24dec

A status for every step, read from main at add4c2e7 on Thu 24 Dec 2026. A step with no entry is planned (not started, moved, dropped or not fired).

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B52  | Cloud thread (Claude Sonnet, Opus critic): checked every step against main and set its status. |

## steps-status

```yaml
steps:
  B00:
    status: done
    notes: Design sections done and UD-READY signed by the student on 11 Nov (decisions log).
  B01:
    status: done
    notes: 'Both parts merged (#2, #4).'
  B01a:
    status: done
    notes: 'Repo rails merged in #2.'
  B01b:
    status: done
    notes: 'Docs skeleton and docs checks merged in #4.'
  B02:
    status: done
    notes: Parts a, b, c merged.
  B02a:
    status: done
    notes: CI merge gate merged (#6).
  B02b:
    status: done
    notes: Scanners merged (#10).
  B02c:
    status: done
    notes: Licence and coverage checks merged (#20).
  B03:
    status: done
    notes: Parts a, b, c merged.
  B03a:
    status: done
    notes: Local stack and db job merged (#22).
  B03b:
    status: done
    notes: Settings and helpers merged (#28).
  B03c:
    status: done
    notes: Audit log and job runs merged (#30).
  B04:
    status: done
    notes: Parts a to d merged.
  B04a:
    status: done
    notes: i18n and lint rails merged (#35).
  B04b:
    status: done
    notes: App scaffold merged (#37).
  B04c:
    status: done
    notes: Native checks and brand merged (#47).
  B04d:
    status: done
    notes: Phone clip and device notes recorded (#59).
  B05:
    status: in-progress
    notes: Token package done; B05b still lacks the component gallery and its screenshots.
  B05a:
    status: done
    notes: Token package merged (#71).
  B05b:
    status: in-progress
    notes: No dev gallery route, gallery flow or four-setting screenshots; bundled Inter font also absent. Primitives, strips and states are on main.
  B06:
    status: in-progress
    notes: ios-fallback.yml not built (waits for the student answer on B06b); Codemagic run, video, minutes and tinted icon shot owed.
  B07:
    status: done
    notes: Keycloak realm merged (#53).
  B08:
    status: in-progress
    notes: Code on main; only a phone run or the student is missing. All code on main; only the B08b phone sign-in and sign-out clip is missing.
  B08a:
    status: done
    notes: Sign-in plumbing merged (#76).
  B08b:
    status: in-progress
    notes: 'Code on main; only a phone run or the student is missing. Screens done; sign-in, sign-out, refused flows passed on emulator 24 Dec (run 51593884949, fix branch). Missing: phone run and clip.'
  B09:
    status: done
    notes: Auth hooks and roles merged (#80); refused-user flow passed on emulator 24 Dec.
  B10:
    status: done
    notes: Persona matrix harness with canary merged (#86).
  B11:
    status: done
    notes: Parts a, b, c merged.
  B11a:
    status: done
    notes: Member, block and place tables merged (#90).
  B11b:
    status: done
    notes: Private tables, helpers, settings merged (#91).
  B11c:
    status: done
    notes: Inventory check, ERD and types merged (#92).
  B12:
    status: done
    notes: Realtime plumbing merged (#94) with integration run recorded.
  B13:
    status: in-progress
    notes: Code on main; only a phone run or the student is missing. Schema and dispatch merged; only B13c device work left.
  B13a:
    status: done
    notes: Inbox, outbox, token schema merged (#96).
  B13b:
    status: done
    notes: Dispatch functions and fake push server merged (#97).
  B13c:
    status: in-progress
    notes: Code on main; only a phone run or the student is missing. Student push credentials and Firebase file variable, then push clip, lock-screen shot and p95 on phone.
  B14:
    status: in-progress
    notes: Tiles pipeline done; map chips and numbered stops, plus device screenshots, still missing.
  B14a:
    status: done
    notes: Tiles and style tools on main; first real Lebanon build ran and was sent to staging 24 Dec (map-data run 51611411290).
  B14b:
    status: in-progress
    notes: Chip drawing module, numbered stops, time and campus chips not built; reference screenshots, S-UI-2, phone and iOS map checks owed.
  B15:
    status: in-progress
    notes: No route-retry job, no edge-fetch-safe Semgrep rule, no routing log proof (PT-LOG-01). Graph built 24 Dec but not sent to staging.
  B16:
    status: in-progress
    notes: Host and deploy work; staging checks of B16c not built or run.
  B16a:
    status: done
    notes: Production compose, Caddy, host scripts, ops-health and sign-in settings checks on main.
  B16b:
    status: done
    notes: Deploy workflow and preflight on main, deploying after each merge.
  B16c:
    status: in-progress
    notes: No staging Realtime non-member, testssl or PT-RATE-05 check, no S-EDGE-1 or RAM record; phone sign-in clip owed.
  B17:
    status: in-progress
    notes: No weekly compose-smoke (PT-RATE-06) or nightly log-grep (PT-LOG-01). Alert e-mail and restore drill on host unrecorded.
  B18:
    status: done
    notes: Scaffold, local setup and hosting all on main.
  B18a:
    status: done
    notes: Console scaffold merged (#77).
  B18b:
    status: done
    notes: Playwright, CSP and shared components on main.
  B18c:
    status: done
    notes: Deploy builds the console on the host; staging deploys succeed (24 Dec 15:47Z).
  B19:
    status: in-progress
    notes: Code on main; only a phone run or the student is missing. Code and sign-out test (stand-in provider) on main; Keycloak logout page still to be seen on staging.
  B20:
    status: in-progress
    notes: Audit page and catalogue test done; campus, place and legal-text saves lack a test that exactly one audit row is written.
  B21:
    status: in-progress
    notes: Nightly Android, changed and log-grep jobs, android-compat, pseudo-locale, F3 ADR not built; no three green nights, iOS auth-01 video or measured minutes.
  B22:
    status: in-progress
    notes: Gate record drafted only; depends on B21. Container name still copied across tools; device, staging and iOS checks, nightly lane, student sign-off and tag open.
  B23:
    status: in-progress
    notes: 30 places and golden routes landed. Pinned route_cache rows, production refusal of seeded database (T-SEED), and timed staging reset are absent.
  B24:
    status: in-progress
    notes: 'Code on main; only a phone run or the student is missing. Screens and RPCs on main. Only onb-01 run missing: flow exists, no recorded passing run.'
  B25:
    status: in-progress
    notes: 'Code on main; only a phone run or the student is missing. Inbox, push prompt, routing on main. Missing: notif-01 and link-01 runs, staging push clip on phone.'
  B26:
    status: in-progress
    notes: 'About page still version and build only: no authors, licences, map credits, logo or AI-use line (M66b). TalkBack notes owed.'
  B27:
    status: in-progress
    notes: expo-animation skill not vendored; pin-01, priv-01 and map-01 runs owed.
  B28:
    status: in-progress
    notes: pub-01 has no iOS path; Android runs for two campuses owed.
  B29:
    status: in-progress
    notes: 'Missing: skip and restore date, update_trip_series and its screen scope, dst-reanchor job, list_my_series, get_trip_series.'
  B30:
    status: in-progress
    notes: trip-quote has no refine mode, so search detours stay estimates. EXPLAIN and p95 records absent; find-01, home-01 not run.
  B31:
    status: in-progress
    notes: The M26 part of map-01 is not written; find-01 run owed. RU-EXP not named in any test.
  B32:
    status: in-progress
    notes: 'App calls pin refine but trip-quote refuses that mode: server context and function part absent. find-02, find-03 also unrun.'
  B33:
    status: in-progress
    notes: Accept and decline built. Flow req-02 (auto-withdraw) does not exist; req-01 has no recorded run.
  B34:
    status: in-progress
    notes: 'Code on main; only a phone run or the student is missing. Reminders and lock-screen text on main. Missing: lock-screen screenshot from a phone.'
  B35:
    status: in-progress
    notes: 'Code on main; only a phone run or the student is missing. Chat on main. Missing: chat-01 and chat-02 runs. RU-CHAT not named in tests.'
  B36:
    status: in-progress
    notes: Route recompute (svc.apply_route_recompute), remove-passenger screen and weekly scope choice on edit and cancel sheets are absent; trips flows unrun.
  B37:
    status: in-progress
    notes: Table, ending and weekly cancel landed. Nothing lets a passenger book a weekly seat or renews it; no app choice, no every-Monday flow.
  B38:
    status: in-progress
    notes: map-01 parts for M23 and M26 and the URL logger of day-02 not built; day-01, day-02, arr-01, arr-02 runs and the S-NAV-1 spike owed.
  B38a:
    status: in-progress
    notes: Sharing code on main. Log search for coordinates (log-grep, PT-LIVE-05) not built. Also day-03 run and iOS video owed.
  B38b:
    status: in-progress
    notes: Live range only on the trip day page; Home next ride and trip page show planned times. OSRM on staging unverified.
  B38c:
    status: in-progress
    notes: 'Code on main; only a phone run or the student is missing. Detector, marks, 15-minute replacement on main. Missing: day-04 and day-05 runs, real geofence run on a phone.'
  B39:
    status: in-progress
    notes: Report and block landed. Community filter hit counter, automatic report after three hits, refused-send cap and request-note filter absent; safe-01 unrun.
  B40:
    status: in-progress
    notes: admin_security_cancel and its console button absent; closing a report does not clear legal_hold (card follow-up).
  B41:
    status: done
    notes: Users and Staff pages, Manage roles link and browser specs on main.
  B42:
    status: done
    notes: Contest RPCs, C04 pages and browser spec on main.
  B43:
    status: in-progress
    notes: Delete account pages and route, privacy summary, served delete-account web page, T-VER-7, PT-PRIV-02, priv-03 absent.
  B44:
    status: in-progress
    notes: Campuses and gates built. Calendar page (C08) and admin_upsert_holiday, admin_delete_holiday absent.
  B45:
    status: in-progress
    notes: Rules, settings and reference pages on main. Shared bounds fixtures for Vitest and pgTAP (06 section 11) not found.
  B46:
    status: done
    notes: Overview on main; stack spec checks seed counts, passed 3 of 3 locally (PR 808); CI does not run it.
  B47:
    status: in-progress
    notes: Limits for contests, live starts and the search flag absent; T-CAMP-6 and search EXPLAIN evidence absent; campus sweep never run.
  B48:
    status: in-progress
    notes: No G-C record, grouped dependency pass, store-policy check or iOS evidence; depends on open core steps; student sign-off and tag.
  B49:
    status: in-progress
    notes: No scheduled Android run on API 34 and 36, no three green nights, iOS videos or full start-up baseline.
  B50:
    status: in-progress
    notes: Attack script landed. ZAP, testssl, MobSF, committed report pack, finding dispositions and unbuilt pentest rows are missing.
  B50a:
    status: in-progress
    notes: WAF config, local test and drafts on main. Weekly waf-lane job, PT-LOG-01 and two staging detection runs absent.
  B51:
    status: in-progress
    notes: TD and SD chapters drafted but still hold unfilled sections; generated parts and student review open.
  B52:
    status: in-progress
    notes: Guide drafts on main. User guide has no screenshots; install guide not followed on the PC; docs index check open.
  B55:
    status: in-progress
    notes: Gate record drafted only. Demo tape, core deck v0, student yes and tag absent.
  B56:
    status: done
    notes: X1 design re-check signed in the review log under delegation, Tue 15 Dec.
  B58:
    status: in-progress
    notes: Log redaction landed (#934); the photo work is absent.
  B62:
    status: planned
    notes: 'Retired id: moved to B38a on 8 Oct, so no work is owed here. Exclude from counts.'
  B63:
    status: planned
    notes: 'Retired id: moved to B38b on 8 Oct, so no work is owed here. Exclude from counts.'
  B65:
    status: planned
    notes: 'Retired id: moved to B38c on 8 Oct, so no work is owed here. Exclude from counts.'
  B89:
    status: done
    notes: X7 design pass signed in the review log, with the M69 and M70 boards drawn.
  B99:
    status: planned
    notes: Self-pentest after the freeze not started; no pentest report. Local pentest tools belong to B50.
  B100:
    status: in-progress
    notes: 'Edge rate limit module, preflight and some runbooks exist. Missing: most listed runbooks, maintenance calendar, production-mode smoke, scans, staging walk-throughs.'
  B101:
    status: in-progress
    notes: 'Only search warm-up and timeout fixes are on main. Missing: k6 runner, staging run against targets, EXPLAIN plans, report in evidence/load.'
  B102:
    status: in-progress
    notes: 'Some labelling and screen-reader fixes landed. Missing: full pass of core screens, TalkBack and font-scale runs, results table in the TD.'
  B104:
    status: in-progress
    notes: 'Base seed has pins, safety data and Verified histories. Missing: v2 density on every campus, two weeks of past commutes, extras data, check of reset under 30 s.'
  B105:
    status: in-progress
    notes: 'TD and FS chapters drafted. Missing: remaining unfilled sections in several chapters, PDF build record, sign-off.'
  B106:
    status: in-progress
    notes: 'SD chapters drafted. Missing: unfilled sections, security results, pentest report, evidence pack, PDF, sign-off.'
  B107:
    status: in-progress
    notes: 'Install guide and Linux cloud dry runs on main. Missing: classmate stranger test, Ubuntu transcript in evidence/stranger-test, fixes, sign-off.'
  B108:
    status: in-progress
    notes: 'Deployment guide drafted. Missing: rehearsal on a fresh VM with 06a to 06c, transcript, restore drill, DEP clip, sign-off.'
  B109:
    status: in-progress
    notes: 'User and admin guides drafted. Missing: extras sections, member screenshots, sign-off.'
  B112:
    status: in-progress
    notes: 'Question bank and draft demo script on main. Missing: the deck, timed rehearsals, demo script acceptance.'
  B113:
    status: in-progress
    notes: 'Handover drafts on main. Missing: the dated plan (still unfilled), recorded walkthrough and its link.'
  AT-1:
    status: planned
    notes: 'Dropped by the student on 15 Dec: Keycloak stands in. No work owed. Exclude from counts.'
  AT-2:
    status: planned
    notes: 'Not fired: no USJ Apple team, default applies (iOS stays simulator-only). No work owed.'
  AT-3:
    status: in-progress
    notes: Brand tokens, app icon and splash on main; screenshots and user guide images not regenerated.
```
