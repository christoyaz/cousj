#!/usr/bin/env bash
# Runs INSIDE the Keycloak container: infra/scripts/demo-reset.sh sends this text there (08 §5.1; the B16 card).
# It gives the console's staff personas of realm usj-dev the host's private password, on a realm that already
# exists (the import at start skips it, so the realm file alone changes nothing there).
# Usage: set-staff-password.sh disable|set|check
#   disable  closes the two accounts and ends their Keycloak sessions. demo-reset.sh then restarts Keycloak, which
#            ends a password-change form someone opened with the public password: it would outlive a new password.
#   set      for each staff persona: sets the password given as one line on standard input, removes every other
#            credential, ends its Keycloak sessions and opens the account again, last.
#   check    signs in as the admin and finds the accounts; changes nothing and reads no password.
# The password is never an argument and nothing of it is printed: kcadm reads it on standard input, and kcadm's
# own output is dropped. The admin is the container's bootstrap admin, on the container's own port.
set -euo pipefail

KCADM=/opt/keycloak/bin/kcadm.sh
REALM=usj-dev
# The personas supabase/seed/demo.json gives a staff role (a test compares the two lists).
STAFF=(joseph.chahine lina.fares)

fail() {
  printf 'staff-password: %s\n' "$1" >&2
  exit 1
}

mode="${1:-}"
[[ "$mode" == disable || "$mode" == set || "$mode" == check ]] ||
  fail 'usage: set-staff-password.sh disable|set|check'

password=''
if [[ "$mode" == set ]]; then
  IFS= read -r password || true
  [[ "$password" =~ ^[A-Za-z0-9._~+=-]{16,128}$ && "${password,,}" != *cousj-demo* ]] || fail 'the password on standard input is not acceptable'
fi

config="$(mktemp)"
trap 'rm -f "$config"' EXIT
kc() { "$KCADM" "$@" --config "$config" 2>/dev/null </dev/null; }

KC_CLI_PASSWORD="${KC_BOOTSTRAP_ADMIN_PASSWORD:-}" kc config credentials --server http://localhost:8080 \
  --realm master --user "${KC_BOOTSTRAP_ADMIN_USERNAME:-}" >/dev/null || fail 'the Keycloak admin sign-in failed'

for username in "${STAFF[@]}"; do
  id="$(kc get users -r "$REALM" -q "username=$username" -q exact=true --fields id --format csv --noquotes)" ||
    fail "$username could not be looked up"
  [[ "$id" =~ ^[0-9a-f-]{36}$ ]] || fail "$username is not one account of realm $REALM"
  [[ "$mode" != check ]] || continue
  if [[ "$mode" == disable ]]; then
    kc update "users/$id" -r "$REALM" -s enabled=false >/dev/null || fail "$username could not be disabled"
    kc create "users/$id/logout" -r "$REALM" >/dev/null || fail "the sessions of $username could not be ended"
    continue
  fi
  printf '{"type":"password","temporary":false,"value":"%s"}' "$password" |
    "$KCADM" update "users/$id/reset-password" -r "$REALM" -n -f - --config "$config" >/dev/null 2>&1 ||
    fail "the password of $username could not be set"
  credentials="$(kc get "users/$id/credentials" -r "$REALM" --fields id,type --format csv --noquotes)" ||
    fail "the credentials of $username could not be listed"
  while IFS=, read -r credential type; do
    [[ -n "$credential" && "$type" != password ]] || continue
    kc delete "users/$id/credentials/$credential" -r "$REALM" >/dev/null ||
      fail "another credential of $username could not be removed"
  done <<<"$credentials"
  kc create "users/$id/logout" -r "$REALM" >/dev/null || fail "the sessions of $username could not be ended"
  kc update "users/$id" -r "$REALM" -s enabled=true >/dev/null || fail "$username could not be enabled"
done
case "$mode" in
set) done_word='set the password of' ;;
disable) done_word='disabled' ;;
*) done_word='found' ;;
esac
printf 'staff-password: %s %d staff accounts\n' "$done_word" "${#STAFF[@]}"
