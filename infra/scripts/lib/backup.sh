#!/usr/bin/env bash
# lib/backup.sh (design 01 §13; B17): what backup.sh, restore.sh and restore-drill.sh share.
# Sourced after lib/common.sh, never run. restic runs as a container pinned by digest in
# infra/compose/images.lock. Its settings (the repository, the password, the Azure account name and one of a
# container SAS or the account key) are read with env_get, held in shell variables and handed to the container
# through the process environment (`-e NAME` with no value), so no secret is ever on a command line or in a
# message. The Docker daemon does see them (the container's environment): root can read them there anyway.
# shellcheck disable=SC2034 # the names below are read by the scripts that source this file

RELEASE="$(cd "$SCRIPT_DIR/../.." && pwd)"
# The timers run /opt/cousj/bin/<script>, a link to a folder of the host scripts alone: two folders above it is not a
# release. Then the release is the one the `current` link names (the one the last deploy made live).
if [[ ! -f "$RELEASE/infra/compose/images.lock" && -e "$COUSJ_ROOT/current" ]]; then
  RELEASE="$(readlink -f "$COUSJ_ROOT/current")"
fi
MAINT_DB=template1                      # where scratch databases are made and dropped; never the live one
SCRATCH_RE='^restore_[a-z0-9_]{1,40}$'
SCRATCH_CREATED=''
RESTORE_LIST=''
STAGE_DIR="$COUSJ_ROOT/backups/staging" # the dumps restic pushes off the host (01 §5.4.2, §13)

# backup_config: reads and checks the settings and the pinned image; names the variable, never a value.
# The credential is the container-scoped SAS when AZURE_ACCOUNT_SAS is set (the account key is then never
# handed to restic, which would prefer it), else the account key. Neither needs an Entra object.
backup_config() {
  if declare -F env_lint >/dev/null; then env_lint; fi # the strict .env check of the host scripts, once it exists
  local app_env
  app_env="$(env_get APP_ENV)"
  [[ "$app_env" == staging || "$app_env" == production ]] || die 'APP_ENV must be staging or production'
  RESTIC_HOSTNAME="cousj-$app_env" # fixed: a random container name would split the snapshot groups
  B_REPO="$(env_get RESTIC_REPOSITORY)"
  B_PASSWORD="$(env_get RESTIC_PASSWORD)"
  B_ACCOUNT="$(env_get AZURE_ACCOUNT_NAME)"
  B_SAS="$(env_get AZURE_ACCOUNT_SAS)"
  B_KEY="$(env_get AZURE_ACCOUNT_KEY)"
  [[ "$B_REPO" =~ ^azure:[a-z0-9][a-z0-9-]{1,61}[a-z0-9]:/[A-Za-z0-9._/-]*$ ]] ||
    die 'RESTIC_REPOSITORY must look like azure:<container>:/<path>'
  [[ "$B_PASSWORD" =~ ^[A-Za-z0-9._~+/=-]{20,}$ ]] ||
    die 'RESTIC_PASSWORD must be 20 or more letters, digits or ._~+/=-'
  [[ "$B_ACCOUNT" =~ ^[a-z0-9]{3,24}$ ]] || die 'AZURE_ACCOUNT_NAME must be 3 to 24 lower-case letters or digits'
  if [[ -n "$B_SAS" ]]; then
    [[ "$B_SAS" =~ ^\??[A-Za-z0-9=\&%:._~+/-]{40,}$ && "$B_SAS" == *sig=* && "$B_SAS" =~ (^|[?\&])sr=c(\&|$) ]] ||
      die 'AZURE_ACCOUNT_SAS must be the SAS token of the container (sr=c&...&sig=...), not an account SAS'
    B_AUTH_NAME=AZURE_ACCOUNT_SAS
    B_AUTH_VALUE="$B_SAS"
  else
    [[ "$B_KEY" =~ ^[A-Za-z0-9+/]{40,}={0,2}$ ]] ||
      die 'set AZURE_ACCOUNT_SAS (the container SAS token) or AZURE_ACCOUNT_KEY (the storage account key)'
    B_AUTH_NAME=AZURE_ACCOUNT_KEY
    B_AUTH_VALUE="$B_KEY"
  fi
  B_IMAGE="$(grep -E '^restic/restic:[0-9.]+@sha256:[0-9a-f]{64}$' "$RELEASE/infra/compose/images.lock" | head -n 1 || true)"
  [[ -n "$B_IMAGE" ]] || die 'infra/compose/images.lock pins no restic image'
}

# status_put DIR NAME CONTENT: one small world-readable file of ops-health's status folder (01 §14.5), written
# whole and renamed into place. The folder is mounted read-only into the functions container; it holds a time
# and a percentage, never a secret or a name.
status_put() {
  local dir="$1" name="$2" content="$3"
  printf '%s\n' "$content" >"$dir/$name.partial" && chmod 0644 "$dir/$name.partial" && mv -f "$dir/$name.partial" "$dir/$name"
}

# host_report NAME AT [PCT]: the same fact in the database (private.host_status), which is where ops-health reads it
# on this runtime, since a function cannot read a mounted file. The values go in as psql variables, never into the
# SQL text. A database that does not answer is logged and never fails the backup (the row then goes stale).
host_report() {
  local sql="insert into private.host_status (name, at, pct) values (:'name', :'at', nullif(:'pct', '')::smallint)
on conflict (name) do update set at = excluded.at, pct = excluded.pct;"
  db psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres -v name="$1" -v at="$2" -v pct="${3:-}" <<<"$sql" ||
    log "backup: $1 could not be reported to the database"
}

# record_disk DIR DATA_DIR: the share of the data disk in use, as `<UTC time> <whole percentage>`. A figure that
# cannot be read is logged and left out (the file then goes stale, which ops-health reports); it never fails
# the backup.
record_disk() {
  local dir="$1" data="$2" pct
  pct="$(df --output=pcent "$data" 2>/dev/null | tail -n 1 | tr -dc '0-9' || true)"
  # 0 to 100 as df prints it (no leading zero); anything else is left out
  case "$pct" in
    [0-9] | [1-9][0-9] | 100)
      local at
      at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
      status_put "$dir" disk "$at $pct" || log 'backup: the disk use could not be written'
      host_report disk "$at" "$pct"
      ;;
    *) log 'backup: the disk use could not be read' ;;
  esac
}

# restic_run [DOCKER OPTIONS...] -- RESTIC ARGUMENTS...  (the subshell's `export` keeps the values off every command line)
restic_run() {
  local opts=()
  while [[ "$1" != -- ]]; do
    opts+=("$1")
    shift
  done
  shift
  mkdir -p "$COUSJ_ROOT/restic-cache"
  (
    export RESTIC_REPOSITORY="$B_REPO" RESTIC_PASSWORD="$B_PASSWORD" AZURE_ACCOUNT_NAME="$B_ACCOUNT"
    export "$B_AUTH_NAME=$B_AUTH_VALUE"
    exec docker run --rm --hostname "$RESTIC_HOSTNAME" --security-opt no-new-privileges --cap-drop ALL \
      --read-only --tmpfs /tmp -v "$COUSJ_ROOT/restic-cache:/cache" -e RESTIC_CACHE_DIR=/cache \
      -e RESTIC_REPOSITORY -e RESTIC_PASSWORD -e AZURE_ACCOUNT_NAME -e "$B_AUTH_NAME" \
      "${opts[@]}" "$B_IMAGE" "$@"
  )
}

# The database container, and SQL in it as supabase_admin (a superuser, like deploy.sh's dump).
db() { compose "$RELEASE" exec -T db "$@"; }
pg_sql() { db psql -X -At -v ON_ERROR_STOP=1 -U supabase_admin -d "$1" -c "$2"; }

# row_counts DB: "schema.table|rows" for our tables and the Auth and Storage ones, sorted bytewise by name (join's key).
row_counts() {
  pg_sql "$1" "select format('%I.%I', table_schema, table_name) || '|' || (xpath('/row/c/text()',
    query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
    from information_schema.tables where table_type = 'BASE TABLE'
    and table_schema in ('public', 'private', 'svc', 'wallet', 'auth', 'storage')" | LC_ALL=C sort -t'|' -k1,1
}

# migrations_line DB: "<applied migrations>|<newest version>", or "0|" before the first deploy.
migrations_line() {
  if [[ "$(pg_sql "$1" "select to_regclass('supabase_migrations.schema_migrations') is not null")" != t ]]; then
    echo '0|'
    return 0
  fi
  pg_sql "$1" "select count(*) || '|' || coalesce(max(version), '') from supabase_migrations.schema_migrations"
}

# restore_snapshot SNAPSHOT DIR: unpacks the dump files of a snapshot into DIR/snap; sets STAGE_RESTORED. What restic
# unpacks is data from the repository: it is searched for links and special files before anything reads it, and
# nothing of ours is written inside it (the TOC list goes to DIR/restore.list).
restore_snapshot() {
  mkdir -p "$2/snap"
  restic_run --cap-add CHOWN --cap-add FOWNER --cap-add DAC_OVERRIDE -v "$2/snap:/restore" -- \
    restore "$1" --target /restore --host "$RESTIC_HOSTNAME" --path /data/stage --include /data/stage >&2
  STAGE_RESTORED="$2/snap/data/stage"
  RESTORE_LIST="$2/restore.list"
  [[ -z "$(find "$2/snap" ! -type d ! -type f -print -quit)" ]] ||
    die 'the snapshot holds a link or a special file: refusing to restore it'
  [[ -s "$STAGE_RESTORED/postgres.dump" && -s "$STAGE_RESTORED/manifest.txt" ]] ||
    die 'the snapshot holds no postgres.dump and manifest.txt'
}

# storage_space_check SNAPSHOT DIR: refuses a storage restore that does not fit, and sets STORAGE_SNAPSHOT to the
# snapshot to restore. `latest` is resolved ONCE, to a full id, the way restore_storage picks it (the host and the
# storage path), and that id is what is measured and then restored: measured by `latest` with the host alone, a newer
# small decoy snapshot could stand in for the big one that is restored. restic unpacks everything of the snapshot (the
# dump files too) into a folder of DIR, the filesystem that also holds the live database, so a snapshot too big for it
# would stop Postgres. It needs the size restic reports, a tenth more, 4 KiB for each file or folder (a small file
# costs a block), and 1 GiB for the database to grow; and one inode for each entry, plus 100000 spare. Called before
# anything is restored or stopped. The message gives sizes in MiB and counts only.
storage_space_check() {
  local json size count avail iavail need
  local num='^(0|[1-9][0-9]{0,14})$' # no leading zero: bash reads 099 as a broken octal number and carries on
  STORAGE_SNAPSHOT="$1"
  if [[ "$1" == latest ]]; then
    json="$(restic_run -- snapshots latest --host "$RESTIC_HOSTNAME" --path /data/storage --json)" ||
      die 'could not list the snapshots: nothing was changed'
    STORAGE_SNAPSHOT="$(grep -oE '"id":"[0-9a-f]{64}"' <<<"$json" | head -n 1 | cut -d'"' -f4 || true)"
    [[ "$STORAGE_SNAPSHOT" =~ ^[0-9a-f]{64}$ ]] || die 'the repository holds no snapshot with storage files: nothing was changed'
    log "the latest snapshot with storage files is ${STORAGE_SNAPSHOT:0:8}"
  fi
  json="$(restic_run -- stats "$STORAGE_SNAPSHOT" --mode restore-size --host "$RESTIC_HOSTNAME" --json)" ||
    die 'could not read the size of the snapshot: nothing was changed'
  size="$(grep -oE '"total_size":[0-9]+' <<<"$json" | head -n 1 | cut -d: -f2 || true)"
  count="$(grep -oE '"total_file_count":[0-9]+' <<<"$json" | head -n 1 | cut -d: -f2 || true)"
  [[ "$size" =~ $num && "$count" =~ $num ]] ||
    die 'could not read the size of the snapshot: nothing was changed'
  avail="$(df --output=avail -B1 "$2" | tail -n 1 | tr -d ' ')" || avail=''
  iavail="$(df --output=iavail "$2" | tail -n 1 | tr -d ' ')" || iavail=''
  [[ "$avail" =~ $num && "$iavail" =~ $num ]] ||
    die "could not read the free space of $2: nothing was changed"
  need=$((size + size / 10 + count * 4096 + 1073741824))
  ((avail >= need)) ||
    die "not enough free space for the storage files: $(((need + 1048575) / 1048576)) MiB are needed, $((avail / 1048576)) MiB are free: nothing was changed"
  ((iavail >= count + 100000)) ||
    die "not enough free inodes for the storage files: $((count + 100000)) are needed, $((iavail)) are free: nothing was changed"
}

# restore_storage SNAPSHOT DIR: unpacks the storage files of a snapshot into DIR/storage-snap; sets STORAGE_RESTORED.
# As for the dump, what restic unpacks is data from the repository: a link or special file refuses the restore.
restore_storage() {
  mkdir -p "$2/storage-snap"
  restic_run --cap-add CHOWN --cap-add FOWNER --cap-add DAC_OVERRIDE -v "$2/storage-snap:/restore" -- \
    restore "$1" --target /restore --host "$RESTIC_HOSTNAME" --path /data/storage --include /data/storage >&2
  STORAGE_RESTORED="$2/storage-snap/data/storage"
  [[ -z "$(find "$2/storage-snap" ! -type d ! -type f -print -quit)" ]] ||
    die 'the snapshot holds a link or a special file in its storage files: refusing to restore it'
  # restic restores owners and modes as root: a set-user-ID file or a world-writable one would be served from data/.
  [[ -z "$(find "$2/storage-snap" \( -perm /6000 -o -perm -o+w \) -print -quit)" ]] ||
    die 'the snapshot holds a set-user-ID, set-group-ID or world-writable file in its storage files: refusing to restore it'
  [[ -d "$STORAGE_RESTORED" ]] || die 'the snapshot holds no storage files'
}

# verify_dump: the table of contents of the restored dump (TOC), refused when pg_restore cannot read it.
verify_dump() {
  TOC="$(db pg_restore --list <"$STAGE_RESTORED/postgres.dump")" || die 'the dump of the snapshot does not verify'
  grep -qv '^;' <<<"$TOC" || die 'the dump of the snapshot is empty'
}

# restore_scratch DB: a new database DB (a name made of validated characters only) from the verified dump.
# Entries of pg_cron are left out: it can be created in the database named by cron.database_name only.
# Every step ends in `|| return 1`: restore-drill.sh runs without `set -e` and must not report a restore that failed.
# SCRATCH_CREATED names the database this call made, so a caller drops only what it created (never a name that
# already existed).
restore_scratch() {
  [[ "$1" =~ $SCRATCH_RE ]] || die 'bad scratch database name'
  SCRATCH_CREATED=''
  grep -vE 'pg_cron|[[:space:]]cron[[:space:]]' <<<"$TOC" >"$RESTORE_LIST" || return 1
  pg_sql "$MAINT_DB" "create database $1" || return 1
  SCRATCH_CREATED="$1"
  compose "$RELEASE" cp "$RESTORE_LIST" db:/tmp/restore.list || return 1
  db pg_restore -U supabase_admin -d "$1" --no-owner --exit-on-error -L /tmp/restore.list \
    <"$STAGE_RESTORED/postgres.dump" || return 1
  db rm -f /tmp/restore.list || true
}

drop_scratch() { # DB: best effort, only a name made of validated characters
  [[ "$1" =~ $SCRATCH_RE ]] && pg_sql "$MAINT_DB" "drop database if exists $1 with (force)" || true
}
