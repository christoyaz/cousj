#!/usr/bin/env bash
# log-scan.sh (design 08 §19.2 PT-LOG-01, 09 §5.3 `log-grep`; B17): searches the last 24 hours of STAGING's logs
# for personal data and secrets, and prints counts only, never a line of a log: the nightly's job log is public. It
# runs as root on the host, by an administrator (`sudo /opt/cousj/bin/log-scan.sh`) or by the nightly's own key,
# whose forced command is this script and nothing else (docs/runbooks/log-scan.md). It takes no argument, changes
# nothing and takes no lock. It ends non-zero on a finding, and also when it could not search (no access log line, no
# container, no value to search for): a search that saw nothing does not pass.
set -euo pipefail
shopt -s inherit_errexit

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
. "$SCRIPT_DIR/lib/common.sh"

(($# == 0)) || die 'usage: log-scan.sh (no argument)'

# ---- the search --------------------------------------------------------------------------------------------
# What must never be in a log, one extended regular expression per kind (01 §14.2). Coordinates are Lebanon's.
LOG_KINDS=('test e-mail' 'token' 'phone number' 'coordinate')
LOG_PATTERNS=(
  '@[a-z0-9.-]*(\.test|usj\.edu(\.lb)?)([^a-z0-9.-]|\.?$)'
  'eyj[a-z0-9_-]{8,}\.eyj[a-z0-9_-]{8,}|sb_secret_[a-z0-9_-]{8,}|expo(nent)?pushtoken\[|bearer [a-z0-9._-]{16,}'
  '\+961[ -]?[0-9]{1,2}[ -]?[0-9]{3}[ -]?[0-9]{3}'
  '[?&](lat|lng)=|(^|[^0-9.:])3[3-6]\.[0-9]{4,}([^0-9a-z%]|$)'
)

# count_lines FILE GREP-ARGS...: the number of matching lines; a grep that fails (not "no match") fails the scan.
count_lines() {
  local file="$1" n status=0
  shift
  n="$(grep -c -i "$@" -- "$file")" || status=$?
  ((status <= 1)) || die 'the logs could not be searched'
  printf '%s' "$n"
}

# scan_sink NAME FILE: searches one log, prints one line per kind found (never a line of the log).
log_hits=0
scan_sink() {
  local name="$1" file="$2" i n
  # Durations and clock values are numbers with many decimals: they are not places.
  sed -E -e 's/"(duration|latency|ts)":[0-9.e+-]+/"\1":0/g' -e 's/duration: [0-9.]+ ms/duration: 0 ms/g' \
    "$file" >"$work/sink" || die 'the logs could not be searched'
  n="$(count_lines "$work/sink" -F -f "$work/needles")"
  if ((n)); then
    log "log-scan: $name: seeded value: $n line(s)"
    log_hits=1
  fi
  for i in "${!LOG_KINDS[@]}"; do
    n="$(count_lines "$work/sink" -E -e "${LOG_PATTERNS[$i]}")"
    if ((n)); then
      log "log-scan: $name: ${LOG_KINDS[$i]}: $n line(s)"
      log_hits=1
    fi
  done
}

scan_logs() {
  local release data names name file since sinks=0
  [[ -L "$COUSJ_ROOT/current" ]] || die 'no release is deployed yet (no current link)'
  release="$(readlink -f "$COUSJ_ROOT/current")"
  data="$(env_get COUSJ_DATA_DIR)"
  [[ -n "$data" ]] || die 'COUSJ_DATA_DIR is not set'
  work="$(mktemp -d "$COUSJ_ROOT/log-scan.XXXXXX")"
  chmod 700 "$work"
  trap 'rm -rf "$work"' EXIT

  # The values to search for come from the database itself: every address and name, and the longer free texts.
  compose "$release" exec -T db psql -X -A -t -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres \
    >"$work/found" <<'NEEDLESSQL' || die 'the seeded values could not be read from the database'
select email from auth.users where length(email) >= 8
union select first_name || ' ' || last_name from public.profiles where length(first_name || last_name) >= 7
union select body from public.messages where length(body) >= 12 and quick_reply_code is null
union select note from public.ride_requests where length(note) >= 12
union select note from public.reports where length(note) >= 12;
NEEDLESSQL
  # An empty line would match every line.
  sed '/^[[:space:]]*$/d' "$work/found" >"$work/needles"
  [[ -s "$work/needles" ]] || die 'the database gave no seeded value to search for'

  names="$(docker ps -a --filter label=com.docker.compose.project=cousj --format '{{.Names}}')" ||
    die 'the containers could not be listed'
  [[ -n "$names" ]] || die 'no container of the stack was found'
  while IFS= read -r name; do
    docker logs --since 24h "$name" >"$work/raw" 2>&1 || die "the log of $name could not be read"
    scan_sink "$name" "$work/raw"
    sinks=$((sinks + 1))
  done <<<"$names"

  # Caddy's access log is a file (01 §14.1), rolled by size: every file written to in the last day, its old lines out.
  since=$(($(date -u +%s) - 86400))
  : >"$work/access"
  while IFS= read -r -d '' file; do
    case "$file" in
    *.gz) gzip -cd -- "$file" ;;
    *) cat -- "$file" ;;
    esac >>"$work/access" || die 'the access log could not be read'
  done < <(find "$data/caddy/logs" -maxdepth 1 -type f -name 'access*' -mmin -1440 -print0)
  awk -v since="$since" 'match($0, /"ts":[0-9]+/) { if (substr($0, RSTART + 5, RLENGTH - 5) + 0 >= since) print; next }
    { print }' "$work/access" >"$work/recent"
  [[ -s "$work/recent" ]] || die 'no access log line of the last 24 hours was found'
  scan_sink 'access log' "$work/recent"

  ((!log_hits)) || die 'the logs hold what they must not (counts above): read them on the host'
  log "log-scan: 0 hits in $sinks containers and the access log"
}

env_lint || die 'the environment file is not in the strict subset (lines above): nothing was searched'
[[ "$(env_get APP_ENV)" == staging ]] || die 'log-scan runs on staging only (APP_ENV is not staging)'
scan_logs
