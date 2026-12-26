# ADR 0032: k6 runs the load test, in its pinned container, against our own hosts only (B101)

- **Status:** accepted, Wed 23 Dec 2026 (Claude, technical; k6 is named by design 09 §4.13 and 09 §4.7)
- **Step:** B101, `tools/load/`, `load/k6/`. **Design:** 09 §4.13, 08 §25.2, 01 §15.1

## Decision

1. **Tool and image:** k6 `2.4.0`, as `grafana/k6:2.4.0@sha256:d41bb79cd8de5a7ad619b53570e3712633e8bff0937010a5c6c57a4747e7a276` (the digest of its multi-architecture
   index, written in full in `tools/load/run.ts`, not in `infra/compose/images.lock`, so a deploy never pulls it). It runs in a container on the machine that starts the test; it is
   never installed in the repository, never part of the app or of any image we ship, and its scripts are our own
   code.
2. **Own hosts only (08 §25.2).** `node tools/load/run.ts` checks the target before Docker starts
   (`tools/load/target-guard.ts`): the local stack (`127.0.0.1`, `localhost`, `[::1]`, over http, the port written
   out), or the staging host's bare name or its `api.` name (https, no port, and only with `--staging`). Only a plain
   origin passes: a login that stays in the URL, a path, a query, a backslash, a look-alike name, a trailing-dot name
   or any other address is refused (a spelling that the URL parser turns into an allowed origin, such as a decimal
   loopback address, is the allowed origin). The k6 script carries a pattern that accepts those same origins and
   refuses by itself; a test checks that every origin the guard hands over passes it. The script follows no redirect
   (`redirects: 0`) and fails the run when fewer than 99.5 % of its checks (the answer is 200) pass, so a redirect can neither leave our hosts
   with the key nor pass as a success.
   - **No vendor report.** The runner passes `--no-usage-report`: k6's anonymous usage report would contact Grafana on
     every run, and CLAUDE.md counts a vendor's report as contacting someone. The first two local runs of the cloud
     session (23 Dec) were made before the flag existed; that session's network refuses unlisted hosts, so the report
     most likely never left, but this was not checked.
3. **Small by default, the design load by choice.** The default profile (`smoke`) is 5 requests a second for 20
   seconds. The design's morning peak (01 §15.1: about 10 a second, a burst of 100) needs `--full` and runs on the local
   stack only. Against staging the runner accepts only `--staging` with the `staging` profile (20 virtual users, 5
   minutes, the size Christo allowed on 23 Dec 2026), and Christo is told before any staging run.
4. **Fictitious data only, no secret.** This part calls the public config RPC with the stack's public key (the one
   the app carries), given to the container by name through `COUSJ_LOAD_APIKEY`, never on a command line. The
   signed-in scenarios use the demo's fictitious personas: `tools/load/tokens.ts` signs them in on the local
   stack and writes their tokens to a 0600 file outside the repository, which the runner mounts read-only. Those
   scenarios run on the local stack; the signed-in reads also run on our own staging host (`https://api.cousj-staging.duckdns.org`,
   compared whole) for the staging profile only, Christo's small runs (at most 20 members, never staff, 5 minutes at the
   most, reads only, stop above 1 % errors, never in the backup or nightly windows, the token file deleted when the run is
   over; Christo, 25 Dec 2026, 07:51Z); the Realtime and live scenarios refuse every target but the local stack, in the
   runner and again in each script. Every staging run waits for Christo's go.
5. **Why not another tool.** The design names k6 and a JavaScript scenario fits our TypeScript habit; Artillery and
   Locust need a Node or Python install in the repository; `autocannon` has no scenarios or thresholds.

## Licence and cost

| Dependency                                         | Version | Used for                                    | Licence  | Cost |
| -------------------------------------------------- | ------- | ------------------------------------------- | -------- | ---- |
| k6 (container `grafana/k6`, run only, not shipped) | 2.4.0   | the morning-peak load test (09 §4.13, B101) | AGPL-3.0 | $0   |

AGPL's network clause applies to a modified k6 offered as a service: we run it unmodified, on our own machine, and ship
nothing of it. Cost row: $0 (a local container; staging runs use the host we already pay for).

## What is not proven

A 20-second smoke run passed against the local stack (cloud VM, 23 Dec): 100 requests, none failed,
p95 4 ms. Staging read runs (24 Dec 2026, Christo's small runs) and the local tests of the same day are in `evidence/load/2026-12-24-staging-reads.md`. The local runs of the signed-in reads, 2,000 Realtime sockets, the live-location fan-out, the
accept-and-chat write path and the search plan are in `evidence/load/2026-12-23-local-run.md`, with the machine they ran on
(4 vCPU, not the 2 vCPU staging host) and what they do not prove.

## Amendments

- Thu 25 Dec 2026: Christo (07:51Z, through the PC manager) confirmed that the stepped run (5, 10, 20) and the staging
  read runs cover signed-in reads, within: at most 20 fictitious demo members, never staff; reads only (search, lists,
  the public config), no request, accept, chat or live sharing; the automatic stop above 1 % failures and someone
  watching the host's memory; the token file outside the repository and deleted after the run; the tools sign in with the
  public demo password of the repository and stop, telling the student, when staging's members have another one; nothing
  runs on staging before he confirms the quiet moment. The tools (`tools/load/run.ts`, `tools/load/tokens.ts`,
  `tools/load/search-steps.ts`) enforce those limits themselves.
