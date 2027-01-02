# 06 · API

> Sources: design 03, generated (the RPC catalogue, 09 §9.3). Written at: B51 (core), B105 (complete); a PR that adds or changes an Edge Function updates it (09 §3.6).
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## How the API is shaped

The app and the console have one server API: PostgREST over PostgreSQL functions, plus a few Edge Functions. No client can insert, update or delete a table; every change is a `SECURITY DEFINER` function that checks its caller (design 03 §1.1). Clients call it through `@cousj/api-client` (`packages/api-client/src/`) and parse answers with `@cousj/schemas`.

| Schema    | Who may call                                         | Exposed by PostgREST                          |
| --------- | ---------------------------------------------------- | --------------------------------------------- |
| `public`  | signed-in members; `anon` only `get_public_config()` | yes                                           |
| `svc`     | the server key only (Edge Functions)                 | yes (`supabase/config.toml`, `[api] schemas`) |
| `private` | no client; helpers, jobs and tables                  | no                                            |

`security/rpc-matrix.yaml` lists every `public` and `svc` function with who may call it and the error everyone else gets. `pnpm rls:gen` turns it into pgTAP files under `supabase/tests/`, and `security/matrix-coverage.ts` fails when a function is missing from the matrix.

## RPC catalogue

[The RPC catalogue](../generated/rpc-catalogue.md) lists every `public` and `svc` function with what each test persona gets from the matrix's one test call, its business rules and its audit action. It is not an access list: who may call a function is in its migration and design 03. `tools/docs/rpc.ts` generates it from `security/rpc-matrix.yaml` (`pnpm docs:gen`), and `pnpm docs:check` fails when it is stale.

Note as built: design 09 §9.3 also names `pg_proc` and `COMMENT ON FUNCTION` as sources. The generator does not read the database, so arguments, answers and errors are in the migrations (`supabase/migrations/`) and in [design 03](../design/03-domain-logic.md).

## Edge Functions

All set `verify_jwt = false` in `supabase/config.toml`, so each checks its caller itself.

| Function             | Caller and check                                                                              | What it does                                                                                                                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trip-quote`         | member's token, checked by PostgREST in the `begin_*` call                                    | route quotes: modes `publish`, `insert`, `invite`, `pin`, `edit`, `refine` (`supabase/functions/trip-quote/handler.ts`)                                                                            |
| `search-trips`       | member's token, checked by PostgREST; holds no service key                                    | runs `search_trips`, asks `trip-quote` to refine the first ten rows and ranks them; answers `mode` `refined` or `estimates_only` (`supabase/functions/search-trips/handler.ts`, `handler.test.ts`) |
| `eta-live`           | member's token, checked by PostgREST; the driver of an active live session only               | returns the drive time and stop kind of each leg, the hour's traffic factor and the pickup dwell; stores nothing; the driver's app calls it while sharing (`live-eta.test.ts`)                     |
| `export-my-data`     | member's token                                                                                | POST builds the data export zip in the private `exports` bucket and returns a 15-minute link; GET signs it again                                                                                   |
| `media-upload`       | member's token, checked by PostgREST in `begin_photo_upload`                                  | extra X1, off: cleans a JPEG of at most 2 MB, stores it in the private `avatars` bucket and names it with `svc.set_avatar` (`supabase/functions/media-upload/upload.ts`)                           |
| `get-media-url`      | member's or staff token, checked by PostgREST in `get_photo_path` or `admin_get_report_photo` | extra X1, off: a ten-minute signed link to a photo (`supabase/functions/get-media-url/media-url.ts`)                                                                                               |
| `notify-dispatch`    | the database, signed `x-internal-auth` header                                                 | claims due push rows, sends them, records the result                                                                                                                                               |
| `push-receipts`      | the database, signed header                                                                   | reads Expo receipts, removes dead tokens                                                                                                                                                           |
| `export-sweep`       | the database, signed header                                                                   | removes export files that no longer belong to a ready export                                                                                                                                       |
| `media-sweep`        | the database, signed header                                                                   | extra X1: deletes replaced, removed or orphaned photos through the Storage API; counts only in the answer                                                                                          |
| `trip-quote` (sweep) | the database, signed header (job `route-retry`)                                               | recomputes the route of up to 20 future trips whose route is stale, estimated or on an old map dataset; counts only in the answer                                                                  |
| `fuel-price-fetch`   | the database, signed header                                                                   | reads the public fuel price page (extra X3, off): not woken while `features.pricing` is off                                                                                                        |
| `ops-health`         | a probe with `x-ops-token`                                                                    | 200 or 503 with health checks; no member data                                                                                                                                                      |

`x-internal-auth` is `v1:<unix time>:<HMAC-SHA256>` over the function name and the time (`private.call_function`, `supabase/functions/_shared/internal-auth.ts`), so the shared secret is never sent (`internal-auth.test.ts`).

Edit trip calls `trip-quote` mode `edit`. `search-trips` asks mode `refine` for the first ten rows and answers `estimates_only` when routing is off or the refine fails. The app reads the `search_trips` RPC if the function cannot answer (`packages/api-client/src/search.ts`, `search.test.ts`).

## Errors

An RPC error carries an SQLSTATE `PTxxx` (PostgREST turns it into the HTTP status), a stable code in `message`, parameters as JSON in `details`, and the i18n key `errors.<code>` in `hint` (design 03 §1.3). `packages/schemas/src/rpc-error.ts` holds the catalogue: 43 database codes and three more from Edge Functions (`pin_off_road`, `route_too_short`, `upstream_timeout`). Anything outside it reads as `unknown` and carries nothing from the server. `tools/checks/error-catalogue.test.ts` compares the list with the migrations; the English strings are in `packages/i18n/en.json`.

## Idempotency and rate limits

- Writes that must not run twice take a client-made id. `private.idem_begin` and `idem_finish` store a SHA-256 of the arguments and the first answer; the same key with other arguments is `idempotency_key_reused`.
- Rate limits are counted in SQL by `private.rl_hit` (table `private.rate_limit_counters`) and answer `rate_limited` with `retry_after_s`. Daily windows follow the Beirut day. Limits are `limits.*` rows of `app_settings`.
- The reverse proxy adds per-address limits for auth, realtime and the API (`infra/caddy/Caddyfile.tmpl`, `tools/checks/caddyfile.test.ts`).
