#!/usr/bin/env bash
# The SEC clip and the gate run of design 08 §25.7: refused attempts against our own LOCAL stack. The logic is in
# tools/security/demo-attacks.ts; this is the name the design gives it.
set -euo pipefail
exec node "$(dirname "$0")/../tools/security/demo-attacks.ts" "$@"
