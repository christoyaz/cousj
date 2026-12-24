#!/usr/bin/env bash
# restore.sh <snapshot-id|latest> [--db restore_<name> | --live | --storage [--live]] (design 01 §13.2; B17):
# restores the database dump of a restic snapshot. By default into a NEW scratch database (restore_<UTC time>, or --db's name),
# beside the live one, which it never touches. --live replaces the live database (named postgres) and needs the
# phrase `restore live <snapshot>` typed on the standard input; it first dumps the live database to
# backups/pre-restore/, then drops and recreates it from the snapshot. It stops every service but the database
# first; deploy.sh starts them again. --storage restores the storage files instead of the database: into a new folder
# data/storage.restored-<UTC time> beside the live one (never touched); with --live, after the phrase
# `restore storage <snapshot>`, it stops every service but the database and swaps the folder in, keeping the old one as
# data/storage.pre-restore-<UTC time> (data/storage must be a plain folder, not a mount point). The roles (globals.sql) of the snapshot are only copied to
# backups/restored-globals-<UTC time>.sql, never applied (their password hashes would replace the ones the
# environment file gives the roles). After a database restore, replay the account deletions newer than the backup
# (01 §13.1). It never prints a value from the environment file.
set -euo pipefail
shopt -s inherit_errexit

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
. "$SCRIPT_DIR/lib/common.sh"
# shellcheck source=lib/backup.sh
. "$SCRIPT_DIR/lib/backup.sh"

usage='usage: restore.sh <snapshot-id|latest> [--db restore_<name> | --live | --storage [--live]]'
snapshot="${1:-}"
[[ "$snapshot" == latest || "$snapshot" =~ ^[0-9a-f]{8,64}$ ]] || die "$usage"
shift
target=''
live=0
storage=0
data_dir=''
while (($#)); do
  case "$1" in
  --db)
    target="${2:-}"
    [[ "$target" =~ $SCRATCH_RE ]] || die '--db must be restore_ followed by lower-case letters, digits or _ (the live database is never a scratch name)'
    shift 2
    ;;
  --live)
    live=1
    shift
    ;;
  --storage)
    storage=1
    shift
    ;;
  *) die "$usage" ;;
  esac
done
((live == 0 || ${#target} == 0)) || die '--live and --db cannot be used together'
((storage == 0 || ${#target} == 0)) || die '--storage and --db cannot be used together'
if ((live)); then
  word=live
  what=database
  if ((storage)); then
    word=storage
    what=storage
  fi
  # A restored database holds its staff roles, and a rebuilt Keycloak has the public password on those accounts.
  if ((!storage)) && [[ "$(env_get APP_ENV)" == staging ]]; then
    log 'staging, on a rebuilt host: run demo-reset.sh staff-password BEFORE this restore (backups.md)'
  fi
  log "this replaces the LIVE $what with snapshot $snapshot. Type exactly: restore $word $snapshot"
  read -r phrase || phrase=''
  [[ "$phrase" == "restore $word $snapshot" ]] || die 'the confirmation phrase does not match: nothing was changed'
fi

backup_config
mkdir -p "$COUSJ_ROOT/backups"
exec 9>"$COUSJ_ROOT/backup.lock"
flock -n 9 || die 'another backup or restore is running'
if ((live)); then # a deploy would stop, migrate and start services under a database that is being replaced
  exec 8>"$COUSJ_ROOT/deploy.lock"
  flock -n 8 || die 'a deploy is running: nothing was changed'
fi
umask 077
stamp="$(date -u +%Y%m%d%H%M%S)"
if ((storage)); then # the files are moved, not copied: the work folder is on the filesystem of the storage folder
  data_dir="$(env_get COUSJ_DATA_DIR)"
  [[ "$data_dir" == /* && -d "$data_dir/storage" ]] || die 'COUSJ_DATA_DIR must be an absolute path with a storage folder'
  ((!live)) || command -v mountpoint >/dev/null || die 'mountpoint is not installed: cannot tell whether data/storage is a mount point (nothing was changed)'
  ((!live)) || ! mountpoint -q "$data_dir/storage" || die 'data/storage is a mount point: --storage --live cannot swap it (nothing was changed)'
  restore_dir="$(mktemp -d "$data_dir/.restore-storage.XXXXXX")"
else
  restore_dir="$(mktemp -d "$COUSJ_ROOT/restore.XXXXXX")"
fi
stopped=0
dropped=0
swapped=0 # storage: the live folder was moved aside
cleanup() {
  local status=$?
  trap - EXIT
  trap '' HUP INT TERM # a second stop must not cut the messages below short
  if ((status != 0)) && [[ -n "$SCRATCH_CREATED" ]]; then drop_scratch "$SCRATCH_CREATED"; fi
  if ((status != 0 && swapped && storage)) && [[ ! -d "$data_dir/storage" ]]; then
    printf '%s error: data/storage is MISSING and the services are stopped. The live files are in data/storage.pre-restore-%s: move them back (mv -T) BEFORE running deploy.sh, which would create an empty storage folder\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$stamp" >&2
  elif ((status != 0 && swapped && storage)) && [[ ! -d "$STORAGE_RESTORED" ]]; then # the second move is done (a stop arrived after it)
    printf '%s error: the live storage WAS replaced by the snapshot; the old one is data/storage.pre-restore-%s; the services are stopped: run deploy.sh with the current release to start them\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$stamp" >&2
  elif ((status != 0 && stopped && storage)); then
    printf '%s error: the live storage is untouched (or was put back); the services are stopped: run deploy.sh with the current release to start them\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >&2
  elif ((status != 0 && stopped && !dropped)); then
    printf '%s error: the restore stopped before the live database was touched; the services are stopped: run deploy.sh with the current release to start them\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >&2
  fi
  if ((status != 0 && dropped)); then
    printf '%s error: the live database is gone or only partly restored; the services are stopped. The copy from before is backups/pre-restore/%s.dump: see the Restoring section of docs/runbooks/backups.md\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$stamp" >&2
  fi
  rm -rf "$restore_dir"
  exit "$status"
}
trap cleanup EXIT
# A dropped ssh session or a stopped unit must reach the cleanup as a failure, so it says what state it left.
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

if ((storage)); then
  storage_space_check "$snapshot" "$data_dir"
  snapshot="$STORAGE_SNAPSHOT" # the one that was measured is the one that is restored
fi
restore_snapshot "$snapshot" "$restore_dir"
if ((storage)); then
  restore_storage "$snapshot" "$restore_dir"
  mkdir -p "$COUSJ_ROOT/backups"
  [[ -s "$STAGE_RESTORED/globals.sql" ]] || die 'the snapshot holds no globals.sql'
  cp "$STAGE_RESTORED/globals.sql" "$COUSJ_ROOT/backups/restored-globals-$stamp.sql"
  log "the roles of the snapshot are in backups/restored-globals-$stamp.sql (not applied: see the runbook)"
  if ((live)); then
    mapfile -t others < <(compose "$RELEASE" config --services | grep -vx db || true)
    ((${#others[@]} > 0)) || die 'could not list the services to stop'
    log "stopping ${#others[@]} services (everything but the database)"
    stopped=1
    compose "$RELEASE" stop "${others[@]}"
    swapped=1 # set first: a stop that arrives while the folder is moving must still name where the files are
    mv -T "$data_dir/storage" "$data_dir/storage.pre-restore-$stamp"
    if ! mv -T "$STORAGE_RESTORED" "$data_dir/storage"; then
      mv -T "$data_dir/storage.pre-restore-$stamp" "$data_dir/storage" ||
        die 'could not put the restored storage in place, and the old one could not be put back (see below)'
      die 'could not put the restored storage in place: the old one was put back; the services are stopped (run deploy.sh)'
    fi
    log "the live storage is replaced (the old one is data/storage.pre-restore-$stamp); start the stack again (deploy.sh)"
  else
    mv -T "$STORAGE_RESTORED" "$data_dir/storage.restored-$stamp"
    log "restored into data/storage.restored-$stamp (the live storage is untouched); remove it when done"
  fi
  exit 0
fi
verify_dump
if ((live)); then
  mapfile -t others < <(compose "$RELEASE" config --services | grep -vx db || true)
  ((${#others[@]} > 0)) || die 'could not list the services to stop'
  log "stopping ${#others[@]} services (everything but the database)"
  stopped=1
  compose "$RELEASE" stop "${others[@]}"
  mkdir -p "$COUSJ_ROOT/backups/pre-restore"
  safety="$COUSJ_ROOT/backups/pre-restore/$stamp.dump"
  db pg_dump -U supabase_admin -d postgres -Fc --create >"$safety.partial"
  mv "$safety.partial" "$safety"
  log "the live database is saved in backups/pre-restore/$stamp.dump; replacing it"
  pg_sql "$MAINT_DB" 'drop database postgres with (force)'
  dropped=1
  db pg_restore -U supabase_admin -d "$MAINT_DB" --create --exit-on-error <"$STAGE_RESTORED/postgres.dump"
  log 'the live database is restored: start the stack again (deploy.sh), then replay the account deletions'
else
  target="${target:-restore_$stamp}"
  restore_scratch "$target"
  log "restored into the scratch database $target (the live database is untouched); drop it when done"
fi
