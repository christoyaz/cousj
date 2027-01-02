# Architecture decision records (ADR)

> Sources: 09 §2.4 (naming and format), §3.2 (DoD A3, A4), §9.5 (supporting records); `CLAUDE.md` (hard rules, logging); `BUILD-STEPS.md` B02–B06, B21, AT-5. Written at: every step that takes an architecture decision.

An ADR records one architecture decision. File name: `docs/adr/NNNN-kebab-title.md`. Each record has a status, the context, the decision and its consequences (09 §2.4). Smaller decisions go to [`docs/decisions-log.md`](../decisions-log.md) instead (09 §9.5).

An ADR is required for:

- a new dependency or paid service, with a licence line and a cost row (DoD A3; `CLAUDE.md`);
- a deviation from the design, recorded in an ADR or the decisions log, with the design doc updated in the same PR (DoD A4);
- an STI stack requirement, with its impact analysis (AT-5).

## Index

| ADR                                               | Title                                                                                                                                             | Status                    | Step                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ---------------------- |
| [0001](0001-workspace-toolchain.md)               | The workspace toolchain (amended at B01b, B02a and B02b: the docs tools, the CI tools and Actions, the scanners and the pnpm trust policy)        | accepted, Sat 17 Oct 2026 | B01a, B01b, B02a, B02b |
| [0002](0002-environments.md)                      | The environments (local, ci, staging, production) and where each setting lives                                                                    | accepted, Thu 24 Dec 2026 | B22                    |
| [0003](0003-ios-simulator-lane.md)                | The iOS simulator lane (Xcode 26.6, scene support off)                                                                                            | proposed, Wed 11 Nov 2026 | B06                    |
| [0004](0004-sbom-tool.md)                         | The SBOM tool: `pnpm sbom`                                                                                                                        | accepted, Sat 17 Oct 2026 | B02b                   |
| [0005](0005-mobile-dependencies.md)               | The app's first dependencies and their install rules (Expo past the trust policy, fixed and accepted advisories)                                  | accepted, Sun 18 Oct 2026 | B04b                   |
| [0006](0006-ios-privacy-and-export-compliance.md) | The iOS privacy manifest and export compliance (no non-exempt encryption; expo-crypto for LargeSecureStore)                                       | accepted, Sun 18 Oct 2026 | B04c                   |
| [0007](0007-maestro-and-the-api-36-result.md)     | Maestro (the end-to-end tool) and the API 36 result                                                                                               | accepted, Tue 3 Nov 2026  | B04d                   |
| [0008](0008-sign-in-dependencies.md)              | The sign-in plumbing's dependencies (supabase-js through `@cousj/api-client`, expo-crypto, expo-secure-store, async-storage; S256 PKCE on Hermes) | accepted, Wed 11 Nov 2026 | B08a                   |
| [0009](0009-console-dependencies.md)              | The console's first dependencies (React Router 7 beside the app's React 19.2.3)                                                                   | accepted, Wed 11 Nov 2026 | B18                    |
| [0010](0010-ui-dependencies.md)                   | The UI dependencies: React Native Paper 5.15.3 pinned exactly and `@expo/vector-icons` at Expo's pin                                              | accepted, Wed 11 Nov 2026 | B05b                   |
| [0012](0012-time-picker.md)                       | The time picker: `@react-native-community/datetimepicker` 9.1.0 at Expo's pin (native)                                                            | accepted, Sat 28 Nov 2026 | B28                    |
| [0016](0016-map-tiles-pipeline.md)                | The map tiles pipeline, `pnpm tiles:build` (Planetiler, the Noto Sans glyphs, the OpenFreeMap sprite) and `gl-style-validate`                     | accepted, Tue 15 Dec 2026 | B14a                   |
| [0011](0011-tab-bar.md)                           | The tab bar: `NativeTabs` (`unstable-native-tabs`) on iOS, the JS tabs with Paper's `BottomNavigation.Bar` on Android                             | accepted, Sat 28 Nov 2026 | B25                    |
| [0015](0015-map-library.md)                       | The map library: MapLibre React Native 11.4.0 pinned exactly; its foreground location asked on map open                                           | accepted, Wed 9 Dec 2026  | B14b                   |
| [0013](0013-bottom-sheet.md)                      | The bottom sheet library, `@gorhom/bottom-sheet` 5.2 (JavaScript only; the `ConfirmSheet` first)                                                  | accepted, Sat 28 Nov 2026 | B33                    |
| [0017](0017-staging-host-and-stack.md)            | The staging host (a Google Cloud trial VM, x86_64, 8 GB) and the production compose stack                                                         | accepted, Tue 15 Dec 2026 | B16a                   |
| [0018](0018-console-ui-dependencies.md)           | The console's UI dependencies: shadcn/ui on Radix (dialog, toast), TanStack Query, lucide-react                                                   | accepted, Tue 15 Dec 2026 | B18b                   |
| [0014](0014-push-notifications.md)                | Push notifications: expo-notifications and expo-device, their Android permissions, the DeviceID, the project id                                   | accepted, Wed 9 Dec 2026  | B25                    |
| [0019](0019-live-location-task.md)                | The driver's live-location task: expo-location and expo-task-manager 57.0.24, foreground only on both platforms                                   | accepted, Thu 17 Dec 2026 | B38a                   |
| [0020](0020-staging-deploy-gate.md)               | The staging deploy gate: automatic after every change to main until rc.1, off until `STAGING_DEPLOY` is on                                        | accepted, Tue 15 Dec 2026 | B16b                   |
| [0021](0021-restic-backups.md)                    | Encrypted staging backups with restic 0.19.1 (a container pinned by digest) to Azure Blob; scratch-database restores; the restore drill           | accepted, Thu 17 Dec 2026 | B17                    |
| [0022](0022-key-script-node-image.md)             | The node image that makes the host's Supabase keys: `node:24.23.0-alpine3.23`, pinned by digest, run once with no network                         | accepted, Thu 17 Dec 2026 | B16a                   |
| [0023](0023-console-build-on-host.md)             | The console is built on the staging host from the deployed commit, in the pinned node image, in two capped containers; nothing is uploaded        | accepted, Thu 17 Dec 2026 | B18c                   |
| [0024](0024-routing-engine-image.md)              | OSRM serves routes from `v26.9.0-debian`, pinned by digest; its graph is built off the host; off until the graph is there                         | accepted, Wed 23 Dec 2026 | B15                    |
| [0025](0025-console-map-preview.md)               | The console's campus map preview: MapLibre GL JS and pmtiles                                                                                      | accepted, Wed 23 Dec 2026 | B44                    |
| [0026](0026-test-waf.md)                          | The test WAF: our Caddy with Coraza and the OWASP CRS, local first                                                                                | accepted, Wed 23 Dec 2026 | B50a                   |
| [0027](0027-export-share-dependencies.md)         | The data export's share sheet: expo-file-system and expo-sharing (native)                                                                         | accepted, Wed 23 Dec 2026 | B43                    |
| [0028](0028-web-scanners.md)                      | The weekly web scan runs ZAP and testssl as digest-pinned containers                                                                              | accepted, Wed 23 Dec 2026 | B50                    |
| [0029](0029-eas-cli-in-actions.md)                | `eas-cli` 28.2.0 in GitHub Actions, from a lockfile of its own, to start Android builds in Expo                                                   | accepted, Thu 24 Dec 2026 | B04                    |
| [0030](0030-task-manager-patch.md)                | A pnpm patch for expo-task-manager 57.0.24: its Android job is not persisted, so the app needs no boot permission                                 | accepted, Thu 24 Dec 2026 | B38a                   |
| [0031](0031-screens-mounting-patch.md)            | A pnpm patch for react-native-screens 4.26.2: upstream's fix for a cold-start crash on Android                                                    | accepted, Thu 24 Dec 2026 | B21                    |
| [0032](0032-k6-load-test.md)                      | k6 2.4.0 (container, pinned by digest) runs the load test; the runner refuses every target but the local stack and our staging host               | accepted, Wed 23 Dec 2026 | B101                   |
| [0033](0033-ios-sign-in-alert.md)                 | Trap F3: the signed-in iOS flows tap "Continue" on the system's sign-in alert                                                                     | accepted, Fri 25 Dec 2026 | B21                    |
| [0034](0034-trivy-image-scan.md)                  | Trivy, a pinned binary, scans the pinned container images                                                                                         | accepted, Sun 27 Dec 2026 | B100                   |
| [0035](0035-vendored-jpeg-js.md)                  | jpeg-js 0.4.4 vendored into the Edge Functions for the photo upload                                                                               | accepted, Thu 24 Dec 2026 | B58                    |
| [0036](0036-profile-photo-dependencies.md)        | The profile photo: expo-image-picker and expo-image-manipulator (native)                                                                          | accepted, Sat 2 Jan 2027  | B58                    |

## Named by the design, not written yet

| ADR                                                                    | Step | Source                          |
| ---------------------------------------------------------------------- | ---- | ------------------------------- |
| Moving the repository to WSL, only if the B03 measurements call for it | B03  | `BUILD-STEPS.md` B03; 01 §5.2.1 |

09 §9.5 names "ADR-0001 stack, 0002 environments, 0003 iOS lane". 0001 records the stack's build tools (the workspace toolchain), so 0002 and 0003 keep their subjects ([decisions log](../decisions-log.md), B01b).
