# 02 · Get the code

> Sources: `README.md` (Getting started); `CONTRIBUTING.md` §1; `package.json` (`prepare`, `setup:tools`, `verify:fast`); `.gitattributes`; `tools/ci/setup-tools.ts`; the repository on `main`, Fri 18 Dec 2026. 09 §9.2 names no design section for this chapter. Written at: B52 (draft), B107 (complete, proven by the stranger test, which is timed from `git clone`).

**Draft status.** Written from the repository's scripts. None of these steps was walked on a clean machine for this chapter (B107 does that); the one command run for the IG so far is the doctor (chapter 01).

## 2.1 Clone

The repository is public:

```text
git clone https://github.com/christoyaz/cousj.git
```

On Windows clone it to `C:\dev\cousj` (chapter 01, section 1.2), then open a shell in that folder. Every command below runs from the repository root. The default branch is `main`.

## 2.2 Install

1. **Corepack and pnpm.** `corepack enable pnpm`. The repository pins pnpm 11.28.5 in `package.json` (`packageManager`), so Corepack gives that version. The first time, Corepack may ask before it downloads pnpm: answer yes. pnpm may later print that a newer version is available: do not update, the repository pins its own.
2. **`pnpm install`.** It installs every workspace package (`apps/mobile`, `apps/console`, `packages/*`, `tools`) and, through the `prepare` script, runs `git config core.hooksPath .githooks`, so the Git hooks of the repository are on. The same install gives you the Supabase CLI (`pnpm exec supabase`).
3. **`pnpm setup:tools`.** It reads `tools/ci/versions.json`, installs each pinned binary for your platform into one shared folder per user (so a second checkout downloads nothing), refuses a download whose SHA-256 is not the pin, and prints one line per tool: `present`, `installed`, `skipped` (no build for this platform) or `FAILED` with the reason. A tool with no pinned build for your platform is `skipped` (gitleaks, actionlint and zizmor on Windows, every tool on macOS); chapter 01 says what that means for you.
4. **`pnpm dev:doctor`.** Checks the toolchain (chapter 01). On Linux it ends with an error even on a good machine (chapter 01, section 1.4): read the lines, then carry on. On Windows the lines should be `ok` once Docker runs, `.wslconfig` exists and `gitleaks` 8.30.1 is on your `PATH` (chapter 01, section 1.2).

**Good to know.**

- `pnpm install` refuses to run on a Node outside 24.12 to 24.x (`engineStrict` in `pnpm-workspace.yaml`), so a wrong Node stops here with a clear message.
- The hooks matter only if you commit or push. `pre-commit` refuses the commit when `gitleaks` is not on your `PATH` (it prints "gitleaks is not installed"), when it finds a secret or personal data in the staged changes, when a `.gitleaksignore` file exists, or when a staged file is not formatted; `commit-msg` wants `type(scope): subject` and a `Step: <id>` footer; `pre-push` refuses a push to `main` or of a tag, a push of anything but the checked-out commit, and a push with uncommitted files, then runs `pnpm verify:fast`, or a narrower set of checks for a documentation-only or package-only push (CONTRIBUTING §3 has the full table). An evaluator who only reads and runs the code never meets them. Never push with `--no-verify`.

## 2.3 First check

`pnpm verify:fast` is the quick check: lint, type check, unit tests, the docs checks, the environment-name checks, the compose and profile guards, the design-token and translation checks and the migrations-order check. It needs no Docker and, per `CLAUDE.md`, allow up to 10 minutes (it took 4 minutes 34 seconds in [the dry-run log](dry-run-2026-12-23.md)). `pnpm verify` is the whole CI suite and needs Docker; run it once on a free machine, not every time. A red `verify:fast` right after a clean clone is a finding for B107 (chapter 09 collects the fixes).

## 2.4 What you have now

You have the code and the tools, and nothing is running: no database, no identity provider, no app. Chapter 03 says what to configure; chapter 04 starts the backend.

| Folder         | What it holds                                                                           |
| -------------- | --------------------------------------------------------------------------------------- |
| `apps/mobile`  | the Expo (React Native) app                                                             |
| `apps/console` | the admin console (React and Vite)                                                      |
| `packages/`    | shared code: config, design tokens, i18n, API client, schemas, net, push, test fixtures |
| `supabase/`    | migrations, pgTAP tests, Edge Functions, seed data                                      |
| `infra/`       | local sidecars (Keycloak), host scripts, Caddy and compose for hosts                    |
| `tools/`       | the doctor, the checks and the generators (Node TypeScript)                             |
| `docs/`        | the documentation; `docs/design/` is the design-time record                             |

The as-built truth is the technical document, the functional specification, the deployment guide and the generated references. Where `docs/design/` differs from them, they win (design 09 §9.2).
