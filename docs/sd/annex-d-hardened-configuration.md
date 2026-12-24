# Annex D · Hardened configuration export

> Sources: 08 §24 (annexes). Written at: B106 (every chapter and annex; `BUILD-STEPS.md` B106).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

The settings **as written in the repository**. They were not exported from a running server, so this is the intended configuration of the staging host, not a proof of its state. No production configuration exists. Secret values are never in the repository.

Sources: `infra/compose/staging.plain.env`, `infra/compose/docker-compose.cousj.yml`, `infra/caddy/`, `infra/realtime/tenant.json`, `supabase/config.toml` (local), `infra/keycloak/realm-usj-dev.json`, `infra/scripts/deploy.sh`.

TODO(docs): the export read back from the host (Auth settings document, `host-audit.sh` output) and the production values (B106).

## D.1 Auth (staging)

| Setting                          | Value                                                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Providers                        | fictitious OpenID provider (`keycloak`) only; Azure off                                                                |
| E-mail, phone, anonymous sign-up | off                                                                                                                    |
| New accounts                     | only through single sign-on, filtered by the Before User Created hook (provider, tenant id, e-mail domain allow-lists) |
| Hooks                            | Before User Created and Custom Access Token on                                                                         |
| Access token lifetime            | 3600 s                                                                                                                 |
| Session time limit               | 720 h (30 days), also checked by the token hook                                                                        |
| Signing keys                     | ES256                                                                                                                  |
| Redirect allow-list              | `cousj-staging://auth/callback`, `https://console.<domain>/auth/callback`                                              |
| Client address for Auth limits   | written by Caddy only (`Sb-Forwarded-For`)                                                                             |
| MFA settings                     | upstream defaults; not set by our files                                                                                |
| Refresh token rotation and reuse | set for the local stack only (`supabase/config.toml`); upstream defaults on staging, not verified                      |

The local `supabase/config.toml` differs: development callback, local provider, TOTP off.

## D.2 Database and API

| Setting          | Value                                                                           |
| ---------------- | ------------------------------------------------------------------------------- |
| Exposed schemas  | `public`, `graphql_public`, `svc`                                               |
| Maximum rows     | 1000                                                                            |
| Anonymous role   | one function, `get_public_config()`                                             |
| Client writes    | none directly; changes go through functions (chapter [05](05-authorization.md)) |
| Database logging | DDL and slow statements                                                         |
| Edge Functions   | the gateway checks no token; each function checks its own caller                |

## D.3 Realtime (`infra/realtime/tenant.json`, staging)

Private channels only; 500 concurrent users; 200 events/s; 100 joins/s; 200 000 bytes/s; 100 channels per client; 1000 listener connections.

## D.4 Proxy (Caddy)

| Setting                                    | Value                                                                                                                                         |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Public ports                               | 80 and 443 only; every other published port binds 127.0.0.1                                                                                   |
| Protocols                                  | HTTP/1.1 and HTTP/2; admin API off                                                                                                            |
| TLS                                        | automatic certificates (other modes: supplied files, or TLS ended by a WAF)                                                                   |
| Public paths on the API name               | `/auth`, `/rest`, `/realtime`, `/storage`, `/functions` (each `/v1/`) and `/healthz`; the rest 404                                            |
| Body limit                                 | 6 MB; 64 KiB for REST and function calls                                                                                                      |
| Request timeouts                           | headers 10 s, body 60 s                                                                                                                       |
| Rate limits per client address, per minute | auth 30, realtime 60, API 600                                                                                                                 |
| Headers, all sites                         | HSTS (1 year, subdomains), `nosniff`, `no-referrer`, permissions policy, no `Server`                                                          |
| Console                                    | strict CSP (`default-src 'none'`, scripts from self, connect to the API only, `frame-ancestors 'none'`), COOP and CORP same-origin, `noindex` |
| Forwarded-for                              | no proxy trusted unless named                                                                                                                 |
| Identity provider name (staging)           | admin console and master realm answer 404; sign-in pages rate-limited                                                                         |
| Caddy container                            | all capabilities dropped but port binding; no new privileges                                                                                  |

## D.5 Services

- Images pinned by digest; logs rotated at 10 MB x 5.
- Studio is reached only through an SSH tunnel; its AI assistant has no key.
- Only the Caddy service sets capability restrictions; the others run with the upstream defaults.
- Demo identity provider: registration and password reset off, brute-force protection on. The two fictitious staff accounts take their password from the host’s `STAFF_PERSONA_PASSWORD` through `infra/scripts/demo-reset.sh`; no run on the host is recorded here.
- Host checks: `infra/scripts/host-audit.sh` (SSH keys only, no root login, two named users, fail2ban, unattended upgrades, root-only environment file). No run of it is recorded here.
