#!/usr/bin/env bash
# host-install.sh (design 01 §5.4.2, §6.3; B16b): lets a deploy keep the host's own scripts and timers current.
# Sourced by deploy.sh after lib/common.sh, never run. The release (a commit of main, which deploy.sh has
# already checked) carries the host scripts and their systemd units; after its smoke test passes, deploy.sh
#   host_stage   (before anything changes)  checks the release's files against the lists below and builds the
#                                           new script folder aside: nothing outside the lists is ever copied,
#                                           a file that is a link or has a syntax error refuses the deploy;
#   host_install (after the smoke test)     swaps /opt/cousj/bin to the new folder with one rename, installs the
#                                           units whose script exists, reloads systemd and enables the timers;
#   host_restore (on any later failure)     puts the previous folder and the previous units back.
# /opt/cousj/bin is a link to /opt/cousj/bin-releases/<sha>, so the running deploy.sh keeps reading its own
# unchanged file; the new copy runs from the next deploy on. deploy.sh already runs as root through its forced
# command from a commit of main, so installing its own files adds no new principal (08 §23.1).

HOST_BIN="$COUSJ_ROOT/bin"
HOST_BIN_RELEASES="$COUSJ_ROOT/bin-releases"
HOST_UNITS_NEXT="$COUSJ_ROOT/units-next"
HOST_UNITS_PREV="$COUSJ_ROOT/units-prev"
HOST_UNIT_DIR="${COUSJ_SYSTEMD_DIR:-/etc/systemd/system}"
HOST_KEEP_BIN=5

# The allowlists. Adding a name is a reviewed change of this file; it takes effect from the deploy after
# the one that installs it (the installed copy decides what the next release may install).
HOST_SCRIPTS=(deploy.sh dns-update.sh backup.sh restore.sh restore-drill.sh demo-reset.sh log-scan.sh)
# lib/ files a host script sources (backup.sh sources lib/backup.sh): copied into the host's bin.
HOST_LIBS=(common.sh host-install.sh backup.sh)
# lib/ files that only scripts run from a checkout use (env-assemble.sh and gen-secrets.sh source gen-values.sh):
# allowed in a release and syntax-checked, never copied into the host's bin.
HOST_LIBS_CHECKOUT=(gen-values.sh)
# A unit pair is installed only when the release has the script its service runs.
HOST_UNIT_NAMES=(cousj-dns-update cousj-backup cousj-restore-drill)
HOST_UNIT_SCRIPTS=(dns-update.sh backup.sh restore-drill.sh)

HOST_TOUCHED=0
HOST_UNITS_SAVED=0
HOST_BIN_NEW=''
HOST_PREV_BIN=''
HOST_STAGED_UNITS=()
HOST_NEW_UNITS=()
HOST_CHANGED_UNITS=()

host_refuse() {
  rm -rf "$HOST_BIN_RELEASES/$sha.tmp" "$HOST_UNITS_NEXT"
  die "refusing to install this release's host files: $*"
}

# host_in_list NAME LIST...: whether NAME is one of the list.
host_in_list() {
  local want="$1" item
  shift
  for item in "$@"; do [[ "$item" == "$want" ]] && return 0; done
  return 1
}

# host_plain FILE: a regular file that is not a link (git archive keeps links, and a link could read the host).
host_plain() { [[ -f "$1" && ! -L "$1" ]]; }

host_stage() {
  local release="$1" src="$1/infra/scripts" usrc="$1/infra/systemd" tmp name i script
  tmp="$HOST_BIN_RELEASES/$sha.tmp"
  HOST_BIN_NEW="$HOST_BIN_RELEASES/$sha"
  HOST_STAGED_UNITS=()
  # Notes of an earlier deploy's units must never be replayed by this one's rollback.
  rm -rf "$tmp" "$HOST_UNITS_NEXT" "$HOST_UNITS_PREV"
  HOST_UNITS_SAVED=0
  [[ ! -e "$HOST_BIN" || -L "$HOST_BIN" || -d "$HOST_BIN" ]] || host_refuse "$HOST_BIN is not a folder or a link"
  mkdir -p "$tmp/lib" "$HOST_UNITS_NEXT"

  for script in "${HOST_SCRIPTS[@]}"; do
    if [[ ! -e "$src/$script" && ! -L "$src/$script" ]]; then continue; fi
    host_plain "$src/$script" || host_refuse "infra/scripts/$script is not a plain file"
    bash -n "$src/$script" || host_refuse "infra/scripts/$script has a syntax error"
    cp "$src/$script" "$tmp/$script"
  done
  host_plain "$tmp/deploy.sh" || host_refuse 'infra/scripts/deploy.sh is missing'
  host_plain "$tmp/dns-update.sh" || host_refuse 'infra/scripts/dns-update.sh is missing'

  [[ -d "$src/lib" && ! -L "$src/lib" ]] || host_refuse 'infra/scripts/lib is missing'
  while IFS= read -r name; do
    { host_in_list "$name" "${HOST_LIBS[@]}" || host_in_list "$name" "${HOST_LIBS_CHECKOUT[@]}"; } && host_plain "$src/lib/$name" ||
      host_refuse "infra/scripts/lib/$name is not an allowed host file (a new name goes into HOST_LIBS or HOST_LIBS_CHECKOUT in a commit before the one that adds the file)"
    bash -n "$src/lib/$name" || host_refuse "infra/scripts/lib/$name has a syntax error"
    if host_in_list "$name" "${HOST_LIBS[@]}"; then cp "$src/lib/$name" "$tmp/lib/$name"; fi
  done < <(find "$src/lib" -mindepth 1 -maxdepth 1 -printf '%f\n')
  for name in "${HOST_LIBS[@]}"; do
    host_plain "$tmp/lib/$name" || host_refuse "infra/scripts/lib/$name is missing"
  done

  if [[ -e "$usrc" || -L "$usrc" ]]; then
    [[ -d "$usrc" && ! -L "$usrc" ]] || host_refuse 'infra/systemd is not a folder'
    local allowed=()
    for name in "${HOST_UNIT_NAMES[@]}"; do allowed+=("$name.service" "$name.timer"); done
    while IFS= read -r name; do
      host_in_list "$name" "${allowed[@]}" && host_plain "$usrc/$name" ||
        host_refuse "infra/systemd/$name is not an allowed unit file (a new name goes into HOST_UNIT_NAMES in a commit before the one that adds the file)"
    done < <(find "$usrc" -mindepth 1 -maxdepth 1 -printf '%f\n')
    for i in "${!HOST_UNIT_NAMES[@]}"; do
      name="${HOST_UNIT_NAMES[$i]}"
      script="${HOST_UNIT_SCRIPTS[$i]}"
      [[ -e "$usrc/$name.service" || -e "$usrc/$name.timer" ]] || continue
      [[ -f "$usrc/$name.service" && -f "$usrc/$name.timer" ]] ||
        host_refuse "infra/systemd/$name needs both its .service and its .timer"
      if [[ ! -f "$tmp/$script" ]]; then
        log "$name: $script is not in this release, unit skipped"
        continue
      fi
      cp "$usrc/$name.service" "$usrc/$name.timer" "$HOST_UNITS_NEXT/"
      HOST_STAGED_UNITS+=("$name")
    done
  fi

  chmod 0755 "$tmp" "$tmp/lib"
  chmod 0755 "$tmp"/*.sh
  find "$tmp/lib" "$HOST_UNITS_NEXT" -type f -exec chmod 0644 {} +
  if [[ "$EUID" -eq 0 ]]; then chown -R root:root "$tmp" "$HOST_UNITS_NEXT"; fi
  chmod -R go-w "$tmp" "$HOST_UNITS_NEXT"
  # The same commit again keeps the folder it already has (it may be the one in use).
  if [[ -e "$HOST_BIN_NEW" ]]; then rm -rf "$tmp"; else mv -T "$tmp" "$HOST_BIN_NEW"; fi
}

# host_point LINK TARGET: makes LINK a link to TARGET with one rename, so no reader sees it missing.
host_point() {
  ln -sfn "$2" "$1.next"
  mv -T "$1.next" "$1"
}

host_install() {
  local name ext file changed
  HOST_NEW_UNITS=()
  HOST_CHANGED_UNITS=()
  mkdir -p "$HOST_BIN_RELEASES"

  # What to go back to is known before anything changes, so a rollback never guesses.
  if [[ -L "$HOST_BIN" ]]; then
    HOST_PREV_BIN="$(readlink "$HOST_BIN")"
  elif [[ -d "$HOST_BIN" ]]; then
    HOST_PREV_BIN="$HOST_BIN_RELEASES/initial"
  fi
  HOST_TOUCHED=1
  if [[ -L "$HOST_BIN" ]]; then
    host_point "$HOST_BIN" "$HOST_BIN_NEW"
  elif [[ -d "$HOST_BIN" ]]; then
    # The first copy was made by the bootstrap script (runbook step 5): it becomes the first folder kept for a rollback.
    rm -rf "$HOST_BIN_RELEASES/initial"
    ln -sfn "$HOST_BIN_NEW" "$HOST_BIN.next"
    mv "$HOST_BIN" "$HOST_BIN_RELEASES/initial"
    mv -T "$HOST_BIN.next" "$HOST_BIN"
  else
    host_point "$HOST_BIN" "$HOST_BIN_NEW"
  fi

  [[ "${#HOST_STAGED_UNITS[@]}" -gt 0 ]] || return 0
  mkdir -p "$HOST_UNITS_PREV" "$HOST_UNIT_DIR"
  HOST_UNITS_SAVED=1
  for name in "${HOST_STAGED_UNITS[@]}"; do
    changed=0
    for ext in service timer; do
      file="$name.$ext"
      if [[ -f "$HOST_UNIT_DIR/$file" ]]; then
        cp -p "$HOST_UNIT_DIR/$file" "$HOST_UNITS_PREV/$file"
        cmp -s "$HOST_UNITS_NEXT/$file" "$HOST_UNIT_DIR/$file" && continue
        changed=1
      else
        : >"$HOST_UNITS_PREV/$file.absent"
      fi
      cp "$HOST_UNITS_NEXT/$file" "$HOST_UNIT_DIR/.$file.new"
      chmod 0644 "$HOST_UNIT_DIR/.$file.new"
      mv -f "$HOST_UNIT_DIR/.$file.new" "$HOST_UNIT_DIR/$file"
    done
    if [[ -e "$HOST_UNITS_PREV/$name.service.absent" || -e "$HOST_UNITS_PREV/$name.timer.absent" ]]; then
      HOST_NEW_UNITS+=("$name")
    elif [[ "$changed" -eq 1 ]]; then
      HOST_CHANGED_UNITS+=("$name")
    fi
  done
  systemctl daemon-reload
  for name in "${HOST_STAGED_UNITS[@]}"; do
    systemctl enable --now "$name.timer"
    # A timer that was already running keeps its old schedule until it restarts.
    if host_in_list "$name" "${HOST_CHANGED_UNITS[@]}"; then systemctl try-restart "$name.timer"; fi
  done
  log "host scripts and timers installed from $sha"
}

# host_prune: keeps the newest few script folders, and never the one in use, the previous one or `initial`.
host_prune() {
  local dir keep="$HOST_BIN_RELEASES/initial" now='' count=0
  [[ -L "$HOST_BIN" ]] && now="$(readlink "$HOST_BIN")"
  # shellcheck disable=SC2012
  while IFS= read -r dir; do
    dir="${dir%/}"
    if [[ "$dir" == "$keep" || "$dir" == "$now" || "$dir" == "$HOST_PREV_BIN" ]]; then continue; fi
    count=$((count + 1))
    if ((count > HOST_KEEP_BIN)); then rm -rf "$dir"; fi
  done < <(ls -1dt "$HOST_BIN_RELEASES"/*/ 2>/dev/null)
}

# host_restore: after a failure, back to the previous scripts and units. Safe to call at any point, even
# when host_install never ran or stopped half way: it undoes only what its notes say was done.
host_restore() {
  [[ "$HOST_TOUCHED" -eq 1 ]] || return 0
  local name ext file
  if [[ -n "$HOST_PREV_BIN" ]]; then
    # Only a link, or a missing bin in the middle of the first swap, is ever replaced.
    if [[ -d "$HOST_PREV_BIN" && ( -L "$HOST_BIN" || ! -e "$HOST_BIN" ) ]]; then host_point "$HOST_BIN" "$HOST_PREV_BIN"; fi
  elif [[ -L "$HOST_BIN" ]]; then
    rm -f "$HOST_BIN"
  fi
  [[ "$HOST_UNITS_SAVED" -eq 1 ]] || return 0
  # A timer this deploy turned on goes off before its files go.
  for name in "${HOST_NEW_UNITS[@]}"; do systemctl disable --now "$name.timer" || true; done
  for name in "${HOST_STAGED_UNITS[@]}"; do
    for ext in service timer; do
      file="$name.$ext"
      if [[ -f "$HOST_UNITS_PREV/$file" ]]; then
        cp -p "$HOST_UNITS_PREV/$file" "$HOST_UNIT_DIR/.$file.new"
        mv -f "$HOST_UNIT_DIR/.$file.new" "$HOST_UNIT_DIR/$file"
      elif [[ -e "$HOST_UNITS_PREV/$file.absent" ]]; then
        rm -f "$HOST_UNIT_DIR/$file"
      fi
    done
  done
  systemctl daemon-reload
  for name in "${HOST_CHANGED_UNITS[@]}"; do systemctl try-restart "$name.timer" || true; done
}
