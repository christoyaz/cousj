#!/usr/bin/env bash
# Shared helpers of the host scripts (design 01 §5.4; B16a). Sourced, never run. Bash only, Ubuntu 24.04.
# The host's environment file is read line by line with env_get, never sourced, so no value in it can run
# as a command, and no value is ever printed: messages name variables, not their contents.

# The host layout (01 §5.4.2). Tests point COUSJ_ROOT at a scratch folder.
COUSJ_ROOT="${COUSJ_ROOT:-/opt/cousj}"
ENV_FILE="${COUSJ_ENV_FILE:-$COUSJ_ROOT/.env}"

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }
die() {
  log "error: $*"
  exit 1
}

# env_lint: refuses an environment file that is not in the one strict subset that env_get and Docker Compose
# read the same way (01 §5.4; QG). Compose's own parser reads some lines differently from env_get (a trailing
# ` # comment` or space, a quote closed on a later line, `${B:-x}` interpolation, `export `), so a value that
# preflight.sh checked could be another one at run time; a file in the subset has one reading. Every line is:
#   - blank, or a full-line comment (`# ...`);
#   - NAME=value, the value of printable ASCII with no space, `#`, `$`, quote or backslash (it may be empty);
#   - NAME='value' on one line, printable ASCII, no `'` or backslash inside (the form for JSON and for spaces);
#   - NAME="value" on one line, printable ASCII, no `"`, `$`, backslash or backtick inside.
# NAME is upper case (A-Z, 0-9, _), given once. No CR, no NUL, no `export `, no indent, no space around `=`.
# It prints one line per refused line, naming the line number and the variable only (never a value), and
# returns 1; it prints nothing when the file is clean. Run it before the first env_get.
env_lint() {
  [[ -f "$ENV_FILE" && -r "$ENV_FILE" ]] || die "cannot read the environment file $ENV_FILE"
  local LC_ALL=C
  local -A seen=()
  local -i n=0 bad=0
  local line name value inner label why
  local re_line='^([A-Z][A-Z0-9_]*)=(.*)$' re_export='^export[[:space:]]+([A-Z][A-Z0-9_]*)=' re_single="^'([^']*)'\$"
  local backtick='`' re_double='^"([^"]*)"$' re_print='^[[:print:]]*$' re_graph='^[[:graph:]]*$'
  complain() {
    bad=1
    printf 'env_lint: line %d%s: %s\n' "$n" "$label" "$why" >&2
  }
  if (($(tr -d '\0' <"$ENV_FILE" | wc -c) != $(wc -c <"$ENV_FILE"))); then
    n=0 label='' why='the file holds a NUL byte'
    printf 'env_lint: %s\n' "$why" >&2
    bad=1
  fi
  while IFS= read -r line || [[ -n "$line" ]]; do
    n=$((n + 1))
    label=''
    if [[ "$line" =~ ^[A-Z][A-Z0-9_]*= ]]; then label=" (${line%%=*})"; fi
    if [[ "$line" == *$'\r'* ]]; then
      why='carriage return (CRLF line ends); save the file with Unix line ends'
      complain
      continue
    fi
    [[ -z "$line" || "$line" == '#'* ]] && continue
    if [[ "$line" =~ $re_export ]]; then
      label=" (${BASH_REMATCH[1]})"
      why='no "export " prefix'
      complain
      continue
    fi
    if [[ ! "$line" =~ $re_line ]]; then
      why='not NAME=value (upper-case name, no space before or after =, no indent), a comment or a blank line'
      complain
      continue
    fi
    name="${BASH_REMATCH[1]}" value="${BASH_REMATCH[2]}"
    if [[ -n "${seen[$name]:-}" ]]; then
      why="given twice (first on line ${seen[$name]})"
      complain
      continue
    fi
    seen[$name]="$n"
    if [[ "$value" =~ $re_single ]]; then
      inner="${BASH_REMATCH[1]}"
      # no backslash: Compose reads \' as an escaped quote, so the value would run on into the next lines
      [[ "$inner" =~ $re_print && "$inner" != *\\* ]] && continue
    elif [[ "$value" =~ $re_double ]]; then
      inner="${BASH_REMATCH[1]}"
      [[ "$inner" =~ $re_print && "$inner" != *\$* && "$inner" != *\\* && "$inner" != *"$backtick"* ]] && continue
    elif [[ "$value" =~ $re_graph && "$value" != *\#* && "$value" != *\$* && "$value" != *\"* && "$value" != *\'* && "$value" != *\\* ]]; then
      continue
    fi
    why="the value is not allowed: no space, #, \$, quote or backslash unless it is wholly in single quotes (JSON, spaces; no ' or backslash inside) or in double quotes (no \", \$, backslash or backtick inside), on one line"
    complain
  done <"$ENV_FILE"
  return "$bad"
}

# env_get NAME: the value of NAME in the environment file, empty when unset. Accepts NAME=value,
# NAME="value" and NAME='value', like Compose. It reads only what env_lint accepts (run that first): the
# lint refuses a name given twice, so the last-assignment-wins rule below is never reached.
env_get() {
  local name="$1" line value=''
  [[ "$name" =~ ^[A-Z][A-Z0-9_]*$ ]] || die "env_get: bad variable name"
  [[ -r "$ENV_FILE" ]] || die "cannot read the environment file $ENV_FILE"
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    if [[ "$line" == "$name="* ]]; then
      value="${line#"$name="}"
      if [[ "$value" =~ ^\"(.*)\"$ || "$value" =~ ^\'(.*)\'$ ]]; then value="${BASH_REMATCH[1]}"; fi
    fi
  done <"$ENV_FILE"
  printf '%s' "$value"
}

# realm_mount RELEASE_DIR: prints where Keycloak's realm file of that release is mounted from: a copy outside the
# releases, named by its content. The same content keeps the same path, so compose leaves the container running; a
# changed file gets a new path, so compose recreates it. Old copies stay for a rollback. Prints nothing, and compose
# takes the release's own file, for a release without it, or when the copy cannot be written (a full disk must not
# stop the calls that start the services again). A copy cut short is written again by the next call, before compose.
realm_mount() {
  local source="$1/infra/keycloak/realm-usj-dev.json" sum target
  [[ -f "$source" ]] || return 0
  sum="$(sha256sum <"$source")" || return 0
  target="$COUSJ_ROOT/mounts/realm-usj-dev.${sum%% *}.json"
  if ! cmp -s "$source" "$target"; then
    if ! mkdir -p "$COUSJ_ROOT/mounts" || ! install -T -m 0644 "$source" "$target"; then
      log "the Keycloak realm file could not be copied to $COUSJ_ROOT/mounts: Keycloak may be recreated"
      return 0
    fi
  fi
  printf '%s' "$target"
}

# compose RELEASE_DIR ARGS...: docker compose on that release's stack, with the host's environment file.
compose() {
  local release="$1"
  shift
  # The release folder is named by its commit; ops-health reports it (01 §14.5).
  # The edge sites are http:// addresses in the http mode only (01 §7.4). Set here, empty or not, so the shell wins over
  # a value in the environment file (preflight refuses a typed one): Caddy's template reads it, compose passes it.
  local scheme='' profiles realm
  [[ "$(env_get EDGE_TLS_MODE)" == http ]] && scheme='http://'
  realm="$(realm_mount "$release")"
  (
    # Routing runs once a graph is on the host (deploy.sh mapdata graph; B15): the profile and the functions'
    # OSRM_URL are set here, never typed in the environment file.
    if [[ -f "$(env_get COUSJ_DATA_DIR)/osrm/current/dataset.txt" ]]; then
      profiles="$(env_get COMPOSE_PROFILES)"
      export COMPOSE_PROFILES="$profiles,routing" OSRM_URL='http://osrm:5000'
    fi
    if [[ -n "$realm" ]]; then export COUSJ_KEYCLOAK_REALM="$realm"; fi
    EDGE_SITE_SCHEME="$scheme" COUSJ_RELEASE="${release##*/}" docker compose --project-name cousj \
      --env-file "$ENV_FILE" -f "$release/infra/compose/docker-compose.yml" "$@"
  )
}

# signin_live_ok APP_ENV: reads Auth's public /auth/v1/settings on stdin; true when only this environment's providers
# are on and there is no other way in (08 §5.3, B16a part 5). Used by smoke.sh and `preflight.sh signin-check`.
signin_live_ok() {
  APP_ENV="$1" python3 -I -c '
import json, os, sys
s = json.loads(sys.stdin.read())
external = s["external"]
# A field that is missing proves nothing: an Auth that renames one must fail here.
for way in ("email", "phone", "anonymous_users"):
    assert external[way] is False
on = {name for name, value in external.items() if value is not False}
allowed = {"azure"} if os.environ["APP_ENV"] == "production" else {"keycloak", "azure"}
required = "azure" if os.environ["APP_ENV"] == "production" else "keycloak"
assert required in on and on <= allowed
for flag in ("saml_enabled", "mailer_autoconfirm", "phone_autoconfirm", "passkeys_enabled"):
    assert s[flag] is False
' 2>/dev/null
}
