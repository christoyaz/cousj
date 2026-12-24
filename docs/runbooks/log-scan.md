# Runbook: the nightly log search, `log-scan.sh` (B17, PT-LOG-01)

- **What it does:** searches the last 26 hours (a day, and room for a late start) of staging's logs (every container of the stack and Caddy's access
  log) for the values the database holds (e-mail addresses, names, longer messages and notes) and for test e-mail
  addresses, tokens and keys, Lebanese phone numbers and coordinates. It prints counts only, never a line of a log.
- **Sources:** design 08 §19.2; 09 §5.3 and §5.7; `infra/scripts/log-scan.sh`; `.github/workflows/nightly.yml`.
- **Who:** the student. Claude never runs it on the host and never sees the key.

## Once, to turn the nightly job on

**Before you start:** the sign-in service's log level change of B50 must be on `main` and deployed. Without it the
search goes red after any sign-in, and rightly so.

**The search stays off until the `host-audit.sh` change that allows the sudo line of step 3 is on the host.** Do not
add the key, the sudo line or the variable before: `host-audit.sh` would fail on that line.

Do this once `/opt/cousj/bin/log-scan.sh` exists (`ls -l /opt/cousj/bin/log-scan.sh`): the second deploy after the
script lands installs it, and it must be a deploy of a newer commit, not the same one again.

1. On your PC, in Git Bash, make a key used for nothing else: `ssh-keygen -t ed25519 -f cousj-log-scan -N '' -C cousj-log-scan`.
2. On the host, add one line to `/home/deploy/.ssh/authorized_keys`, ending with the whole content of `cousj-log-scan.pub`:
   `restrict,command="sudo -n /opt/cousj/bin/log-scan.sh" <content of cousj-log-scan.pub>`
3. On the host, `sudo visudo -f /etc/sudoers.d/cousj-log-scan` and add:
   `deploy ALL=(root) NOPASSWD: /opt/cousj/bin/log-scan.sh ""`
4. In GitHub, make the environment `staging-e2e` (deployment branch `main` only, no reviewer) with the secrets
   `STAGING_LOG_SCAN_SSH_KEY` (the private key of step 1), `STAGING_HOST` and `STAGING_KNOWN_HOSTS` (the values of
   `staging`). Then delete both key files from the PC.
5. Add the repository variable `STAGING_LOG_SCAN` with the value `on`, and start `nightly` by hand once.

**Running `bootstrap-host.sh` again rewrites `authorized_keys`:** repeat step 2 after it.

## By hand

`sudo /opt/cousj/bin/log-scan.sh`. It ends with `log-scan: 0 hits in N containers and the access log`.

## When it is red

- `<log>: <kind>: N line(s)`: read that log on the host (`sudo docker logs --since 26h <container>`, or
  `<COUSJ_DATA_DIR>/caddy/logs/access.log`), find the line, and fix what writes it. A red nightly on `main` stops the
  line (CLAUDE.md). Do not paste the line into the repository, an issue or a pull request.
- `no access log line`, `no container`, `no seeded value`, `could not be read`: the search did not run. It is not a
  pass. A deploy that runs at the same moment can cause it: run the job once more.

## What it does not cover yet

- A log of a container that a deploy has replaced is gone with it: the search sees what the running containers hold.
- PT-LOG-01 also names the database dump: it holds the members' names and messages by design, so it is not
  searched here (live positions are never stored, 02 DM-10).
