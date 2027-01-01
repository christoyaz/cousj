# 10 · Clean up

> Sources: design 01 §5.2.5 (`pnpm dev:down`); the root `package.json` scripts `dev:down`, `db:reset` and `setup:tools`; `supabase stop --help` (CLI 3.4.0); `infra/compose/docker-compose.dev.yml`; `tools/ci/fetch-tool.ts` (`sharedToolDir`, `toolsBinDir`); `tools/e2e-console.ts`; `.gitignore`; chapters 02 to 04, 07 and 09, on `main`, Fri 18 Dec 2026. Written at: B52 (draft), B107 (complete).

**Draft status.** Written from the scripts and the CLI's help text; `pnpm dev:down`, `supabase stop --no-backup`, `docker system df` and one `docker rmi` were run on a Linux cloud machine on Wed 23 Dec 2026 ([the Linux transcript](transcript-linux-cloud-2026-12-23.md)). Everything here is local to your machine: the local run needs no account and creates nothing at an outside service. The one thing it sends by default is the Supabase CLI's usage report, which chapter 02 (section 2.2) turns off.

**Take care on a shared machine.** Docker, the Playwright browsers and the tool folders are shared with your other projects. Remove only what the lists below name, and look before you delete: `docker system prune` and similar commands remove other projects' leftovers too.

## 10.1 Stop (the everyday case)

```text
pnpm dev:down
```

It stops the sidecar compose project (Keycloak, and the routing server if you started it), then the Supabase stack (`docker compose … down` and `supabase stop`). This frees the memory (about 4 GB, chapter 01) and the ports of chapter 09, section 9.2. It **keeps the database**: the Supabase CLI keeps its data volumes after a plain stop, so `pnpm dev:up` brings back the same schema and the same rows (chapter 04, section 4.5). Keycloak keeps nothing: its data lives in memory and the realm is imported again at each start.

Also stop what you started in other terminals, each by its own window: the console's dev server (`pnpm console:dev`) and Metro (`pnpm mobile:dev`) end with Ctrl+C. Stop only your own processes. `pnpm e2e:console` removes its Caddy container itself when the tests end; if it was killed half-way, `docker rm --force cousj-console-e2e` removes the leftover.

## 10.2 Start again from nothing

To keep the stack but empty its data, rebuild it:

```text
pnpm db:reset
pnpm dev:up
```

(`pnpm demo:reset --target local` does both and loads the demo data; chapter 05.) `db:reset` rebuilds the database from the migrations; it drops the sign-in settings and the Realtime tenant, which is why `pnpm dev:up` follows it.

To also **delete the database's data volumes**, stop the stack with the CLI's own flag. `supabase stop --help` says `--no-backup` "deletes all data volumes after stopping":

```text
pnpm dev:down
pnpm exec supabase stop --no-backup
```

Only the volumes of this project (project id `cousj`) go. The second command removes the volumes although the first has already stopped the stack (seen in the run of Wed 23 Dec 2026); `docker volume ls` then lists none ending in `_cousj`. Nothing is recoverable afterwards: the data was the fictitious demo data and whatever you added by hand.

## 10.3 Docker images

The first start pulled the images of the Supabase stack, Keycloak (pinned by digest in `infra/compose/images.lock`) and, if you ran `pnpm dev:routing`, the OSRM image. They stay on disk after a stop, which makes the next start fast. To see what holds the space:

```text
docker images
docker system df
```

Remove the images **by name**, after reading the list, with `docker rmi <image>`; an image another container uses is refused, which is the safe outcome. Do not run `docker system prune -a` on a machine that has other Docker projects. How much this frees was not measured (UNVERIFIED).

## 10.4 Files the guide made on your machine

| What                                                                              | Where                                                                                                                                                           | How to remove                                                                                                                                                        |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Your environment files (public local values only)                                 | `apps/console/.env`, `apps/mobile/.env` if you made them                                                                                                        | delete them; Git ignores every `.env` and never sees them (chapter 03)                                                                                               |
| The generated Android project (chapter 06, section 6.4)                           | `apps/mobile/android/` (a generated folder; Git ignores it)                                                                                                     | delete the folder; the next `pnpm android:device` generates it again, and you must delete it anyway before switching between the development app and a staging build |
| The built console                                                                 | `apps/console/dist/`                                                                                                                                            | delete the folder; `pnpm console:build` makes it again                                                                                                               |
| The pinned tool binaries (gitleaks, actionlint, zizmor, Trivy, osv-scanner, Deno) | one folder per user, `~/.cache/cousj-tools/<tool>/<version>`, or the folder `COUSJ_TOOLS_DIR` names; also `node_modules/.cache/tools/bin` inside the repository | delete the folders; `pnpm setup:tools` installs them again. `pre-commit` needs gitleaks on the `PATH`, so keep it if you still commit                                |
| Dependencies                                                                      | `node_modules/` in the repository, and pnpm's global store                                                                                                      | delete `node_modules/`; the global store is shared by every pnpm project, so leave it unless you want the space (`pnpm store path` prints where it is)               |
| Playwright's browsers (only if you ran `playwright install`, chapter 07)          | Playwright's own cache in your user folder (on Linux `~/.cache/ms-playwright`)                                                                                  | delete the folder, or run Playwright's own removal; other projects that use Playwright share this cache                                                              |
| The LAN address variable for a phone on the Wi-Fi (chapter 06, section 6.8)       | `COUSJ_LAN_IP` in your shell or your user environment, if you set it there                                                                                      | unset it; the stack then starts on the `127.0.0.1.sslip.io` names again after `pnpm dev:down` and `pnpm dev:up`                                                      |
| The Git hooks setting                                                             | `core.hooksPath` in this repository's Git configuration                                                                                                         | `git config --unset core.hooksPath`; `pnpm install` sets it again (chapter 02)                                                                                       |
| Hosts-file lines you added (chapter 09, section 9.3)                              | `C:\Windows\System32\drivers\etc\hosts`, or `/etc/hosts`                                                                                                        | delete the two `sslip.io` lines                                                                                                                                      |
| A development build of the app on a phone or emulator (chapter 06)                | the device                                                                                                                                                      | uninstall the app `app.cousj.dev` (the development profile's identifier in `apps/mobile/app.config.ts`)                                                              |

`.wslconfig` (chapter 01) is a machine-wide WSL setting that other projects share: leave it as it is, and run `wsl --shutdown` if you want WSL to hand its memory back to Windows straight away (general WSL behaviour, UNVERIFIED here).

## 10.5 Remove everything

1. `pnpm dev:down`, then `pnpm exec supabase stop --no-backup` (section 10.2).
2. Remove the images (section 10.3), the leftovers of section 10.4 and the hosts-file lines.
3. Delete the repository folder. Nothing outside it needs an uninstall: CoUSJ installs no service and no start-up entry on your machine, apart from the Git hooks setting inside the repository's own configuration and the per-user tool folder, Playwright cache and pnpm store above. On Linux, `playwright install --with-deps` (chapter 07) may also have installed system packages; remove them with your package manager if you want them gone (UNVERIFIED which ones).

Staging and production are not on your machine and are not touched by any of this. Retiring a host is the deployment guide's business, not this guide's.
