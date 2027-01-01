# 05 · Load the demo data

> Sources: design 02 §14 (seed data design); `supabase/seed.sql`, `supabase/seed/local-placeholders.sql`, `supabase/seed/demo*.json`, `packages/test-fixtures/personas.json`, `tools/seed/demo-reset.ts`, `tools/seed/seed*.ts`, `tools/keycloak/realm.ts`, `infra/keycloak/personas.example.md`, the root `package.json` script `demo:reset`, on `main`, Fri 18 Dec 2026. Written at: B52 (draft), B107 (complete). Updated Wed 23 Dec 2026 against `main`.

**Draft status.** Written from the scripts and the seed files; `pnpm demo:reset --target local` was then run on a Linux cloud machine on Wed 23 Dec 2026 ([the Linux transcript](transcript-linux-cloud-2026-12-23.md)). A count read from a data file says so; where a statement still depends on a run, it says UNVERIFIED.

## 5.1 Two layers of data

| Layer     | Loaded by                                                                                  | What it holds today                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reference | `pnpm db:reset` (and so `pnpm demo:reset`), from `supabase/config.toml`                    | the migration `supabase/migrations/20261222160000_b23_reference_rows.sql`: the 9 campuses and the holiday calendar 2026-27 (17 rows), and `20261223080000_b23_faculty_rows.sql`: the faculties, and `20261225351500_b15_reference_places.sql`: 51 common spots, on every host (`supabase/seed.sql` holds no rows now). `supabase/seed/local-placeholders.sql`: a **placeholder** live-location notice, local stack only, so a driver can publish. No person, no trip. |
| Demo      | `pnpm demo:reset --target local` (chapter 5.3), from `tools/seed/seed.ts` and its siblings | The fictitious members, their identities, trips, requests, seats, chats, weekly series and a few reports. Local stack only.                                                                                                                                                                                                                                                                                                                                           |

The app's settings (`app_settings`) are not in `seed.sql`: the migrations insert them (so do the campuses and holidays now). Design 02 §14.1 also lists faculties, about 50 places, vehicle models, pricing settings and the fuel table in the reference layer. Built in the reference layer: the reference-rows migration carries campuses and holidays, and `20261223080000_b23_faculty_rows.sql` carries the faculties. The migrations also load the pricing settings, electricity prices and eight car-category rows, and `20261225366900_b57_vehicle_models.sql` the ADEME car models (model year 2026 only). `20261225351500_b15_reference_places.sql` loads 51 common spots (`places`: public places with OpenStreetMap points under ODbL) on every host, skipping any already there by id or name; the demo seed carries the same spots, which the staging wipe keeps. **NOT BUILT in the reference layer:** the wallet tables are not in the migrations yet (the steps that add them will add their rows), and the fuel-price table starts empty.

Every person, e-mail address and plate in the demo layer is fictitious (design 02 §14.2): e-mails end in the reserved `.test` domain, and no phone number exists.

## 5.2 The people

`packages/test-fixtures/personas.json` lists 44 personas. **40 are loaded as members** (24 students, 10 teachers and 6 PSG staff, by the file's `group` field). The other 4 are edge personas that exist only in the Keycloak realm, so the sign-in hooks have something to refuse: `guest.acct1`, `foreign.tenant`, `lookalike` and `no.oid` (design 08 §5.5).

Of the 40: 16 are drivers, 1 is suspended (`tarek.daher`), 1 banned (`omar.zein`) and 1 not onboarded (`yara.rizk`), per `supabase/seed/demo.json`. Two are staff, **`lina.fares`** (moderator) and **`joseph.chahine`** (admin); they are the console sign-ins (chapter 07).

The named personas of design 02 §14.3, by the code the tests use:

| Username         | Role in the demo                                                                         |
| ---------------- | ---------------------------------------------------------------------------------------- |
| `karim.haddad`   | The driver of the demo: weekly commute to CST, a trip today, past trips                  |
| `maya.khoury`    | A passenger with a seat on Karim's trip today                                            |
| `jad.tannous`    | A new passenger with a pending request on a trip of Karim's                              |
| `rana.nassar`    | A passenger (design 02 §14.3 gives her a Wednesday pin; the seed was not checked for it) |
| `elie.karam`     | Member without a completed trip                                                          |
| `ziad.hayek`     | Blocked by Karim (the seed's first block)                                                |
| `tarek.daher`    | Suspended for 7 days from the reset                                                      |
| `lea.azar`       | A past passenger with a completed trip; also a pending request on Karim's T1             |
| `yara.rizk`      | Not onboarded: starts at the first-run screens                                           |
| `lina.fares`     | Moderator (console)                                                                      |
| `joseph.chahine` | Admin (console)                                                                          |

The remaining members have generated Lebanese names and fill the search results.

**How they sign in.** Each persona is a user of the local Keycloak realm `usj-dev` (chapter 04). Username is the `username` of the file or the persona's e-mail (`karim.haddad@net.demo.usj.test`); the password is `cousj-demo`, the same for all of them. It is not a secret and works on the local stack only (`infra/keycloak/personas.example.md`). The seed writes the app's own rows (`auth.users`, `auth.identities` with provider `keycloak`, profiles, roles) so that the first sign-in lands on the seeded account. **A first sign-in lands on the seeded account:** in [the dry-run log](dry-run-2026-12-23.md), a throwaway script signed eight personas in through Keycloak and GoTrue on a freshly loaded demo database. Seven got their seeded account (`karim.haddad`, `maya.khoury`, `yara.rizk`, `lina.fares` as moderator, `joseph.chahine` as admin, `tarek.daher` as suspended, `omar.zein` as banned), no new account was made, and `lookalike` was refused. No test in the repository repeats this; the one related check is in `pnpm int:test` (`tools/seed/seed.int.test.ts`): the seeded `auth.users` rows have no NULL in the text columns GoTrue reads. Without a phone or emulator, `pnpm idp:test` on an empty database (chapter 04, section 4.4) is the repository's own proof that local sign-in works. Signing in from a phone needs more than this chapter: see chapter 06.

## 5.3 Load it

The backend is up (chapter 04: `pnpm dev:up`, Docker running). Then, from the repository root:

```text
pnpm demo:reset --target local
```

`--target local` is required. Any other target is refused before anything runs: `staging` answers that its reset is a script on the staging host (`infra/scripts/demo-reset.sh`, run by the student: `docs/runbooks/demo-reset.md`), every other value is refused (the demo seed never leaves local and staging), and a missing or repeated `--target` is refused too.

**Staging** has the same data through `sudo /opt/cousj/bin/demo-reset.sh` (`check` first, then `reset`): it wipes the members' data and reloads the demo layer in one transaction, stops the sign-in and API services while it does, and empties the export files (`infra/scripts/demo-reset.sh`; steps in `docs/runbooks/demo-reset.md`, which records no run on the host yet). It refuses any host whose `APP_ENV` is not `staging`.

The script does five things in order and stops at the first failure, each step with a time limit (5 minutes for the database reset, 3 for each of the two set-up steps, 1 for the legal texts, 2 for the demo load):

1. `supabase db reset --local`: **drops the local database and rebuilds it** from the migrations, then loads the reference layer of section 5.1. Everything you had in the local database is gone, including accounts made by signing in.
2. `tools/keycloak/auth-gucs.ts`: puts back the sign-in allow-lists a reset drops (chapter 04).
3. `tools/realtime/tenant.ts`: puts back the Realtime tenant settings.
4. Publishes the demo charter and privacy notice on the local database (without them a new member cannot finish the first run).
5. Loads the demo layer: one SQL script, built by `tools/seed/seed.ts`, run in one transaction inside the stack's database container.

Because steps 2 and 3 are in it, you do not need `pnpm dev:up` again afterwards. It prints `demo:reset: <step> done` for each of the first three, then `demo:reset: the demo charter and privacy notice are published`, and `the demo seed is loaded, dated from <instant>` at the end. It took about 65 s on the cloud machine of the runs of Wed 23 and Thu 31 Dec 2026, over the goal of under 30 seconds that design 02 §14.2 sets; no PC figure exists.

If step 5 says `the database already holds an account`, the seed refuses on purpose (it only runs on a database right after a reset): run the command again, which resets first.

To read the SQL without running it: `node tools/seed/seed.ts --now 2027-01-18T06:00:00Z` prints the script for that instant. It touches no database.

## 5.4 Dates are relative to the reset

Every time in the demo layer is computed from the instant of the reset, in Beirut time (design 02 §14.2): trip days are the first days after the reset that are not a Monday, "next Monday" is the first Monday within the 7-day horizon, and Karim's trip today **leaves 8 minutes after the reset** (`offsetS` in `supabase/seed/demo.json`). Tarek's suspension runs 7 days from the reset. So the data ages: a reset made yesterday no longer has a trip today. **Reset right before you use the demo**, and again the next day.

## 5.5 What the seed loads, and what is missing

What the seed files contain (read from `supabase/seed/*.json`):

- 35 one-off trips from `demo.json`: 20 scheduled, 13 completed, 1 lapsed and 1 cancelled (since B104: a driver both ways on every campus and two weeks of past commutes), with their stops and the Verified marks that follow from the completed trips.
- 6 weekly series (`demo-series.json`), turned into trips by the same job that does it in production, so the number of trips they add depends on the reset day and on the holiday calendar (not measured). Each driver also holds the live-location consent.
- 18 bookings and 12 pending requests, with chat messages for the seats (`demo-rides.json`), and 2 absent passengers and a few reports with one contest (`demo-safety.json`), for the console scenes.
- One pending late arrival (the database measures it from an arrival 9 minutes after the promise, no dispute), a passenger's late cancellation (90 minutes before the trip) and a driver's late cancellation of a trip (90 minutes before, with the reason "car problem"), for demo scene DS-10 (`demo-marks.json`, `tools/seed/seed-marks.ts`).
- 2 blocks (Karim blocks Ziad Hayek; Elie Karam blocks Omar Zein).

A quick check once the seed is loaded: open Studio (`http://127.0.0.1:54323`, local only), table `profiles`, and expect 40 rows; table `trips` should hold at least the 35 above. Before B104, a run on Wed 23 Dec 2026 counted exactly 40 and 22: the weekly series added **no** trip, because every day of the 7-day horizon after it was in the Christmas break. It also counted 17 rows in `bookings` (the 13 of `demo-rides.json` and those behind the late marks and other scenes) and 4 in `reports`. These counts were read with `psql` in the database container, not in Studio.

**Where it differs from design 02 §14.3 and §14.4, NOT BUILT yet:** the design describes about 60 trips, 8 series, cars (Karim's Kia Picanto and 15 others), places with precomputed routes, wallet accounts. The seed loads one car (Karim's 2026 Kia Picanto, `tools/seed/seed-cars.ts`) and no wallet accounts (ratings and inbox rows are loaded; `features.ratings` stays off), has 51 common spots with no precomputed routes, and has fewer trips and series. A search in the app therefore works on the 35 trips and the series trips; a screen that needs a car or a wallet shows its empty state. The lanes that own those tables add their rows to the seed when they land (B104 later extends the demo data).

## 5.6 Start over

- `pnpm demo:reset --target local` again: the full reset and reload of section 5.3.
- `pnpm db:reset`: the reference layer only, no person. Run `pnpm dev:up` after it (chapter 04).
- `pnpm dev:down`: stops the stack; the data stays in Docker until chapter 10's clean-up.
