#!/usr/bin/env bash
# demo-reset.sh [reset | check] (design 09 §4.6 and §5.7; B23): puts the fictitious demo dataset on STAGING, dated from
# this moment, replacing the members' data that is there. It runs as root on the host, by an administrator
# (`sudo /opt/cousj/bin/demo-reset.sh`), or later by the nightly's own key, restricted to this one command (09 §5.7;
# that key and its sudoers line are the student's to add, runbook docs/runbooks/demo-reset.md). It accepts nothing
# else: no argument is read as SQL, a path or a time.
#   reset  (the default) wipes and reloads in ONE transaction: an SQL error anywhere rolls it all back.
#   check  does everything `reset` does and rolls the transaction back: it proves the wipe and the load go
#          through on this host's database, and changes nothing.
# Refused unless the host's APP_ENV is staging AND the database itself says app.env = staging (tools/seed/demo-wipe.sql),
# and never while a deploy runs. It keeps the campuses, the holiday calendar, the settings rows (feature flags, the map
# URL; but the seed then sets the demo profile and its time windows, see the runbook), the faculties, the legal texts
# and the places; everything else of the members is deleted, and so are the sign-in accounts (their sessions end). Keycloak's own database and the storage files are not touched.
# The script that builds the SQL (tools/seed/seed.ts) runs in the Node image the release pins, with no network, a
# read-only root and the release mounted read-only: the host has no Node, and the SQL is only text until psql reads it.
# It never prints a value of the environment file.
set -euo pipefail
shopt -s inherit_errexit

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
. "$SCRIPT_DIR/lib/common.sh"

DEMO_GENERATE_SECONDS="${COUSJ_DEMO_GENERATE_SECONDS:-120}"
DEMO_MAX_SQL_BYTES=33554432
# The node image's own non-root user (uid and gid 1000 in the official image).
DEMO_USER=1000:1000

usage='usage: demo-reset.sh [reset | check]'
mode=reset
case "$#" in
0) ;;
1)
  [[ "$1" == reset || "$1" == check ]] || die "$usage"
  mode="$1"
  ;;
*) die "$usage" ;;
esac

env_lint || die 'the environment file is not in the strict subset (lines above): nothing was changed'
app_env="$(env_get APP_ENV)"
[[ "$app_env" == staging ]] || die 'demo-reset runs on staging only (APP_ENV is not staging): nothing was changed'

domain="$(env_get PUBLIC_BASE_DOMAIN)"
issuer="$(env_get KEYCLOAK_ISSUER_URL)"
[[ "$domain" =~ ^[a-z0-9]+([.-][a-z0-9]+)+$ ]] || die 'PUBLIC_BASE_DOMAIN is not a plain host name: nothing was changed'
# The identities the seed writes must be the ones the host's Keycloak signs in (deploy.sh pins the same value).
[[ "$issuer" == "https://idp.$domain/realms/usj-dev" ]] ||
  die 'KEYCLOAK_ISSUER_URL must be https://idp.<PUBLIC_BASE_DOMAIN>/realms/usj-dev: nothing was changed'

exec 9>"$COUSJ_ROOT/deploy.lock"
flock -n 9 || die 'a deploy is running: nothing was changed'

[[ -L "$COUSJ_ROOT/current" ]] || die 'no release is deployed yet (no current link): deploy first, nothing was changed'
release="$(readlink -f "$COUSJ_ROOT/current")"
[[ -d "$release" ]] || die 'the current release folder is missing: nothing was changed'
for f in tools/seed/seed.ts tools/seed/demo-wipe.sql infra/compose/images.lock infra/compose/docker-compose.yml; do
  [[ -f "$release/$f" && ! -L "$release/$f" ]] || die "the current release has no $f (a release from before the demo reset): nothing was changed"
done

image="$(grep -E '^node:[^ ]+@sha256:[0-9a-f]{64}$' "$release/infra/compose/images.lock" | head -n 1)" || true
[[ -n "$image" ]] || die 'infra/compose/images.lock pins no node image (node:<tag>@sha256:...): nothing was changed'

work="$(mktemp -d "$COUSJ_ROOT/demo-reset.XXXXXX")"
trap 'rm -rf "$work"' EXIT
chmod 700 "$work"

now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
log "demo-reset ($mode): building the demo SQL for $now from ${release##*/}"
timeout --kill-after=10 "$DEMO_GENERATE_SECONDS" docker run --rm --init --network=none --read-only \
  --user "$DEMO_USER" --cap-drop=ALL --security-opt=no-new-privileges --pids-limit=256 --memory=512m --memory-swap=512m \
  '--tmpfs=/tmp:rw,size=16m,mode=1777' -e HOME=/tmp -v "$release:/work:ro" -w /work "$image" \
  node tools/seed/seed.ts --now "$now" --issuer "$issuer" --no-transaction >"$work/seed.sql" ||
  die 'the demo SQL could not be built (the log above says why): nothing was changed'
size="$(wc -c <"$work/seed.sql")"
((size > 0 && size <= DEMO_MAX_SQL_BYTES)) || die "the demo SQL has an unexpected size ($size bytes): nothing was changed"
IFS= read -r first <"$work/seed.sql" || true
[[ "$first" == '-- The CoUSJ demo seed'* ]] || die 'the demo SQL does not start like the demo seed: nothing was changed'
# The wipe carries the database-side staging guard: an emptied or replaced file must not be sent without it.
IFS= read -r first <"$release/tools/seed/demo-wipe.sql" || true
wipe="$release/tools/seed/demo-wipe.sql"
wipe_ok=0
if [[ -s "$wipe" && "$first" == '-- The staging wipe that comes before the demo seed'* ]] &&
  grep -qF 'demo wipe refused: app.env is' "$wipe" &&
  [[ "$(tail -n 1 "$wipe")" == 'set local session_replication_role = origin;' ]]; then
  wipe_ok=1
fi
((wipe_ok)) || die 'tools/seed/demo-wipe.sql is not the whole staging wipe (its header, its guard, its last line): nothing was changed'

# One transaction for the wipe and the load, ended by a commit (reset) or a rollback (check). psql stops at the first
# error, and a connection that ends without the commit rolls everything back. The SQL reaches psql on its standard
# input, never on a command line.
{
  echo 'begin;'
  cat "$release/tools/seed/demo-wipe.sql" "$work/seed.sql"
  if [[ "$mode" == reset ]]; then
    echo 'commit;'
  else
    # The constraint triggers that are deferred to the commit (settings registry, live ends) run now, so that `check`
    # fails where `reset` would fail at its commit.
    echo 'set constraints all immediate;'
    echo 'rollback;'
  fi
} >"$work/all.sql"

log "demo-reset ($mode): wiping the members' data and loading the demo data, in one transaction"
# No outer time limit (compose is a shell function, which timeout cannot run): the wipe sets its own statement timeout,
# and the demo load is a few hundred small statements that need no more than seconds (design 09 §4.6: under 30 s).
compose "$release" exec -T db psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres <"$work/all.sql" ||
  die "the wipe or the load failed (the log above says why). An error of SQL leaves the database as it was (the transaction rolls back). If the message is about Docker or the connection instead, the outcome of a reset is unknown (psql may have committed): run it again, it is safe to repeat; after a failed check nothing changed"

if [[ "$mode" == reset ]]; then
  log 'demo-reset: the demo data is loaded'
else
  log 'demo-reset check: the wipe and the load went through and were rolled back; nothing changed'
fi
