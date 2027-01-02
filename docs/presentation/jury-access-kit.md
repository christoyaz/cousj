# Jury access kit

> Sources: 09 §9.1, §9.2; `demo-script.md` §2 and §3; [the demo reset runbook](../runbooks/demo-reset.md); `.github/workflows/demo-reset.yml`; `docs/generated/settings.md`. Written at: B114 (Fri 1 Jan 2027).

**Draft, not approved.** Blanks in `[square brackets]` are for the student. This repository is public, so no staff password and no private link goes in this file.

CoUSJ is a competition prototype on a test server. Every person, trip and message in it is invented. The test server does **not** sign in with real USJ accounts: a demo identity provider stands in for USJ's Microsoft sign-in ([deployment guide, chapter 5](../dg/05-identity.md) explains the stand-in and the switch to USJ's directory). Please do not enter real personal data or a real password.

## What you need

| Item                            | Value                                                                                              |
| ------------------------------- | -------------------------------------------------------------------------------------------------- |
| Android app                     | An Android 8.0 or later phone or emulator. APK: `[APK LINK]`, SHA-256 `[APK SHA-256]`              |
| Console (staff)                 | <https://console.cousj-staging.duckdns.org>                                                        |
| Demo charter and privacy notice | <https://www.cousj-staging.duckdns.org> (demo texts; USJ has not approved them)                    |
| iPhone                          | No real iPhone build. Videos from a cloud simulator, labelled "iOS simulator": `[iOS VIDEO LINKS]` |
| Demo video                      | `[VIDEO LINK]`                                                                                     |
| The test server                 | Planned to stay up until Sunday 28 February 2027                                                   |

## Install the Android app

1. Download the APK on the phone and check its SHA-256 if you can.
2. Open it. Android asks to allow installs from the browser or file manager: allow it for this one install.
3. Open CoUSJ. The ribbon "STAGING · fictitious data" shows on every screen.
4. Tap sign in, then type a username and the demo password on the page that opens.

## Demo accounts

The members are fictitious and share one demo-only password, written in [`infra/keycloak/personas.example.md`](../../infra/keycloak/personas.example.md). That page says the values are for local use and CI; the member accounts use the same password on this test server. The two staff accounts do **not** use it.

| Username       | Who to be                       | What to try                                       |
| -------------- | ------------------------------- | ------------------------------------------------- |
| `karim.haddad` | A driver                        | Publish a trip, answer requests, run the trip day |
| `maya.khoury`  | A passenger                     | Search, request a seat, chat, report              |
| `lea.azar`     | A member with a waiting request | See requests and the profile card                 |
| `jad.tannous`  | A new member                    | A profile without the "Verified" mark             |
| `yara.rizk`    | Signed in once, not set up      | The first run (until someone else completes it)   |

The seeded trips are dated from the moment the data was loaded. To see a whole ride, use two devices or sign out and back in as the other person.

## The console

The console is for moderators and administrators. It needs a staff account, its own password and a 6-digit code from an authenticator app, set up at the first sign-in (the demo reset removes it).

| Item                      | Value                                                           |
| ------------------------- | --------------------------------------------------------------- |
| Staff access for the jury | `[GIVEN PRIVATELY BY THE STUDENT, OR "SHOWN IN THE DEMO ONLY"]` |

## The data is reset every night

A scheduled job reloads the demo data once a night, when it is turned on. It is set for 00:17 Beirut time in winter but often starts hours later (between about 04:00 and 06:15 from 28 December to 1 January). The app gives errors for a minute or so while it runs. A reset signs everyone out and replaces everything created since the last one. Several jurors may share an account, so another person's actions can appear.

## What is switched off

As the code ships, live location sharing is on and every extra is off: cars and photos, fair pricing and impact, ratings, the emergency screen, the test wallet and the comforts. The live-traffic button is off and no traffic provider is set. An administrator can change some of these on the console's Settings page; `[CONFIRM THE SETTINGS ON THE TEST SERVER ON THE DAY THE KIT IS SENT]`.

Not available at all: signing in with a real USJ account, a production server, a store listing, and push notifications on iPhone.

## If something does not work

Contact: `[STUDENT CONTACT]`. Please say which account you used, what you tapped and the time.
