#!/usr/bin/env bash
# log-scan.sh (design 08 §19.2 PT-LOG-01, 09 §5.3 `log-grep`; B17): searches the last 26 hours (a day, and room for a late start) of STAGING's logs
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

# Names have accents: match them in any case, whatever the caller's locale.
export LC_ALL=C.UTF-8

(($# == 0)) || die 'usage: log-scan.sh (no argument)'

# ---- the search --------------------------------------------------------------------------------------------
# What must never be in a log, one extended regular expression per kind (01 §14.2). Coordinates are Lebanon's.
LOG_KINDS=('test e-mail' 'token' 'phone number' 'coordinate')
LOG_PATTERNS=(
  '@[a-z0-9.-]*(\.test|usj\.edu(\.lb)?)\.?([^a-z0-9.-]|$)'
  'eyj[a-z0-9_-]{8,}\.eyj[a-z0-9_-]{8,}|sb_secret_[a-z0-9_-]{8,}|expo(nent)?pushtoken\[|bearer [a-z0-9._-]{16,}'
  '\+961[ -]?[0-9]{1,2}[ -]?[0-9]{3}[ -]?[0-9]{3}'
  '(^|[^a-z_])(lat|lng)=|(^|[^0-9.:]|[^0-9]:)3[3-6]\.[0-9]{4,}([^0-9a-z%]|$)'
)

# count_lines FILE GREP-ARGS...: the number of matching lines; a grep that fails (not "no match") fails the scan.
count_lines() {
  local file="$1" n status=0
  shift
  n="$(grep -c -i "$@" -- "$file" 2>"$work/err")" || status=$?
  ((status <= 1)) || die 'the logs could not be searched'
  printf '%s' "$n"
}

# scan_sink NAME FILE: searches one log, prints one line per kind found (never a line of the log).
log_hits=0
scan_sink() {
  local name="$1" file="$2" i n
  # Durations and clock values are numbers with many decimals: they are not places. Then the usual encodings are
  # undone (a URL's, and a quote inside JSON), so that an encoded value is found too.
  sed -E -e 's/"(duration[a-z_]*|latency[a-z_]*|elapsed[a-z_]*|response_?time[a-z_]*|ts|time)" *: *[0-9.e+-]+/"\1":0/gI' \
    -e 's/duration: [0-9.]+ ms/duration: 0 ms/g' \
    -e 's/%40/@/g' -e 's/%20/ /g' -e 's/%2b/+/gI' -e 's/%2c/,/gI' -e 's/\\"/"/g' \
    -e 's/([[:alpha:]])\+([[:alpha:]])/\1 \2/g' \
    "$file" >"$work/sink" 2>"$work/err" || die 'the logs could not be searched'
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

  # The values to search for come from the database itself: every address, name and username, and every longer
  # free text a member or a moderator wrote. No tool's own error text reaches the job log: it stays in $work.
  compose "$release" exec -T db psql -X -A -t -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres \
    >"$work/found" 2>"$work/err" <<'NEEDLESSQL' || die 'the seeded values could not be read from the database'
select email from auth.users;
select first_name || ' ' || last_name from public.profiles;
select lower(first_name || '.' || last_name) from public.profiles;
select body from public.messages where quick_reply_code is null and length(body) >= 12;
select note from public.ride_requests where length(note) >= 12;
select note from public.passenger_requests where length(note) >= 12;
select note from public.reports where length(note) >= 12;
select resolution_reason from public.reports where length(resolution_reason) >= 12;
select note from public.disputes where length(note) >= 12;
select resolution_reason from public.disputes where length(resolution_reason) >= 12;
select reason_text from public.reliability_events where length(reason_text) >= 12;
select reason from public.moderation_actions where length(reason) >= 12;
select cancel_reason_text from public.bookings where length(cancel_reason_text) >= 12;
select notes from public.trips where length(notes) >= 12;
select cancel_reason_text from public.trips where length(cancel_reason_text) >= 12;
select notes from public.trip_series where length(notes) >= 12;
NEEDLESSQL
  # grep reads every line as a value of its own: a short line of a long note would match everywhere.
  sed -E -e 's/^[[:space:]]+//' -e 's/[[:space:]]+$//' "$work/found" 2>"$work/err" |
    awk 'length($0) >= 8' >"$work/needles" 2>>"$work/err"
  [[ -s "$work/needles" ]] || die 'the database gave no seeded value to search for'

  names="$(docker ps -a --filter label=com.docker.compose.project=cousj --format '{{.Names}}' 2>"$work/err")" ||
    die 'the containers could not be listed'
  [[ -n "$names" ]] || die 'no container of the stack was found'
  while IFS= read -r name; do
    docker logs --since 26h "$name" >"$work/raw" 2>&1 || die "the log of $name could not be read"
    scan_sink "$name" "$work/raw"
    sinks=$((sinks + 1))
  done <<<"$names"

  # Caddy's access log is a file (01 §14.1), rolled by size: every file written to in the last day, its old lines out.
  since=$(($(date -u +%s) - 93600))
  : >"$work/access"
  while IFS= read -r -d '' file; do
    case "$file" in
    *.gz) gzip -cd -- "$file" 2>"$work/err" ;;
    *) cat -- "$file" 2>"$work/err" ;;
    esac >>"$work/access" || die 'the access log could not be read'
  done < <(find "$data/caddy/logs" -maxdepth 1 -type f -name 'access*' -mmin -1560 -print0 2>"$work/err")
  awk -v since="$since" 'match($0, /"ts":[0-9]+/) { if (substr($0, RSTART + 5, RLENGTH - 5) + 0 >= since) print; next }
    { print }' "$work/access" >"$work/recent" 2>"$work/err"
  [[ -s "$work/recent" ]] || die 'no access log line of the last 26 hours was found'
  scan_sink 'access log' "$work/recent"

  ((!log_hits)) || die 'the logs hold what they must not (counts above): read them on the host'
  log "log-scan: 0 hits in $sinks containers and the access log"
}

env_lint || die 'the environment file is not in the strict subset (lines above): nothing was searched'
[[ "$(env_get APP_ENV)" == staging ]] || die 'log-scan runs on staging only (APP_ENV is not staging)'
scan_logs
