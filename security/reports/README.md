# Security reports

`pnpm security:all` writes dated reports here (design 09 §4.14). Reports are git-ignored; only this file is kept.

It runs on this repository and the local stack only. Before it: `pnpm dev:up` for the database checks, and
`pnpm db:reset`, `node tools/ci/fetch-tool.ts gitleaks actionlint zizmor osv-scanner` for the pinned tools, and
shellcheck for actionlint. `bash security/demo-attacks.sh` adds the refused attempts (`demo-attacks.txt`) to the same
day's folder. A check that cannot run is
marked NOT RUN and the whole run fails. Each day's `README.md` lists the result of every check and what this command
does not cover.
