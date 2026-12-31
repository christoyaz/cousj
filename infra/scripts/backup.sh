#!/usr/bin/env bash
# backup.sh (design 01 §13.1-§13.2; B17): a dump of the
# database and the storage files, pushed to an encrypted restic repository in Azure Blob (the student's Azure
# for Students storage account; a container SAS or the account key, no Entra object).
# Steps: dump the database (pg_dump -Fc --create, and the roles) → refuse a dump pg_restore cannot list →
# write the manifest (row counts taken before and after the dump) → restic backup of the dumps and of
# data/storage (not the data export files) → keep 7 daily and 4 weekly snapshots (28 days) → on Sundays, restic check of a 5 % sample →
# backup_ok (last, so it stays old when the repository or its retention is unhealthy; the freshness checks read
# it). ops-health (01 §14.5) reads two small files in $COUSJ_DATA_DIR/status: `disk` (the share of the data disk in
# use, written first so a backup that dies on a full disk still reports it) and a copy of backup_ok.
# It never prints a value from the environment file; restic gets its settings from the environment.
# Run as root, by the nightly timer (docs/runbooks/backups.md) or by hand.
set -euo pipefail
shopt -s inherit_errexit

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
. "$SCRIPT_DIR/lib/common.sh"
# shellcheck source=lib/backup.sh
. "$SCRIPT_DIR/lib/backup.sh"

[[ $# -eq 0 ]] || die 'usage: backup.sh (no argument)'

backup_config
data_dir="$(env_get COUSJ_DATA_DIR)"
[[ "$data_dir" == /* && -d "$data_dir/storage" ]] || die 'COUSJ_DATA_DIR must be an absolute path with a storage folder'
mkdir -p "$COUSJ_ROOT/backups"
exec 9>"$COUSJ_ROOT/backup.lock"
flock -n 9 || die 'another backup or restore is running'
status_dir="$data_dir/status"
mkdir -p "$status_dir"
chmod 0755 "$status_dir"
record_disk "$status_dir" "$data_dir"
umask 077
mkdir -p "$STAGE_DIR"

log "backup: dumping the database"
counts_before="$(row_counts postgres)"
db pg_dump -U supabase_admin -d postgres -Fc --create >"$STAGE_DIR/postgres.dump.partial"
db pg_dumpall -U supabase_admin --globals-only >"$STAGE_DIR/globals.sql.partial"
toc="$(db pg_restore --list <"$STAGE_DIR/postgres.dump.partial")" || die 'the new dump does not verify'
grep -qE '^[0-9]+;' <<<"$toc" || die 'the new dump is empty'
counts_after="$(row_counts postgres)"
{
  echo '# cousj backup manifest (design 01 §13.2): table|lowest|highest row count seen while dumping'
  echo "taken|$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "migrations|$(migrations_line postgres)"
  # A table seen on one side only (a migration ran meanwhile) counts as 0 on the other.
  LC_ALL=C join -t'|' -a1 -a2 -e0 -o 0,1.2,2.2 <(printf '%s\n' "$counts_before") <(printf '%s\n' "$counts_after") |
    awk -F'|' '{ lo = $2 + 0; hi = $3 + 0; if (lo > hi) { t = lo; lo = hi; hi = t } print "rows|" $1 "|" lo "|" hi }'
} >"$STAGE_DIR/manifest.txt.partial"
for file in postgres.dump globals.sql manifest.txt; do mv "$STAGE_DIR/$file.partial" "$STAGE_DIR/$file"; done

log 'backup: pushing to the repository'
# restic exits 10 when the repository does not exist (0.17 and later); any other failure (a wrong password, a bad
# credential, no network) must stop here with restic's own message, not be hidden by an init.
restic_run -- cat config >/dev/null || {
  rc=$?
  [[ "$rc" -eq 10 ]] || die "restic cannot open the repository (exit $rc): check the settings and the network"
  restic_run -- init
}
# The data export files stay out: they are deleted 24 hours after they are made (01 §11), and a snapshot is kept for
# 28 days. Storage's file backend writes them under data/storage/<GLOBAL_S3_BUCKET>/<tenant>/exports/.
restic_run --cap-add DAC_READ_SEARCH -v "$STAGE_DIR:/data/stage:ro" -v "$data_dir/storage:/data/storage:ro" -- \
  backup --tag nightly --exclude '/data/storage/*/*/exports' /data/stage /data/storage
restic_run -- forget --keep-daily 7 --keep-weekly 4 --prune ||
  die 'restic forget --prune failed: the backup itself is in the repository, but backup_ok is not updated'
if [[ "$(date -u +%u)" == 7 ]]; then
  restic_run -- check --read-data-subset=5% || die 'restic check failed: the repository may be damaged'
fi
stamp="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
printf '%s\n' "$stamp" >"$COUSJ_ROOT/backups/backup_ok.partial"
mv "$COUSJ_ROOT/backups/backup_ok.partial" "$COUSJ_ROOT/backups/backup_ok"
record_disk "$status_dir" "$data_dir"
status_put "$status_dir" backup_ok "$stamp" || die 'backup_ok is written, but its copy for ops-health is not'
host_report backup_ok "$stamp"
log 'backup: done'
