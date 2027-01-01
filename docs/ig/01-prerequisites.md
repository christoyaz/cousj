# 01 · Prerequisites

> Sources: design 01 §5.2.1 (the exact versions); design 09 §9.2 (this chapter's brief, with the Docker wording; Docker's licence page, https://docs.docker.com/subscription/desktop-license/, read Wed 7 Oct 2026 by the design, not read again for this draft); `package.json` (`engines`, `packageManager`, the `supabase` pin); `.nvmrc`; `tools/ci/versions.json`; `tools/doctor.ts` and `tools/checks/memory-check.ts`, read on `main` on Fri 18 Dec 2026. Written at: B52 (draft), B107 (complete: the Linux and macOS notes, the run on a plain Ubuntu machine).

**Draft status.** This chapter says what the repository pins and what `pnpm dev:doctor` checks, from the code on `main`. Only the doctor's output on Linux was run (section 1.4). Nothing here was walked on a fresh Windows, Ubuntu or macOS machine yet: that is the stranger test of B107. A line marked UNVERIFIED has no run behind it.

## 1.1 What you need

| Tool                                                           | Version                                                      | Where the pin lives                                                                     | Checked by `pnpm dev:doctor` |
| -------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------- | ---------------------------- |
| Git                                                            | any recent                                                   | none                                                                                    | yes (the repository's hooks) |
| Node.js                                                        | 24.12 or newer 24.x (`engines`: `>=24.12 <25`; `.nvmrc`: 24) | `package.json`                                                                          | yes                          |
| pnpm                                                           | 11.28.5, through Corepack                                    | `packageManager` in `package.json`                                                      | yes                          |
| Docker Engine                                                  | a running engine; no version is pinned                       | design 01 §5.2.1                                                                        | yes (the engine answers)     |
| Supabase CLI                                                   | 3.4.0                                                        | an exact devDependency, installed by `pnpm install`; you run it as `pnpm exec supabase` | yes                          |
| gitleaks                                                       | 8.30.1                                                       | `tools/ci/versions.json`                                                                | yes (twice, see section 1.4) |
| actionlint, zizmor, Trivy, osv-scanner, Deno                   | 1.7.12, 1.30.1, 0.77.0, 2.6.0, 2.1.4                         | `tools/ci/versions.json`; `pnpm setup:tools` installs them once per user                | yes (the shared folder)      |
| JDK 17, Android SDK, emulator images, EAS CLI, Maestro, scrcpy | design 01 §5.2.1 lists them                                  | design 01 §5.2.1 only                                                                   | no (see below)               |

You need the first five to run the backend (chapter 04). `pnpm verify`, the whole suite, also needs JDK 17, the Android SDK (with `ANDROID_HOME` set on Linux) and access to Google's Maven repository (chapter 08, section 8.6). The tools of the last two rows belong to the app and its tests (chapters 06 and 08): the Android SDK platform 36, emulator images for API 26, 34 and 36, JDK 17, EAS CLI, Maestro and scrcpy. **The doctor does not check them yet**: its own header says it is a stub that later steps extend with the Android SDK, Maestro and the ports. Chapter 06 gives the Android versions (section 6.1).

**Memory.** The local stack is heavy. `pnpm mem` reads the machine's free memory and says whether a job fits; its starting values are 4 GB free for the stack, 2 GB for `pnpm verify:fast`, 6 GB for the whole `pnpm verify` and 4 GB for an Android emulator. Only the stack's figure was measured (the Docker VM at 3.8 GB, in the audit of Thu 26 Nov 2026); the others are starting values. `pnpm dev:up:checked` runs the check and then `pnpm dev:up`; `--force` (or `COUSJ_MEMORY_CHECK=off`) starts the stack anyway.

## 1.2 Windows 11 (the reference setup)

The design's reference machine is Windows 11 with WSL2 and Ubuntu 24.04 as Docker's backend.

- **Where the repository lives.** The design puts it at `C:\dev\cousj`, and the doctor's third check expects that exact path (`C:/dev/cousj`, or a git worktree of it). Windows-mounted folders can make Docker bind mounts slow (design 01 §5.2.1, `[I]`); the design set a limit for a `supabase db reset` (90 s) and for an Edge Function reload (5 s) and kept `C:\dev\cousj` after measuring the reload at 2.9 to 3.1 s over five edits (Fri 13 Nov 2026); it records no `db reset` figure.
- **`%UserProfile%\.wslconfig`.** The doctor fails when this file does not exist. The design's values are `memory=8GB`, `processors=4`, `swap=4GB`. The repository's own working rule on the student's PC is a 4 GB cap (`CLAUDE.md`, Environment); 8 GB is the design's figure for a machine that also runs the emulator. Pick one and keep the file.
- **Git Bash or PowerShell.** Both work: the repository's scripts under `tools/` are Node TypeScript run with plain `node`. Bash scripts exist only under `infra/scripts/` and run on Linux hosts.
- **gitleaks on Windows.** `pnpm setup:tools` installs osv-scanner and Deno there, but `tools/ci/versions.json` pins gitleaks 8.30.1 (and actionlint, zizmor and Trivy) for `linux-x64` only. The `pre-commit` hook needs `gitleaks` on the `PATH` and the doctor expects exactly 8.30.1, yet no repository file says how to get a Windows build. Take the 8.30.1 release from the project's GitHub releases page (https://github.com/gitleaks/gitleaks) and put it on the `PATH`. A gap to close at B107.
- **Line endings.** `.gitattributes` sets `* text=auto eol=lf`, so a checkout gives LF files whatever your Git setting. Leave it alone.

## 1.3 Docker: Engine first, Desktop only after a licence check

The default for USJ machines is **Docker Engine inside WSL2** (on Linux, the Docker Engine package). Docker Desktop is free for education, personal use and small businesses, but it needs a paid subscription for professional use in larger organisations and government entities (the design's reading of Docker's licence page on Wed 7 Oct 2026). So **STI confirms its own licence position before it uses Docker Desktop.** The student who built CoUSJ used Docker Desktop with the WSL2 backend under the personal and education terms (design 01 §5.2.1); STI's position is a different question, and the answer is STI's.

The doctor's Docker line only asks the engine for its server version, so it passes with either.

If `docker` answers that it cannot connect, the engine is not started. On Ubuntu with systemd, `sudo systemctl start docker`; on a WSL Ubuntu without systemd, `sudo service docker start`.

## 1.4 Plain Linux (Ubuntu LTS) and macOS

**Ubuntu LTS** (a fresh WSL Ubuntu distro counts). Install Git, Node 24 (any way that gives 24.12 or newer 24.x, for example the `.nvmrc` value with nvm), Corepack for pnpm and Docker Engine, and give your user the right to run `docker` without `sudo`. Everything else comes from `pnpm install` and `pnpm setup:tools`. This is the Linux the CI and the host scripts run on, so `pnpm verify:fast` and the stack are expected to work. UNVERIFIED until B107 runs it on a plain machine.

**macOS.** Not part of the design's test plan and never run. Node, pnpm and Docker (Desktop, with its licence caveat above, or Colima) are available there. `tools/ci/versions.json` pins builds for `linux-x64` and, for osv-scanner and Deno only, `win32-x64`: it has no macOS build of any tool, so `pnpm setup:tools` installs nothing there, the doctor prints no shared-folder line for any tool, and only its own checks fail (`gitleaks`, the repository location, `.wslconfig`, and Docker until it runs). UNVERIFIED.

**What the doctor says on Linux.** It was written for the Windows reference setup, so on Linux some lines fail even when the machine is fine. This is its real output on a Linux cloud session on Fri 18 Dec 2026, with the repository in `/home/user/cousj`, no Docker engine running, `pnpm setup:tools` not yet run and no gitleaks on the `PATH`:

```text
ok    Node 24.12 or newer 24.x 24.22.3
ok    pnpm 11.28.5             11.28.5
FAIL  repo at C:/dev/cousj     /home/user/cousj
ok    hooks enabled            .githooks
FAIL  gitleaks 8.30.1          not found (pinned GitHub release, SHA-256 checked)
FAIL  .wslconfig present       missing (design 01 §5.2.1: memory=8GB, processors=4, swap=4GB)
FAIL  Docker engine running    not running (start Docker Desktop, WSL2 backend; design 01 §5.2.1)
ok    Supabase CLI 3.4.0       3.4.0
FAIL  gitleaks 8.30.1 (shared) not in /root/.cache/cousj-tools/gitleaks/8.30.1 (run pnpm setup:tools)
...  (the same line for actionlint, zizmor, osv-scanner and deno; today's doctor also prints one for trivy)
info  free memory              15.0 GB of 15.7 GB is free
```

Read it like this on a Linux machine:

- `repo at C:/dev/cousj` and `.wslconfig present` **always fail off Windows**. Ignore them. The doctor has no Linux mode yet (a gap for B107 to close or to record).
- `gitleaks` appears twice: the first asks the `PATH` (`gitleaks version`), the second the shared tool folder. `pnpm setup:tools` fills the folder, but does not change your `PATH`. In each shell you work in (or in your shell profile):

  ```text
  export PATH="$HOME/.cache/cousj-tools/gitleaks/8.30.1:$PATH"
  ```

  Tests need it too, not only the hooks (chapter 02, section 2.3).

- The doctor exits with 1 when any line fails, so on Linux its exit code is not a usable signal today; read the lines.
