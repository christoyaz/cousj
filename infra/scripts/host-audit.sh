#!/usr/bin/env bash
# host-audit.sh (design 01 §5.4.3, AC-ARCH-16; B16a): checks the staging host's hardening. Run on the host by
# an administrator (sudo, since it reads sshd's effective settings). One PASS or FAIL line per control;
# exit 0 only when every control passes. The provider firewall (only 22, 80 and 443 in) is checked in the
# provider's console and recorded in B16c: nothing on the host can see it.
set -uo pipefail

failures=0
pass() { printf 'PASS %s\n' "$1"; }
fail() {
  printf 'FAIL %s\n' "$1"
  failures=$((failures + 1))
}
check() { # check DESCRIPTION COMMAND...: PASS when the command succeeds
  local what="$1"
  shift
  if "$@" >/dev/null 2>&1; then pass "$what"; else fail "$what"; fi
}

# SSH: keys only, no root, two named users (01 §5.4.3).
sshd_config="$(sshd -T 2>/dev/null)"
sshd_is() { grep -qix "$1 $2" <<<"$sshd_config"; }
check 'ssh: passwords off' sshd_is passwordauthentication no
check 'ssh: keyboard-interactive off' sshd_is kbdinteractiveauthentication no
check 'ssh: root login off' sshd_is permitrootlogin no
# sshd -T prints one `allowusers` line per name (OpenSSH 9.6), not the one line of the file: compare the set.
allowed_users_are_deploy_and_admin() {
  [[ "$(awk 'tolower($1) == "allowusers" { for (i = 2; i <= NF; i++) print $i }' <<<"$sshd_config" | sort | paste -sd' ')" == 'admin deploy' ]]
}
check 'ssh: only deploy and admin may sign in' allowed_users_are_deploy_and_admin
check 'fail2ban is running' systemctl is-active --quiet fail2ban
check 'chrony keeps the time' systemctl is-active --quiet chrony
check 'unattended-upgrades is on' systemctl is-enabled --quiet unattended-upgrades

# Docker publishes ports past ufw: only Caddy's 80 and 443 may listen beyond 127.0.0.1.
public_ports=''
arrow='->' # a variable, so that Semgrep's bash parser does not read > as a redirection
while IFS=$'\t' read -r name ports; do
  IFS=',' read -ra segments <<<"$ports"
  for segment in "${segments[@]}"; do
    segment="${segment# }"
    [[ "$segment" == *'->'* ]] || continue # exposed only, not published
    published="${segment%%"$arrow"*}"      # 0.0.0.0:80, [::]:443, 127.0.0.1:8000, 0.0.0.0:8080-8081
    address="${published%:*}"
    port="${published##*:}"
    [[ "$address" == 127.0.0.1 || "$address" == '[::1]' ]] && continue
    [[ "$name" == cousj-caddy-1 && "$port" =~ ^(80|443)$ && "$segment" == */tcp ]] && continue
    public_ports+="$name $segment; "
  done
done < <(docker ps --format '{{.Names}}{{"\t"}}{{.Ports}}')
if [[ -z "$public_ports" ]]; then pass 'docker: no public port but 80 and 443'; else fail "docker: public ports: $public_ports"; fi
unrotated="$(docker ps -q | xargs -r docker inspect --format \
  '{{.Name}} {{.HostConfig.LogConfig.Type}} {{index .HostConfig.LogConfig.Config "max-size"}}' |
  grep -v ' json-file 10m$' || true)"
if [[ -z "$unrotated" ]]; then pass 'docker: every container logs to json-file, 10m per file'; else fail "docker: unrotated logs: $(tr '\n' ' ' <<<"$unrotated")"; fi

# No load generator, burner or miner: the host does real work only (01 §5.4.6, AC-ARCH-16).
burners="$(ps -eo comm= | grep -iE '^(stress|stress-ng|lookbusy|xmrig|cpuminer|minerd|neverIdle)' || true)"
if [[ -z "$burners" ]]; then pass 'no load-generator process'; else fail "load generator running: $burners"; fi

# What sudo sets for deploy's commands: the lines of Ubuntu 24.04's own /etc/sudoers and no other. secure_path must
# be there, with system folders only. A line or a setting this does not know fails: read it, then decide.
sudo_settings_of_deploy_are_stock() {
  local listing line entry entries='' seen_path=''
  local dir='(/usr/local/s?bin|/usr/s?bin|/s?bin|/snap/bin)'
  local safe_path="^secure_path=$dir(\\\\:$dir)*\$"
  listing="$(LC_ALL=C sudo -l -U deploy 2>/dev/null)" || return 1
  [[ "$listing" == *'may run the following'* ]] || return 1
  while IFS= read -r line; do
    case "$line" in
      *'may run the following'*) break ;;
      '' | 'Matching Defaults entries for deploy on '*:) ;;
      '    '*) entries+="${line#    }, " ;;
      *) return 1 ;;
    esac
  done <<<"$listing"
  while [[ -n "$entries" ]]; do
    entry="${entries%%, *}"
    entries="${entries#*, }"
    case "$entry" in
      env_reset | mail_badpass | use_pty) ;;
      secure_path=*)
        [[ "$entry" =~ $safe_path ]] || return 1
        seen_path=1
        ;;
      *) return 1 ;;
    esac
  done
  [[ -n "$seen_path" ]]
}
check 'sudo settings for deploy are the stock ones' sudo_settings_of_deploy_are_stock

# The environment file: root only (01 §5.4.2).
env_file="${COUSJ_ENV_FILE:-/opt/cousj/.env}"
check 'the environment file is root:root 0600' bash -c "[[ \$(stat -c '%U:%G %a' '$env_file') == 'root:root 600' ]]"

# The deploy user runs root-owned scripts through sudo: deploy.sh (docs/runbooks/staging-host.md) and, once the
# nightly log search is on, log-scan.sh with no argument (docs/runbooks/log-scan.md). Where the nightly reset has its
# key, also `demo-reset.sh reset` (docs/runbooks/demo-reset.md). Nothing else.
bin_dir="${COUSJ_BIN_DIR:-/opt/cousj/bin}"
# bin is a link to the current script folder (B16b), so find follows the one on its command line (-H).
writable="$(find -H "$bin_dir" \( ! -user root -o -perm /022 \) -print 2>/dev/null || echo "$bin_dir")"
if [[ -z "$writable" ]]; then pass "$bin_dir is root's and no one else can write to it"; else fail "writable by others or not root's: $(tr '\n' ' ' <<<"$writable")"; fi
check 'deploy is not in the docker group' bash -c '! id -nG deploy | tr " " "\n" | grep -qx docker'
sudo_rules_of_deploy_are_known() {
  local rules deploy_rule search_rule reset_rule
  rules="$(sudo -l -U deploy 2>/dev/null | sed -n '/may run the following/,$p' | tail -n +2 | tr -s ' ' | LC_ALL=C sort)"
  deploy_rule=" (root) NOPASSWD: $bin_dir/deploy.sh"
  search_rule=" (root) NOPASSWD: $bin_dir/log-scan.sh \"\""
  reset_rule=" (root) NOPASSWD: $bin_dir/demo-reset.sh reset"
  # Each extra rule may be there or not. Sorted in the C locale, demo-reset.sh comes before deploy.sh.
  [[ "$rules" == "$deploy_rule" || "$rules" == "$deploy_rule"$'\n'"$search_rule" ||
    "$rules" == "$reset_rule"$'\n'"$deploy_rule" ||
    "$rules" == "$reset_rule"$'\n'"$deploy_rule"$'\n'"$search_rule" ]]
}
check 'sudo lets deploy run deploy.sh, log-scan.sh and the demo reset only' sudo_rules_of_deploy_are_known

if [[ "$failures" -gt 0 ]]; then
  printf 'host-audit: %d control(s) failed\n' "$failures"
  exit 1
fi
printf 'host-audit: OK\n'
