# 02 · Server preparation

> Sources: design 01 §5.4.2, §5.4.3 (the hardening that `host-audit.sh` checks), §5.5 (production at USJ); `infra/scripts/bootstrap-host.sh`, `infra/scripts/host-audit.sh`; the staging runbook `docs/runbooks/staging-host.md` (the same steps, walked on the staging VM). 09 §9.2 names no design section. Written at: B52 (core draft), B108 (final, proven by the DG rehearsal).

**Draft status.** The steps below are written from the staging host's runbook and scripts. They are walked on the staging VM at B16c and on a fresh host at the DG rehearsal (B108); until then a line marked UNVERIFIED has no run behind it.

## What this chapter does

It takes a bare Linux server to a host that is ready for the first deployment (chapter 06a): packages, two accounts, SSH locked down, the folder layout, and the one audit command that proves it. It stops before any CoUSJ container runs. Secrets are chapter 03, TLS is chapter 04, sizing is chapter 01.

**Who does what.** CoUSJ delivers the scripts, the compose files and this guide. STI decides the hypervisor, the operating system, the network zone, the certificates, the monitoring and the backup target (design 01 §5.5, open question OQ-4). Where STI's standard differs from a line below, STI records the difference in the go-live checklist (chapter 12); the controls of the hardening table below are the part that must hold.

## What the host needs

| Need              | Setting                                                                                                                                                                                                                                                                                                                                                              |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Operating system  | Ubuntu 24.04 LTS (the version the scripts and the staging host use). The bootstrap script refuses any other system (`Ubuntu 24.04 only`). If STI standardises on another one, the packages and hardening below are the specification, and the script is adapted by a pull request.                                                                                   |
| Size              | Chapter 01 and design 01 §5.5: for the pilot, one VM of about 8 vCPU, 32 GB and 250 GB of SSD (an estimate, not a measurement).                                                                                                                                                                                                                                      |
| Docker            | Docker Engine and the Compose plugin from Docker's own apt repository (not the distribution's package). Compose 2.24.4 or later: the compose files use `include:` with a list of paths and the `!override` and `!reset` tags, and the scripts refuse an older Compose (the floor is enforced by `bootstrap-host.sh`; that older versions really fail is UNVERIFIED). |
| Other packages    | `ca-certificates curl gnupg git python3 postgresql-client fail2ban chrony unattended-upgrades`.                                                                                                                                                                                                                                                                      |
| Inbound network   | 22 (SSH), 80 and 443 only, opened in the provider's or STI's firewall. In production, public traffic reaches the host through USJ's WAF (chapter 14), and Caddy trusts only the WAF's addresses (`TRUSTED_PROXY_CIDRS`).                                                                                                                                             |
| Outbound network  | The allow-list of design 01 §5.5: the Microsoft sign-in host, `exp.host` (push), the backup target, and `download.geofabrik.de` (the monthly map-data refresh), plus the hosts of any extra STI turns on. Everything else can stay closed.                                                                                                                           |
| Identity services | The production host never runs the `idp-dev` (Keycloak) or `mockwallet` profiles (`preflight.sh` refuses both; design 01 mentions a `WALLET_ALLOW_MOCK` exception that is not built); sign-in is USJ's own identity provider (chapter 05).                                                                                                                           |

## The two accounts

| Account  | Purpose                               | Rules                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin`  | The person who operates the host.     | In the `sudo` group; signs in with an SSH key only; has no password.                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `deploy` | The account that GitHub Actions uses. | In no privileged group: not `sudo`, not `docker`. Its key line in `authorized_keys` carries a forced command, `sudo -n /opt/cousj/bin/deploy.sh "$SSH_ORIGINAL_COMMAND"`, with no port, agent or X11 forwarding and no terminal. One sudoers file lets it run `/opt/cousj/bin/deploy.sh` as root. On staging two further key lines and rules are optional: one for the nightly log search (`docs/runbooks/log-scan.md`), one that runs `demo-reset.sh reset` and nothing else (`docs/runbooks/demo-reset.md`). |

The private half of the deploy key is stored only where the deployment workflow reads it (chapter 03) and is deleted from the machine that made it. The public half is the only part that touches the host.

## Steps

1. **Install the OS and confirm the clock.** A fresh Ubuntu 24.04 LTS. `chrony` keeps the time; containers run in UTC and the application converts to Asia/Beirut itself (design 03 §1.5).
2. **Open the firewall** as in the table above, in the provider's console or STI's firewall. Docker publishes ports past the host's own firewall (`ufw`), so the host-side control is the audit in step 5, not a `ufw` rule.
3. **Make two key pairs** away from the host: one for `deploy`, one for `admin` (a passphrase on the second). The `deploy` key must be an Ed25519 key (`ssh-keygen -t ed25519`) and its public file must hold exactly that one `ssh-ed25519` line: the bootstrap refuses an RSA or ECDSA key there. Copy only the two public files to the host.
4. **Get the code** on the host, then **run the bootstrap** from that checkout of the `main` branch, as root. It is safe to run again. `git` comes first (`sudo apt-get update && sudo apt-get install -y git`, if the image lacks it):

   ```
   git clone https://github.com/christoyaz/cousj.git ~/cousj && cd ~/cousj
   sudo infra/scripts/bootstrap-host.sh --deploy-key-file ~/cousj-deploy.pub --admin-key-file ~/cousj-admin.pub
   ```

   In order it: checks the keys it was given before changing anything (it stops if `admin` would be left without a usable key; the deploy key must be one `ssh-ed25519` line); installs the packages and Docker's repository (it accepts Docker's signing key only with Docker's published fingerprint); mounts `/proc` with `hidepid=2` so other accounts cannot read a secret that is briefly on a command line; creates the two accounts; creates `/opt/cousj` and installs the root-owned host scripts; writes the deploy key line and the sudoers file (checked with `visudo`); installs the DNS timer on every host (**useful on staging only**: it updates a DuckDNS name and would fail every 5 minutes on a production host, where STI's own DNS applies; STI removes `cousj-dns-update.timer`, and a deploy installs it again until the script's list is changed in a pull request, UNVERIFIED); and sets SSH last. It never writes `/opt/cousj/.env`, never reads it and prints no value. It stops before changing SSH if `admin` would have no key.

   **Keep the first session open** until you have signed in as `admin` from a second terminal: after the run, only `deploy` and `admin` may sign in.

5. **Run the audit** as an administrator: `sudo infra/scripts/host-audit.sh`. It prints one `PASS` or `FAIL` line per control and ends with `host-audit: OK` only when every control passes. A `FAIL` line names the control. Fix it and run the audit again. **On a new host, one control cannot pass yet:** `the environment file is root:root 0600` fails until chapter 03 has created `/opt/cousj/.env`, so run the audit again after chapter 03 and expect `host-audit: OK` only then. After the first deploy, run the release's own copy, `sudo /opt/cousj/current/infra/scripts/host-audit.sh`: the audit is not among the scripts copied to `/opt/cousj/bin`.
6. **Check the provider firewall by hand.** The audit cannot see it. Record in the go-live checklist (chapter 12) that only 22, 80 and 443 reach the host.
7. **Next:** secrets and the host's environment file (chapter 03), then the first deployment (chapter 06a).

## The hardening the audit checks

| Control                | Setting                                                                                                                                                                                                                                                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SSH                    | Keys only (`PasswordAuthentication no`, `KbdInteractiveAuthentication no`), no root login, `AllowUsers deploy admin`. The settings live in `/etc/ssh/sshd_config.d/10-cousj.conf` and are tested with `sshd -t` before the reload.                                                                                     |
| Brute-force protection | `fail2ban` is running.                                                                                                                                                                                                                                                                                                 |
| Time                   | `chrony` is running.                                                                                                                                                                                                                                                                                                   |
| Security updates       | `unattended-upgrades` is enabled.                                                                                                                                                                                                                                                                                      |
| Sudo settings          | Only the `Defaults` lines of Ubuntu 24.04's own `/etc/sudoers` apply to `deploy`, with system folders in `secure_path`.                                                                                                                                                                                                |
| Docker ports           | Every published port binds `127.0.0.1`, except Caddy's 80 and 443. Docker bypasses `ufw`, so the audit fails on any other public binding. (The design also says Studio, the Keycloak admin page, the pooler and Postgres are reached only through an `ssh -L` tunnel; the audit checks the bindings, not the tunnels.) |
| Container logs         | Every container logs to the `json-file` driver with `max-size=10m` (design 01 §5.4.3 also sets five files, about 14 days at staging volume; the audit checks the size).                                                                                                                                                |
| No load generator      | The audit fails on a known burner or mining process: the host does real work only.                                                                                                                                                                                                                                     |
| The environment file   | `/opt/cousj/.env` is owned by `root:root` with mode `0600`.                                                                                                                                                                                                                                                            |
| The host scripts       | `/opt/cousj/bin` is root's and no one else can write to it.                                                                                                                                                                                                                                                            |
| The deploy account     | `deploy` is not in the `docker` group, and `sudo -l` for `deploy` lists `/opt/cousj/bin/deploy.sh`, `log-scan.sh ""` once the nightly log search is on, and `/opt/cousj/bin/demo-reset.sh reset` where the nightly has its key: nothing else.                                                                          |
| The provider firewall  | Not checked by the script: step 6 above.                                                                                                                                                                                                                                                                               |

## The layout

```
/opt/cousj/
├─ releases/<git-sha>/        a release's checkout
├─ current -> releases/<sha>  swapped by deploy.sh
├─ bin -> bin-releases/<sha>  the host scripts, kept current by each deploy
├─ .env                       root:root 0600
├─ data/                      database, storage files, map data, certificates
└─ backups/                   local staging area; the backup job sends it off the host
```

Design 01 §5.4.2 has the full tree.

## Verification

- `sudo infra/scripts/host-audit.sh` ends with `host-audit: OK` (after chapter 03 has made the environment file, step 5).
- From a second terminal, `ssh -i <admin key> admin@<host>` works, and a password login and a root login are refused.
- `docker compose version` prints 2.24.4 or later.

## Rollback

The bootstrap changes no CoUSJ data. It stops, and says why, for example in these cases (the list is not complete: it also stops when it is not run as root on Ubuntu 24.04, or when a file it must read is unreadable or a link): the deploy key file is not one Ed25519 line; `admin` would have no usable key (before any change); the Docker repository key has an unexpected fingerprint (after the base packages are installed, before Docker's); Docker Compose, once installed, is older than 2.24.4; a group called `deploy` already exists, or `deploy` ended up in a group other than its own (remove it by hand, then run again); or `sshd -t` refuses the new settings, in which case the old SSH settings are put back and nothing is reloaded. If a bad key locks you out, use your provider's or hypervisor's console to reach the host, put the right public key in `/home/admin/.ssh/authorized_keys`, and run the bootstrap again; never loosen the SSH settings to get back in. To rebuild, make a new host and run the bootstrap again; restore the data from a backup (chapter 09).

## Differences from the staging host

Staging is a Google Cloud free-trial VM (Ubuntu 24.04, x86_64, one VM, a free DuckDNS name; ADR 0017) with the Keycloak sign-in profile on. Production differs (design 01 §5.5) in its size, USJ's identity provider, STI's certificates behind USJ's WAF, and the production backup design of chapter 09.
