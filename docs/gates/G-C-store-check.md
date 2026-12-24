# G-C store check: Apple guidelines and Google Play policy

**Read on Wed 23 Dec 2026; checked again against the code of `main` at `13c856a8` on Thu 24 Dec 2026. Apple's pages were
not read again. Not legal advice, and nothing here has been submitted.**
Apple's text: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), "Last Updated: October
16, 2026" on the page. Read them again before any submission.

This stands in for the S0-144 line "Apple Compliance Audit checklist read as a list to confirm against Apple's
pages": the third-party checklist itself was not read (it lives in another repository, outside this session's
access), so the list below was built from Apple's guidelines directly.

## Gaps to close first

1. **In-app account deletion is missing** (5.1.1(v)). The server takes the request and completes it; the app has no
   delete screen (its client calls, PR 907, are on `main`).
2. **Moderation contact** (1.2, 1.5): privacy@demo.usj.test (a made-up address) is written in the published draft legal
   texts. The help page's buttons use the server's `support.contact_email`, which ships empty.
3. **No approved privacy policy and no checked public address for it** (5.1.1(i)). The repository holds public pages of
   the draft texts (`www/`); no deploy script was found that copies them to the host.
4. **A demo account for App Review** (2.1(a)) needs USJ.

Closed since the first reading: the iOS privacy manifest now names each kind of data the app collects
(`apps/mobile/app.config.ts`, checked by `tools/checks/ios-data-types.test.ts`).

## The list

| Guideline                                      | What it asks                                                               | Where CoUSJ stands                                                                                                                                                                                         | State         |
| ---------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| 1.2 User content                               | Filter, report with timely response, block, published contact              | Report and block are in the app (one chat message can be reported too, PR 909); chat refuses listed terms, and the list ships **empty** until a moderator fills it                                         | Partly        |
| 1.5 Developer information                      | An easy way to contact you                                                 | Help page; its address setting ships empty                                                                                                                                                                 | Open          |
| 2.1(a) Completeness                            | Demo account and a live back end                                           | Needs an account from USJ and a running server                                                                                                                                                             | Open          |
| 2.3.6 Age rating                               | Honest answers                                                             | Draft answers in the G-C record                                                                                                                                                                            | Open          |
| 2.5.4 Background modes                         | Only for their purpose                                                     | The app declares no iOS location background mode; whether live sharing keeps working on an iPhone with the app off screen has not been tried                                                               | To check      |
| 3.1.3(e) Physical services                     | No in-app purchase                                                         | Rides are physical; no in-app purchase                                                                                                                                                                     | Met by design |
| 3.2.1(viii), 5.1.1(ix) Money, regulated fields | Submitted by the licensed body                                             | `features.wallet` stays off in store builds                                                                                                                                                                | Met by design |
| 4.2 Minimum functionality                      | More than a website                                                        | A native app                                                                                                                                                                                               | Met           |
| 4.8 Login services                             | A second login unless an education account is required                     | The app requires the USJ account: the education exception applies                                                                                                                                          | Met           |
| 5.1.1(i) Privacy policy                        | Link in the store entry and in the app; retention and deletion explained   | Settings opens the privacy notice; its text is not approved                                                                                                                                                | Partly        |
| 5.1.1(ii) Consent                              | Consent, clear purpose strings, easy withdrawal                            | Consents page; the location purpose string is in `app.config.ts`                                                                                                                                           | Met in code   |
| 5.1.1(iv) Permission respected                 | A way round a refusal                                                      | A point can be placed by hand (`e2e/maestro/pins/no-permission-no-drag.yaml` passed on an Android emulator, run 51573520441)                                                                               | Met in code   |
| 5.1.1(v) Account                               | In-app deletion                                                            | See gap 1                                                                                                                                                                                                  | Open          |
| 5.1.2(i) No forced services                    | The app may not require location or notifications to be switched on        | Neither OS permission is required. **Publishing a trip does require the live-location consent** (S0-58): a reviewer could read that as forcing location sharing; the student should know before submission | Risk          |
| 5.1.5 Location                                 | Relevant use, consent first, explain it, no emergency services built on it | Consent sheet before sharing; no emergency service is built on location                                                                                                                                    | Met in code   |
| 5.2.1 Third-party material                     | Permission for names and marks                                             | USJ's name and marks need USJ's permission; the store entry should be USJ's                                                                                                                                | Open          |

"Met in code" means the code does it on `main`; none of this was seen on an iPhone.

## Google Play

The skill `play-policy-insights` was **not** run (it is in Google's Android skills repository, which this session may not
read). The Play side was checked by hand, from the generated Android manifest, the linked libraries' manifests, the code
and Google's own help pages: see [G-C-play-check.md](G-C-play-check.md). Its main findings: no background location and no
permission beyond the foreground location in the release manifest; the foreground-service declaration needs two more sentences, a corrected cadence and a video; the
Data safety draft holds; **account deletion (in the app and on a web link) is the open Play gap**, as it is Apple's. The Data safety draft is in the G-C record; the foreground-service draft is `docs/runbooks/play-foreground-service-declaration.md`.
