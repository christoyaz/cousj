#!/usr/bin/env bash
# deploy.sh (design 01 §5.4.5, 09 §5.7; B16a): puts one commit of main on the staging (or production) host.
# The deploy-staging workflow reaches it over SSH as the `deploy` user, with a key that can run nothing else;
# sudo runs it as root (it reads the root-only environment file and drives Docker) with a clean environment:
#   command="sudo -n /opt/cousj/bin/deploy.sh \"$SSH_ORIGINAL_COMMAND\"",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty
#   (sudoers: deploy ALL=(root) NOPASSWD: /opt/cousj/bin/deploy.sh; docs/runbooks/staging-host.md)
# so the request arrives as one argument, "deploy <40-hex sha>" (or "push-test <persona> <run id>", below). An
# administrator may run `deploy.sh <sha>`.
# One more request uses the same key and line (B18c): "console-rollback" puts the previous console back. The console
# itself is built by a deploy, on the host, from the commit (see build_console below).
# The same key may also send "mapdata tiles <yyyymmdd> <sha256>" with a tar on standard input: the monthly map files
# (B15, RD; see mapdata_main below), or "mapdata graph ..." the same way for the routing graph (graph_main). Nothing
# else is accepted.
#
# Steps: fetch the commit and refuse it unless it is on main → preflight.sh → check its host files → build its console
# → a pre-deploy dump → the
# database (Keycloak's own database and role, the migrations, the settings, the Vault entries, the Realtime
# tenant, pg_net closed to members) → the functions → `up -d --wait` → smoke.sh → its host files, console and (on staging) public pages installed → the `current` link.
# Once the database is touched, any failure (a step, a refused value, the smoke test) puts the previous
# release back and fails the run; a first deploy that fails stops the stack, its data kept (01 §5.4.5:
# migrations are forward-only, so a rollback never needs a down-migration; a bad one is fixed forward or
# restored from the pre-deploy dump). It never prints a value from the environment file, and no secret
# goes on a command line: psql gets them on its standard input.
set -euo pipefail
shopt -s inherit_errexit

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
. "$SCRIPT_DIR/lib/common.sh"
# shellcheck source=lib/host-install.sh
. "$SCRIPT_DIR/lib/host-install.sh"

REPO_URL="${COUSJ_REPO_URL:-https://github.com/christoyaz/cousj.git}"
KEEP_RELEASES=5
KEEP_DUMPS=5

# --- mapdata: the monthly map files arrive over the deploy key (B15; design 01 §9.3; RD) ---
# `mapdata tiles <yyyymmdd> <sha256>` reads ONE tar from standard input (the files of tools/tiles/build.ts: the
# archive, the glyphs and the sprite, never its sources/ cache) and puts them where Caddy serves tiles.<domain>. The
# host holds no registry login, token or download tool: the build workflow runs from main in the `staging`
# environment and sends the tar over the same SSH key that deploys. The digest is checked against the one in the
# request (it catches a cut stream; who may send is the key's business, as for a deploy). Everything is refused before
# the served folder changes unless: the stream is at most MAPDATA_MAX_BYTES, the digest matches, it is an
# uncompressed tar whose members are all regular files or folders, every name is one of the exact names a tiles build
# writes for that date (so no `..`, absolute, link, device or stray name can exist), none is repeated, and the set is
# complete (the archive, 3 x 256 glyph ranges, 4 sprite files). The files are written by the script's own reader,
# never extracted by tar. Fonts and sprites are swapped in by two renames, the dated archive by one, last; this
# archive, the one the previous run installed and the newest other one stay (the app reads the one `map.tiles_url` names). A sparse member is refused;
# the same date with other bytes is refused.
MAPDATA_MAX_BYTES="${COUSJ_MAPDATA_MAX_BYTES:-268435456}"
MAPDATA_WORK=''

mapdata_main() {
  local date="$1" want="$2" data_dir domain tiles size got part new old others keep previous newest
  [[ "$(date -u -d "${date:0:4}-${date:4:2}-${date:6:2}" +%Y%m%d 2>/dev/null)" == "$date" ]] ||
    die 'usage: deploy.sh mapdata tiles <yyyymmdd of a real day> <sha256 of the tar>'
  exec 9>"$COUSJ_ROOT/deploy.lock"
  flock -n 9 || die 'another deploy is running'
  env_lint || die 'the environment file is not in the strict subset (lines above): nothing was changed'
  data_dir="$(env_get COUSJ_DATA_DIR)"
  [[ "$data_dir" == /* ]] || die 'COUSJ_DATA_DIR must be an absolute path'
  domain="$(env_get PUBLIC_BASE_DOMAIN)"
  [[ "$domain" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || die 'PUBLIC_BASE_DOMAIN must be a plain lower-case host name'
  [[ "$MAPDATA_MAX_BYTES" =~ ^[1-9][0-9]{0,11}$ ]] || die 'COUSJ_MAPDATA_MAX_BYTES must be a plain number'
  umask 022
  # A date already installed is never replaced by other bytes (the archive name is meant to be immutable: 01 §9.3).
  if [[ -f "$COUSJ_ROOT/mapdata.log" ]] &&
    awk -v d="$date" -v h="$want" '$2 == "tiles" && $3 == d && $4 != h { found = 1 } END { exit !found }' \
      "$COUSJ_ROOT/mapdata.log"; then
    die "tiles $date was installed with other bytes: send a new date (nothing was changed)"
  fi
  previous=''
  [[ ! -f "$COUSJ_ROOT/mapdata.log" ]] ||
    previous="$(awk -v d="$date" '$2 == "tiles" && $3 != d { p = $3 } END { print p }' "$COUSJ_ROOT/mapdata.log")"
  tiles="$data_dir/tiles"
  mkdir -p "$tiles"
  MAPDATA_WORK="$(mktemp -d "$data_dir/.mapdata.XXXXXX")"
  trap 'rm -rf "$MAPDATA_WORK"' EXIT

  head -c "$((MAPDATA_MAX_BYTES + 1))" >"$MAPDATA_WORK/in.tar"
  size="$(stat -c %s "$MAPDATA_WORK/in.tar")"
  ((size <= MAPDATA_MAX_BYTES)) || die "the stream is larger than $MAPDATA_MAX_BYTES bytes: nothing was changed"
  got="$(sha256sum <"$MAPDATA_WORK/in.tar")"
  [[ "${got%% *}" == "$want" ]] || die 'the archive digest is not the one asked for: nothing was changed'

  # Check every member against the exact list, then write the files into a new folder, all in one reader.
  python3 -I - "$MAPDATA_WORK/in.tar" "$MAPDATA_WORK/set" "$date" <<'PY' ||
import shutil, sys, tarfile, os
tar_path, out, date = sys.argv[1], sys.argv[2], sys.argv[3]
FONTS = ("Noto Sans Regular", "Noto Sans Italic", "Noto Sans Bold")
SPRITE_DIR = "sprites/ofm_f384"
SPRITES = ("ofm.json", "ofm.png", "ofm@2x.json", "ofm@2x.png")
ARCHIVE = f"lebanon-{date}.pmtiles"
files = {ARCHIVE}
files |= {f"fonts/{f}/{i * 256}-{i * 256 + 255}.pbf" for f in FONTS for i in range(256)}
files |= {f"{SPRITE_DIR}/{n}" for n in SPRITES}
dirs = {"fonts", "sprites", SPRITE_DIR} | {f"fonts/{f}" for f in FONTS}

def fail(why):
    sys.exit("mapdata: " + why)

try:
    tf = tarfile.open(tar_path, "r:")
except (tarfile.TarError, OSError, EOFError):
    fail("not a tar archive (a plain, uncompressed one is expected)")
seen, total, regular = set(), 0, []
try:
    for m in tf:
        if m.type not in (tarfile.REGTYPE, tarfile.AREGTYPE, tarfile.DIRTYPE):
            fail("a member is not a plain file or folder: " + ascii(m.name)[:80])
        if m.sparse is not None or any(k.startswith("GNU.sparse") for k in m.pax_headers):
            fail("a sparse member is not accepted: " + ascii(m.name)[:80])
        if m.name not in (dirs if m.isdir() else files):
            fail("not a name of a tiles build: " + ascii(m.name)[:80])
        if m.name in seen:
            fail("a member appears twice: " + ascii(m.name)[:80])
        seen.add(m.name)
        if m.isreg():
            total += m.size
            regular.append(m)
except (tarfile.TarError, EOFError):
    fail("not a tar archive (a plain, uncompressed one is expected)")
if total > os.path.getsize(tar_path):
    fail("the members claim more bytes than the stream holds")
if not files <= seen:
    fail("incomplete: %d of %d files" % (len(files & seen), len(files)))
head = tf.extractfile(ARCHIVE).read(8)
if head[:7] != b"PMTiles" or head[7:8] != b"\x03":
    fail(ARCHIVE + " is not a PMTiles version 3 archive")
for m in regular:
    dest = os.path.join(out, m.name)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    fd = os.open(dest, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o644)
    with os.fdopen(fd, "wb") as dst, tf.extractfile(m) as src:
        shutil.copyfileobj(src, dst)
print("mapdata: %d files, %d bytes checked" % (len(regular), total), file=sys.stderr)
PY
    die 'the archive was refused: nothing was changed'

  # An archive of this date already on disk (a run that died before its log line, or a lost log) is never replaced by
  # other bytes either: the name is served as immutable (01 §9.3).
  if [[ -e "$tiles/lebanon-$date.pmtiles" ]] &&
    ! cmp -s "$MAPDATA_WORK/set/lebanon-$date.pmtiles" "$tiles/lebanon-$date.pmtiles"; then
    die "lebanon-$date.pmtiles is already served with other bytes: send a new date (nothing was changed)"
  fi
  # Glyphs and sprites do not depend on the date: a failure between the two renames below leaves new fonts with the
  # old sprites until the next run, which is harmless for the style (it names both, and they change rarely).
  for part in fonts sprites; do
    new="$MAPDATA_WORK/set/$part"
    old="$tiles/$part.old"
    rm -rf "$old"
    [[ ! -e "$tiles/$part" ]] || mv -T "$tiles/$part" "$old"
    if ! mv -T "$new" "$tiles/$part"; then
      [[ ! -e "$old" ]] || mv -T "$old" "$tiles/$part"
      die "could not install $part: the previous one was put back"
    fi
    rm -rf "$old"
  done
  mv -T "$MAPDATA_WORK/set/lebanon-$date.pmtiles" "$tiles/lebanon-$date.pmtiles"
  # The log line comes before the retention step, so a failure after the archive is in place never leaves it unlogged.
  printf '%s tiles %s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$date" "$want" "$size" >>"$COUSJ_ROOT/mapdata.log"
  # Keep this archive, the one the previous run installed, and the newest other one on disk (the setting may still
  # name either, e.g. after a lost log or an older date sent again); drop the rest.
  newest="$(find "$tiles" -maxdepth 1 -type f -name 'lebanon-????????.pmtiles' ! -name "lebanon-$date.pmtiles" \
    -printf '%f\n' | sort | tail -n 1)"
  mapfile -t others < <(find "$tiles" -maxdepth 1 -type f -name 'lebanon-????????.pmtiles' \
    ! -name "lebanon-$date.pmtiles" ! -name "lebanon-$previous.pmtiles" ! -name "${newest:-none}" -printf '%f\n')
  for keep in "${others[@]}"; do rm -f "$tiles/$keep" || die "installed and logged, but $keep could not be removed"; done
  log "tiles $date installed (lebanon-$date.pmtiles, glyphs, sprites)"
  # The app draws no map while any of the three is empty.
  log 'the app draws this map once these three settings are (console, App settings):'
  log "  map.glyphs_url = https://tiles.$domain/fonts"
  log "  map.sprite_url = https://tiles.$domain/sprites/ofm_f384/ofm"
  log "  map.tiles_url = pmtiles://https://tiles.$domain/lebanon-$date.pmtiles"
}

# --- mapdata graph: the routing graph arrives the same way (B15; design 01 §9.1; ADR 0024) ---
# `mapdata graph <yyyymmdd> <sha256>` reads ONE tar (tools/osrm/build.ts's current/ folder: the graph's files and
# dataset.txt, which must hold that date) and installs it as $COUSJ_DATA_DIR/osrm/<date>, with `current` pointing at
# it. lib/common.sh's compose() runs the routing profile whenever `current` exists. When a release is deployed, the
# routing service is restarted on the new graph and must answer a route between two campus areas, and the functions
# and the setting must take it. If any of that fails, the last graph recorded in mapdata.log is put back (routing goes
# off again if there is none) and nothing is recorded; a recorded graph sent again stays. That graph and the one
# recorded before it stay on disk; a date already installed is never replaced by other bytes.
GRAPH_MAX_BYTES="${COUSJ_GRAPH_MAX_BYTES:-1610612736}"
# Two public places (design/campuses.json): the answer only has to be a route.
GRAPH_CHECK_ROUTE='35.508722,33.863111;35.611389,33.975278'

# graph_route_ok RELEASE: the running routing service answers the check route.
graph_route_ok() {
  compose "$1" exec -T osrm bash -c 'exec 3<>/dev/tcp/127.0.0.1/5000; printf "GET /route/v1/driving/%s?overview=false HTTP/1.0\r\n\r\n" "$1" >&3; cat <&3' \
    route "$GRAPH_CHECK_ROUTE" </dev/null | grep '"code":"Ok"' >/dev/null
}

graph_link() {
  ln -sfn "$2" "$1/current.next"
  mv -T "$1/current.next" "$1/current"
}

# graph_start RELEASE DATE: routing on the linked graph, one route, the functions, then the setting.
graph_start() {
  # --force-recreate: the container holds the folder `current` named when it started.
  compose "$1" up -d --wait --force-recreate --no-deps osrm || return 1
  graph_route_ok "$1" || return 1
  # Recreated only when its settings changed, which is the first graph (OSRM_URL).
  compose "$1" up -d --wait --no-deps functions || return 1
  # The quotes record which extract they came from (04 §2.3); the date is digits only, checked by the caller.
  # Saved and audited like a console save (08 §13.4). The audit row takes the date in ISO form: eight
  # digits read as a phone number and are refused there.
  compose "$1" exec -T db psql -X -q -o /dev/null -v ON_ERROR_STOP=1 -U supabase_admin -d postgres \
    -v date="$2" -v iso="${2:0:4}-${2:4:2}-${2:6:2}" <<'SQL' || return 1
with previous as (
  select key, value #>> '{}' as value from public.app_settings where key = 'route.osrm_dataset_version' for update
), saved as (
  update public.app_settings as s
     set value = to_jsonb(:'date'::text), version = s.version + 1, updated_by = null,
         reason = 'mapdata graph ' || :'iso'
    from previous as p
   where s.key = p.key and p.value is distinct from :'date'
  returning s.key, s.version, p.value as old
)
select private.audit(null, 'settings.update', 'setting', key,
  jsonb_build_object('key', key, 'new', :'iso', 'version', version,
    'old', case when private.diff_ok(to_jsonb(was)) then was else 'withheld' end),
  'mapdata graph ' || :'iso')
from saved, regexp_replace(old, '^([0-9]{4})([0-9]{2})([0-9]{2})$', '\1-\2-\3') as was;
SQL
}

# graph_logged [OTHER]: the last date recorded for a graph; with a date, the last one that is not it.
graph_logged() {
  [[ -f "$COUSJ_ROOT/mapdata.log" ]] || return 0
  awk -v d="${1:-}" '$2 == "graph" && $3 != d { p = $3 } END { print p }' "$COUSJ_ROOT/mapdata.log"
}

graph_main() {
  local date="$1" want="$2" data_dir graphs size got good other release=''
  [[ "$(date -u -d "${date:0:4}-${date:4:2}-${date:6:2}" +%Y%m%d 2>/dev/null)" == "$date" ]] ||
    die 'usage: deploy.sh mapdata graph <yyyymmdd of a real day> <sha256 of the tar>'
  exec 9>"$COUSJ_ROOT/deploy.lock"
  flock -n 9 || die 'another deploy is running'
  env_lint || die 'the environment file is not in the strict subset (lines above): nothing was changed'
  data_dir="$(env_get COUSJ_DATA_DIR)"
  [[ "$data_dir" == /* ]] || die 'COUSJ_DATA_DIR must be an absolute path'
  [[ "$GRAPH_MAX_BYTES" =~ ^[1-9][0-9]{0,11}$ ]] || die 'COUSJ_GRAPH_MAX_BYTES must be a plain number'
  if [[ -L "$COUSJ_ROOT/current" ]]; then
    release="$(readlink -f "$COUSJ_ROOT/current")"
    grep -qx '  osrm:' "$release/infra/compose/docker-compose.cousj.yml" ||
      die 'the deployed release has no routing service: deploy first (nothing was changed)'
  fi
  umask 022
  if [[ -f "$COUSJ_ROOT/mapdata.log" ]] &&
    awk -v d="$date" -v h="$want" '$2 == "graph" && $3 == d && $4 != h { found = 1 } END { exit !found }' \
      "$COUSJ_ROOT/mapdata.log"; then
    die "graph $date was installed with other bytes: send a new date (nothing was changed)"
  fi
  graphs="$data_dir/osrm"
  mkdir -p "$data_dir"
  MAPDATA_WORK="$(mktemp -d "$data_dir/.mapdata.XXXXXX")"
  trap 'rm -rf "$MAPDATA_WORK"' EXIT

  head -c "$((GRAPH_MAX_BYTES + 1))" >"$MAPDATA_WORK/in.tar"
  size="$(stat -c %s "$MAPDATA_WORK/in.tar")"
  ((size <= GRAPH_MAX_BYTES)) || die "the stream is larger than $GRAPH_MAX_BYTES bytes: nothing was changed"
  got="$(sha256sum <"$MAPDATA_WORK/in.tar")"
  [[ "${got%% *}" == "$want" ]] || die 'the archive digest is not the one asked for: nothing was changed'

  python3 -I - "$MAPDATA_WORK/in.tar" "$MAPDATA_WORK/set" "$date" <<'PY' ||
import os, shutil, sys, tarfile
tar_path, out, date = sys.argv[1], sys.argv[2], sys.argv[3]
EXTENSIONS = ("cell_metrics cells cnbg cnbg_to_ebg datasource_names ebg ebg_nodes edges enw fileIndex geometry icd "
              "maneuver_overrides mldgr names nbg_nodes partition properties ramIndex restrictions timestamp tld tls "
              "turn_duration_penalties turn_penalties_index turn_weight_penalties").split()
files = {"lebanon.osrm." + e for e in EXTENSIONS} | {"dataset.txt"}

def fail(why):
    sys.exit("mapdata: " + why)

seen, total = {}, 0
try:
    tf = tarfile.open(tar_path, "r:")
    for m in tf:
        if m.type not in (tarfile.REGTYPE, tarfile.AREGTYPE):
            fail("a member is not a plain file: " + ascii(m.name)[:80])
        if m.sparse is not None or any(k.startswith("GNU.sparse") for k in m.pax_headers):
            fail("a sparse member is not accepted: " + ascii(m.name)[:80])
        if m.name not in files:
            fail("not a name of a graph build: " + ascii(m.name)[:80])
        if m.name in seen:
            fail("a member appears twice: " + ascii(m.name)[:80])
        seen[m.name] = m
        total += m.size
except (tarfile.TarError, OSError, EOFError):
    fail("not a tar archive (a plain, uncompressed one is expected)")
if total > os.path.getsize(tar_path):
    fail("the members claim more bytes than the stream holds")
if set(seen) != files:
    fail("incomplete: %d of %d files" % (len(seen), len(files)))
if tf.extractfile(seen["dataset.txt"]).read(16) != (date + "\n").encode():
    fail("dataset.txt does not hold the date of the request")
os.makedirs(out)
for name, m in seen.items():
    fd = os.open(os.path.join(out, name), os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o644)
    with os.fdopen(fd, "wb") as dst, tf.extractfile(m) as src:
        shutil.copyfileobj(src, dst)
print("mapdata: %d files, %d bytes checked" % (len(seen), total), file=sys.stderr)
PY
    die 'the archive was refused: nothing was changed'

  mkdir -p "$graphs"
  # `good` is what served last with success; `other` is the one before this date, which retention keeps.
  good="$(graph_logged)"
  other="$(graph_logged "$date")"
  if [[ -d "$graphs/$date" ]]; then
    diff -rq "$MAPDATA_WORK/set" "$graphs/$date" >/dev/null ||
      die "graph $date is already on disk with other bytes: send a new date (nothing was changed)"
  else
    mv -T "$MAPDATA_WORK/set" "$graphs/$date"
  fi
  graph_link "$graphs" "$date"

  if [[ -n "$release" ]] && ! graph_start "$release" "$date"; then
    [[ "$good" != "$date" ]] || die "graph $date did not start cleanly: it was recorded before, so it stays"
    if [[ -n "$good" && -d "$graphs/$good" ]]; then
      graph_link "$graphs" "$good"
      graph_start "$release" "$good" || log 'the previous graph did not come back cleanly'
      rm -rf "${graphs:?}/$date"
      die "graph $date did not work: the previous graph was put back"
    fi
    rm -f "$graphs/current"
    compose "$release" --profile routing rm -sf osrm || log 'the routing service could not be removed'
    compose "$release" up -d --wait --no-deps functions || log 'the functions did not come back cleanly'
    rm -rf "${graphs:?}/$date"
    die "graph $date did not work and there is none before it: routing is off"
  fi
  printf '%s graph %s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$date" "$want" "$size" >>"$COUSJ_ROOT/mapdata.log"
  find "$graphs" -mindepth 1 -maxdepth 1 -type d -name '????????' ! -name "$date" ! -name "${other:-none}" \
    -exec rm -rf {} + || die 'installed and logged, but an old graph could not be removed'
  log "graph $date installed$([[ -n "$release" ]] || printf ' (no release is deployed: routing starts with the first deploy)')"
}

# push-test (B13c): the one other request the forced command allows. It queues one `request.created` event
# for one of a fixed list of fictitious personas (the Keycloak `sub` of packages/test-fixtures/personas.json), so the
# student's phone, signed in as that persona, gets one test push. The list is here, never taken from the request, and
# the request holds no SQL: the SQL below is fixed text, and the persona and the run reach psql as variables.
declare -A PUSH_TEST_PERSONAS=(
  [karim.haddad]='5b000000-0000-4000-8000-000000000001'
  [maya.khoury]='5b000000-0000-4000-8000-000000000002'
  [jad.tannous]='5b000000-0000-4000-8000-000000000003'
  [rana.nassar]='5b000000-0000-4000-8000-000000000004'
)

# push_test PERSONA RUN: RUN is "<GitHub run id>-<attempt>", the dedupe key of the event (one push per run).
push_test() {
  local persona="$1" run="$2" sub current uid tokens
  sub="${PUSH_TEST_PERSONAS[$persona]:-}"
  [[ -n "$sub" ]] || die "push-test: unknown persona (allowed: $(printf '%s\n' "${!PUSH_TEST_PERSONAS[@]}" | sort | paste -sd' '))"
  # Same strict reading of the environment file as a deploy gets (env_get below must read what Compose reads).
  env_lint || die 'the environment file is not in the strict subset (lines above): nothing was changed'
  [[ "$(env_get APP_ENV)" == staging ]] || die 'push-test runs on staging only'
  [[ -L "$COUSJ_ROOT/current" ]] || die 'push-test: no release is deployed yet'
  current="$(readlink -f "$COUSJ_ROOT/current")"
  exec 9>"$COUSJ_ROOT/deploy.lock"
  flock -n 9 || die 'another deploy is running'
  psql_in() { compose "$current" exec -T db psql -X -q -At -v ON_ERROR_STOP=1 -U supabase_admin -d postgres "$@"; }

  uid="$(psql_in -v sub="$sub" <<'SQL'
select user_id from auth.identities where provider = 'keycloak' and provider_id = :'sub';
SQL
  )"
  [[ "$uid" =~ ^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$ ]] ||
    die "push-test: $persona has not signed in on staging yet (sign in as that persona on the phone first)"
  tokens="$(psql_in -v uid="$uid" <<'SQL'
select count(*) from public.push_tokens where user_id = :'uid'::uuid;
SQL
  )"
  [[ "$tokens" =~ ^[1-9][0-9]*$ ]] ||
    die "push-test: $persona has no push token (allow notifications in the app on the phone, then run it again)"
  psql_in -v uid="$uid" -v key="push-test:$run" <<'SQL'
select private.emit('request.created', :'uid'::uuid, '{}'::jsonb, :'key', now());
SQL
  log "push-test: queued one request.created for $persona (run $run)"
}

request="${SSH_ORIGINAL_COMMAND:-${1:-}}"
if [[ "$request" =~ ^mapdata\ tiles\ ([0-9]{8})\ ([0-9a-f]{64})$ ]]; then
  mapdata_main "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}"
  exit 0
fi
if [[ "$request" =~ ^mapdata\ graph\ ([0-9]{8})\ ([0-9a-f]{64})$ ]]; then
  graph_main "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}"
  exit 0
fi
[[ "$request" =~ ^[0-9a-f]{40}$ ]] && request="deploy $request"
mode=''
sha=''
if [[ "$request" =~ ^push-test\ ([a-z]+\.[a-z]+)\ ([0-9]{1,20}-[0-9]{1,3})$ ]]; then
  push_test "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}"
  exit 0
elif [[ "$request" =~ ^deploy\ ([0-9a-f]{40})$ ]]; then
  mode=deploy
  sha="${BASH_REMATCH[1]}"
elif [[ "$request" == console-rollback ]]; then
  mode=console-rollback
else
  die 'usage: deploy.sh <40-character commit sha>, "console-rollback", or push-test <persona> <run id>-<attempt>'
fi

exec 9>"$COUSJ_ROOT/deploy.lock"
flock -n 9 || die 'another deploy is running'

# The first read of the environment file: refuse a line that Compose could read differently from env_get.
env_lint || die 'the environment file is not in the strict subset (lines above): nothing was changed'

app_env="$(env_get APP_ENV)"
[[ "$app_env" == staging || "$app_env" == production ]] || die 'APP_ENV must be staging or production'
# The single-name layout of the PC host (01 §7.1, option c) is not built (Caddyfile.tmpl, ADR 0017).
[[ "$(env_get PUBLIC_HOST_MODE)" == subdomains ]] || die 'PUBLIC_HOST_MODE must be subdomains'

# --- The console (B18c): built on the host from the release being deployed, never uploaded ---
# The host has no Node, so the build runs in the node image pinned in the release's own infra/compose/images.lock
# (the first `node:` line, by digest, like every image of the stack; ADR 0022 and 0023). Nothing is sent over the
# deploy key but the commit's name, so the key's power is what it was: the console is what the reviewed commit builds.
#   - it runs after preflight and before the database, the functions and the stack are touched, so a failed build
#     refuses the deploy with nothing changed, and it is done before the stack's own images come up;
#   - two containers, so no dependency code ever sees the package store or the network together:
#       1. install: network on, the package store mounted, `pnpm install --frozen-lockfile --ignore-scripts` with
#          the copy import method (no hardlink from node_modules into the store), so no dependency code runs;
#       2. build: `--network none`, no package store, the console's own build (plugins and loaders may run here);
#     both are capped (memory and swap CONSOLE_BUILD_MEMORY, Node's heap CONSOLE_BUILD_HEAP_MB, CPUs, PIDs, a time
#     limit), run as an ordinary user with every capability dropped, no new privileges and a read-only root, and see a
#     copy of the release plus (for the install) the package store. They get none of the host's environment file and
#     no Docker socket. The build needs no value of ours: the console reads its public values at run time from
#     config.js (write_console_config, #494), so nothing from the host file is baked in. That file is written into
#     the finished build, right after it (a refused value stops the deploy with nothing changed), and goes live with it;
#     a container that outlives its time limit is removed by name, before and after every run;
#   - the result is checked (a plain folder tree under the literal dist path, with an index.html, no link, device
#     or pipe) and held in $COUSJ_ROOT/console-incoming without setuid, setgid or sticky bits; it goes live only
#     after the smoke test, just before the `current` link, and a failure after that puts the previous console back
#     with the previous release.
# Caddy mounts $COUSJ_DATA_DIR/console itself, so that folder is never renamed (a rename would leave Caddy on the
# old inode): its contents are saved in $COUSJ_ROOT/console-previous, then emptied and refilled in place, and a
# failed copy puts the saved contents back. A deploy's config.js is the one written from the host file; a later
# console-rollback keeps the live one over the older console's.
#
# A build needs memory, and most deploys change nothing the console is made of (issue 1439). So a deploy records what
# the live console was built from and its bytes in $COUSJ_ROOT/console-record. When the next release's inputs are byte
# for byte the same, and the live files still match the record, the build is skipped: config.js alone is written again,
# and the live folder and console-previous (what console-rollback goes back to) are left as they are. Any doubt builds:
# an input missing from the release, no record, a damaged one, or a live file changed, added or gone.
CONSOLE_BUILD_MEMORY="${COUSJ_CONSOLE_BUILD_MEMORY:-2560m}"
CONSOLE_BUILD_HEAP_MB="${COUSJ_CONSOLE_BUILD_HEAP_MB:-1536}"
CONSOLE_BUILD_SECONDS="${COUSJ_CONSOLE_BUILD_SECONDS:-1200}"
# The build is refused, with nothing changed, when the host has less memory available than the container may use
# (MemAvailable counts what the kernel can free, such as file cache; COUSJ_MEMINFO is a test seam).
CONSOLE_BUILD_MIN_AVAILABLE_KB=2621440
# The node image's own non-root user (uid and gid 1000 in the official image).
CONSOLE_BUILD_USER=1000:1000

# console_run NAME ARGUMENT...: `docker run` under a time limit, after removing a container of that name that an
# earlier run left (a timed-out container keeps running: `timeout` only signals the client), and removing it again
# if this run fails.
console_run() {
  local name="$1"
  shift
  docker rm -f "$name" >/dev/null 2>&1 || true
  if ! timeout --kill-after=30 "$CONSOLE_BUILD_SECONDS" docker run --rm --init --name "$name" "$@" >&2; then
    docker rm -f "$name" >/dev/null 2>&1 || true
    return 1
  fi
}

# What the console is built from, in the release: its own folder, the map style it imports from the app, every
# workspace package and the files that decide what is installed; console_inputs adds every file (not a .md) at the
# root and in apps/, where a .gitignore, a PostCSS or a pnpm file is read without being named. The first list must all
# be there.
CONSOLE_INPUTS_NEEDED=(apps/console apps/mobile/assets/map packages package.json pnpm-lock.yaml pnpm-workspace.yaml)
CONSOLE_INPUTS=("${CONSOLE_INPUTS_NEEDED[@]}" patches)
console_reused=0
console_digest=''

# tree_digest ROOT PATH...: one sha256 over the names, types, permissions and bytes under each PATH of ROOT (an absent
# PATH as absent). It fails on a link, whose target could change unseen, and on a device or a pipe. config.js at the
# top of ROOT is left out: it is written by every deploy.
tree_digest() {
  python3 -I -c '
import hashlib, os, stat, sys
root, total = sys.argv[1], hashlib.sha256()
def add(rel):
    path = os.path.join(root, rel)
    if not os.path.lexists(path):
        item = (rel, "absent", "")
    else:
        mode = os.lstat(path).st_mode
        perm = oct(stat.S_IMODE(mode))
        if stat.S_ISDIR(mode):
            item = (rel, "dir", perm)
        elif stat.S_ISREG(mode):
            with open(path, "rb") as f:
                item = (rel, "file " + perm, hashlib.sha256(f.read()).hexdigest())
        else:
            sys.exit(1)
    if rel != ".":
        total.update("\0".join(item).encode("utf-8", "surrogateescape") + b"\n")
    if item[1] == "dir":
        for name in sorted(os.listdir(path)):
            child = os.path.normpath(os.path.join(rel, name))
            if child != "config.js":
                add(child)
for wanted in sys.argv[2:]:
    add(wanted)
print(total.hexdigest())
' "$@"
}

# console_inputs RELEASE IMAGE: the digest of everything a build of RELEASE would read, the pinned image, the build's
# limits and this script; empty (so: build) when an input is missing or cannot be read.
console_inputs() {
  local src="$1" image="$2" path files script
  local -a top
  for path in "${CONSOLE_INPUTS_NEEDED[@]}"; do [[ -e "$src/$path" ]] || return 0; done
  mapfile -t top < <(cd "$src" && find . apps -maxdepth 1 ! -type d ! -name '*.md' | sed 's|^\./||' | LC_ALL=C sort)
  files="$(tree_digest "$src" "${CONSOLE_INPUTS[@]}" "${top[@]}")" || return 0
  script="$(sha256sum <"${BASH_SOURCE[0]}")" || return 0
  printf '%s\n' "$files" "$image" "$CONSOLE_BUILD_MEMORY" "$CONSOLE_BUILD_HEAP_MB" "$script" | sha256sum | cut -d' ' -f1
}

# console_unchanged: true when the record names these inputs and the live console is still the build it recorded.
console_unchanged() {
  local record="$COUSJ_ROOT/console-record" live="$data_dir/console" built
  [[ -n "$console_digest" && -f "$record" && -f "$live/index.html" ]] || return 1
  built="$(tree_digest "$live" .)" || return 1
  [[ "$(cat "$record" 2>/dev/null)" == "inputs $console_digest"$'\n'"live $built" ]]
}

# console_record: after a deploy, what the live console was built from. A failure here only means the next one builds.
console_record() {
  local record="$COUSJ_ROOT/console-record" built
  rm -f "$record"
  [[ -n "$console_digest" ]] || return 0
  built="$(tree_digest "$data_dir/console" .)" || return 1
  printf 'inputs %s\nlive %s\n' "$console_digest" "$built" >"$record.new" && mv -T "$record.new" "$record"
}

# console_memory_report: what a refused build prints. Names and megabytes only: nothing of a container's environment
# or command line.
console_memory_report() {
  local meminfo="${COUSJ_MEMINFO:-/proc/meminfo}" stats
  log "memory: $(awk '/^MemAvailable:/ { a = $2 } /^MemTotal:/ { t = $2 }
    END { printf "%d MB available of %d MB", a / 1024, t / 1024 }' "$meminfo")"
  if ! stats="$(timeout --kill-after=10 30 docker stats --no-stream --format '{{.Name}}\t{{.MemUsage}}')"; then
    log 'the memory of the containers could not be read'
    return 0
  fi
  awk -F'\t' 'match($2, /^[0-9.]+/) {
      n = substr($2, 1, RLENGTH); unit = substr($2, RLENGTH + 1); sub(/[ \/].*/, "", unit)
      mb = unit == "GiB" || unit == "GB" ? n * 1024 : unit == "MiB" || unit == "MB" ? n : unit == "B" ? n / 1048576 : n / 1024
      printf "%d %s\n", mb + 0.5, $1
    }' <<<"$stats" | sort -rn | head -n 5 |
    while read -r mb name; do log "container ${name//[^A-Za-z0-9_.-]/?}: $mb MB"; done || true
}

# build_console RELEASE: builds RELEASE's console into $COUSJ_ROOT/console-incoming, or dies with nothing changed.
build_console() {
  local src="$1" build="$COUSJ_ROOT/console-build" store="$COUSJ_ROOT/cache/pnpm-store"
  local incoming="$COUSJ_ROOT/console-incoming" image available dist
  image="$(grep -E '^node:[^ ]+@sha256:[0-9a-f]{64}$' "$src/infra/compose/images.lock" | head -n 1)" || true
  [[ -n "$image" ]] || die 'infra/compose/images.lock pins no node image (node:<tag>@sha256:...): no console build'
  console_digest="$(console_inputs "$src" "$image")"
  if console_unchanged; then
    console_reused=1
    log 'console unchanged: its inputs are those of the live console, so it is not built again'
    rm -rf "$incoming"
    mkdir -m 755 "$incoming"
    return 0
  fi
  available="$(awk '/^MemAvailable:/ { print $2 }' "${COUSJ_MEMINFO:-/proc/meminfo}")"
  [[ "$available" =~ ^[0-9]+$ ]] || die 'the available memory could not be read: no console build'
  ((available >= CONSOLE_BUILD_MIN_AVAILABLE_KB)) || console_memory_report
  ((available >= CONSOLE_BUILD_MIN_AVAILABLE_KB)) ||
    die "not enough memory for the console build ($((available / 1024)) MB available, $((CONSOLE_BUILD_MIN_AVAILABLE_KB / 1024)) MB needed): nothing was changed"
  rm -rf "$build" "$incoming"
  mkdir -p "$build" "$store"
  cp -a "$src/." "$build/" || die 'the release could not be copied for the console build'
  chown -R "$CONSOLE_BUILD_USER" "$build" "$store" 2>/dev/null || [[ "$(id -u)" != 0 ]] ||
    die 'the console build folders could not be handed to the build user'
  local common=(--user="$CONSOLE_BUILD_USER" --memory="$CONSOLE_BUILD_MEMORY" --memory-swap="$CONSOLE_BUILD_MEMORY"
    --cpus=2 --pids-limit=1024 --cap-drop=ALL --security-opt=no-new-privileges --read-only
    '--tmpfs=/tmp:rw,size=256m,mode=1777' -e CI=true -e HOME=/tmp -e COREPACK_HOME=/work/.corepack
    -e NODE_OPTIONS="--max-old-space-size=$CONSOLE_BUILD_HEAP_MB" -v "$build:/work" -w /work)
  log "installing the console's packages for $sha in $image (heap ${CONSOLE_BUILD_HEAP_MB} MB, container ${CONSOLE_BUILD_MEMORY})"
  console_run cousj-console-install "${common[@]}" -v "$store:/pnpm-store" "$image" \
    sh -c 'corepack pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm-store --config.package-import-method=copy --filter "@cousj/console..."' ||
    die 'the console packages could not be installed: nothing was changed (the log above says why)'
  log "building the console of $sha without network or package store"
  console_run cousj-console-build "${common[@]}" --network=none "$image" \
    sh -c 'corepack pnpm --filter @cousj/console build' ||
    die 'the console build failed: nothing was changed (the log above says why)'
  # The build output is root's to check only through its literal path: no link in the way to somewhere else.
  dist="$(readlink -f "$build")/apps/console/dist"
  [[ "$(readlink -f "$dist")" == "$dist" ]] || die 'the console build folder is not at its literal path (a link)'
  [[ -f "$dist/index.html" ]] || die 'the console build has no index.html'
  [[ -z "$(find "$dist" ! -type f ! -type d -print -quit)" ]] ||
    die 'the console build holds something that is not a file or a folder'
  mkdir -m 755 "$incoming"
  cp -a "$dist/." "$incoming/" || die 'the console build could not be copied'
  rm -rf "$build"
  # Whatever the build user owned is root's now: plain files and folders, no setuid, setgid or sticky bit.
  chown -R 0:0 "$incoming" 2>/dev/null || true
  chmod -R u+rwX,go+rX,go-w,a-s,a-t "$incoming"
}

# console_fill SOURCE LIVE: empties LIVE and copies SOURCE's contents in (a function, since semgrep's bash parser
# refuses `if ! { ...; }`).
console_fill() {
  find "$2" -mindepth 1 -delete && cp -a "$1/." "$2/"
}

# console_swap SOURCE [new]: the live folder's contents go to console-previous, SOURCE's contents take their place.
# The host's live config.js stays over a SOURCE that is an older console (a rollback); with `new`, SOURCE holds the
# config.js written for this deploy (write_console_config), which replaces the live one.
console_swap() {
  local src="$1" keep="${2:-}" live="$data_dir/console" prev="$COUSJ_ROOT/console-previous"
  mkdir -p "$live"
  rm -rf "$prev.new"
  mkdir -p "$prev.new"
  cp -a "$live/." "$prev.new/" || die 'the live console could not be saved: nothing was changed'
  if [[ "$keep" != new && -f "$live/config.js" ]]; then cp -f "$live/config.js" "$src/config.js"; fi
  if ! console_fill "$src" "$live"; then
    find "$live" -mindepth 1 -delete || true
    if cp -a "$prev.new/." "$live/"; then
      rm -rf "$prev.new"
      die 'the console could not be installed; the previous one is back'
    fi
    # The saved copy stays in console-previous.new for a hand copy.
    die "the console could not be installed and the previous one could not be put back: copy $prev.new/. to $live/ by hand"
  fi
  rm -rf "$prev"
  mv -T "$prev.new" "$prev"
}

rollback_console() {
  local prev="$COUSJ_ROOT/console-previous"
  [[ -f "$prev/index.html" ]] || die 'no earlier console to go back to'
  console_swap "$prev"
  log 'the previous console is back (a second console-rollback goes forward again)'
}

# --- The public pages (B43): the release's www/, copied into Caddy's www folder on staging only ---
# The pages are made from the migrations' published texts (pnpm www:gen), and each text's page names the version it
# shows. The demo texts are staging's own: production is given none, so nothing is copied there. Before a copy the
# database is asked for the latest published version of the two texts, and pages that show an older one are not
# installed, and what is live stays (a text published on the console after the pages were made is not new in the
# migrations: the pages follow only once a migration carries the same version and words). The list
# below is the whole of www/ (tools/checks/host-scripts.test.ts holds it to the folder): the account-deletion page is
# not in it, and a file outside it refuses the deploy.
WWW_FILES=(charter/index.html index.html privacy/index.html site.css)

# www_stage: checks the release's www/ and copies it to $COUSJ_ROOT/www-incoming. Returns 1, with the reason logged,
# when the pages are not to be installed; dies on a release whose www/ holds more than WWW_FILES or a link.
www_stage() {
  local src="$release/www" incoming="$COUSJ_ROOT/www-incoming" got want answer pair kind page version
  if [[ "$app_env" != staging ]]; then
    log "public pages: not installed (APP_ENV=$app_env)"
    return 1
  fi
  if [[ ! -d "$src" && ! -L "$src" ]]; then
    log 'public pages: this release has none'
    return 1
  fi
  [[ ! -L "$src" ]] || die 'the public pages folder is a link'
  [[ -z "$(find "$src" -mindepth 1 ! -type f ! -type d -print -quit)" ]] ||
    die 'the public pages folder holds something that is neither a file nor a folder'
  [[ -z "$(find "$src" -mindepth 1 -name $'*\n*' -print -quit)" ]] ||
    die 'the public pages folder holds a name with a line break'
  got="$(cd "$src" && find . -type f | sed 's|^\./||' | LC_ALL=C sort)"
  want="$(printf '%s\n' "${WWW_FILES[@]}" | LC_ALL=C sort)"
  [[ "$got" == "$want" ]] || die "the public pages folder holds files other than the allowed ones (${WWW_FILES[*]})"
  answer="$(psql_as postgres -At -c "select distinct on (kind) kind::text || ' ' || version from public.legal_documents where kind in ('privacy_notice', 'charter') and published_at <= now() order by kind, published_at desc")" ||
    die 'the published texts could not be read from the database'
  for pair in 'privacy_notice privacy/index.html' 'charter charter/index.html'; do
    kind="${pair%% *}"
    page="${pair#* }"
    version="$(sed -n 's/^<meta name="cousj-legal-version" content="\([a-z0-9_]*@v[0-9]*\)">$/\1/p' "$src/$page")"
    if ! grep -qx "$kind $version" <<<"$answer"; then
      log "public pages: not installed: the database's latest $kind is not the one the page shows (${version:-none})"
      return 1
    fi
  done
  rm -rf "$incoming" || die 'the staged public pages of an earlier deploy could not be removed'
  mkdir -p "$incoming" || die 'the public pages could not be staged'
  cp -a "$src/." "$incoming/" || die 'the public pages could not be copied'
  chown -R 0:0 "$incoming" 2>/dev/null || true
  chmod -R u+rwX,go+rX,go-w,a-s,a-t "$incoming" || die 'the staged public pages could not be given their modes'
}

# www_swap: the live folder's contents go to www-previous, the staged pages take their place. Caddy mounts the folder
# itself, so it is emptied and refilled in place, as the console's is.
www_swap() {
  local live="$data_dir/www" prev="$COUSJ_ROOT/www-previous" incoming="$COUSJ_ROOT/www-incoming"
  mkdir -p "$live"
  rm -rf "$prev.new"
  mkdir -p "$prev.new"
  cp -a "$live/." "$prev.new/" || die 'the live public pages could not be saved: nothing was changed'
  if ! console_fill "$incoming" "$live"; then
    find "$live" -mindepth 1 -delete || true
    cp -a "$prev.new/." "$live/" || die "the public pages could not be installed and the previous ones could not be put back: copy $prev.new/. to $live/ by hand"
    rm -rf "$prev.new"
    die 'the public pages could not be installed; the previous ones are back'
  fi
  rm -rf "$prev" || true
  if ! mv -T "$prev.new" "$prev"; then
    find "$live" -mindepth 1 -delete || true
    cp -a "$prev.new/." "$live/" || die "the previous public pages could not be kept or put back: copy $prev.new/. to $live/ by hand"
    die 'the previous public pages could not be kept; they are back'
  fi
}

# --- 1. The release: only a commit of main, fetched by its full sha over HTTPS (the repository is public) ---
fetch_release() {
  local repo="$COUSJ_ROOT/repo.git" dir="$COUSJ_ROOT/releases/$sha"
  [[ -d "$repo" ]] || git init --quiet --bare "$repo"
  git -C "$repo" fetch --quiet --no-tags "$REPO_URL" "+refs/heads/main:refs/remotes/origin/main" ||
    die 'could not fetch main'
  git -C "$repo" cat-file -e "$sha^{commit}" 2>/dev/null || die "commit $sha is not on main"
  git -C "$repo" merge-base --is-ancestor "$sha" refs/remotes/origin/main || die "commit $sha is not on main"
  if [[ ! -d "$dir" ]]; then
    rm -rf "$dir.tmp"
    mkdir -p "$dir.tmp"
    git -C "$repo" archive "$sha" | tar -x -C "$dir.tmp" || die "could not unpack $sha"
    mv "$dir.tmp" "$dir"
  fi
  printf '%s' "$dir"
}

if [[ "$mode" == console-rollback ]]; then
  data_dir="$(env_get COUSJ_DATA_DIR)"
  [[ "$data_dir" == /* ]] || die 'COUSJ_DATA_DIR must be an absolute path'
  rollback_console
  exit 0
fi

release="$(fetch_release)"
# Compose's !override and !reset merge tags (docker-compose.cousj.yml) need Compose 2.24.4 or later: an
# older one would merge upstream's public ports back in (the 2.24.4 floor is UNVERIFIED: no release note
# found; this VM's Compose 5.7.1 renders the stack).
compose_version="$(docker compose version --short)" || die 'docker compose is not installed'
[[ "$(printf '%s\n' 2.24.4 "${compose_version#v}" | sort -V | head -n 1)" == 2.24.4 ]] ||
  die 'docker compose 2.24.4 or later is needed (the !override and !reset merge tags)'

previous=''
if [[ -L "$COUSJ_ROOT/current" ]]; then previous="$(readlink -f "$COUSJ_ROOT/current")"; fi
log "deploying $sha (APP_ENV=$app_env)"

# --- 2. Preflight (B16b): refuses a forbidden profile, an empty or default value, a plain-http URL ---
[[ -x "$release/infra/scripts/preflight.sh" ]] || die 'this release has no preflight.sh: refusing to deploy'
"$release/infra/scripts/preflight.sh"
# The release's own host scripts and timers are checked now and installed after its smoke test (B16b): a
# file outside the allowlists, a link or a syntax error refuses the deploy before anything changes.
host_stage "$release"

data_dir="$(env_get COUSJ_DATA_DIR)"
[[ "$data_dir" == /* ]] || die 'COUSJ_DATA_DIR must be an absolute path'
mkdir -p "$data_dir"/{db,storage,functions,snippets,caddy,caddy-config,console,tiles,www,status} \
  "$COUSJ_ROOT/backups/pre-deploy"

# write_console_config: the console's public values, one file the console loads before it starts (design 06
# §7.2; B18c): config.js sets window.__COUSJ_CONFIG__. Only four public names of the host file
# go in (PUBLIC_BASE_DOMAIN, SUPABASE_PUBLISHABLE_KEY, APP_ENV, KEYCLOAK_ISSUER_URL), each checked for its
# shape first, so no secret and no free text can reach a file Caddy serves; a refusal names the variable and
# leaves the live file in place. The file is written whole beside the old one and moved with one `mv -T`.
# It writes into the folder it is given (the console build waiting in console-incoming, replacing the build's
# stub), before the database is touched, so a refused value stops the deploy with nothing to roll back; the file
# goes live with the console, after the smoke test. It is not rolled back separately: every value comes from the
# one host file the previous release reads too.
write_console_config() {
  local dir="$1" domain key env_name issuer='' file tmp
  file="$dir/config.js"
  domain="$(env_get PUBLIC_BASE_DOMAIN)"
  key="$(env_get SUPABASE_PUBLISHABLE_KEY)"
  env_name="$app_env" # staging or production: checked at the top
  [[ "$domain" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || die 'PUBLIC_BASE_DOMAIN is not a plain host name: no console config'
  [[ "$key" =~ ^sb_publishable_[A-Za-z0-9_-]+$ ]] ||
    die 'SUPABASE_PUBLISHABLE_KEY must be a publishable key (sb_publishable_...): no console config'
  if [[ "$(env_get KEYCLOAK_ENABLED)" == true ]]; then
    # Keycloak's end-session endpoint, on the host's own IdP name (preflight pins the issuer to it).
    [[ "$(env_get KEYCLOAK_ISSUER_URL)" == "https://idp.$domain/realms/usj-dev" ]] ||
      die 'KEYCLOAK_ISSUER_URL must be https://idp.<PUBLIC_BASE_DOMAIN>/realms/usj-dev: no console config'
    issuer="https://idp.$domain/realms/usj-dev/protocol/openid-connect/logout"
  fi
  tmp="$(mktemp "$dir/.config.js.XXXXXX")"
  # The values travel in the environment of one python3 (a public key, but nothing goes on a command line).
  CFG_API="https://api.$domain" CFG_KEY="$key" CFG_ENV="$env_name" CFG_KEYCLOAK="$issuer" python3 -I -c '
import json, os
urls = {"keycloak": os.environ["CFG_KEYCLOAK"]} if os.environ["CFG_KEYCLOAK"] else {}
config = {"apiUrl": os.environ["CFG_API"], "publishableKey": os.environ["CFG_KEY"],
          "appEnv": os.environ["CFG_ENV"], "idpEndSessionUrls": urls}
print("window.__COUSJ_CONFIG__ = Object.freeze(" + json.dumps(config, sort_keys=True) + ");")
' >"$tmp" || {
    rm -f "$tmp"
    die 'the console config could not be written'
  }
  chmod 644 "$tmp"
  mv -T "$tmp" "$file"
}

# The packages our functions import by relative path (../../../packages/<name>/...), which only the repository's
# layout satisfies. The runtime sees them at /home/packages (docker-compose.cousj.yml mounts the staged
# functions/_packages folder there), the one place that path lands from /home/deno/functions/<function>/.
FUNCTION_PACKAGES=(push net i18n)
# One file of each that a function imports (tools/checks/host-scripts.test.ts resolves every import of the staged tree).
FUNCTION_PACKAGE_FILES=(push/src/index.ts net/src/index.ts i18n/index.ts i18n/en.json)

# functions_tree_ok RELEASE: true when everything the runtime needs is in that release's checkout: upstream's router
# and its import map (main/index.ts names /home/deno/functions/deno.jsonc), and the packages above.
functions_tree_ok() {
  local from="$1" file
  [[ -f "$from/infra/supabase-docker/volumes/functions/main/index.ts" ]] || return 1
  [[ -f "$from/infra/supabase-docker/volumes/functions/deno.jsonc" ]] || return 1
  for file in "${FUNCTION_PACKAGE_FILES[@]}"; do
    [[ -f "$from/packages/$file" ]] || return 1
  done
}

# Refused now, before anything changes, rather than at step 4 with the database already migrated.
functions_tree_ok "$release" ||
  die 'the functions cannot be staged: the router, its import map or a package is missing from the release (nothing was changed)'

# The console is built now, before anything changes and before the stack restarts; it goes live after the smoke test.
build_console "$release"
write_console_config "$COUSJ_ROOT/console-incoming"

# psql inside the database container, as the given role; extra arguments are psql's (-v name=value...).
psql_as() {
  local role="$1"
  shift
  compose "$release" exec -T db psql -X -q -v ON_ERROR_STOP=1 -U "$role" -d postgres "$@"
}

# secret_sets PSQL_VAR ENV_NAME VALUE ...: psql \set lines for secret values, written into psql's standard input
# so no value shows on a command line (`ps`, `docker top`). Each value must be plain base64 or hex text,
# which gen-secrets.sh prints, so it cannot end the quotes it sits in.
secret_sets() {
  # A shell function's arguments stay inside this bash process: no command line shows them.
  while (($# >= 3)); do
    [[ "$3" =~ ^[A-Za-z0-9._~+/=-]+$ ]] || die "$2 must hold letters, digits and ._~+/=- only"
    printf '\\set %s %s\n' "$1" "'$3'"
    shift 3
  done
}

# stage_functions RELEASE: upstream's router and import map, that release's functions and the packages they import,
# side by side in the runtime's folder. The rollback stages the previous release's own files, never a leftover of
# an earlier run. Deploy 50810846294 staged the router and the functions only: the import map and the packages were
# missing, so no function could start.
# Every step ends in `|| return 1`: a caller that writes `stage_functions ... || die` runs it with errexit off, so a
# failed copy would not stop the function by itself (it would go on to swap a partial folder in).
stage_functions() {
  local from="$1" staged="$data_dir/functions.next" dir name
  functions_tree_ok "$from" || {
    log 'the functions cannot be staged: the router, its import map or a package is missing from the release'
    return 1
  }
  rm -rf "$staged"
  mkdir -p "$staged/_packages" || return 1
  cp -R "$from/infra/supabase-docker/volumes/functions/main" "$staged/main" || return 1
  cp "$from/infra/supabase-docker/volumes/functions/deno.jsonc" "$staged/deno.jsonc" || return 1
  for dir in "$from"/supabase/functions/*/; do
    [[ -d "$dir" ]] || continue
    name="$(basename "$dir")"
    [[ "$name" == main || "$name" == _packages ]] && die "a function named $name would replace the router or the packages"
    cp -R "$dir" "$staged/$name" || return 1
  done
  for name in "${FUNCTION_PACKAGES[@]}"; do
    # The sources only: no installed modules, tests or tool settings. A package.json in the tree would make Deno
    # resolve the workspace's `workspace:*` dependencies, which no host has.
    tar -C "$from/packages" --exclude=node_modules --exclude='*.test.ts' --exclude=vitest.config.ts \
      --exclude=tsconfig.json --exclude=package.json -cf - "$name" | tar -C "$staged/_packages" -xf - || return 1
  done
  rm -rf "$data_dir/functions.old"
  if [[ -d "$data_dir/functions" ]]; then mv "$data_dir/functions" "$data_dir/functions.old" || return 1; fi
  mv "$staged" "$data_dir/functions" || return 1
  rm -rf "$data_dir/functions.old"
}

console_installed=0
www_installed=0
# From here on, a failure of any kind rolls back (the EXIT trap; `die` and a failed command alike).
on_exit() {
  local status=$?
  [[ "$status" -eq 0 ]] && return 0
  trap - EXIT
  set +e
  log "the deploy of $sha failed"
  host_restore || log 'the previous host scripts and timers could not all be restored'
  if [[ "$console_installed" == 1 ]]; then
    # console-previous becomes the failed console: the next deploy builds, so it is replaced by a good one.
    rm -f "$COUSJ_ROOT/console-record"
    (console_swap "$COUSJ_ROOT/console-previous") || log 'the previous console could not be put back: run console-rollback'
  fi
  if [[ "$www_installed" == 1 ]]; then
    (console_fill "$COUSJ_ROOT/www-previous" "$data_dir/www") || log "the previous public pages could not be put back: copy $COUSJ_ROOT/www-previous/. to $data_dir/www/ by hand"
  fi
  if [[ -n "$previous" ]]; then
    log "rolling back to $(basename "$previous")"
    stage_functions "$previous" || log 'the previous functions could not be staged'
    compose "$previous" build --pull=false caddy >/dev/null || log 'the previous Caddy image did not build'
    compose "$previous" up -d --wait --remove-orphans || log 'the previous release did not come back healthy'
    compose "$previous" restart rest functions >/dev/null || log 'PostgREST and the functions runtime did not restart'
    # `restart` does not wait for health, and the smoke test below asks PostgREST once: wait for it to be ready first.
    compose "$previous" up -d --wait || log 'the previous release did not come back healthy after the restart'
    "$previous/infra/scripts/smoke.sh" || log 'the previous release fails its smoke test too: restore the dump'
  else
    log 'no previous release: the stack is stopped, its data kept'
    compose "$release" down || log 'the stack did not stop'
  fi
  exit 1
}
trap on_exit EXIT

# --- 3. The database ---
# A dump before every deploy, the first one included (a first deploy that failed may have left data). It
# is taken through the running release, before the new one can change the database container.
dumper="${previous:-$release}"
compose "$dumper" up -d --wait db
dump="$COUSJ_ROOT/backups/pre-deploy/$(date -u +%Y%m%dT%H%M%SZ)-$sha.dump"
(
  umask 077
  compose "$dumper" exec -T db pg_dump -U supabase_admin -d postgres -Fc >"$dump.partial"
)
mv "$dump.partial" "$dump"
compose "$release" up -d --wait db
# 01 §14.1: slow queries and DDL statements are logged by the sessions of the postgres database. Raised here, after
# the image's init scripts have run: they run as postgres with the database password in ALTER USER statements, and
# the db command keeps log_min_messages=fatal so that none of them is written. A database setting holds from the
# next connection and across restarts; the server's own LOG lines (checkpoints, workers) stay off.
psql_as supabase_admin -c "alter database postgres set log_min_messages = 'log'"
# shellcheck disable=SC2012
ls -1t "$COUSJ_ROOT/backups/pre-deploy/"*.dump 2>/dev/null | tail -n +$((KEEP_DUMPS + 1)) | xargs -r rm -f
log 'pre-deploy dump written'

# B40, rule B8: private.banned_subjects holds hashes made with the Vault's ban_hash_key, and step "Vault entries"
# below writes BAN_HASH_KEY there. A changed value would match no hash, so every banned person could sign up again.
# Refused here, before any migration or Vault write, while a ban stands. A host with no ban list, no ban or no
# Vault entry yet goes on (with a ban and no entry, writing the entry is the repair).
ban_check_sets="$(secret_sets ban_key BAN_HASH_KEY "$(env_get BAN_HASH_KEY)")"
ban_key_changed="$({
  printf '%s\n' "$ban_check_sets"
  cat <<'SQL'
set log_min_error_statement = panic;
set log_statement = none;
set log_min_duration_statement = -1;
set auto_explain.log_min_duration = -1;
select to_regclass('private.banned_subjects') is not null as has_list \gset
\if :has_list
select exists (select 1 from private.banned_subjects) and exists (select 1 from vault.decrypted_secrets as s
  where s.name = 'ban_hash_key' and s.decrypted_secret is distinct from :'ban_key');
\else
select false;
\endif
SQL
} | psql_as supabase_admin -At)" || die 'could not check BAN_HASH_KEY against the ban list (psql failed: the log above says why)'
case "$ban_key_changed" in
  f) ;;
  t) die 'BAN_HASH_KEY differs from the key of the standing bans: put the earlier value back in the environment file (a new key would let banned people sign up again)' ;;
  *) die 'could not check BAN_HASH_KEY against the ban list (no answer)' ;;
esac

if [[ ",$(env_get COMPOSE_PROFILES)," == *,idp-dev,* ]]; then
  # Keycloak's own database and role in the stack's Postgres (01 §8.2), made once; the password follows
  # the environment file at every deploy.
  kc_user="$(env_get KC_DB_USERNAME)"
  [[ "$kc_user" =~ ^[a-z_][a-z0-9_]{0,62}$ ]] || die 'KC_DB_USERNAME must be a plain lower-case name'
  kc_sets="$(secret_sets kc_password KC_DB_PASSWORD "$(env_get KC_DB_PASSWORD)")"
  {
    printf '%s\n' "$kc_sets"
    # A failed or slow statement is never logged with its text, which would hold the password (01 §14.1: slow
    # statements are logged from 1 s, and log_statement=none does not stop that).
    cat <<'SQL'
set log_min_error_statement = panic;
set log_statement = none;
set log_min_duration_statement = -1;
set auto_explain.log_min_duration = -1;
select format('create role %I login', :'kc_user')
  where not exists (select 1 from pg_roles where rolname = :'kc_user') \gexec
select format('alter role %I with login password %L', :'kc_user', :'kc_password') \gexec
select format('create database keycloak owner %I', :'kc_user')
  where not exists (select 1 from pg_database where datname = 'keycloak') \gexec
SQL
  } | psql_as supabase_admin -v kc_user="$kc_user"
fi

# Realtime's own migrations make realtime.messages, realtime.topic() and realtime.send(jsonb, text, text, boolean),
# which our migrations use (b12_realtime), and only the Realtime service runs them: on a fresh database they are
# not there yet, because the stack comes up in step 5. So the service is started first when any of the three is
# missing, and the script waits for all three (a healthy container is no proof: its health route answers while its
# migrations are still running). Where all three exist (every later deploy), nothing here changes.
realtime_wait="${COUSJ_REALTIME_WAIT_SECONDS:-300}"
[[ "$realtime_wait" =~ ^[0-9]{1,5}$ ]] || die 'COUSJ_REALTIME_WAIT_SECONDS must be a number of seconds'
# realtime_schema_ready: true when the three exist (to_regclass and to_regprocedure answer null, not an error, for a
# schema that does not exist yet).
realtime_schema_ready() {
  local answer
  answer="$(psql_as supabase_admin -At -c "select to_regclass('realtime.messages') is not null and to_regprocedure('realtime.topic()') is not null and to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null")" ||
    die 'could not read the Realtime tables from the database (psql failed: the log above says why)'
  [[ "$answer" == t ]]
}
if ! realtime_schema_ready; then
  log 'Realtime has not made its tables yet (a fresh database): starting it before the migrations'
  compose "$release" up -d --wait realtime || die 'Realtime did not start'
  realtime_deadline=$((SECONDS + realtime_wait))
  until realtime_schema_ready; do
    ((SECONDS < realtime_deadline)) ||
      die "Realtime did not create realtime.messages, realtime.topic() and realtime.send() within ${realtime_wait} s: read its log (docker logs realtime-dev.supabase-realtime)"
    sleep 2
  done
  log 'Realtime made its tables'
fi

# The same for Storage: b43_data_export_request inserts into storage.buckets, which only the Storage service's own
# migrations make, and it starts with the rest of the stack in step 5. On a fresh database it is started first, and
# the script waits for the columns that migration writes and for postgres's right to insert them (Storage grants it
# later than it makes the columns, so a first start that stopped half way is started again). Storage v1.98.7 runs its
# migrations before it listens, so a healthy container has made both: check that again when the image changes. Where
# they exist (every later deploy), nothing is started.
storage_wait="${COUSJ_STORAGE_WAIT_SECONDS:-300}"
[[ "$storage_wait" =~ ^[0-9]{1,5}$ ]] || die 'COUSJ_STORAGE_WAIT_SECONDS must be a number of seconds'
storage_schema_ready() {
  local answer
  answer="$(psql_as supabase_admin -At -c "select count(*) = 5 and coalesce(has_table_privilege('postgres', to_regclass('storage.buckets'), 'insert'), false) from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name in ('id', 'name', 'public', 'file_size_limit', 'allowed_mime_types')")" ||
    die 'could not read the Storage tables from the database (psql failed: the log above says why)'
  [[ "$answer" == t ]]
}
if ! storage_schema_ready; then
  log 'Storage has not made its tables yet (a fresh database): starting it before the migrations'
  compose "$release" up -d --wait storage || die 'Storage did not start'
  storage_deadline=$((SECONDS + storage_wait))
  until storage_schema_ready; do
    ((SECONDS < storage_deadline)) ||
      die "Storage did not create storage.buckets within ${storage_wait} s: read its log (docker logs supabase-storage)"
    sleep 2
  done
  log 'Storage made its tables'
fi

# The same for Auth: b40_end_sessions makes a `language sql` function over auth.sessions, which Postgres checks as
# it creates it, and only Auth's own migrations make that table. Auth runs its migrations before it listens, so a
# healthy container has made it. Where postgres may already delete from it (every later deploy), nothing is started.
auth_wait="${COUSJ_AUTH_WAIT_SECONDS:-300}"
[[ "$auth_wait" =~ ^[0-9]{1,5}$ ]] || die 'COUSJ_AUTH_WAIT_SECONDS must be a number of seconds'
auth_schema_ready() {
  local answer
  answer="$(psql_as supabase_admin -At -c "select coalesce(has_table_privilege('postgres', to_regclass('auth.sessions'), 'delete'), false)")" ||
    die 'could not read the Auth tables from the database (psql failed: the log above says why)'
  [[ "$answer" == t ]]
}
if ! auth_schema_ready; then
  log 'Auth has not made its tables yet (a fresh database): starting it before the migrations'
  compose "$release" up -d --wait auth || die 'Auth did not start'
  auth_deadline=$((SECONDS + auth_wait))
  until auth_schema_ready; do
    ((SECONDS < auth_deadline)) ||
      die "Auth did not create auth.sessions within ${auth_wait} s: read its log (docker logs supabase-auth)"
    sleep 2
  done
  log 'Auth made its tables'
fi

# The migrations, in version order, each in its own transaction with its row in the CLI's own table, so
# the Supabase CLI reads the same history (01 §5.4.5; ADR 0017 says why not `supabase db push` here).
psql_as postgres <<'SQL'
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key, statements text[], name text
);
SQL
applied="$(psql_as postgres -At -c 'select version from supabase_migrations.schema_migrations')"
for file in "$release"/supabase/migrations/*.sql; do
  base="$(basename "$file" .sql)"
  version="${base%%_*}"
  name="${base#*_}"
  [[ "$version" =~ ^[0-9]{14}$ && "$name" =~ ^[a-z0-9_]+$ ]] || die "migration $base: not <14 digits>_<slug>"
  if grep -qx "$version" <<<"$applied"; then continue; fi
  log "migration $base"
  # The two variables are set after the file, so psql never substitutes anything inside the migration.
  {
    cat "$file"
    printf '\n\\set version %s\n\\set name %s\n' "$version" "$name"
    printf "insert into supabase_migrations.schema_migrations (version, name) values (:'version', :'name');\n"
  } | psql_as postgres --single-transaction -f -
done

# The settings the auth hooks and the environment checks read (01 §6.1); only a superuser may set them.
# Each value is checked against its shape, then passed as a psql variable (quoted by psql, never spliced).
providers="$(env_get AUTH_ALLOWED_PROVIDERS)"
tids="$(env_get AUTH_ALLOWED_TIDS)"
domains="$(env_get AUTH_ALLOWED_EMAIL_DOMAINS)"
[[ "$providers" =~ ^(keycloak|azure)(,(keycloak|azure))*$ ]] || die 'AUTH_ALLOWED_PROVIDERS: keycloak and azure only'
[[ "$tids" =~ ^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(,[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})*$ ]] ||
  die 'AUTH_ALLOWED_TIDS: lower-case tenant GUIDs only'
[[ "$domains" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+(,[a-z0-9-]+(\.[a-z0-9-]+)+)*$ ]] ||
  die 'AUTH_ALLOWED_EMAIL_DOMAINS: lower-case domain names only'
[[ "$(env_get AUTH_PROVIDER)" =~ ^(keycloak|azure)$ ]] || die 'AUTH_PROVIDER must be keycloak or azure'
psql_as supabase_admin -v app_env="$app_env" -v providers="$providers" -v tids="$tids" \
  -v domains="$domains" <<'SQL'
alter database postgres set app.env = :'app_env';
alter database postgres set app.auth_allowed_providers = :'providers';
alter database postgres set app.auth_allowed_tids = :'tids';
alter database postgres set app.auth_allowed_email_domains = :'domains';
SQL

# The provider the app and the console open (01 §6.2: auth.provider). It is seeded keycloak, which production refuses,
# so no administrator could sign in to change it: preflight holds AUTH_PROVIDER to azure there. Production only:
# staging keeps what is saved.
if [[ "$app_env" == production ]]; then
  psql_as supabase_admin -v provider="$(env_get AUTH_PROVIDER)" <<'SQL'
update public.app_settings set value = to_jsonb(:'provider'::text)
  where key = 'auth.provider' and value is distinct from to_jsonb(:'provider'::text);
SQL
fi

# The demo's legal texts (B43). Their migrations publish only where app.env says staging or local, and on a new host
# every migration ran above, before it was set: so they are asked again here, in a new session that reads it, each in
# its own transaction (two notices must not share a publication time), in the order of their versions. They publish
# nothing in production, and nothing that is already there: the first texts only where there is no charter and no notice at all, so that this never puts a
# first version over a later one.
psql_as postgres <<'SQL'
select private.publish_demo_legal_texts()
  where not exists (select 1 from public.legal_documents as d where d.kind in ('charter', 'privacy_notice'));
select private.publish_demo_privacy_v2();
select private.publish_demo_privacy_v3();
select private.publish_demo_privacy_v4();
select private.publish_demo_privacy_v5();
select private.publish_demo_privacy_v6();
SQL

# The Vault entries Postgres needs (01 §6.3; 08 §13.3): the internal functions' address and secret for
# pg_net callers, and the ban-hash key. Created once, updated when the environment file changes.
vault_sets="$(secret_sets fn_secret INTERNAL_FUNCTIONS_SECRET "$(env_get INTERNAL_FUNCTIONS_SECRET)" \
  ban_key BAN_HASH_KEY "$(env_get BAN_HASH_KEY)")"
{
  printf '%s\n' "$vault_sets"
  cat <<'SQL'
set log_min_error_statement = panic;
set log_statement = none;
set log_min_duration_statement = -1;
set auto_explain.log_min_duration = -1;
-- One transaction, with the ban list locked against new rows: the check before the migrations, made again, so a ban
-- placed since then is not voided either.
begin;
lock table private.banned_subjects in share mode;
create temporary table wanted (name text primary key, secret text not null);
insert into wanted values
  ('internal_functions_url', :'fn_url'),
  ('internal_functions_secret', :'fn_secret'),
  ('ban_hash_key', :'ban_key');
do $$
begin
  if exists (select 1 from private.banned_subjects) and exists (select 1 from vault.decrypted_secrets as s
    join wanted as w using (name) where w.name = 'ban_hash_key' and s.decrypted_secret is distinct from w.secret) then
    raise exception 'ban_key_changed_with_bans';
  end if;
end $$;
select vault.update_secret(s.id, w.secret) from wanted w join vault.decrypted_secrets s using (name)
  where s.decrypted_secret is distinct from w.secret;
select vault.create_secret(w.secret, w.name) from wanted w
  where not exists (select 1 from vault.secrets s where s.name = w.name);
drop table wanted;
commit;
SQL
} | psql_as supabase_admin -v fn_url='http://functions:9000'

# pg_net closed to members (08 §23 P1.7; B13a review round 2): its worker reaches its two tables through
# PUBLIC, so the pg_net.username role is granted them first, then PUBLIC, anon and authenticated lose them.
psql_as supabase_admin <<'SQL'
do $$
declare
  worker text := coalesce(nullif(current_setting('pg_net.username', true), ''), 'postgres');
  -- The database calls its own functions as postgres (private.call_function: push, receipts, export). The revoke
  -- from public takes that right from it too, so it gets back by name what net.http_post runs, and no other role does.
  f regprocedure;
begin
  execute format('grant select, insert, update, delete on net.http_request_queue, net._http_response to %I',
    worker);
  revoke usage on schema net from public, anon, authenticated;
  revoke execute on all functions in schema net from public, anon, authenticated;
  revoke all on net.http_request_queue, net._http_response from public, anon, authenticated;
  grant usage on schema net to postgres;
  grant select, insert on net.http_request_queue to postgres;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'net'::regnamespace
      and p.proname in ('http_post', '_urlencode_string', '_encode_url_with_params_array', 'wake') loop
    execute format('grant execute on function %s to postgres', f);
  end loop;
end $$;
SQL

# --- 4. The functions ---
stage_functions "$release" || die "the functions of $sha could not be staged"

# --- 5. The stack, then the Realtime tenant (its row exists once Realtime has started) ---
compose "$release" build --pull=false caddy >/dev/null
compose "$release" up -d --wait --remove-orphans

tenant_users="$(env_get REALTIME_TENANT_MAX_CONCURRENT_USERS)"
[[ -z "$tenant_users" || "$tenant_users" =~ ^[0-9]{1,6}$ ]] || die 'REALTIME_TENANT_MAX_CONCURRENT_USERS must be a number'
tenant_env=staging
[[ "$app_env" == production ]] && tenant_env=production-pilot
mapfile -t limits < <(python3 -I - "$release/infra/realtime/tenant.json" "$tenant_env" <<'PY'
import json, sys
tenant = json.load(open(sys.argv[1]))["environments"][sys.argv[2]]["tenant"]
for key in ("max_concurrent_users", "max_events_per_second", "max_joins_per_second",
            "max_bytes_per_second", "max_channels_per_client"):
    value = int(tenant[key])
    if not 1 <= value <= 2147483647:  # the trigger casts each to an int4: a larger one would block every write
        sys.exit(f"{key} out of range")
    print(value)
PY
)
[[ "${#limits[@]}" -eq 5 ]] || die "infra/realtime/tenant.json: the $tenant_env limits could not be read"
# Realtime upserts its tenant realtime-dev with upstream's defaults (private_only false, upstream's limits) every time it
# starts (SEED_SELF_HOST), in a deploy and outside one (a crash, a reboot, `docker restart`). So the values are not only
# written once: a trigger on the row forces them on every insert and update, and the seed of a later start runs through
# it (B16c; written once after the restart, a restart outside a deploy left private_only false until the next deploy).
# PostgREST keeps its pooled database connections for up to 30 minutes (PGRST_DB_POOL_MAX_IDLETIME, compose override), and a
# release with its own db folder recreates `db` while `rest` keeps running: its connections would be dead at the smoke
# test, and any `alter database ... set` of this deploy would not reach its sessions. So it restarts with the others.
# Auth and the functions runtime read their settings when they start; the functions runtime mounts its folder by path, so
# it sees the staged folder only after a restart. On a first deploy the seeded row exists from Realtime's first start
# until the statement below runs; there, and for up to 30 s after the statement (Realtime caches the tenant it served
# last), the tenant is the seeded one: public channels allowed, upstream's limits. Channel data stays behind the policies
# of realtime.messages.
compose "$release" restart realtime auth rest functions >/dev/null
compose "$release" up -d --wait

# The guard and the tenant row, after the last start of Realtime of this run. The limits are the trigger's arguments
# (psql variables, never built into SQL text), all in one transaction so a bad value leaves no trigger behind; a later deploy replaces the trigger, so a changed limit takes effect.
psql_as supabase_admin -v users="${tenant_users:-${limits[0]}}" -v events="${limits[1]}" \
  -v joins="${limits[2]}" -v bytes="${limits[3]}" -v channels="${limits[4]}" <<'SQL'
begin;
create or replace function _realtime.cousj_tenant_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.private_only := true;
  new.max_concurrent_users := tg_argv[0]::int;
  new.max_events_per_second := tg_argv[1]::int;
  new.max_joins_per_second := tg_argv[2]::int;
  new.max_bytes_per_second := tg_argv[3]::int;
  new.max_channels_per_client := tg_argv[4]::int;
  return new;
end
$$;
drop trigger if exists cousj_tenant_guard on _realtime.tenants;
create trigger cousj_tenant_guard
  before insert or update on _realtime.tenants
  for each row when (new.external_id = 'realtime-dev')
  execute function _realtime.cousj_tenant_guard(:'users', :'events', :'joins', :'bytes', :'channels');
update _realtime.tenants set private_only = true where external_id = 'realtime-dev';
do $$
begin
  if not exists (select 1 from _realtime.tenants where external_id = 'realtime-dev' and private_only) then
    raise exception 'the Realtime tenant realtime-dev is missing';
  end if;
end $$;
commit;
SQL

# --- 6. The smoke test, then the switch (a failure rolls back through the EXIT trap) ---
"$release/infra/scripts/smoke.sh" || die "the smoke test failed for $sha"
host_install
if [[ "$console_reused" == 1 ]]; then
  # Only config.js is new: it replaces the live one in one move, and console-previous stays.
  cp "$COUSJ_ROOT/console-incoming/config.js" "$data_dir/console/.config.js.new"
  chmod 644 "$data_dir/console/.config.js.new"
  mv -T "$data_dir/console/.config.js.new" "$data_dir/console/config.js"
else
  console_swap "$COUSJ_ROOT/console-incoming" new
  console_installed=1
fi
if www_stage; then
  www_swap
  www_installed=1
  log 'public pages installed'
fi
ln -sfn "$release" "$COUSJ_ROOT/current.next"
mv -T "$COUSJ_ROOT/current.next" "$COUSJ_ROOT/current"
trap - EXIT
# A kept console keeps its record: it was checked against it, and is not read again as the new truth.
[[ "$console_reused" == 1 ]] || console_record || log 'the console could not be recorded: the next deploy builds it again'
host_prune || log 'old host script folders were not all pruned'
# shellcheck disable=SC2012
ls -1dt "$COUSJ_ROOT"/releases/*/ | tail -n +$((KEEP_RELEASES + 1)) |
  while read -r old; do [[ "$(readlink -f "$old")" == "$(readlink -f "$COUSJ_ROOT/current")" ]] || rm -rf "$old"; done ||
  log 'old releases were not all pruned'
log "deployed $sha"
