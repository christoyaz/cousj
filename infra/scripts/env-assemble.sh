#!/usr/bin/env bash
# env-assemble.sh (design 01 §5.4.4, §6.4; B16a): writes the staging host's environment file in one command.
# Run once, as root, on the host, from a checkout of the commit being deployed:
#   sudo infra/scripts/env-assemble.sh [--force]
# It copies every name of infra/compose/.env.example in order and fills it from three sources:
# (1) the plain staging values of infra/compose/staging.plain.env;
# (2) fresh random secrets (lib/gen-values.sh, the same ones gen-secrets.sh prints);
# (3) the Supabase key set, made by upstream's vendored utils/generate-keys.sh (on the host) and
#     utils/add-new-auth-keys.sh (in the pinned node image of images.lock, with no network), in a root-only
#     scratch folder that is deleted at the end, whatever happens.
# Only the names the student types stay blank (HAND_NAMES). The file is written 0600 root:root. An existing file
# is never overwritten without --force, and then it is kept beside the new one as <file>.replaced-<UTC time>:
# new secrets for a running database would lock the stack out of it. Nothing it makes is ever printed: it says
# how many names it filled and which ones to type by hand.
set -euo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
. "$SCRIPT_DIR/lib/common.sh"
# shellcheck source=lib/gen-values.sh
. "$SCRIPT_DIR/lib/gen-values.sh"

REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
EXAMPLE="$REPO_ROOT/infra/compose/.env.example"
PLAIN="$REPO_ROOT/infra/compose/staging.plain.env"
LOCK="$REPO_ROOT/infra/compose/images.lock"
UPSTREAM="$REPO_ROOT/infra/supabase-docker"

# The names only the student has: a token, the project's e-mail address, the staff personas' password (they type it
# into the console's sign-in page) and the backup storage (B17). The
# backup password is generated (lib/gen-values.sh); the SAS and the account key are alternatives, one is typed.
HAND_NAMES=(DUCKDNS_TOKEN EXPO_ACCESS_TOKEN ACME_EMAIL STAFF_PERSONA_PASSWORD RESTIC_REPOSITORY AZURE_ACCOUNT_NAME AZURE_ACCOUNT_SAS AZURE_ACCOUNT_KEY)
# Names that stay empty by rule (preflight refuses a value); kept here, not in staging.plain.env, because a secret
# scanner flags any `*_API_KEY=` line.
EMPTY_NAMES=(OPENAI_API_KEY)
# What utils/generate-keys.sh and utils/add-new-auth-keys.sh make, in the order they appear in the file.
KEY_NAMES=(JWT_SECRET ANON_KEY SERVICE_ROLE_KEY SUPABASE_PUBLISHABLE_KEY SUPABASE_SECRET_KEY JWT_KEYS JWT_JWKS
  ANON_KEY_ASYMMETRIC SERVICE_ROLE_KEY_ASYMMETRIC)

force=false
case "${1:-}" in
  '') ;;
  --force) force=true ;;
  *) die 'usage: env-assemble.sh [--force]' ;;
esac
[[ $# -le 1 ]] || die 'usage: env-assemble.sh [--force]'

# The tests run it as an ordinary user (COUSJ_ASSEMBLE_TEST=1: no chown, a scratch target); a real host needs root.
if [[ "$(id -u)" != 0 && "${COUSJ_ASSEMBLE_TEST:-}" != 1 ]]; then die 'run as root (sudo)'; fi
[[ -r "$EXAMPLE" && -r "$PLAIN" && -r "$LOCK" ]] || die 'run it from a full checkout (infra/compose is missing a file)'
[[ -d "$(dirname "$ENV_FILE")" ]] || die "the folder of $ENV_FILE does not exist (docs/runbooks/staging-host.md step 5)"
if [[ -e "$ENV_FILE" && "$force" != true ]]; then
  die "$ENV_FILE already exists; --force keeps it beside the new one, but new secrets lock a running database out"
fi

declare -A plain generated is_hand
names=()
while IFS= read -r line || [[ -n "$line" ]]; do
  line="${line%$'\r'}"
  [[ "$line" =~ ^([A-Z][A-Z0-9_]*)= ]] && names+=("${BASH_REMATCH[1]}")
done <"$EXAMPLE"
declare -A in_example
for name in "${names[@]}"; do
  [[ -z "${in_example[$name]:-}" ]] || die "$name is twice in .env.example"
  in_example[$name]=1
done
for name in "${HAND_NAMES[@]}"; do is_hand[$name]=1; done
for name in "${EMPTY_NAMES[@]}"; do is_hand[$name]=empty; done

# The plain file: NAME=value lines and comments; no value with a character Compose would read differently.
problems=()
while IFS= read -r line || [[ -n "$line" ]]; do
  line="${line%$'\r'}"
  [[ -z "$line" || "$line" == \#* ]] && continue
  if [[ ! "$line" =~ ^([A-Z][A-Z0-9_]*)=([^\$\`\"\'\\#]*)$ ]]; then
    problems+=("staging.plain.env: a line is not a plain NAME=value line: ${line%%=*}")
    continue
  fi
  name="${BASH_REMATCH[1]}"
  [[ -n "${in_example[$name]:-}" ]] || problems+=("staging.plain.env: $name is not in .env.example")
  [[ -z "${plain[$name]+set}" ]] || problems+=("staging.plain.env: $name is twice")
  [[ -z "${is_hand[$name]:-}" ]] || problems+=("staging.plain.env: $name is typed by hand or empty by rule, not plain")
  for made in "${GENERATED_NAMES[@]}" "${KEY_NAMES[@]}"; do
    [[ "$made" != "$name" ]] || problems+=("staging.plain.env: $name is generated, not plain")
  done
  plain[$name]="${BASH_REMATCH[2]}"
done <"$PLAIN"
for name in "${names[@]}"; do
  filled_by=0
  [[ -n "${plain[$name]+set}" ]] && filled_by=$((filled_by + 1))
  [[ -n "${is_hand[$name]:-}" ]] && filled_by=$((filled_by + 1))
  for made in "${GENERATED_NAMES[@]}" "${KEY_NAMES[@]}"; do [[ "$made" == "$name" ]] && filled_by=$((filled_by + 1)); done
  [[ "$filled_by" -ge 1 ]] || problems+=("$name is in .env.example but nothing fills it (add it to staging.plain.env or HAND_NAMES)")
  [[ "$filled_by" -le 1 ]] || problems+=("$name is filled twice")
done
for made in "${GENERATED_NAMES[@]}" "${KEY_NAMES[@]}"; do
  [[ -n "${in_example[$made]:-}" ]] || problems+=("$made is generated but not in .env.example")
done
if [[ "${#problems[@]}" -gt 0 ]]; then
  printf 'env-assemble: refused, nothing written\n' >&2
  printf '  - %s\n' "${problems[@]}" >&2
  exit 1
fi

# Everything below makes secrets: a root-only scratch folder that is always deleted, and no `set -x`.
scratch="$(mktemp -d "${TMPDIR:-/tmp}/cousj-assemble.XXXXXX")"
tmp_out=''
cleanup() {
  rm -rf "$scratch"
  [[ -z "$tmp_out" ]] || rm -f "$tmp_out"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# (2) the random secrets, kept in this shell only.
while IFS= read -r line; do
  [[ "$line" =~ ^([A-Z][A-Z0-9_]*)=(.*)$ ]] || die 'gen_values printed a line that is not NAME=value'
  generated[${BASH_REMATCH[1]}]="${BASH_REMATCH[2]}"
done < <(gen_values)
for name in "${GENERATED_NAMES[@]}"; do
  [[ -n "${generated[$name]:-}" ]] || die "no value was generated for $name"
done

# (3) the Supabase key set, by upstream's scripts, unchanged.
image="$(grep -E -m1 '^node:[^[:space:]]+@sha256:[0-9a-f]{64}$' "$LOCK" || true)"
[[ -n "$image" ]] || die 'images.lock has no pinned node image'
command -v docker >/dev/null 2>&1 || die 'docker is needed (the key script runs in the pinned node image)'
command -v openssl >/dev/null 2>&1 || die 'openssl is needed (upstream generate-keys.sh)'
keys="$scratch/keys"
mkdir -m 700 "$keys"
cp "$UPSTREAM/utils/generate-keys.sh" "$UPSTREAM/utils/add-new-auth-keys.sh" "$UPSTREAM/docker-compose.yml" "$keys/"
printf 'JWT_SECRET=\nANON_KEY=\nSERVICE_ROLE_KEY=\n' >"$keys/.env"
(cd "$keys" && sh ./generate-keys.sh --update-env) >/dev/null 2>&1 || die 'generate-keys.sh failed'
docker image inspect "$image" >/dev/null 2>&1 || docker pull -q "$image" >/dev/null 2>&1 ||
  die 'could not pull the pinned node image'
docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges --memory 256m --pids-limit 64 \
  -v "$keys:/work" -w /work "$image" sh ./add-new-auth-keys.sh --update-env >/dev/null 2>&1 ||
  die 'add-new-auth-keys.sh failed'
for name in "${KEY_NAMES[@]}"; do
  value="$(grep -m1 "^$name=" "$keys/.env" | cut -d= -f2- || true)"
  [[ -n "$value" ]] || die "the key scripts left $name empty"
  generated[$name]="$value"
done

# emit NAME VALUE: one line in the strict subset of env_lint (lib/common.sh): a bare value when it has no space, #, $,
# quote or backslash; otherwise in single quotes (the JSON of JWT_KEYS and JWT_JWKS, a name with spaces); a value that
# no form can hold is a fault here, never written. Prints the line only; the caller owns where it goes.
emit() {
  local name="$1" value="$2" LC_ALL=C
  if [[ "$value" =~ ^[[:graph:]]*$ && "$value" != *[\#\$\"\'\\]* ]]; then
    printf '%s=%s\n' "$name" "$value"
  elif [[ "$value" =~ ^[[:print:]]*$ && "$value" != *\'* && "$value" != *\\* ]]; then
    printf "%s='%s'\n" "$name" "$value"
  else
    die "$name has a value the environment file cannot hold (env_lint)"
  fi
}

# The file: .env.example's order, the new one beside the target, then moved into place without overwriting.
tmp_out="$(mktemp "$ENV_FILE.XXXXXX")"
{
  printf '# Assembled by infra/scripts/env-assemble.sh on %s. Never commit, never print. The blank names are typed by hand.\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  for name in "${names[@]}"; do
    if [[ -n "${generated[$name]+set}" ]]; then
      emit "$name" "${generated[$name]}"
    elif [[ -n "${plain[$name]+set}" ]]; then
      emit "$name" "${plain[$name]}"
    else
      printf '%s=\n' "$name"
    fi
  done
} >"$tmp_out"
chmod 600 "$tmp_out"
[[ "$(id -u)" != 0 ]] || chown root:root "$tmp_out"

if [[ -e "$ENV_FILE" ]]; then
  kept="$ENV_FILE.replaced-$(date -u +%Y%m%dT%H%M%SZ)"
  mv "$ENV_FILE" "$kept"
  chmod 600 "$kept"
  log "the old file is kept as $kept (a copy of every old secret; delete it once the new one runs)"
fi
ln "$tmp_out" "$ENV_FILE" || die "$ENV_FILE appeared while assembling; nothing was overwritten"

filled=0
for name in "${names[@]}"; do
  if [[ -n "${generated[$name]:-}" || -n "${plain[$name]:-}" ]]; then filled=$((filled + 1)); fi
done
printf 'filled %d names; type these %d by hand: %s\n' "$filled" "${#HAND_NAMES[@]}" "${HAND_NAMES[*]}"
printf 'next: sudo nano %s, copy every value to the password manager, then run infra/scripts/preflight.sh\n' "$ENV_FILE"
