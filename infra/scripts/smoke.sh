#!/usr/bin/env bash
# smoke.sh (design 01 §5.4.5, 09 §5.7; B16a): after a deploy, checks that the stack answers as the design says,
# through Caddy with the real certificate, before deploy.sh switches the `current` link. Exit 0 = healthy.
# Every check prints one PASS or FAIL line; no value from the environment file is printed. The full TLS
# grade (testssl) and the Realtime non-member test run on staging in B16c and the gates.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RELEASE="$(cd "$SCRIPT_DIR/../.." && pwd)"
# shellcheck source=lib/common.sh
. "$SCRIPT_DIR/lib/common.sh"

domain="$(env_get PUBLIC_BASE_DOMAIN)"
key="$(env_get SUPABASE_PUBLISHABLE_KEY)"
idp="$(env_get CADDY_IDP_SITE)"
app_env="$(env_get APP_ENV)"
# Read once: request() runs dozens of times and each env_get is a process start (01 §7.4).
tls_mode="$(env_get EDGE_TLS_MODE)"
bind="$(env_get EDGE_BIND_ADDRESS)"
failures=0

pass() { printf 'PASS %s\n' "$1"; }
fail() {
  printf 'FAIL %s\n' "$1"
  failures=$((failures + 1))
}

# request HOST PATH [CURL ARGS...]: status line, headers and body of an HTTPS call to this host's Caddy (on its bind
# address when EDGE_BIND_ADDRESS names one, which Docker then publishes on that address alone); in the http
# mode (01 §7.4) a plain HTTP call to its bind address on port 80, the only way the WAF reaches it.
request() {
  local host="$1" path="$2"
  shift 2
  if [[ "$tls_mode" == http ]]; then
    curl -sS --max-time 15 --resolve "$host:80:$bind" -D - "$@" "http://$host$path" 2>/dev/null
  else
    curl -sS --max-time 15 --resolve "$host:443:${bind:-127.0.0.1}" -D - "$@" "https://$host$path" 2>/dev/null
  fi
}
status_of() { head -n 1 <<<"$1" | tr -d '\r' | awk '{print $2}'; }
has_header() { grep -qi "^$2:" <<<"$1"; }
sql() { sql_as supabase_admin "$1"; }
sql_as() { compose "$RELEASE" exec -T db psql -X -At -U "$1" -d postgres -c "$2" 2>/dev/null; }

# settled HOST PATH [CURL ARGS...]: request(), asked again every five seconds while nothing serves yet (no answer at
# all, as when a certificate is not ready, or a 5xx), for at most SMOKE_WAIT_SECONDS (one request more may still be in flight, 15 s at most); the last answer is printed.
# Only "nothing serves yet" is waited for: any other status, a wrong one included, is returned at once and judged by
# the caller exactly as before. Deploy 50810846294 came up with the functions runtime, the idp certificate and
# Keycloak still starting on 2 CPUs; the container health checks cannot see these (the runtime's is a TCP port check,
# and its router only loads our functions, and their imports, on the first call).
settled() {
  local answer code deadline=$((SECONDS + ${SMOKE_WAIT_SECONDS:-120}))
  answer="$(request "$@")"
  for _ in $(seq 1 $((${SMOKE_WAIT_SECONDS:-120} / 5))); do
    code="$(status_of "$answer")"
    [[ -z "$code" || "$code" == 5?? ]] || break
    # The bound is a deadline, not a count of rounds: a request that hangs takes up to curl's --max-time.
    ((SECONDS < deadline)) || break
    sleep 5
    answer="$(request "$@")"
  done
  printf '%s\n' "$answer"
}

# Caddy may still be fetching a certificate on a first deploy: wait for /healthz, two minutes by default.
health="$(request "api.$domain" /healthz)"
for _ in $(seq 1 $((${SMOKE_WAIT_SECONDS:-120} / 5))); do
  [[ "$(status_of "$health")" == 200 ]] && break
  sleep 5
  health="$(request "api.$domain" /healthz)"
done

if [[ "$(status_of "$health")" == 200 ]]; then pass '/healthz answers 200 without a key'; else fail '/healthz does not answer 200'; fi
if grep -qi '^cache-control: no-store' <<<"$health"; then pass '/healthz is not cached'; else fail '/healthz has no Cache-Control: no-store'; fi
if has_header "$health" strict-transport-security; then pass 'HSTS is sent'; else fail 'no HSTS header'; fi
if has_header "$health" server; then fail 'the Server header is sent'; else pass 'no Server header'; fi

for path in / /pg/meta /analytics/v1 /project/default; do
  if [[ "$(status_of "$(request "api.$domain" "$path")")" == 404 ]]; then
    pass "api $path is not public"
  else
    fail "api $path answers (Studio and its routes must stay private)"
  fi
done

if [[ "$(status_of "$(request "api.$domain" /rest/v1/)")" == 401 ]]; then
  pass 'the REST API refuses a call without a key'
else
  fail 'the REST API answers a call without a key'
fi

# Behind the gateway: PostgREST and the database answer the one call anon may make (02 DM-2), and the
# functions runtime serves our code (an internal function refuses a GET with 405 before any secret check).
rpc="$(request "api.$domain" /rest/v1/rpc/get_public_config -X POST -H "apikey: $key" \
  -H 'Content-Type: application/json' --data '{}')"
if [[ "$(status_of "$rpc")" == 200 ]]; then
  pass 'PostgREST answers get_public_config() with the publishable key'
else
  fail 'PostgREST does not answer get_public_config() with the publishable key'
fi
if [[ "$(status_of "$(settled "api.$domain" /functions/v1/push-receipts)")" == 405 ]]; then
  pass 'the functions runtime serves our functions'
else
  fail 'the functions runtime does not serve our functions'
fi

# Warm the search path (B101, 24 Dec 2026). The functions router loads a function and its imports on its first call,
# and the checks above call only push-receipts and ops-health: the first real search after a deploy meets them
# unloaded (a cold search costs about 0.45 s more than a warm one). One call each to search-trips and trip-quote
# loads them now. It helps only for a while (a worker lives at most 400 s, workerTimeoutMs in
# volumes/functions/main/index.ts, and may be dropped sooner without traffic) and it reaches no database path a
# member's call uses. Measured once on staging it saved some tens to a few hundred ms; the cause of the 24 Dec burst
# of 20 searches (0.8 to 2.4 s, 3 over their 2 s limit) is not proven. The caller is nobody: the publishable key, which PostgREST refuses for search_trips (anon may call
# get_public_config() only), so no member, no write and no rate-limit row. Not a check: it prints a
# WARM line and never fails the smoke test, whatever it answers or whether it answers at all (curl's --max-time).
warm() {
  local fn="$1" data="$2" answer
  answer="$(request "api.$domain" "/functions/v1/$fn" -X POST -H "apikey: $key" \
    -H "Authorization: Bearer $key" -H 'Content-Type: application/json' --data "$data")"
  printf 'WARM %s answered %s\n' "$fn" "$(status_of "$answer" | grep . || echo nothing)"
}
warm search-trips '{"direction":"to_campus","campus_id":"00000000-0000-4000-8000-000000000000","pin":{"lat":33.9,"lng":35.6},"local_date":"2026-01-01","local_time":"08:00"}'
warm trip-quote '{"mode":"refine"}'

# ops-health (01 §14.5): refuses a caller without its token; with it, reports this release and a database that
# answers. Its overall ok is not asked here: on a new database a job that has not run yet is stale. The token
# goes to curl on stdin (-H @-), never on the command line.
if [[ "$(status_of "$(settled "api.$domain" /functions/v1/ops-health)")" == 401 ]]; then
  pass 'ops-health refuses a call without its token'
else
  fail 'ops-health answers without its token'
fi
ops="$(printf 'x-ops-token: %s\n' "$(env_get OPS_HEALTH_TOKEN)" |
  request "api.$domain" /functions/v1/ops-health -H @- | sed '1,/^\r*$/d')"
if RELEASE_NAME="${RELEASE##*/}" python3 -I -c '
import json, os, sys
h = json.loads(sys.stdin.read())
sys.exit(0 if h.get("version") == os.environ["RELEASE_NAME"] and h.get("checks", {}).get("db") is True else 1)
' <<<"$ops" 2>/dev/null; then
  pass 'ops-health reports this release and a database that answers'
else
  fail 'ops-health does not report this release with a database that answers'
fi

settings="$(request "api.$domain" /auth/v1/settings -H "apikey: $key" | sed '1,/^\r*$/d')"
# 08 §5.3's live half (B16a part 5): Auth's public settings show only this environment's providers (staging
# keycloak, and azure from AT-1; production azure alone) and no other way in.
if signin_live_ok "$app_env" <<<"$settings"; then
  pass "Auth settings: only this environment's providers on; e-mail, phone, anonymous, SAML, passkeys and auto-confirm off"
else
  fail "Auth settings: only this environment's providers on (08 §5.1); e-mail, phone, anonymous, SAML, passkeys and auto-confirm off"
fi

if [[ "$(sql "select private_only from _realtime.tenants where external_id = 'realtime-dev'")" == t ]]; then
  pass 'Realtime accepts private channels only'
else
  fail 'Realtime private_only is not true'
fi

# Realtime seeds its tenant with private_only false at every start; deploy.sh's trigger turns that back (enabled: 'O').
if [[ "$(sql "select count(*) from pg_trigger where tgrelid = '_realtime.tenants'::regclass and tgname = 'cousj_tenant_guard' and tgenabled = 'O'")" == 1 ]]; then
  pass 'Realtime tenant stays private across restarts (guard trigger on)'
else
  fail 'Realtime tenant guard trigger is missing or off'
fi

if [[ "$(sql "select current_setting('app.env', true)")" == "$app_env" ]]; then
  pass 'app.env matches APP_ENV'
else
  fail 'app.env does not match APP_ENV'
fi

# 06 §4.5 (AC-3, RQ-7): staff MFA is on unless the database setting is exactly off; production alone may turn it
# off, once STI confirms MFA at the identity provider. No answer fails.
mfa="$(sql "select coalesce(current_setting('app.staff_mfa_required', true), 'on')")"
if [[ -z "$mfa" ]]; then
  fail 'staff MFA could not be checked'
elif [[ "$mfa" != off ]]; then
  pass 'staff MFA is required'
elif [[ "$app_env" == production ]]; then
  echo 'WARN staff MFA is off (app.staff_mfa_required): allowed only with MFA at the identity provider (06 §4.5)'
else
  fail 'staff MFA is off (app.staff_mfa_required)'
fi

# 02 §14.6: production holds no demo data and no demo setting. Anything but 'none' fails, a query error included.
if [[ "$app_env" == production ]]; then
  demo="$(sql "select coalesce(string_agg(rule || ':' || found, ' '), 'none') from private.production_guard()")"
  if [[ "$demo" == none ]]; then
    pass 'no demo data or demo setting in the production database'
  else
    fail "the production database holds demo data or a demo setting (${demo:-no answer})"
  fi
fi

# 01 §14.1, AR-7: both parameter limits are 0 in the running server (pg_settings reports the base unit, so a
# value of 0 reads "0"), so no slow-query or error line prints a bind value such as a coordinate or a name; and
# no role or database overrides either limit (a limit is settable per role and per database, which this session's
# pg_settings would not show). The answer is "<limits at 0>,<overrides>", wanted "2,0".
param_check="$(sql "select (select count(*) from pg_settings
    where name in ('log_parameter_max_length', 'log_parameter_max_length_on_error') and setting = '0')
  || ',' || (select count(*) from pg_db_role_setting
    where array_to_string(setconfig, ',') ilike '%log_parameter_max_length%')")"
if [[ "$param_check" == 2,0 ]]; then
  pass 'Postgres logs no query parameters'
else
  fail 'Postgres logs query parameters (log_parameter_max_length*)'
fi

# 01 §14.1: in the running server slow queries are logged from 1 s (log_min_duration_statement), DDL statements are
# logged (log_statement, the image's own value), the sessions of the postgres database log at level LOG (the
# database setting deploy.sh makes; the server itself keeps upstream's fatal, so the init scripts' passwords are
# never written), and auto_explain is off (its plans show bound values). Asked as the role the migrations run as: the image sets
# log_statement=none for supabase_admin, supabase_auth_admin and supabase_storage_admin (their statements may hold
# a password), so supabase_admin's session would show none. The only role or database overrides of these settings
# allowed are that log_statement=none on those three roles and log_min_messages=log on the postgres database. The
# answer is "<settings right>,<other overrides>", wanted "5,0".
log_check="$(sql_as postgres "select (select count(*) from pg_settings
    where (name = 'log_min_duration_statement' and setting = '1000')
       or (name = 'log_statement' and setting = 'ddl')
       or (name = 'log_min_messages' and setting = 'log')
       or (name = 'auto_explain.log_parameter_max_length' and setting = '0')
       or (name = 'auto_explain.log_min_duration' and setting = '-1'))
  || ',' || (select count(*) from pg_db_role_setting s
    left join pg_roles r on r.oid = s.setrole
    left join pg_database d on d.oid = s.setdatabase, unnest(s.setconfig) c
    where c ~* '^(log_statement|log_min_duration_statement|log_min_messages|auto_explain\\.log_parameter_max_length|auto_explain\\.log_min_duration)='
      and not (c = 'log_statement=none'
        and coalesce(r.rolname, '') in ('supabase_admin', 'supabase_auth_admin', 'supabase_storage_admin'))
      and not (c = 'log_min_messages=log' and s.setrole = 0 and coalesce(d.datname, '') = 'postgres'))")"
if [[ "$log_check" == 5,0 ]]; then
  pass 'Postgres logs slow queries and DDL statements'
else
  fail 'Postgres does not log slow queries and DDL (01 §14.1)'
fi

# The reference rows (B23, 20261222160000_b23_reference_rows.sql): a host with no active campus offers no trip at all (staging
# was deployed that way once, because the rows lived only in the local seed). The migration inserts them and deploy.sh runs
# it before this test, so none here means a migration that did not run or an admin who closed every campus. The count must
# be a number: an empty answer (the query failed) is a failure, not a pass.
campuses="$(sql_as postgres "select count(*) from public.campuses where active")"
if [[ "$campuses" =~ ^[0-9]+$ ]] && ((campuses >= 1)); then
  pass 'the database has at least one active campus'
else
  fail 'the database has no active campus (the reference rows are missing, or every campus is closed)'
fi

net_open="$(sql "select count(*) from (values ('anon'), ('authenticated')) r(role)
  where has_schema_privilege(r.role, 'net', 'usage')
     or has_table_privilege(r.role, 'net.http_request_queue', 'select,insert,update,delete')
     or has_table_privilege(r.role, 'net._http_response', 'select,insert,update,delete')
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'net' and has_function_privilege(r.role, p.oid, 'execute'))")"
if [[ "$net_open" == 0 ]]; then pass 'pg_net is closed to anon and authenticated'; else fail 'pg_net is open to members'; fi

# And the database itself must still be able to call its functions (push, receipts, export): without that no push is
# sent, and an action that notifies a registered phone fails. Asked as the role that calls, in a transaction that is
# rolled back, so nothing is sent: it proves a call can be queued, not that the function answers.
wake="$(sql_as postgres "begin; select 'wake ' || (private.call_function('notify-dispatch') is not null); rollback;")"
if grep -qx 'wake true' <<<"$wake"; then
  pass 'the database can queue a call to its functions'
else
  fail 'the database cannot queue a call to its functions (no push can be sent; a host whose deploy.sh is older than this check needs the release before it deployed first)'
fi

if [[ "$idp" == on ]]; then
  discovery="$(settled "idp.$domain" /realms/usj-dev/.well-known/openid-configuration | sed '1,/^\r*$/d')"
  if grep -q "\"issuer\":\"https://idp.$domain/realms/usj-dev\"" <<<"$discovery"; then
    pass 'Keycloak publishes the public issuer'
  else
    fail 'Keycloak does not publish https://idp.<domain>/realms/usj-dev as its issuer'
  fi
  for path in /admin/ /realms/master/.well-known/openid-configuration; do
    if [[ "$(status_of "$(request "idp.$domain" "$path")")" == 404 ]]; then
      pass "idp $path is not public"
    else
      fail "idp $path answers"
    fi
  done
fi

# The console's own origin (B18c; 06 §6.2). deploy.sh installs this release's console after this test, so what answers
# here is this release's Caddy site over the files already live. Before a first deploy there are none, and Caddy's
# 404 carries none of the headers, so there is nothing to judge.
if [[ -f "$(env_get COUSJ_DATA_DIR)/console/index.html" ]]; then
  console_page="$(settled "console.$domain" /)"
  console_head="$(sed '/^\r\{0,1\}$/q' <<<"$console_page")"
  console_csp="$(grep -i '^content-security-policy:' <<<"$console_head" | tr -d '\r' | tr '[:upper:]' '[:lower:]')"
  # A browser takes the first frame-ancestors of a policy, and reads its keywords in any case.
  framing="$(tr ';' '\n' <<<"${console_csp#*:}" | grep -m 1 -E '^[[:space:]]*frame-ancestors([[:space:]]|$)')"
  framing_none="^[[:space:]]*frame-ancestors[[:space:]]+'none'[[:space:]]*\$"
  if [[ "$(status_of "$console_head")" == 200 ]]; then
    pass 'the console serves its page'
  else
    # A console file that breaks the page blocks every deploy until it is replaced, and this is how.
    fail 'the console does not answer 200 (its Caddy site, or the files live now: console-rollback puts the previous ones back)'
  fi
  # max-age=0 switches HSTS off.
  if grep -Eqi '^strict-transport-security:.*max-age="?0*[1-9]' <<<"$console_head"; then
    pass 'the console sends HSTS'
  else
    fail 'the console sends no HSTS header'
  fi
  if [[ "$framing" =~ $framing_none && "$console_csp" != *unsafe-* ]]; then
    pass 'the console CSP allows no unsafe source and no framing'
  else
    fail 'the console has no CSP, or one that allows an unsafe source or framing'
  fi
else
  printf 'SKIP the console has no files yet (a first deploy): not checked\n'
fi

if [[ "$failures" -gt 0 ]]; then
  printf 'smoke: %d check(s) failed\n' "$failures"
  exit 1
fi
printf 'smoke: OK\n'
