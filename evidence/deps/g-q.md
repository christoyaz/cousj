# Dependency pass: g-q

The grouped dependency pass taken before the quality gate G-Q (design 09 §2.4), by the same rules as the G-F pass
(`evidence/deps/g-f.md`): the newest version each declared range allows, under the 7-day release-age rule
(`minimumReleaseAge`), no major upgrade, and nothing for the mobile app's Expo, React and React Native set. Every
output below is pasted from a real run on Thu 24 Dec 2026 (cloud session, pnpm 11.28.5, Node 24).

Step: B55 · Quality gate (G-Q)
Design: 09 §2.4; 08 §18; S0-152; ADR 0005

## What the pass took

`pnpm update -r --filter '!@cousj/mobile' --filter '!@cousj/api-client'`, named for lucide-react, @tanstack/react-query,
brace-expansion and magic-string: two direct bumps and two transitive moves. An unnamed run after main's 930 also
moved `@maplibre/maplibre-gl-style-spec` 27.5.0 → 27.6.0 and `@maplibre/mlt` 1.6.0 → 1.6.1, which sit under the mobile
app's map library; those are not taken, so the mobile tree is unchanged before the final phone runs.

| Package                                          | From     | To       |
| ------------------------------------------------ | -------- | -------- |
| lucide-react (console)                           | ^1.93.0  | ^1.94.0  |
| @tanstack/react-query (console, with query-core) | ^5.108.7 | ^5.108.8 |
| brace-expansion (transitive)                     | 5.1.5    | 5.1.6    |
| magic-string (transitive)                        | 1.5.0    | 1.5.1    |

Keycloak 26.8.2 → 26.8.3 is its own pull request (branch `deps/g-q-keycloak`), because it changes the staging
deploy and lands in the server order. Its proof is in that pull request.

## Held on purpose

- `@supabase/supabase-js` stays at 2.118.0 (2.120.1 is in range). Nothing is broken, the sign-in, realtime and the
  memory-only console session were checked against 2.118, and a new client also moves the mobile tree just before the
  final phone runs. Decided by the coordinator, Thu 24 Dec 2026.
- `apps/mobile` is outside the pass: its direct versions are unchanged (react 19.2.3, react-native-reanimated 4.5.1,
  react-native-screens 4.26.2, safe-area-context 5.7.0 and the other Expo SDK 57 packages). The react-native-screens
  patch of `step/b21-screens-crash` lands on its own and is not part of this pass.
- `@playwright/test` (1.63.0) and `@axe-core/playwright` (4.14.1) are exact pins that follow the e2e image's browser;
  they move together in a pass with a browser run.
- `eslint` stays at 10.13.0 (pnpm keeps the version the manifests prefer; no override added).
- `eas-cli` stays at 28.2.0 in `tools/ci/eas-cli` (28.5.0 exists and still depends on ts-deepmerge 6.2.0, so it
  would not close the excepted advisory; a build tool with a secret in reach moves with a device build to prove it).
- Two majors, not proposed: `@maplibre/maplibre-gl-style-spec` 26.11.0 → 27.5.0 and `@react-native-async-storage/async-storage`
  2.2.0 → 3.2.1 (the second is Expo's).
- Keycloak 26.8.4 (23 Dec) is under 7 days old.
- GitHub Actions pins: `actions/setup-node` has v7.2.0 (`8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`, tagged commit
  dated Tue 1 Dec 2026) and `actions/create-github-app-token` has v3.5.0 (`acaece7d8da19e4b5d04e168913c70a76932682e`,
  tagged commit dated Fri 18 Dec 2026, under 7 days at this run). The GitHub API refuses `actions/*` from this session,
  so no release date could be read; only the tagged commit's date came from `git`. No workflow pin moves in this pull
  request: a workflow change is a critical change of its own, and for setup-node only a commit date is known.

## Container images: a second look for security fixes (nothing changed)

Looked at on Thu 24 Dec 2026 by web search and the registries' tag lists, for published advisories that touch the
versions in `infra/compose/images.lock`. No image was changed for this. Found, and already fixed in what we run:

| Image we run              | Advisory found                                                                                                             | Fixed in                                |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| gotrue v2.199.0           | CVE-2026-31813 (Apple and Azure providers, March 2026)                                                                     | 2.185.0                                 |
| realtime v2.177.1         | CVE-2026-62247 (presence read on private channels, Sep)                                                                    | 2.111.2                                 |
| storage-api v1.98.7       | "PickBucket" (copy-source header on presigned uploads, 15 Dec; the article names fix 1.89.10 without saying which service) | 1.89.10, older than ours                |
| imgproxy v4.0.25          | CVE-2026-115582 (SSRF, 7 Dec)                                                                                              | 4.0.12                                  |
| envoy v1.39.6             | CVE-2026-47774 and BIT-envoy-2026-48743 (June)                                                                             | 1.35.11 to 1.38.1; 1.39 not affected    |
| supabase/postgres 17.12.x | PostgreSQL 17.10, 17.11, 17.12 fix lists                                                                                   | 17.12 is the newest PostgreSQL 17 minor |

No advisory turned up for PostgREST v14.18, Studio, postgres-meta, edge-runtime, supavisor 2.10.2, OSRM v26.9.0,
Caddy 2.11.9 or restic 0.19.1. That is a search, not a database scan: `osv-scanner` does not read container images,
and the OSV host is not reachable from here. Newer tags exist and are listed for a later look: gotrue v2.200.0 (17 Dec),
realtime v2.196.0, storage-api v1.112.x, edge-runtime v1.84.1, supavisor 2.10.6, supabase/postgres 17.12.0.013 and Studio
2026.12.21. None is claimed to carry a security fix.

## Vulnerability scan

`osv-scanner scan source --lockfile=pnpm-lock.yaml --lockfile=tools/ci/eas-cli/package-lock.json` (2.6.0, offline
database, 1060 and 455 packages): `GHSA-87mf-gv2c-c62c and 1 alias have been filtered out because: ts-deepmerge ...`,
then `No issues found`. The one exception (ts-deepmerge, until 22 Jan 2027, `tools/ci/eas-cli/osv-scanner.toml`)
stays: the fix 8.0.0 breaks a call in `eas new`, and eas-cli 28.5.0 still asks for 6.2.0. `pnpm install --lockfile-only
--ignore-scripts`: `Lockfile passes supply-chain policies`.

## Checks after the pass

`pnpm lint`, `pnpm typecheck` and `pnpm format:check` clean. Console 993 tests (80 files), tools 3390 (138 files)
and mobile 5285 (382 suites) passed. `pnpm console:build` finished (initial gzip 282281 B) and `pnpm mobile:bundle`
finished; it prints the known warning that the JS bundle (7549416 B) is over design 05 §16's 6000000 B budget, as it
did before this pass. `pnpm licences` passes and lists four data, style or font licences for review (inter OFL-1.1, caniuse-lite CC-BY-4.0, mdn-data CC0-1.0, type-fest). No policy or check
config changed, so no planted-failure proof is added (the G-F ones still stand).
