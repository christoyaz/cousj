# b100-trivy-pin

Trivy 0.77.0 is pinned (Linux) and `node tools/ci/trivy.ts` scans every image of `images.lock` by digest for a Critical vulnerability with a fix (08 §18.1; 09 §5.4).

It runs apart from `pnpm security:all` and from CI. A run has not passed yet: B100's "0 Critical with a fix" stays open.

## CHANGELOG

### Added

- B100: a pinned Trivy scan of the container images.

## AI-USAGE

| Date            | Step | What was done                                                |
| --------------- | ---- | ------------------------------------------------------------ |
| Sun 27 Dec 2026 | B100 | Cloud thread (Claude Sonnet): the Trivy pin and scan script. |
