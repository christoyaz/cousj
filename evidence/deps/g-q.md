# Dependency pass: g-q

The grouped dependency pass taken before the quality gate G-Q (design 09 §2.4), by the same rules as the G-F pass
(`evidence/deps/g-f.md`): the newest version each declared range allows, under the 7-day release-age rule
(`minimumReleaseAge`), no major upgrade, and nothing for the mobile app's Expo, React and React Native set. Every
output below is pasted from a real run on Thu 24 Dec 2026 (cloud session, pnpm 11.28.5, Node 24).

Step: B55 · Quality gate (G-Q)
Design: 09 §2.4; 08 §18; S0-152; ADR 0005

## What the pass took

`pnpm update -r --filter '!@cousj/mobile' --filter '!@cousj/api-client'`: one direct bump and two transitive moves.

| Package                      | From    | To      |
| ---------------------------- | ------- | ------- |
| lucide-react (console)       | ^1.93.0 | ^1.94.0 |
| brace-expansion (transitive) | 5.1.5   | 5.1.6   |
| magic-string (transitive)    | 1.5.0   | 1.5.1   |

Keycloak, the fictitious identity provider (local, CI, staging only): 26.8.2 → 26.8.3 in `infra/compose/images.lock`,
`docker-compose.dev.yml` and `docker-compose.cousj.yml`, by digest
`sha256:d4b6ba7b426d96b94d4b47d631d6eaa435c86a4857785491522aec92c51bc222` (a manifest list with linux/amd64 and
linux/arm64; published Tue 15 Dec 2026, 9 days old). The pin tests (`images-arch`, `realm`, `stack-parity`), design 01's
two Keycloak rows and the cost table (`docs/td/15`) move with it. Run here with the realm file and the dev compose
settings (the image alone, not the whole stack): `Realm 'usj-dev' imported`, `Keycloak 26.8.3 on JVM ... started in
13.961s`, `/health/ready` UP after 30 s, and the realm's discovery document answers with its issuer and the PKCE
methods `plain`, `S256`. The sign-in suites (`pnpm idp:test`) need the whole stack and run in CI's db job.

## Held on purpose

- `@supabase/supabase-js` stays at 2.118.0 (2.120.1 is in range). The sign-in, realtime and the memory-only console
  session were checked against 2.118, and a new client also moves the mobile tree; it waits for the coordinator's
  word, then one device sign-in run.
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
- GitHub Actions pins: `actions/setup-node` has v7.2.0 (`8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`) and
  `actions/create-github-app-token` has v3.5.0 (`acaece7d8da19e4b5d04e168913c70a76932682e`, released Fri 18 Dec, under
  7 days at this run). Their release dates cannot be read from this session (the GitHub API refuses `actions/*`), so
  no workflow pin moves here. Container images by digest with no newer patch in range: Caddy 2.11.9, restic 0.19.1,
  Node 24.23.0-alpine3.23, Envoy v1.39.6, Supabase Postgres 17.12.0.002. The Supabase service images (gotrue, postgrest,
  realtime, storage-api, imgproxy, postgres-meta, edge-runtime, supavisor, Studio) and OSRM were not looked up for
  newer tags in this pass.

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
did before this pass. `pnpm licences` shows the same three data-licence lines for review as before. No policy or check
config changed, so no planted-failure proof is added (the G-F ones still stand).
