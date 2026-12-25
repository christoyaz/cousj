#!/usr/bin/env bash
# bootstrap-host.sh (design 01 §5.4.1 to §5.4.3, docs/runbooks/staging-host.md steps 5 to 9; B16a): turns a
# bare Ubuntu 24.04 VM into the staging host, in one idempotent run as root:
#   sudo infra/scripts/bootstrap-host.sh --deploy-key-file PATH [--admin-key-file PATH]
# Order: checks (nothing changes before they pass) → packages and Docker's repository (its key must have Docker's
# published fingerprint) → `/proc` mounted with hidepid=2 in /etc/fstab → the accounts `admin` (sudo, key only) and `deploy` (no privileged group) → the layout and
# root-owned scripts → the deploy key (forced-command line, one sudoers entry) → the DuckDNS timer → SSH settings,
# tested with `sshd -t` before the reload. The host is ADR 0017's Google Cloud VM (Ubuntu 24.04, x86_64), whose own
# firewall opens 22, 80 and 443: the host needs no iptables rule.
# The deploy key file holds one `ssh-ed25519` public key line. `admin` gets the keys of --admin-key-file or of the
# account that ran sudo, and with none the script stops first (SSH is then locked to deploy and admin).
# It never writes /opt/cousj/.env, never reads it and prints no value.
# Tests set COUSJ_ROOT and COUSJ_HOST_PREFIX (a folder standing for / in /etc and /home) with stub commands on PATH.
set -euo pipefail
shopt -s inherit_errexit
umask 022

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
. "$SCRIPT_DIR/lib/common.sh"

PREFIX="${COUSJ_HOST_PREFIX:-}"
ETC="$PREFIX/etc"
HOME_DIR="$PREFIX/home"
BIN_DIR="$COUSJ_ROOT/bin"
COMPOSE_MIN=2.24.4
DOCKER_KEY_FINGERPRINT=9DC858229FC7DD38854AE2D88D81803C0EBFCD88 # docs.docker.com, "Install Docker Engine on Ubuntu"
usage='usage: bootstrap-host.sh --deploy-key-file PATH [--admin-key-file PATH]'

# --- Checks first: nothing is changed until everything the run needs has been checked ---
[[ "$(id -u)" == 0 ]] || die 'bootstrap-host.sh must run as root (sudo)'
[[ "$COUSJ_ROOT" =~ ^/[A-Za-z0-9/_.-]+$ ]] || die 'COUSJ_ROOT is not a plain absolute path'

deploy_key_file='' admin_key_file=''
while [[ $# -gt 0 ]]; do
  case "$1" in
    --deploy-key-file) [[ $# -ge 2 ]] || die "$usage"; deploy_key_file="$2"; shift 2 ;;
    --admin-key-file) [[ $# -ge 2 ]] || die "$usage"; admin_key_file="$2"; shift 2 ;;
    *) die "$usage" ;;
  esac
done
[[ -n "$deploy_key_file" ]] || die "$usage"

os_field() { sed -n "s/^$1=//p" "$ETC/os-release" 2>/dev/null | tr -d '"' | head -n 1; }
[[ "$(os_field ID)" == ubuntu && "$(os_field VERSION_ID)" == 24.04 ]] || die 'Ubuntu 24.04 only (ADR 0017)'
codename="$(os_field VERSION_CODENAME)"
[[ "$codename" =~ ^[a-z]+$ ]] || die 'cannot read the Ubuntu release name'

# The deploy key: exactly one Ed25519 public key. Its comment is dropped; nothing else may come before it.
[[ -f "$deploy_key_file" && -r "$deploy_key_file" ]] || die 'cannot read the deploy key file'
mapfile -t deploy_lines < <(head -c 8192 "$deploy_key_file" | tr -d '\r' | grep -v '^[[:space:]]*$' || true)
deploy_re='^ssh-ed25519 (AAAAC3NzaC1lZDI1NTE5[A-Za-z0-9+/]{48})( [^[:cntrl:]]*)?$'
if [[ "${#deploy_lines[@]}" -ne 1 || ! "${deploy_lines[0]}" =~ $deploy_re ]]; then
  die 'the deploy key file must hold exactly one ssh-ed25519 public key line'
fi
deploy_key="${BASH_REMATCH[1]}"

# The admin's keys: plain public-key lines only (an options prefix is not copied), comments dropped. Google's
# "SSH in browser" keys (comment `google-ssh`) expire and nobody holds their private half: they are skipped.
if [[ -z "$admin_key_file" ]]; then
  caller="${SUDO_USER:-}"
  [[ "$caller" =~ ^[a-z_][a-z0-9_-]*$ && "$caller" != root ]] ||
    die 'pass --admin-key-file: there is no account to copy the admin key from'
  caller_home="$(getent passwd "$caller" | cut -d: -f6)"
  admin_key_file="$caller_home/.ssh/authorized_keys"
fi
admin_keys=''
if [[ -f "$admin_key_file" && -r "$admin_key_file" ]]; then
  admin_keys="$(head -c 65536 "$admin_key_file" | tr -d '\r' |
    awk '$1 ~ /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521))$/ && $2 ~ /^[A-Za-z0-9+\/]+=*$/ && length($2) >= 60 && $3 !~ /^google-ssh/ { print $1 " " $2 }')"
fi
[[ -n "$admin_keys" ]] || die 'no usable public key for the admin account: pass --admin-key-file with one'

# write_file MODE PATH: stdin becomes PATH, in one step (a rename), with that mode.
write_file() {
  local mode="$1" path="$2" tmp="$2.new"
  cat >"$tmp"
  chmod "$mode" "$tmp"
  mv "$tmp" "$path"
}

# --- 1. Packages and Docker's repository ---
log 'step 1: packages and Docker'
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
packages=(ca-certificates curl gnupg git python3 postgresql-client fail2ban chrony unattended-upgrades)
apt-get update -q
apt-get install -y -q "${packages[@]}"

keyring="$ETC/apt/keyrings/docker.asc"
mkdir -p "$ETC/apt/keyrings" "$ETC/apt/sources.list.d"
chmod 755 "$ETC/apt/keyrings"
curl -fsSL --max-time 60 https://download.docker.com/linux/ubuntu/gpg -o "$keyring.new"
key_info="$(gpg --show-keys --with-colons "$keyring.new")"
fingerprint="$(awk -F: '$1 == "fpr" { print $10; exit }' <<<"$key_info")"
# Exactly one key in the file: a second one would be trusted by apt too (Signed-By takes the whole file).
if [[ "$fingerprint" != "$DOCKER_KEY_FINGERPRINT" || "$(grep -c '^pub:' <<<"$key_info")" -ne 1 ]]; then
  rm -f "$keyring.new"
  die 'the Docker repository key has an unexpected fingerprint or holds more than one key: refusing it'
fi
chmod 644 "$keyring.new"
mv "$keyring.new" "$keyring"
arch="$(dpkg --print-architecture)"
[[ "$arch" =~ ^[a-z0-9]+$ ]] || die 'cannot read the package architecture'
write_file 644 "$ETC/apt/sources.list.d/docker.sources" <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $codename
Components: stable
Architectures: $arch
Signed-By: /etc/apt/keyrings/docker.asc
EOF
apt-get update -q
apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker fail2ban chrony >/dev/null

compose_version="$(docker compose version --short)"
compose_version="${compose_version#v}"
if [[ "$(printf '%s\n%s\n' "$COMPOSE_MIN" "$compose_version" | sort -V | head -n 1)" != "$COMPOSE_MIN" ]]; then
  die "Docker Compose $COMPOSE_MIN or later is needed (the host has $compose_version); deploy.sh would refuse it"
fi

# /proc hides other users' processes (hidepid=2), so a secret briefly on a command line (upstream's key scripts) is
# not readable by another account. In /etc/fstab, so it survives a reboot, and applied now.
fstab="$ETC/fstab"
touch "$fstab"
status=0
kept="$(grep -aEv '^[[:space:]]*[^#[:space:]]+[[:space:]]+/proc[[:space:]]' "$fstab")" || status=$?
[[ "$status" -le 1 ]] || die 'cannot read /etc/fstab: refusing to rewrite it'
{ [[ -z "$kept" ]] || printf '%s\n' "$kept"; printf 'proc /proc proc defaults,hidepid=2 0 0\n'; } | write_file 644 "$fstab"
mount -o remount,hidepid=2 /proc

# --- 2. The two accounts ---
log 'step 2: accounts'
# adduser refuses a new user whose own group already exists ("The group `admin' already exists", found on Google's
# Ubuntu image on 21 Dec 2026), so for admin (a sudoer by design) it is told to use that group. For deploy a group that
# already exists is refused: it could carry rights (a sudoers line, other members) the group-name check below cannot see.
ensure_user() {
  if id "$1" >/dev/null 2>&1; then
    return 0
  elif getent group "$1" >/dev/null 2>&1; then
    [[ "$1" == admin ]] || die "a group $1 already exists, and $1 must have a group of its own: remove it by hand (groupdel $1) and run again"
    adduser --disabled-password --gecos '' --ingroup "$1" "$1" >/dev/null
  else
    adduser --disabled-password --gecos '' "$1" >/dev/null
  fi
}
ensure_user deploy
ensure_user admin
usermod -aG sudo admin
for group in $(id -nG deploy); do
  # Ubuntu's adduser also adds `users`, which grants nothing; any other group (sudo, docker, adm) is refused.
  [[ "$group" == deploy || "$group" == users ]] || die 'deploy must be in no group but its own (not sudo, not docker): remove it by hand and run again'
done

# put_keys USER: the authorized_keys of USER, from stdin: the directory 0700, the file 0600, USER's own.
put_keys() {
  local user="$1" dir="$HOME_DIR/$1/.ssh"
  # The account owns its own folders: root follows no symlink it could have planted there.
  [[ ! -L "$HOME_DIR/$user" && ! -L "$dir" && ! -L "$dir/authorized_keys" && ! -L "$dir/authorized_keys.new" ]] ||
    die "$dir or a file in it is a symbolic link: refusing to write through it"
  mkdir -p "$dir"
  chmod 700 "$dir"
  write_file 600 "$dir/authorized_keys"
  chown -R "$user:$user" "$dir"
}
# put_sudoers NAME LINE: one sudoers file, checked with visudo before it is put in place. A name with a dot
# is ignored by sudo, so the file is not live until the rename.
put_sudoers() {
  local tmp="$ETC/sudoers.d/$1.tmp"
  printf '%s\n' "$2" >"$tmp"
  chmod 440 "$tmp"
  if ! visudo -cf "$tmp" >/dev/null; then
    rm -f "$tmp"
    die "visudo refused the sudoers file $1"
  fi
  chown root:root "$tmp"
  mv "$tmp" "$ETC/sudoers.d/$1"
}
mkdir -p "$ETC/sudoers.d"
printf '%s\n' "$admin_keys" | put_keys admin
put_sudoers cousj-admin 'admin ALL=(ALL) NOPASSWD:ALL'

# --- 5. The layout and the root-owned scripts ---
log 'step 5: layout'
mkdir -p "$BIN_DIR" "$COUSJ_ROOT/data" "$COUSJ_ROOT/releases"
if [[ -L "$BIN_DIR" ]]; then
  # A deploy has made bin a link to its own copy of the host scripts (lib/host-install.sh, B16b): it keeps them current.
  log "$BIN_DIR is a link kept current by deploy.sh: not copying the scripts again"
else
  rm -rf "${BIN_DIR:?}/lib"
  cp -r "$SCRIPT_DIR/lib" "$BIN_DIR/lib"
  cp "$SCRIPT_DIR/deploy.sh" "$SCRIPT_DIR/dns-update.sh" "$BIN_DIR/"
  chmod 755 "$BIN_DIR/deploy.sh" "$BIN_DIR/dns-update.sh"
  chown -R root:root "$BIN_DIR"
  chmod -R go-w "$BIN_DIR"
fi

# --- 6. The deploy key: one line, one command, one sudoers entry ---
log 'step 6: deploy key'
# The nightly's reset key (demo-reset.sh allow-key) stays: only a line of exactly that shape is carried over, and
# never one with the deploy key or an admin key (the first line of a key wins, and admin has full sudo).
reset_keys=''
authorized="$HOME_DIR/deploy/.ssh/authorized_keys"
if [[ -f "$authorized" && ! -L "$authorized" ]]; then
  reset_keys="$(HELD="$deploy_key $admin_keys" awk -v forced="command=\"sudo -n $COUSJ_ROOT/bin/demo-reset.sh reset\",restrict ssh-ed25519 " \
    'index($0, forced) == 1 { key = substr($0, length(forced) + 1); if (key ~ /^[A-Za-z0-9+\/]+$/ && !index(ENVIRON["HELD"], key)) print }' \
    "$authorized")"
fi
{
  # shellcheck disable=SC2016 # $SSH_ORIGINAL_COMMAND is for sshd to expand, not for this script
  printf 'command="sudo -n %s/bin/deploy.sh \\"$SSH_ORIGINAL_COMMAND\\"",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 %s\n' \
    "$COUSJ_ROOT" "$deploy_key"
  [[ -z "$reset_keys" ]] || printf '%s\n' "$reset_keys"
} | put_keys deploy
put_sudoers cousj-deploy "deploy ALL=(root) NOPASSWD: $BIN_DIR/deploy.sh"

# --- The DuckDNS timer: the repository's own units (infra/systemd, the ones deploy.sh keeps current from then on) ---
log 'dns timer'
if [[ -L "$BIN_DIR" ]]; then
  log 'the DuckDNS units are kept current by deploy.sh: not installing them again'
else
  units="$ETC/systemd/system"
  mkdir -p "$units"
  for unit in cousj-dns-update.service cousj-dns-update.timer; do
    [[ -f "$SCRIPT_DIR/../systemd/$unit" && ! -L "$SCRIPT_DIR/../systemd/$unit" ]] ||
      die "infra/systemd/$unit is missing: run this script from a checkout of main"
    write_file 644 "$units/$unit" <"$SCRIPT_DIR/../systemd/$unit"
  done
  systemctl daemon-reload
  systemctl enable --now cousj-dns-update.timer >/dev/null
fi

# --- 3. SSH last: it is tested before the reload, and the session that runs this stays open ---
log 'step 3: ssh'
conf="$ETC/ssh/sshd_config.d/10-cousj.conf"
mkdir -p "$ETC/ssh/sshd_config.d"
[[ ! -e "$conf" ]] || cp -p "$conf" "$conf.previous"
write_file 644 "$conf" <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
AllowUsers deploy admin
EOF
if ! sshd -t; then
  if [[ -e "$conf.previous" ]]; then mv "$conf.previous" "$conf"; else rm -f "$conf"; fi
  die 'sshd refused the new settings: the old ones are back and nothing was reloaded'
fi
rm -f "$conf.previous"
systemctl reload ssh || systemctl reload sshd

log 'bootstrap-host: done. Keep this session open and, in a second terminal, sign in as admin (and check that'
log 'deploy gets no shell) before closing it. Next: the environment file of the host (runbook step 11), then dns-update.sh and preflight.sh.'
