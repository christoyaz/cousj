#!/usr/bin/env bash
# demo-reset.sh [reset | check | staff-password | allow-key] (design 09 §4.6 and §5.7; B23): puts the fictitious demo dataset on STAGING, dated from
# this moment, replacing the members' data that is there. It runs as root on the host, by an administrator
# (`sudo /opt/cousj/bin/demo-reset.sh`), or by the nightly's own key, which can run `reset` and nothing else (09 §5.7;
# `allow-key` below, runbook docs/runbooks/demo-reset.md). It accepts no other argument: none is read as SQL, a path
# or a time.
#   reset  (the default) wipes and reloads in ONE transaction: an SQL error anywhere rolls it all back.
#   check  does everything `reset` does and rolls the transaction back: it proves the wipe and the load go
#          through on this host's database, and changes nothing.
#   staff-password  only the first step below: no data is read or changed.
#   allow-key  reads one Ed25519 PUBLIC key on standard input and lets it run `reset`, nothing else: one forced
#          command on the deploy account (which replaces an earlier one) and one sudo rule for `reset` alone.
# The demo data gives two personas a staff role, and every persona's password is public. So, before anything else
# changes, `reset` gives those two accounts the host's own STAFF_PERSONA_PASSWORD in Keycloak (the realm that already
# exists: infra/keycloak/set-staff-password.sh, run inside the container), and every mode is refused while that value
# is missing or is the public one (08 §5.1; `preflight.sh staff-password`). `check` only looks the accounts up.
# Refused unless the host's APP_ENV is staging AND the database itself says app.env = staging (tools/seed/demo-wipe.sql),
# and never while a deploy runs. It keeps the campuses, the holiday calendar, the settings rows (feature flags, the map
# URL; but the seed then sets the demo profile and its time windows, see the runbook), the faculties, the legal texts
# and the places; everything else of the members is deleted, and so are the sign-in accounts (their sessions end). The files of the private `exports` bucket are emptied too (through the Storage API, after the commit);
# Keycloak's own database and the other storage files are not touched. During a `reset` it stops the sign-in and API
# services (auth, rest, functions) and starts them again on every way out.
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
DEMO_ROUTE_SECONDS="${COUSJ_DEMO_ROUTE_SECONDS:-300}"
# The node image's own non-root user (uid and gid 1000 in the official image).
DEMO_USER=1000:1000

usage='usage: demo-reset.sh [reset | check | staff-password | allow-key]'
mode=reset
case "$#" in
0) ;;
1)
  [[ "$1" == reset || "$1" == check || "$1" == staff-password || "$1" == allow-key ]] || die "$usage"
  mode="$1"
  ;;
*) die "$usage" ;;
esac

env_lint || die 'the environment file is not in the strict subset (lines above): nothing was changed'
app_env="$(env_get APP_ENV)"
[[ "$app_env" == staging ]] || die 'demo-reset runs on staging only (APP_ENV is not staging): nothing was changed'

# The nightly's key (09 §5.7). It goes on the deploy account, after that account's own line: sshd runs only the forced
# command of the line whose key signed in, whatever the client asks for, and sudo allows that command with `reset`
# alone. bootstrap-host.sh keeps this line when it runs again; host-audit.sh expects exactly this sudo rule.
allow_key() {
  [[ "$(id -u)" == 0 ]] || die 'allow-key must run as root (sudo): nothing was changed'
  local etc="${COUSJ_HOST_PREFIX:-}/etc" home="${COUSJ_HOST_PREFIX:-}/home"
  local dir="$home/deploy/.ssh" bin="$COUSJ_ROOT/bin"
  local authorized="$dir/authorized_keys" rule="$etc/sudoers.d/cousj-reset"
  # The account owns its own folder: root follows no link it could have planted there.
  [[ ! -L "$home/deploy" && ! -L "$dir" && ! -L "$authorized" && ! -L "$authorized.new" ]] ||
    die "$dir or a file in it is a symbolic link: nothing was changed"
  [[ -f "$authorized" ]] || die 'there is no deploy account with a key yet (run bootstrap-host.sh first): nothing was changed'

  local lines=() public_re='^ssh-ed25519 (AAAAC3NzaC1lZDI1NTE5[A-Za-z0-9+/]{48})( [^[:cntrl:]]*)?$'
  mapfile -t lines < <(head -c 8192 | tr -d '\r' | grep -v '^[[:space:]]*$' || true)
  [[ "${#lines[@]}" -eq 1 && "${lines[0]}" =~ $public_re ]] ||
    die 'give exactly one ssh-ed25519 PUBLIC key line on standard input: nothing was changed'
  local key="${BASH_REMATCH[1]}" forced="command=\"sudo -n $bin/demo-reset.sh reset\"," kept
  # Every line that runs this script goes, however a hand wrote it: one reset key at a time.
  kept="$(awk '!index($0, "/demo-reset.sh")' "$authorized")"
  # A key that another line holds would sign in with that line's command, not this one.
  ! grep -qF "$key" <<<"$kept" || die 'this key is already used by another line of the deploy account (make a new one): nothing was changed'
  # And a key admin holds would sign in as admin, with full sudo.
  ! grep -qsF "$key" "$home/admin/.ssh/authorized_keys" || die 'this key belongs to the admin account (make a new one): nothing was changed'

  # The sudo rule first: without the key line it gives nothing to anyone.
  printf 'deploy ALL=(root) NOPASSWD: %s/demo-reset.sh reset\n' "$bin" >"$rule.tmp"
  chmod 440 "$rule.tmp"
  if ! visudo -cf "$rule.tmp" >/dev/null; then
    rm -f "$rule.tmp"
    die 'visudo refused the sudo rule: nothing was changed'
  fi
  chown root:root "$rule.tmp"
  mv "$rule.tmp" "$rule"
  (
    umask 077
    printf '%s\n%srestrict ssh-ed25519 %s\n' "$kept" "$forced" "$key" >"$authorized.new"
  )
  chmod 600 "$authorized.new"
  chown deploy:deploy "$authorized.new"
  mv "$authorized.new" "$authorized"
  log 'demo-reset: the key may now run demo-reset.sh reset as deploy, and nothing else'
}
if [[ "$mode" == allow-key ]]; then
  allow_key
  exit 0
fi
# Nothing below takes input from the caller, who with the nightly key is on the other end of an SSH connection.
exec </dev/null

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
for f in tools/seed/seed.ts tools/seed/demo-wipe.sql infra/compose/images.lock infra/compose/docker-compose.yml \
  infra/scripts/preflight.sh infra/keycloak/set-staff-password.sh tools/seed/demo-routes.ts tools/seed/demo-routes.sql; do
  [[ -f "$release/$f" && ! -L "$release/$f" ]] || die "the current release has no $f (a release from before the demo reset): nothing was changed"
done

[[ ",$(env_get COMPOSE_PROFILES)," == *,idp-dev,* ]] ||
  die 'this host does not run the demo identity provider (no idp-dev profile): nothing was changed'
"$release/infra/scripts/preflight.sh" staff-password ||
  die 'STAFF_PERSONA_PASSWORD is not set to a private value (docs/runbooks/demo-reset.md): nothing was changed'

# staff_run disable|set|check: the release's script is written into the Keycloak container and run there. The
# password goes on its standard input only (env_get and echo are the shell's own, so it is on no command line). What
# the run printed stays on the host; STAFF_SAID keeps why it failed, with no account name, for the script's own lines.
KEYCLOAK_SECONDS="${COUSJ_DEMO_KEYCLOAK_SECONDS:-180}"
KEYCLOAK_RETRY_SECONDS="${COUSJ_DEMO_KEYCLOAK_RETRY_SECONDS:-5}"
KEYCLOAK_SCRIPT=/tmp/set-staff-password.sh
STAFF_SAID=''
staff_run() {
  local said='' status=0 why
  compose "$release" exec -T keycloak tee "$KEYCLOAK_SCRIPT" <"$release/infra/keycloak/set-staff-password.sh" >/dev/null ||
    status=$?
  # A Ctrl-C or a TERM that the child handled itself leaves bash running: never try again, or go on, after one.
  ((status != 130 && status != 143)) || staff_fail 'the step was interrupted'
  if ((status != 0)); then
    STAFF_SAID='the script could not be copied into the Keycloak container'
    return 1
  fi
  said="$(if [[ "$1" == set ]]; then env_get STAFF_PERSONA_PASSWORD && echo; fi |
    compose "$release" exec -T keycloak timeout --kill-after=10 "$KEYCLOAK_SECONDS" bash "$KEYCLOAK_SCRIPT" "$1" 2>&1)" ||
    status=$?
  ((status != 130 && status != 143)) || staff_fail 'the step was interrupted'
  [[ -z "$said" ]] || printf '%s\n' "$said" >&2
  ((status != 0)) || return 0
  why="$(sed -n 's/^staff-password: //p' <<<"$said" | tail -n 1 | sed -E 's/[a-z]+\.[a-z]+/a staff account/g')"
  STAFF_SAID="$why"
  [[ -n "$STAFF_SAID" ]] || STAFF_SAID="it gave no reason, status $status"
  return 1
}
staff_fail() {
  die "the staff accounts of Keycloak could not be prepared: $1; the database was not changed. A closed staff account stays closed until a reset or staff-password run succeeds"
}

# The private password on both staff accounts, with no way left in from before: they are closed, Keycloak restarts
# (a password-change form opened with the public password lives in its memory and would overwrite the new one), then
# the password is set and they are opened. A step that fails leaves them closed.
prepare_staff() {
  local started
  log 'demo-reset: the two staff accounts stay closed until this step ends: if it is interrupted, run it again'
  staff_run disable || staff_fail "they could not be closed: $STAFF_SAID"
  log 'demo-reset: restarting Keycloak'
  compose "$release" restart keycloak || staff_fail 'Keycloak did not restart'
  compose "$release" up -d --wait --wait-timeout "$KEYCLOAK_SECONDS" --no-recreate keycloak ||
    staff_fail 'Keycloak was not healthy after its restart'
  # Healthy is not yet proof that the admin answers: a read-only sign-in and lookup, until it works.
  started=$SECONDS
  until staff_run check; do
    ((SECONDS - started < KEYCLOAK_SECONDS)) ||
      staff_fail "Keycloak was restarted but its admin did not answer after $((SECONDS - started)) s: $STAFF_SAID"
    sleep "$KEYCLOAK_RETRY_SECONDS"
  done
  if ! staff_run set; then
    log "demo-reset: the passwords could not be set ($STAFF_SAID): trying once more"
    sleep "$KEYCLOAK_RETRY_SECONDS"
    staff_run set || staff_fail "the passwords could not be set: $STAFF_SAID"
  fi
}

if [[ "$mode" == staff-password ]]; then
  prepare_staff
  log 'demo-reset: the staff accounts have the private password; no data was read or changed'
  exit 0
fi

image="$(grep -E '^node:[^ ]+@sha256:[0-9a-f]{64}$' "$release/infra/compose/images.lock" | head -n 1)" || true
[[ -n "$image" ]] || die 'infra/compose/images.lock pins no node image (node:<tag>@sha256:...): nothing was changed'

work="$(mktemp -d "$COUSJ_ROOT/demo-reset.XXXXXX")"
chmod 700 "$work"

# The sign-in and API services (GoTrue, PostgREST, the Edge functions) are stopped for a `reset` and started again on
# EVERY way out: a good run, a failed one, a signal. A request that arrived during the wipe could otherwise write a row
# that names a member the wipe just deleted (some tables keep member ids with no foreign key). A service that does not
# come back is the one failure this script cannot undo: it says so loudly and ends non-zero (a deploy brings them back).
api_services=(auth rest functions)
api_stopped=0
DEMO_START_SECONDS="${COUSJ_DEMO_START_SECONDS:-300}"
# The start runs under `timeout`, which gives it its own process group: a Ctrl-C or a hang-up of the terminal does not
# reach it (docker compose handles INT and TERM itself and would stop), and `timeout` ends it if it never finishes (the
# health checks of these services take up to about 150 s). Its output goes to a file, so a reader that went away
# (a closed pipe, a dropped ssh) cannot abort it; the file is printed afterwards.
export ENV_FILE COUSJ_ROOT
export -f env_get realm_mount compose log die
start_api() {
  if timeout --kill-after=10 "$DEMO_START_SECONDS" bash -s -- "$release" up -d --wait --no-recreate \
    "${api_services[@]}" >"$work/start.log" 2>&1 <<<'compose "$@"'; then
    api_stopped=0
    return 0
  fi
  cat "$work/start.log" >&2
  return 1
}
cleanup() {
  local status=${1:-$?}
  # A clean-up that must finish: no signal that ends it half way (first), no early exit on an error.
  trap '' INT TERM HUP PIPE
  trap - EXIT
  set +e
  if ((status == 143 && api_stopped)); then
    log 'demo-reset: interrupted: the outcome of a reset is unknown (psql may have committed): run it again, it is safe to repeat'
  fi
  if ((api_stopped)); then
    if ! start_api; then
      log "demo-reset: ${api_services[*]} did not come back: start them (command in docs/runbooks/demo-reset.md) or run a deploy NOW"
      ((status != 0)) || status=1
    fi
  fi
  rm -rf "$work"
  exit "$status"
}
# A closed reader must not kill the script (bash writes "Hangup" to a closed stderr when a signal ends its child, and
# that write would raise SIGPIPE before the clean-up): writes fail instead, and `set -e` ends the run through the
# clean-up. A second signal must not cancel the clean-up either: it is ignored from the first one on.
trap '' PIPE
trap cleanup EXIT
# The handler runs the clean-up itself rather than `exit`: a signal that arrives while the EXIT trap is already running
# (the script ending by itself) would otherwise make `exit` abandon the clean-up, and bash never runs the EXIT trap twice.
trap 'trap "" INT TERM HUP; cleanup 143' INT TERM HUP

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

# Before anything is stopped or wiped: the roles the seed grants go to accounts that only the private password opens.
if [[ "$mode" == reset ]]; then prepare_staff; else staff_run check || staff_fail "they could not be looked up: $STAFF_SAID"; fi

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

if [[ "$mode" == reset ]]; then
  log "demo-reset: stopping ${api_services[*]} while the data is replaced"
  api_stopped=1
  compose "$release" stop "${api_services[@]}" ||
    die "${api_services[*]} could not be stopped (they are started again now): nothing was changed"
fi

log "demo-reset ($mode): wiping the members' data and loading the demo data, in one transaction"
# No outer time limit (compose is a shell function, which timeout cannot run): the wipe sets its own statement timeout,
# and the demo load is a few hundred small statements that need no more than seconds (design 09 §4.6: under 30 s).
compose "$release" exec -T db psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres <"$work/all.sql" ||
  die "the wipe or the load failed (the log above says why). An error of SQL leaves the database as it was (the transaction rolls back). If the message is about Docker or the connection instead, the outcome of a reset is unknown (psql may have committed): run it again, it is safe to repeat; after a failed check nothing changed"

# Runs inside the storage container (its own service key, port 5000); the script is the quoted here-document.
empty_exports() {
  compose "$release" exec -T storage node - <<'EXPORTSJS'
const base = 'http://127.0.0.1:5000';
const key = process.env.SERVICE_KEY;
if (!key) { console.error('no service key in the storage container'); process.exit(2); }
const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json' };
async function call(method, path, body) {
  const response = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
  return { status: response.status, json: await response.json().catch(() => null) };
}
// Every file of the bucket: folders (one per member) come back as rows with no id; list them level by level.
async function files() {
  const found = [];
  const queue = [''];
  for (let visited = 0; queue.length > 0; visited += 1) {
    if (visited > 5000) throw new Error('more than 5000 folders in the exports bucket: run the reset again');
    const prefix = queue.shift();
    for (let offset = 0; ; offset += 100) {
      const page = await call('POST', '/object/list/exports', { prefix, limit: 100, offset });
      if (page.status !== 200 || !Array.isArray(page.json)) throw new Error(`listing failed (${page.status})`);
      for (const row of page.json) {
        const path = prefix === '' ? row.name : `${prefix}/${row.name}`;
        if (row.id === null) queue.push(path); else found.push(path);
      }
      if (page.json.length < 100) break;
    }
  }
  return found;
}
const all = await files();
for (let i = 0; i < all.length; i += 100) {
  const gone = await call('DELETE', '/object/exports', { prefixes: all.slice(i, i + 100) });
  if (gone.status !== 200) throw new Error(`delete failed (${gone.status})`);
}
const rest = await files();
if (rest.length > 0) throw new Error('files are still in the exports bucket');
console.log(`exports bucket emptied (${all.length} files)`);
EXPORTSJS
}

# The demo's saved routes (design 04 §3.3.5): every public place to every campus and back, so those quotes do not
# wait for the route server. The pairs come from the database just loaded, the routes from the route server, asked by a
# container that holds no key and reads nothing but the pairs on its input.
save_routes() {
  compose "$release" exec -T db psql -X -q -At -v ON_ERROR_STOP=1 -v cousj=demo-routes-read -U supabase_admin \
    -d postgres <"$release/tools/seed/demo-routes.sql" >"$work/pairs.json" || return 1
  timeout --kill-after=10 "$DEMO_ROUTE_SECONDS" docker run --rm --init -i --network=cousj_default --read-only \
    --user "$DEMO_USER" --cap-drop=ALL --security-opt=no-new-privileges --pids-limit=256 --memory=512m --memory-swap=512m \
    '--tmpfs=/tmp:rw,size=16m,mode=1777' -e HOME=/tmp -v "$release:/work:ro" -w /work "$image" \
    node tools/seed/demo-routes.ts http://osrm:5000 <"$work/pairs.json" >"$work/routes.sql" || return 1
  local first=''
  IFS= read -r first <"$work/routes.sql" || true
  [[ "$first" == '-- CoUSJ saved demo routes'* ]] || return 1
  compose "$release" exec -T db psql -X -q -o /dev/null -v ON_ERROR_STOP=1 -v cousj=demo-routes-write \
    -U supabase_admin -d postgres <"$work/routes.sql" || return 1
}

if [[ "$mode" == reset ]]; then
  log 'demo-reset: the demo data is loaded'
  # The data exports of the deleted members: files in the private exports bucket, which the database wipe cannot reach.
  # empty_exports runs INSIDE the storage container, which already holds the service key: no key passes through here.
  # It goes after the commit: a failed wipe must not leave export rows with no file behind them.
  log 'demo-reset: emptying the exports bucket'
  empty_exports ||
    die 'the demo data is loaded, but the exports bucket could not be emptied (the log above says why): run the reset again, or empty it by hand'
  # The same test lib/common.sh's compose() turns routing on by.
  if [[ -f "$(env_get COUSJ_DATA_DIR)/osrm/current/dataset.txt" ]]; then
    # Sign-in and the API come back first: nobody waits for the routes.
    start_api || die 'the demo data is loaded, but its saved routes could not be made: the API services did not start'
    log 'demo-reset: saving the demo routes'
    save_routes ||
      die 'the demo data is loaded, but its saved routes could not be made (the log above says why): the route server still answers; run the reset again'
    IFS= read -r first <"$work/routes.sql" || true
    if [[ "$first" == '-- CoUSJ saved demo routes: none'* ]]; then
      log 'demo-reset: no routing dataset is recorded: no saved routes (send the graph again)'
    else
      log "demo-reset: the demo's saved routes are in place"
    fi
  else
    log 'demo-reset: no routing graph on this host: no saved routes'
  fi
else
  log 'demo-reset check: the wipe and the load went through and were rolled back; nothing changed'
fi
