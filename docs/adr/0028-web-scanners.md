# ADR 0028: the scanners of the weekly web scan

- Date: Wed 23 Dec 2026. Step: B50. Status: accepted.

## Decision

The weekly web scan (design 08 §18.1) runs two tools as containers pinned by digest in `infra/compose/images.lock`:

| Image                        | Version | Licence        | Cost |
| ---------------------------- | ------- | -------------- | ---- |
| `zaproxy/zap-stable`         | 2.17.1  | Apache-2.0     | $0   |
| `ghcr.io/testssl/testssl.sh` | 3.2     | GPL-2.0 (tool) | $0   |

## Why

Design 08 §18.1 and 09 §5.4 already name both. Neither is shipped or deployed: they run in CI and are not linked with
CoUSJ's code, so testssl's GPL-2.0 puts no term on it.

## Consequences

- The pins move in the milestone dependency pass, like every image.
- Only counts and grades are printed; no report is kept, since the repository and its logs are public.
