# ADR 0025: k6 runs the load test, in its pinned container, against our own hosts only (B101)

- **Status:** accepted, Wed 23 Dec 2026 (Claude, technical; k6 is named by design 09 §4.13 and 09 §4.7)
- **Step:** B101, `tools/load/`, `load/k6/`. **Design:** 09 §4.13, 08 §25.2, 01 §15.1

## Decision

1. **Tool and image:** k6 `2.4.0`, as `grafana/k6:2.4.0@sha256:d41bb79c…a7a276` (the digest of its multi-architecture
   index, written in full in `tools/load/run.ts`). It runs in a container on the machine that starts the test; it is
   never installed in the repository, never part of the app or of any image we ship, and its scripts are our own
   code.
2. **Own hosts only (08 §25.2).** `node tools/load/run.ts` checks the target before Docker starts
   (`tools/load/target-guard.ts`): the local stack (`127.0.0.1`, `localhost`, `[::1]`, over http), or one of the three
   names of our staging host (https, its own port, and only with `--staging`). A login in the URL, a path, a query, a
   backslash, a trailing dot, a look-alike name or any other address is refused. The k6 script carries the same
   pattern and refuses by itself; a test keeps the two equal.
3. **Small by default, the design load by choice.** The default profile (`smoke`) is 5 requests a second for 20
   seconds. The design's morning peak (01 §15.1: about 10 a second, a burst of 100) needs `--full`; against staging
   it also needs `--staging`, and Christo is told before any staging run.
4. **Fictitious data only, no secret.** This part calls the public config RPC with the stack's public key (the one
   the app carries), given to the container by name through `COUSJ_LOAD_APIKEY`, never on a command line. The
   signed-in morning peak (search, request, accept, chat) needs fictitious personas' tokens and is the next part.
5. **Why not another tool.** The design names k6 and a JavaScript scenario fits our TypeScript habit; Artillery and
   Locust need a Node or Python install in the repository; `autocannon` has no scenarios or thresholds.

## Licence and cost

| Dependency                                         | Version | Used for                                    | Licence  | Cost |
| -------------------------------------------------- | ------- | ------------------------------------------- | -------- | ---- |
| k6 (container `grafana/k6`, run only, not shipped) | 2.4.0   | the morning-peak load test (09 §4.13, B101) | AGPL-3.0 | $0   |

AGPL's network clause applies to a modified k6 offered as a service: we run it unmodified, on our own machine, and ship
nothing of it. Cost row: $0 (a local container; staging runs use the host we already pay for).

## What is not proven

The runner and a 20-second smoke run passed against the local stack (cloud VM, 23 Dec): 100 requests, none failed,
p95 4 ms. No run against staging; no signed-in scenario; no WebSocket (Realtime) scenario; no EXPLAIN evidence yet.
