# ADR 0034: Trivy scans the pinned container images

- Date: Sun 27 Dec 2026. Step: B100. Status: accepted.

## Decision

`node tools/ci/trivy.ts` scans every image of `infra/compose/images.lock`, by digest and for linux/amd64 (the staging
host and CI), and fails on a Critical vulnerability that has a fix, or on an image it cannot read. The tool is the
Trivy binary pinned by SHA-256 in `tools/ci/versions.json`:

| Tool                 | Version | Licence           | Cost |
| -------------------- | ------- | ----------------- | ---- |
| `aquasecurity/trivy` | 0.77.0  | Apache-2.0 (tool) | $0   |

## Why

Design 08 §18.1 and 09 §5.4 name Trivy. Versions 0.69.4 to 0.69.6 were compromised in March 2026
(CVE-2026-33634, GHSA-69fq-xp46-6x23); 0.77.0 (1 Dec 2026) is a later release, taken as a binary with its checksum
and without `trivy-action`.

## Consequences

- It is run by hand, on Linux: the weekly job and the runs on a compose change are not built, nor is the config scan.
- An image with no package Trivy can read (PostgREST's linux/amd64 image today) fails the run; accepting it would
  need its own decision.
- Trivy sees only recorded packages. A program with no package record in an image (PostgreSQL in the Postgres image,
  Envoy, the edge runtime) is not checked, so RB-PATCH's reading of each image's advisories stays.
- The Caddy image the hosts run is built from `infra/caddy/Dockerfile`; only its base images are scanned.
- The pin moves in the milestone dependency pass.
