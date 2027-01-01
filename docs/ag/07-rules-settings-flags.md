# 07 · Rules, app settings and feature flags

> Sources: 09 §9.2 (AG, chapter 07); 06 §9.9–§9.10; the generated settings reference (09 §9.3); screenshots from the console Playwright specs (09 §9.3). Written at: B52 (draft), B109 (complete). Checked against the code on Wed 23 Dec 2026: `apps/console/src/pages/settings/`, `components/VersionedSettingsForm.tsx`, `packages/i18n/en.json` (`console.settings.*`), migrations `b45_*`, `b11b_private_helpers`, `b38a_live_switch_on`.

**Draft status.** The **Rules** and **App settings** pages are built. **Console sign-in has been run only on a local stack** (chapter 02), so none of the screens below has been used with a real staff account. It is written from the code. Both are in the menu (**App settings** for admins only), at `/rules` and `/settings`.

## The two pages

| Page             | Who                            | What                                                                                                                                                   |
| ---------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Rules**        | admins change; moderators read | Cancellations, No-shows, Contests, Requests, Invites, Trips, Matching, Chat, Reliability, Moderation, Late arrival, Arrival, Releases, Repeating trips |
| **App settings** | admins only                    | every other group, such as Public app config, Support contact, System and the feature flags                                                            |

![Rules page as a moderator reads it](img/07-rules.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as a moderator. The demo data shortens `contest.window` to 3 minutes; the shipped default is 24 hours._

![App settings with the feature switches](img/07-app-settings.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as an admin._

## Faculties and legal texts

**App settings** also has **Reference data**, for admins. **Faculties**: add or edit a faculty (code, name, kind, order, and whether it is offered to members), with a reason. **Legal texts**: publish a new version of the charter, privacy notice, live location notice, wallet terms or licences, with a reason. A published text cannot be edited; a correction is a new version. Every member, you included, must accept a new charter or privacy notice in the app, and the console stays closed to you until you do. Drivers must accept a new live location notice before they publish another trip.

## Change a setting

1. Edit the values. A value outside its limits blocks the review.
2. Press **Review changes**: you see each old and new value.
3. Write a reason and press **Save settings**.

Up to 50 values are saved together, all or none. If someone else saved first, the page shows their values and you make your change again. Each change is recorded in the audit log. A greyed value is read-only.

## Feature flags

A flag (`features.*`) turns an optional part of CoUSJ on or off. They ship **off** and **read-only**, so a flag cannot be turned on from the console. The exceptions are `features.live_location`, which is on and can be changed, `features.urgence` (the Emergency screen), `features.ratings` (ratings and reliability counts), `features.vehicles` (cars), `features.pricing` (cost sharing) and `features.impact` (Your impact), which are off and can be turned on once signed off. Ratings, cars and cost sharing also wait for the new privacy notice, and cost sharing for cars to be on. Also off and changeable, until the extras are signed off: `features.admin_stats`, `features.notification_preferences`, `features.offline_card` and `features.place_search`, and `features.live_traffic` (the See live traffic button), which also waits for the privacy notice, and `features.saved_searches` (saved rides and alerts), which waits for it too.

Other read-only values include `moderation.suspend_days` (7 and 30) and `moderation.ban_requires_admin`.

## Not built yet

- The history of a setting in these pages (the component exists but no page opens it).
- A generated list of all settings with their defaults. [`docs/generated/config-reference.md`](../generated/config-reference.md) lists environment variables and host configuration, not the settings' defaults.
- The review targets (48 hours for a report, 120 hours for a contest) are fixed defaults, not settings you can edit.
