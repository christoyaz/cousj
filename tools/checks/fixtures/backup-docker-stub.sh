#!/usr/bin/env bash
echo "docker $*" >> "$COUSJ_ROOT/calls.log"
args="$*"
if [[ "$1" == run ]]; then
  for name in RESTIC_REPOSITORY RESTIC_PASSWORD AZURE_ACCOUNT_NAME AZURE_ACCOUNT_KEY AZURE_ACCOUNT_SAS; do
    [[ -n "${!name:-}" ]] && echo "$name" >> "$COUSJ_ROOT/env-seen.log"
  done
  rest=(); seen=0; target=''; prev=''
  for a in "$@"; do
    [[ "$prev" == -v && "$a" == *:/restore ]] && target="${a%%:/restore}"
    prev="$a"
    ((seen)) && rest+=("$a")
    [[ "$a" == *@sha256:* ]] && seen=1
  done
  [[ -s "$COUSJ_ROOT/restic-fails" ]] && grep -qEf "$COUSJ_ROOT/restic-fails" <<<"${rest[*]}" && exit 1
  case "${rest[0]:-}" in
    cat) [[ -e "$COUSJ_ROOT/cat-fails" ]] && exit 1; [[ -e "$COUSJ_ROOT/repo-exists" ]] || exit 10 ;;
    init) : > "$COUSJ_ROOT/repo-exists" ;;
    snapshots)
      if [[ -s "$COUSJ_ROOT/snapshots.json" ]]; then cat "$COUSJ_ROOT/snapshots.json"
      else echo '[{"id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","short_id":"aaaaaaaa"}]'; fi ;;
    stats)
      if [[ -s "$COUSJ_ROOT/stats.json" ]]; then cat "$COUSJ_ROOT/stats.json"
      else echo '{"total_size":1000,"total_file_count":3,"snapshots_count":1}'; fi ;;
    restore)
      if [[ "${rest[*]}" == *"--include /data/storage"* ]]; then
        mkdir -p "$target/data/storage" && cp -a "$COUSJ_ROOT/snapshot-storage/." "$target/data/storage/"
      else
        mkdir -p "$target/data/stage" && cp -R "$COUSJ_ROOT/snapshot/." "$target/data/stage/"
      fi ;;
  esac
  exit $?
fi
cat > /dev/null
case "$args" in
  *"-v name="*) [[ -e "$COUSJ_ROOT/report-fails" ]] && exit 1 ;;
  *"create database"*) [[ -e "$COUSJ_ROOT/create-fails" ]] && exit 1 ;;
  *"pg_restore -U "*) [[ -e "$COUSJ_ROOT/restore-fails" ]] && exit 1 ;;
  *" cp "*) cp "${@: -2:1}" "$COUSJ_ROOT/copied.list" ;;
  *"config --services"*) printf 'db\nauth\nrest\n' ;;
  *pg_dumpall*) echo '-- fake globals' ;;
  *"pg_dump "*) [[ -e "$COUSJ_ROOT/dump-fails" ]] && exit 1; printf 'PGDMP-FAKE' ;;
  *"pg_restore --list"*) [[ -e "$COUSJ_ROOT/list-fails" ]] && exit 1; cat "$COUSJ_ROOT/toc" ;;
  *query_to_xml*)
    if [[ "$args" == *" -d restore_"* ]]; then cat "$COUSJ_ROOT/counts-restored"; exit 0; fi
    n=$(($(cat "$COUSJ_ROOT/count-calls" 2>/dev/null || echo 0) + 1)); echo "$n" > "$COUSJ_ROOT/count-calls"
    if [[ "$n" -gt 1 && -e "$COUSJ_ROOT/counts-after" ]]; then cat "$COUSJ_ROOT/counts-after"; else cat "$COUSJ_ROOT/counts"; fi ;;
  *to_regclass*) echo t ;;
  *schema_migrations*) echo '3|20261201000000' ;;
  *has_schema_privilege*) echo 0 ;;
  *tenants*) echo t ;;
esac
exit 0
