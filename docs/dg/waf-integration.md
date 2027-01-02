# 14 · Behind USJ's WAF and reverse proxy

> Sources: design 01 §7.4 (the STI integration sheet), §7.2 (the client-IP chain, `/healthz`) and §7.1 (hostnames); design 08 §16.6 (the security rules and the evidence), §19.1 (WAF logs) and §25.4 (PT-WAF-01 to PT-WAF-06); design 09 §4.13 (load testing). `infra/caddy/Caddyfile.tmpl`, `infra/compose/docker-compose.cousj.yml`, `infra/compose/.env.example`, `infra/scripts/preflight.sh`, `smoke.sh`, `tools/ci/uptime-probe.ts`, `packages/api-client`. Written at: B50a (draft), B52 (this draft, from the design and the files as merged), B99 (measured values), B101 (the measured traffic profile, 09 §4.13), B108 (final). Updated Fri 1 Jan 2027 against `main`.

**Draft status.** This chapter is the STI integration sheet as the design sets it, checked against the files on `main`. Of the WAF lane (step B50a), the first part is built (Wed 23 Dec 2026): a test WAF that runs locally only (`infra/waf/`, `pnpm waf:test`, ADR 0026), in front of the edge configuration with a stand-in for the API. It shows that the request shapes listed in `tools/waf/corpus.ts` pass the OWASP CRS 4.25.3 with the exclusions of `infra/waf/cousj-exclusions.conf`, that a block reaches the client as `edge_blocked`, and that the client's address survives the WAF. The `waf-*` staging names, the app and console suites through the WAF and WebSocket measurements are not built (a weekly workflow, `waf-lane.yml`, runs the local test WAF and then the integration and sign-in suites through it; two local records are in `evidence/waf/2026-12-24/` and `evidence/waf/2026-12-28/`; 14.6), so most "measured" values below are still design values. A line marked UNVERIFIED has no run behind it, and a line marked NOT BUILT describes something the design asks for that the repository does not have yet. No WAF of STI's has seen CoUSJ.

Who does what. CoUSJ delivers the application, the Caddy configuration and this sheet. STI owns its WAF or ADC, its certificates and its DNS. Which WAF STI runs is not known: the design only infers an F5 product from a block page on `usj.edu.lb` (design 01 §7.4; open question OQ-WAF-1). Nothing below depends on one product.

## 14.1 What sits in front of CoUSJ

The design's default for production is that USJ's WAF fronts every public name, ends TLS and passes the request on to Caddy (design 01 §7.4, from the addendum of 7 October 2026). Staging has no WAF: clients reach Caddy directly, and `TRUSTED_PROXY_CIDRS` stays empty.

What the default means, and what the files do today:

| Topic                      | Design                                                                                                                                                                                                                                    | State on `main`                                                                                                                                                                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where TLS ends             | At the WAF, with STI's HARICA certificate. The WAF serves the **full chain, cross-certificate included**, because the app trusts the system's certificate authorities only. The oldest Android of the device matrix is tested against it. | The chain test is UNVERIFIED: nothing has run. Chapter 04 says what the app trusts.                                                                                                                                                                                   |
| From the WAF to Caddy      | STI's choice: re-encrypted to Caddy, or plain HTTP on an isolated network. STI records the choice in this chapter.                                                                                                                        | Built, both, off by default (`EDGE_TLS_MODE`, chapter 04, "Production"): `files` re-encrypts with STI's certificate, `http` takes plain HTTP on one address of an isolated network. UNVERIFIED on a real host: only a Caddy build and the host-script tests have run. |
| Caddy's certificates       | STI's own, with no ACME, so port 80 need not cross the WAF.                                                                                                                                                                               | Built in both modes: `files` mounts `$COUSJ_DATA_DIR/certs` read-only and starts no ACME for names it covers; `http` asks for no certificate at all. Port 80 serves only a redirect in `files` mode.                                                                  |
| HTTP/3                     | Off, so Caddy sends no `Alt-Svc` that the WAF may not carry.                                                                                                                                                                              | Built: `protocols h1 h2` in the template, and the compose file publishes TCP ports only.                                                                                                                                                                              |
| HSTS                       | Set once, by Caddy.                                                                                                                                                                                                                       | Built: Caddy sets `Strict-Transport-Security` on every site. STI's WAF must not add a second header (chapter 04).                                                                                                                                                     |
| STI measures the TLS grade | testssl's grade A on the WAF endpoint.                                                                                                                                                                                                    | A design target (AC-ARCH-3); the sheet asks STI to measure it.                                                                                                                                                                                                        |

The network around Caddy: the host's firewall opens 22, 80 and 443 (chapter 02). In production STI narrows 80 and 443 to the WAF's addresses; Caddy itself trusts only `TRUSTED_PROXY_CIDRS` (14.3).

## 14.2 The sheet

This is the page STI's security team configures its WAF from. Its one-page summary is the dossier's Annex I (`docs/sd/annex-i-waf-integration-summary.md`). The values are the design's; the lane replaces the ones marked "to be measured" when B50a, B99 and B101 have run.

**Hostnames.** `api.*`, `console.*`, `tiles.*` and `www.*`, all under the production base domain (chapter 04 lists them). `idp.*` never exists in production (`CADDY_IDP_SITE=off`, and `preflight.sh` refuses anything else). `pay.*` never exists either. The design also lists `errors.*` for an error-tracking server, but the project runs none (ADR 0017), so there is **no `errors.*` name** and the Sentry-envelope rows of the design do not apply. STI configures four names, not five.

**Methods.** `GET`, `HEAD`, `POST` and `OPTIONS` only (the OWASP Core Rule Set's default list). `OPTIONS` is the CORS preflight from the console's origin to `api.*`. The design's integration suite records every method the apps use and fails on any other; that suite is not built (14.6).

**Paths on `api.*`.** Caddy forwards only these prefixes to the gateway and answers 404 to the rest (`Caddyfile.tmpl`, the `@api` matcher):

| Path                     | Use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/auth/v1/*`             | sign-in: authorize, the callback with `code` and `state`, token, logout, user, settings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `/rest/v1/rpc/*`         | every RPC, `POST` with JSON                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `/rest/v1/<view>`        | reads from the console, with PostgREST filter syntax in the query string                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/realtime/v1/websocket` | the WebSocket (`GET` with `Upgrade`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/storage/v1/*`          | signed download links of a member's data export (`/storage/v1/object/sign/exports/*`, with a token in the query) and signed photo URLs (extra X1, switched off)                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `/functions/v1/*`        | `POST`, with two exceptions: `export-my-data` also answers `GET` (its download), and `ops-health` answers `GET` and `HEAD` only (header `x-ops-token`; design 01 §7.4 listed it under `POST` until the 18 December 2026 correction). On `main` the functions with an entry point are `ops-health`, `notify-dispatch`, `push-receipts`, `trip-quote`, `search-trips`, `eta-live`, `export-my-data`, `export-sweep`, `fuel-price-fetch`, `media-upload`, `get-media-url` and `media-sweep` (the two sweeps, the fuel reader, the two notification functions and `trip-quote`'s recompute sweep are woken from inside the stack) |
| `/healthz`               | the health URL (14.4)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

The design also names `media-upload` (the photo) and `wallet-webhook` (the wallet partner, extra X6, production only). `media-upload` is built and switched off, and has not been run through the test WAF; `wallet-webhook` does not exist on `main`: **NOT BUILT**. The sheet keeps both rows so STI can plan.

**Other names.** `tiles.*`: `GET` and `HEAD` with `Range` (206 answers) for `.pmtiles`, plus `.pbf`, `.json` and `.png` files, and Caddy answers with `Access-Control-Allow-Origin: *`. On staging the map files arrive through the `map-data` workflow (chapters 07 and 15). It does not send to a production host: there the folder stays empty until the host's owner sends the files by hand with `mapdata tiles` (chapter 07). `console.*` and `www.*`: `GET` and `HEAD` of static files; the console's content security policy forbids injected scripts (chapter 07).

**Content types.** `application/json` for every RPC and function call. The photo (extra X1, switched off) is `multipart/form-data` **with a filename**, one `image/jpeg` part: never a raw `image/*` body, which the Core Rule Set blocks at paranoia level 1 (rule 920420).

**Request headers.** `apikey` (the publishable key, public by design), `Authorization: Bearer <JWT>` (about 1 to 2 KB), `x-client-info`, `Prefer`, `Content-Profile` and `Accept-Profile`, `Range` (tiles) and `x-ops-token` (`ops-health` only). The WAF drops any `Sb-Forwarded-For` from a client; Caddy overwrites it anyway (14.3).

**Size limits.**

| Limit                  | Value                                                                                 | Who enforces it on `main`                                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JSON bodies            | 64 KiB (design value; "the largest RPC body is measured in the lane": to be measured) | Caddy: `request_body` caps `/rest/v1/*` and `/functions/v1/*` (except `media-upload`) at 64 KiB. The test WAF's own rule is NOT BUILT.                        |
| Any other request body | 6 MB                                                                                  | Caddy, on `api.*`. The photo is at most 2 MB plus the multipart overhead.                                                                                     |
| Slow requests          | headers within 10 s, body within 60 s                                                 | Caddy's server timeouts (the design wrote 30 s for the body; the template uses 60 s so a photo still fits at 0.3 Mbit/s). PT-EDGE-01 is the test; UNVERIFIED. |
| Headers and URLs       | headers up to 16 KB, URLs up to 4 KB (design values, to be confirmed in the lane)     | the WAF; Caddy sets no such limit                                                                                                                             |

**WebSocket.** `wss://api.<host>/realtime/v1/websocket`. `Upgrade` allowed; idle timeout of at least 60 s, because the client heartbeat is every 25 s (the design's figure for the Realtime protocol); no caching, no buffering. The app pins the Realtime protocol to `vsn=1.0.0` (`REALTIME_VSN` in `packages/api-client`, with a test that turns red if the pin changes), so every frame is JSON **text**. Version 2.0.0 would add binary broadcast frames, which a "text only" WAF rule would refuse. Frames carry live positions and join tokens: STI logs no frames, or masks them (14.5). Measured on Wed 23 Dec 2026 through the test WAF and the local stack: the largest frame sent was 1,783 bytes (a channel join with the sign-in token) and the largest received 343 bytes; a position message is about 405 bytes (computed; its sender is NOT BUILT). The `Origin` header React Native sends is not measured.

**No bot defence.** None on `api.*` or `tiles.*`: no JavaScript challenge, client-side integrity check, CAPTCHA or JavaScript-based denial-of-service mitigation. A native app cannot run them. On `console.*` nothing may be injected into pages.

**The block page.** On `api.*`, STI's WAF is asked to answer a block with an HTTP 403 and `Content-Type: application/json`: `{"code":"edge_blocked","support_id":"…"}`. The client survives anything else too: `packages/api-client/src/transport-error.ts` turns a JSON body with a `support_id`, or an HTML page (often sent with status 200), into the app's `edge_blocked` error with the support ID read from the page when there is a plain one, and keeps no body. The console's `ErrorMessage` shows the same. So a default HTML block page degrades to a message, not a crash; the JSON form is the better one.

**Scoped exclusions.** Measured in the local lane with the level 2 rules counted, in `infra/waf/cousj-exclusions.conf`, each by host, path, argument and rule ID; the table is in Annex I, I.3. They cover the free text a member types (a link or "1=1" matches as much as an apostrophe does), two place names, the push token, the app's three table reads and, as expected, rule 931130 on `/auth/v1/authorize`, argument `redirect_to`.

**Exemptions** (from bot and denial-of-service features only; attack signatures still apply):

- the wallet partner's webhooks, `/functions/v1/wallet-webhook` (extra X6, production only): signed with an HMAC and limited to the partner's address ranges (NOT BUILT, as above);
- the uptime probe: `/healthz`, `HEAD /style.json` on `tiles.*` and `ops-health`, by path, or by source address if STI runs its own monitor (14.4);
- the load-test source during an announced test (B101);
- STI's own scanners.

**Traffic profile.** Morning peak 06:45 to 08:15 Beirut: about 10 requests a second on average, bursts of 100, about 2,000 WebSocket connections (design 01 §15.1). B101's measured k6 profile is meant to replace these figures so STI can set its thresholds; B101 has not run and is planned for after the freeze (decisions log, 17 December 2026), so STI gets the design figures until then.

**API description.** The design promises an offline OpenAPI 3.1 file of the public surface, generated from `security/rpc-matrix.yaml` and the zod schemas and never served. The generator is **NOT BUILT** (B50a).

## 14.3 The client-IP chain

One client address must reach every per-IP limit and the sign-in audit, and no client may choose it (design 01 §7.2). What is built:

- **`TRUSTED_PROXY_CIDRS`** is the only list of sources whose `X-Forwarded-For` Caddy believes. Staging leaves it empty, so the client address is the TCP peer. In production STI gives the WAF's egress ranges, space-separated, in single quotes in the host's environment file (`infra/compose/.env.example` has the example; chapter 03 lists what `preflight.sh` refuses). `preflight.sh` refuses an entry that is not a CIDR of /8 or narrower (/16 for IPv6), which also rules out `0.0.0.0/0` and `::/0`.
- **Caddy** reads `X-Forwarded-For` from the right (`trusted_proxies_strict`, `client_ip_headers X-Forwarded-For`) and never takes a value a client wrote before a trusted proxy appended its own. STI's WAF therefore **overwrites or appends** `X-Forwarded-For` and never passes a client's own value as the last entry. The line `trusted_proxies static {$TRUSTED_PROXY_CIDRS}` is imported only when the list is not empty (compose sets `CADDY_TRUSTED_PROXIES=-on` then; nobody types that name). With an empty list the Caddyfile has no such line, no proxy is trusted and `{client_ip}` is the TCP peer; a run on Caddy 2.11.9 with a forged `X-Forwarded-For` showed that (18 Dec 2026).
- **Sb-Forwarded-For.** On `api.*` Caddy sets `header_up Sb-Forwarded-For {client_ip}`, which replaces any value a client sent. GoTrue reads it (`GOTRUE_SECURITY_SB_FORWARDED_FOR_ENABLED=true` in the compose file), so its own limits and its audit log record the client's address, not Caddy's. Envoy listens on the Docker network and the host's loopback only (`127.0.0.1:8000`), and passes the header unchanged. That the limiter and the audit row really take the address is the design's spike S-EDGE-1 (B16c); UNVERIFIED until it runs.
- **Edge limits** count per full client address, and the log masks the address after the fact. `EDGE_RATE_AUTH_PER_MIN` applies to `/auth/v1/*`, `EDGE_RATE_REALTIME_PER_MIN` to `/realtime/v1/*` and `EDGE_RATE_API_PER_MIN` to every request on `api.*` (auth and Realtime requests count against it as well). The design's starting values are 30 and 600 for the first and last. Campus Wi-Fi and mobile carriers put many members behind few addresses, so B100 checks these values against the load profile and STI's answer on campus NAT (OQ-WAF-3); both are open. Every business limit is per member, so a shared address only matters for floods.
- **Access logs** mask client addresses (`ip_mask 16 32`), drop the query string and delete the credential headers, including `X-Forwarded-For` and `Sb-Forwarded-For` (chapter 04).

## 14.4 The health URL

`GET` or `HEAD https://api.<domain>/healthz` answers 200 with no key and `Cache-Control: no-store`. Caddy rewrites it to the gateway's `/auth/v1/health` and adds the publishable key itself, so 200 means Caddy, Envoy and GoTrue all answer. The body holds no personal data. It is the address for a WAF or load-balancer pool monitor: STI should poll it, and it should never be rate-limited by the WAF's bot features. `smoke.sh` checks it after every deploy (chapter 06a), and so does the uptime probe (chapter 10).

Other probes by design: `HEAD /style.json` on `tiles.*` and `GET /` on `console.*` and `www.*`. The uptime probe on `main` is a **staging** probe (it reads `STAGING_PUBLIC_DOMAIN`): it always checks `/healthz` and the identity provider's discovery document (`idp.*`, which never exists in production), and can add the console, tiles (`style.json`), `www` and `ops-health`, each switched on by name (chapter 10). A probe of production is NOT BUILT. It runs from GitHub's servers, so a host behind a WAF that only admits STI's addresses needs a probe inside STI's network, or the exemption above for the probe's source. Caddy's per-address `api` rate limit has no path exception, so `/healthz` counts against it too: STI's pool monitor should poll at a modest rate from its own address.

## 14.5 WAF logs

A WAF log is a personal-data sink: tokens travel in headers, coordinates and message text in bodies and WebSocket frames (design 08 §19.1). The sheet asks STI to:

- mask `Authorization`, `apikey`, `Cookie`, `access_token`, `refresh_token`, `code`, `code_verifier`, `state`, `lat`, `lng` and the free-text arguments;
- log no WebSocket frame payloads;
- keep the log 30 days or less;
- let STI's security team read it and nobody else;
- say how long its SIEM keeps a copy.

What CoUSJ's own side logs is chapter 04's list (masked addresses, no query string, no credential headers). The design's test WAF would keep a JSON log of relevant requests only, 14 days, on the staging host; it is NOT BUILT, so staging has no WAF log at all. PT-LOG-01 greps the log sinks that exist (design 08 §19.2).

## 14.6 The evidence

The design allows one claim, from the WAF lane's last green run in blocking mode: "passes the OWASP CRS 4.25 LTS at paranoia level _n_ with _N_ documented exclusions", with the exclusions listed (design 08 §16.6). **That claim is not made yet**, and CoUSJ never says "compatible with USJ's WAF" before STI has tested it. **Nothing has run on the staging host, against USJ's WAF, or with the app or console screens behind a WAF.**

**As built** (ADR 0026): a test WAF, Coraza with the OWASP CRS 4.25.3 and the exclusions of `infra/waf/cousj-exclusions.conf`, in front of the edge configuration, on a developer machine or a CI runner only. `pnpm waf:test` runs its own cases against a stand-in for the API. The weekly workflow `waf-lane.yml` (also started by hand) runs those cases, then the integration and sign-in suites through the WAF in front of the local stack, and counts what the rules matched.

**What the records show:**

- [`evidence/waf/2026-12-24/`](../../evidence/waf/2026-12-24/README.md): the lane's own cases, 26 of 26 passed, detection and blocking mode, against the stand-in. They cover the request shapes of `tools/waf/corpus.ts` (PT-WAF-02), the client's address through the WAF (PT-WAF-03) and the block answer (PT-WAF-06), and that the WAF's log holds no token, coordinate or message text.
- [`evidence/waf/2026-12-28/`](../../evidence/waf/2026-12-28/README.md): the integration and sign-in suites through the lane in front of the local stack. In **detection** mode: 278 integration tests and the sign-in suite passed, and the matched storage and server-error rows are sorted and explained. In **blocking** mode at paranoia level 2: the sign-in suite passed (85 of 85); the integration suite had 242 passes, **34 failures** and 2 skips, all failures in `tools/pentest`, most of them attack strings, broken bodies or direct table writes where the test expects the API's own answer. **Not every failure was read.** Signed photo and export downloads passed in blocking mode.

**Still owed:**

- the `waf-api`, `waf-console` and `waf-tiles` names and a `waf` profile on staging (never production);
- the Android suite and the console's browser tests through the WAF, ten idle minutes on a WebSocket and a live-location broadcast, and a short load test (PT-WAF-01, 04 and 05 have not been run as the design writes them);
- blocking mode at the start of B99, with every failure read, and the claim made from a green run.

Two limits stay even then. The Coraza module does not inspect WebSocket frames, so the lane cannot show compatibility with a WAF's frame limits: the sheet gives the measured frame types and sizes instead. And no open-source WAF stands in for STI's product: only STI's own run closes the question.

The defence does not depend on the WAF: every control of design 08 §5 to §15 holds with the WAF bypassed, and PT-WAF-01 is meant to prove both halves.

## 14.7 After a WAF policy change

Until the full lane exists, the check on a deployed host is manual and short. After STI changes a WAF policy, a rule set or a certificate:

1. `https://api.<domain>/healthz` answers 200 through the WAF.
2. Sign in on a phone and in the console (the `redirect_to` of rule 931130 is the usual victim).
3. Open a trip, send a chat message and watch a live trip: the WebSocket must stay up past 60 s idle.
4. Check the client address: two phones on different networks get separate rate buckets, and a sign-in's audit row shows each phone's own address, not the WAF's.
5. If a member reports a block, the support ID in the message is what STI looks up in its log.

When the lane exists, the same check is the integration suite run through the WAF, followed by the weekly lane's report.

**What a production installation still needs** (each a change of its own):

1. STI's answer on the TLS choice (14.1). The Caddy side of both choices is built; the answer sets `EDGE_TLS_MODE` and, for `http`, `EDGE_BIND_ADDRESS` (chapter 04).
2. The rest of the WAF lane (14.6), then blocking mode (B99).
3. The `wallet-webhook` function (extra X6), whose path the sheet already lists, and a test of `media-upload` (extra X1) through the WAF.
4. The measured traffic profile (B101) and the edge limits fixed against STI's answer on campus NAT (B100).
5. STI's answers to the open questions: which product, which egress ranges, which TLS choice, whether it runs its own monitor.

## Checks

- [ ] STI has the sheet (14.2) and its one-page summary, Annex I.
- [ ] STI's choice of TLS ending is written down here, and the host's `EDGE_TLS_MODE` matches it (14.1; chapter 04).
- [ ] `TRUSTED_PROXY_CIDRS` holds exactly the WAF's egress ranges and `preflight.sh` accepts it.
- [ ] `/healthz` answers 200 through the WAF, and the WAF's pool monitor uses it.
- [ ] The full certificate chain, cross-certificate included, passes on the oldest Android of the device matrix.
- [ ] A run through the WAF (14.7) is green, and the page that counts as "WAF-compatible" says what was run and on what date.
