# 09 · Troubleshooting

> Sources: design 01 §5.2.1 (the WSL memory cap), §5.2.3 (the single issuer host and the router DNS-rebinding fallback); `tools/checks/memory-check.ts`, `tools/doctor.ts`, `tools/keycloak/auth-gucs.ts`, `tools/realtime/tenant.ts`, `tools/seed/demo-reset.ts`, `tools/e2e-console.ts`; `infra/compose/docker-compose.dev.yml`; `supabase/config.toml`; `.gitattributes`; chapters 01 to 04 and 07, on `main`, Fri 18 Dec 2026. Written at: B52 (draft), B107 (complete: every stumble of the stranger test fixed in the IG).

**Draft status.** Every row below comes from reading the scripts, the compose file and the design. The unresolved name of section 9.3 (symptom B) was met and cured in a run, and symptom A's allow-list reset was seen and put right (no refused sign-in was observed) (a Linux cloud machine, Wed 23 Dec 2026, [the Linux transcript](transcript-linux-cloud-2026-12-23.md)); no other failure was provoked. Where a cause is general knowledge about Docker, WSL or a router rather than something the repository proves, the row says so (UNVERIFIED). B107's stranger test will replace guesses with what a first-time reader really hits.

Start here whatever the symptom:

```text
pnpm dev:doctor
docker ps
```

`pnpm dev:doctor` reads the toolchain (chapter 01; off Windows two of its lines always fail). `docker ps` shows what really runs: a healthy local stack has containers whose names begin with `supabase_` (for instance `supabase_db_cousj` and `supabase_auth_cousj`, the two names the repository's own scripts use) and the Keycloak container of the sidecar compose file.

## 9.1 Not enough memory (and the WSL cap)

**Symptom.** `pnpm dev:up` hangs or ends with a container that exited; an emulator or `pnpm verify` is killed; the whole machine slows down. The memory check's own header says that before it existed a start-up "ran out with 0.5 GB free, and each failure took 15 to 40 minutes to show".

**Check.**

```text
pnpm mem
```

It prints the free memory and what holds it, and whether each job fits: about 4 GB free for the stack (`pnpm dev:up`), 2 GB for `pnpm verify:fast`, 6 GB for `pnpm verify`, 4 GB for an Android emulator. Only the stack's figure was measured; the others are starting values (chapter 01, section 1.1). `pnpm dev:up:checked` runs this check and then starts the stack, and refuses when memory is short; `--force`, or `COUSJ_MEMORY_CHECK=off`, starts it anyway.

**Fix.**

- Close what you do not need, then run `pnpm mem` again. Start only one heavy thing at a time: the stack **or** an emulator **or** `pnpm verify`.
- **On Windows, Docker runs inside WSL2**, and WSL2 takes only the memory `%UserProfile%\.wslconfig` allows. The design's file is `memory=8GB`, `processors=4`, `swap=4GB` (design 01 §5.2.1); the project's own working machine uses a 4 GB cap, which is enough for one stack and nothing else. A change to `.wslconfig` takes effect after WSL is shut down and started again (`wsl --shutdown` in PowerShell, then reopen your distro and Docker); that is how WSL2 works in general, UNVERIFIED for this repository.
- Stop the stack when you are done with it (`pnpm dev:down`) so it does not hold its 4 GB.

## 9.2 A port is already in use

**Symptom.** `supabase start`, the sidecar compose file, Vite or `pnpm e2e:console` fails with "address already in use" or "port is already allocated".

The local run uses these ports on the machine (from `supabase/config.toml`, the compose file and the scripts):

| Port  | Used by                                                               |
| ----- | --------------------------------------------------------------------- |
| 54321 | the API gateway (REST, Auth, Realtime, Functions)                     |
| 54322 | PostgreSQL                                                            |
| 54320 | the database CLI's shadow database (`shadow_port`)                    |
| 54323 | Studio                                                                |
| 54324 | the e-mail catcher                                                    |
| 8083  | the Edge runtime's inspector (`inspector_port`)                       |
| 8080  | Keycloak                                                              |
| 8088  | the Caddy of `pnpm e2e:console` (chapter 07)                          |
| 5173  | the console's dev server (Vite moves to the next free port by itself) |
| 8081  | Metro, the app's bundler (chapter 06)                                 |

The connection pooler's port 54329 is configured but the pooler is switched off locally (`[db.pooler] enabled = false`), so it is not used. The doctor does not check ports yet (its own header calls it a stub; design 01 §5.2.5 says it should: NOT BUILT).

**Find who holds a port.**

- Linux or macOS: `ss -ltnp | grep :8080` (Linux, from the `iproute2` package, which a minimal system may not have) or `lsof -iTCP:8080 -sTCP:LISTEN` (macOS, Linux).
- Windows PowerShell: `Get-NetTCPConnection -LocalPort 8080 | Select-Object OwningProcess` and then `Get-Process -Id <that number>`. Inside WSL, use the Linux command.

**Fix.** Stop the other program, or, when it is an earlier CoUSJ stack, `pnpm dev:down`. A second Supabase project on the same machine uses the same default ports: stop it first (`supabase stop --project-id <its id>`). Do not use `supabase stop --all`, which stops every project on the machine, yours or not. The ports are fixed in `supabase/config.toml` and the compose file; changing them is possible but then every address in these chapters changes too, so prefer freeing the port.

## 9.3 Sign-in refuses everyone, or the identity host does not resolve

CoUSJ's local sign-in has **one issuer URL** that three parties must all see identically: the browser or phone, GoTrue inside Docker, and Keycloak. Locally that URL is `http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev` (design 01 §5.2.3; `supabase/config.toml` and `docker-compose.dev.yml` both hard-code it). `sslip.io` is a public DNS service that answers any name of the form `<something>.<a.b.c.d>.sslip.io` with the address `a.b.c.d`, so this name should resolve to `127.0.0.1` on your machine, and nothing has to be edited.

**Symptom A: every sign-in is refused right after a reset.** Cause: `pnpm db:reset` (and `supabase db reset`) drops the three database settings the sign-in hooks read, and `pnpm dev:up` sets them again. **Fix:** `pnpm dev:up`; the doctor's line "local sign-in allow-lists" says `ok` when they are set (chapter 03, section 3.7; chapter 04, section 4.5). `pnpm demo:reset --target local` already puts them back.

**Symptom B: the name does not resolve** (`pnpm idp:test` says `getaddrinfo ENOTFOUND`, although `pnpm dev:up` succeeded). Test it:

```text
nslookup idp.127.0.0.1.sslip.io
```

The answer should contain `127.0.0.1`. A minimal Linux system has no `nslookup`; `getent hosts idp.127.0.0.1.sslip.io` asks the same question, and prints nothing when the name does not resolve. If it says the name does not exist, or gives another address, there are two usual causes:

- **No internet, or a blocked DNS service.** `sslip.io` is answered by the public internet; a machine that is offline, or whose network blocks it, cannot resolve it.
- **A router with DNS-rebinding protection** (design 01 §5.2.3, `[I]`). Many routers throw away a public name's answer when it points to a private or loopback address, which is exactly what `sslip.io` returns. Design 01 names the cause but not an as-built cure.

**What to try, in order** (only step 2 was run, on Linux; the others are UNVERIFIED):

1. Ask a public DNS resolver directly: `nslookup idp.127.0.0.1.sslip.io 1.1.1.1`. If that answers `127.0.0.1`, point your machine's (or only your Wi-Fi's) DNS at that resolver. This avoids the router's filter. Changing a network setting is a machine setting you own; do it only on a machine you administer.
2. Or write the two names in your machine's hosts file, both to `127.0.0.1`: `idp.127.0.0.1.sslip.io` and `api.127.0.0.1.sslip.io` (the second is the callback host, `GOTRUE_CALLBACK_URL`, which `supabase/config.toml` reads from the environment). On Windows the file is `C:\Windows\System32\drivers\etc\hosts` (edit it as administrator); on Linux and macOS `/etc/hosts`. Containers need no entry: the compose file gives the Keycloak container the network alias `idp.127.0.0.1.sslip.io` on the stack's Docker network, so GoTrue reaches it by name. Remove the two lines when you clean up (chapter 10). This works only for a browser on the same machine; a phone or an emulator reaches the PC under another name and is chapter 06's business (section 6.8 for a phone on the Wi-Fi).
3. For a phone on the Wi-Fi, chapter 06, section 6.8 sets the address in `COUSJ_LAN_IP`, and the containers reach Keycloak by a network alias, so they need no public DNS. The design's other fallback for a router that blocks the names, USB `adb reverse` for ports 54321, 8080 and 8088 with names ending in `127-0-0-1.sslip.io` and an `extra_hosts` line on the auth container, is **NOT BUILT as a setting**: no file of the repository carries the dashed names or the `extra_hosts` line. A phone on a USB cable with the default names and `adb reverse` (chapter 06, section 6.5) is the way round a blocking router.

**Symptom C: the names resolve and sign-in still fails.** Run the end-to-end proof, which signs every fictitious persona in through Keycloak and GoTrue and checks the claims:

```text
pnpm idp:test
```

It sets the allow-lists first. A failure here, with Keycloak healthy, usually means the issuer seen by GoTrue differs from the one the browser sees: check that the stack was started with `pnpm dev:up` and not a bare `supabase start`, which leaves GoTrue the literal text `env(KEYCLOAK_ISSUER_URL)`: `node tools/dev/lan-env.ts --check` says which, and `pnpm dev:up` runs it. `tools/dev/lan-env.ts` sets `KC_HOSTNAME`, `KEYCLOAK_ISSUER_URL` and `GOTRUE_CALLBACK_URL` from one variable, `COUSJ_LAN_IP` (chapter 06, section 6.8); do not set the three yourself. If the stack was started for one address and `pnpm idp:test` runs for another, start `pnpm dev:down` and `pnpm dev:up` again, and run the suite as `node tools/dev/lan-env.ts pnpm idp:test`.

## 9.4 Keycloak is slow, or never becomes healthy

`pnpm dev:up` runs `docker compose … up -d --wait`, so it waits until Keycloak's health check passes. The check allows a 20 s start period and then 36 tries 5 s apart (about 200 s in all), and Keycloak's heap is capped at 512 MB. Keycloak imports the realm at every start, because its data lives in memory (`start-dev --import-realm`).

- A slow first start is normal on a small machine; a failure after the 200 s is not. Read its log: `docker compose -f infra/compose/docker-compose.dev.yml logs keycloak`.
- A Keycloak that exits at once is usually the memory of section 9.1 (UNVERIFIED).
- The image comes from `quay.io`. A machine that cannot reach that registry cannot pull it (first start only).
- If the sidecar says the network `supabase_network_cousj` does not exist, Supabase was not started first. The compose file declares that network as external and the Supabase CLI creates it; run `pnpm dev:up`, which starts them in the right order, rather than the compose command alone.

## 9.5 `pnpm dev:up` stops in the middle

The five steps (chapter 04, section 4.2) stop at the first failure, so the last line you saw tells you which one:

| It stopped at                                                   | Likely cause and fix                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `supabase start`                                                | Docker is not running (the doctor's "Docker engine running" line), a port is taken (9.2), memory (9.1), or the images cannot be pulled (offline or a blocked registry). On Linux your user may lack the right to talk to Docker without `sudo` (chapter 01, section 1.4). |
| `docker compose … up -d --wait`                                 | Keycloak (9.4).                                                                                                                                                                                                                                                           |
| `lan-env.ts --check`                                            | GoTrue or Keycloak was started for another address: `pnpm dev:down`, then `pnpm dev:up`.                                                                                                                                                                                  |
| `auth-gucs.ts` — "GoTrue did not come back within 60 s"         | The sign-in service did not restart in time: `docker ps` for `supabase_auth_cousj`, then `docker logs supabase_auth_cousj`; usually memory. Run `pnpm dev:up` again; the script does nothing for what is already set.                                                     |
| `tenant.ts` — "Realtime still accepts a public join after 90 s" | The Realtime tenant is not private-only yet, or Realtime is unhealthy: wait a minute and run `node tools/realtime/tenant.ts` again; if it repeats, `pnpm dev:down` and `pnpm dev:up`. The tenant cache lasts up to 30 s (the script's own comment).                       |

## 9.6 Line endings

The repository forces Unix line endings: `.gitattributes` says `* text=auto eol=lf`, and Prettier's `endOfLine` is `lf`. A normal `git clone` therefore gives you LF files on Windows too, whatever your Git setting.

**Symptom.** `bad interpreter` or `env: 'sh\r': No such file or directory` from a script or a Git hook, a formatting check that fails on every line, or a Linux container that cannot read a file you edited on Windows. Cause: a file got Windows line endings (CRLF), for example from a ZIP download of the repository instead of a clone, a copy made by hand, or an editor set to save CRLF. This is the usual cause of such messages in general; it was not reproduced here (UNVERIFIED).

**Fix.**

- Prefer a fresh `git clone` (chapter 02) over copying files.
- Set your editor to save LF in this folder.
- To convert a tracked file that Git thinks is unchanged, check it out again: `git restore --worktree -- <path>` rewrites it with LF, **and throws away any edit you made to that file**, so use it only on a file you have not changed on purpose.

## 9.7 After a reset, the app or the console shows no data

`pnpm db:reset` rebuilds the database from the migrations and the base seed only: the demo people and trips are gone, and the sign-in and Realtime settings with them. The remedy is `pnpm demo:reset --target local` (chapter 05), which does the reset, puts the two settings back and loads the demo data. Each of its three commands has a time limit (5, 3 and 3 minutes) and the load a fourth (2 minutes: `tools/seed/demo-reset.ts`); the script stops with a message naming the step that ran out for the three commands; when the load runs out, Node's own timeout error (`ETIMEDOUT`) ends the run without naming the step. It refuses any target but `local`.

## 9.8 The git hooks stop a commit or a push

Only if you commit or push (chapter 02, section 2.2). `pre-commit` needs `gitleaks` on the `PATH` (it prints "gitleaks is not installed" otherwise; chapter 01, section 1.2 says how to get it on Windows). `pre-push` runs the quick check and can take up to ten minutes; do not interrupt it. Never bypass a hook with `--no-verify`: the repository's rules forbid it (`CLAUDE.md`).

## 9.9 What to send when you ask for help

Not the contents of an environment file, a token or a key. Send: the command you ran, the **last 30 lines** of its output, the output of `pnpm dev:doctor`, and, for a container, the output of `docker ps` and `docker logs <container name> --tail 50`. If a line shows an address, an e-mail or a token, remove it first.
