# 04 · TLS

> Sources: design 01 §7 (domains, hostnames and TLS) and 01 §3.1 (STI's HARICA certificates, "documented, DG chapter 04"); 09 §9.2 names no design section. `infra/caddy/Caddyfile.tmpl`, `infra/compose/docker-compose.cousj.yml`, `infra/scripts/preflight.sh`, `smoke.sh`, `dns-update.sh`; the staging runbook `docs/runbooks/staging-host.md`. Written at: B52 (core draft: TLS as run on staging), B108 (final, proven by the DG rehearsal).

**Draft status.** This chapter follows the files as merged. A line marked UNVERIFIED has no run on a real host behind it, and a line marked NOT BUILT describes something the design asks for that the repository does not have yet.

## What this chapter covers

Every public name of CoUSJ answers over HTTPS and nothing else: Caddy is the only program on ports 80 and 443, and it holds the certificates. This chapter says which names need a certificate, how staging gets them, what STI has to decide for production, and what to check when a name does not answer.

Who does what. CoUSJ delivers the Caddy configuration. The host's owner (the student on staging, STI in production) decides where the names point and, in production, where the certificates come from (design 01 §5.5).

## The names

Caddy serves these sites, all under `PUBLIC_BASE_DOMAIN` (design 01 §7.1; the file is `infra/caddy/Caddyfile.tmpl`):

| Name               | Serves                                                       | Staging | Production                                            |
| ------------------ | ------------------------------------------------------------ | ------- | ----------------------------------------------------- |
| `api.<domain>`     | the API gateway: sign-in, data, Realtime, storage, functions | yes     | yes                                                   |
| `console.<domain>` | the admin console (chapter 07)                               | yes     | yes                                                   |
| `tiles.<domain>`   | the map files (monthly map data, chapter 15)                 | yes     | yes                                                   |
| `www.<domain>`     | the public pages (chapter 07)                                | yes     | yes                                                   |
| `idp.<domain>`     | Keycloak, the stand-in sign-in                               | yes     | never: `CADDY_IDP_SITE=off`, and preflight refuses it |

The layout is always one name per service under one base domain (`PUBLIC_HOST_MODE=subdomains`). The single-name layout of the design's option c (a tunnel on a PC) is not built, and `preflight.sh` and `deploy.sh` both refuse any other value.

`preflight.sh` also pins the three URLs the stack hands out: `SUPABASE_PUBLIC_URL` must be exactly `https://api.<domain>`, `API_EXTERNAL_URL` exactly `https://api.<domain>/auth/v1`, and `SITE_URL` exactly `https://www.<domain>`. On staging the issuer `KEYCLOAK_ISSUER_URL` must be exactly `https://idp.<domain>/realms/usj-dev`. These are the values the phone, the console and GoTrue compare, so a certificate or a name that differs from them breaks sign-in even when every page loads.

## What Caddy does on every site

- **Certificates are Caddy's own.** The template gives Caddy only a contact address (`email {$ACME_EMAIL}`), so it uses its automatic HTTPS: it asks Let's Encrypt for one certificate per name, proves control of the name over port 80 or 443, stores the result under `/opt/cousj/data/caddy` (the folder Caddy mounts as `/data`) and renews it by itself before it expires. Nothing renews by cron and no operator step is needed (design 01 §7.2; UNVERIFIED on a real host until B16 runs it and a renewal has happened).
- **Port 80 only redirects** to HTTPS (Caddy's default). Those are the only two public ports; the provider's firewall opens 22, 80 and 443 and nothing else (chapter 02).
- **No HTTP/3.** The template sets `protocols h1 h2`, so there is no `Alt-Svc` header that a firewall or WAF in front might not carry (design 01 §7.4).
- **TLS versions.** The template sets no minimum itself; Caddy's defaults accept TLS 1.2 and 1.3, which is what design 01 §7.2 asks for. A grade check with `testssl` is part of the gates (B16c and later), not of `smoke.sh` (chapter 06a).
- **Headers on every site:** `Strict-Transport-Security: max-age=31536000; includeSubDomains` (no `preload`; STI decides that one), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, a `Permissions-Policy` that denies geolocation, camera and microphone, and no `Server` header. The console adds its own stricter set (chapter 07).
- **Logs hold no personal data.** The access log masks client addresses (`ip_mask 16 32`), drops the whole query string (it can hold a sign-in code), and deletes the `Authorization`, `Apikey`, `Cookie`, `Referer` and token headers and `Set-Cookie` and `Location` on the way out. Caddy's own error log gets the same filter. The design first wrote `query { delete * }`; a run showed that deletes only a parameter named `*`, so the template rewrites the query instead (design 01 §7.2, "note as built").
- **The containers reach the public names without leaving the host.** Caddy carries the Docker network aliases `api.<domain>` and `idp.<domain>`, so GoTrue can fetch the issuer by its public URL and get the same certificate (design 01 §5.2.3, the single-issuer rule).

## Staging: Let's Encrypt on a DuckDNS name

Staging is one Google Cloud VM with the free name `cousj-staging.duckdns.org` (ADR 0017). Every label (`api.`, `console.`, `tiles.`, `www.`, `idp.`) is a sub-name of it, so DuckDNS answers all of them with the one record, and Caddy asks for five certificates. `duckdns.org` is on the Public Suffix List, so Let's Encrypt should count the certificates against this one name, not against every DuckDNS user (design 01 §7.1: inferred from Let's Encrypt's per-registered-domain limit; UNVERIFIED).

To get certificates on a new host, in this order:

1. **The name points at the host.** The student sets the DuckDNS record to the VM's external IP (staging runbook, step 10). The host keeps it right after that: `cousj-dns-update.timer` runs `dns-update.sh`, which calls DuckDNS with `DUCKDNS_TOKEN` and an empty `ip=` so DuckDNS takes the address the request comes from. The script refuses any `PUBLIC_BASE_DOMAIN` that is not `<name>.duckdns.org` (chapter 03 explains why the timer runs on every host).
2. **Ports 80 and 443 reach the host.** Both are open in the provider's firewall, and `host-audit.sh` confirms that no container but Caddy publishes a port beyond `127.0.0.1`, and Caddy only 80 and 443 (chapter 02; it does not look at host processes).
3. **`ACME_EMAIL` is filled in.** It is one of the names the operator types by hand (chapter 03), and `preflight.sh` refuses an empty one. Caddy gives it to Let's Encrypt when it registers its account; no file of the repository says more (UNVERIFIED what the CA does with it).
4. **Deploy.** The first `deploy.sh` run starts Caddy with the rest of the stack; Caddy fetches the certificates then. `smoke.sh` waits up to two minutes for `/healthz` for exactly this reason, and it checks through Caddy with the real certificate, not around it (chapter 06a).

A name that does not answer after that is almost always one of: the record points at an old IP (run `sudo infra/scripts/dns-update.sh`; `journalctl -u cousj-dns-update` shows the timer's last runs), a firewall blocks 80 or 443, or Let's Encrypt has rate-limited the name after repeated failed attempts. In the last case wait; do not keep restarting Caddy. Caddy's own log says which (`docker compose … logs caddy` from the current release, as chapter 10 describes; chapter 13, the incident steps, is a stub at this draft's date).

**The certificates are not backed up.** `backup.sh` covers the database and the storage files (chapter 09), not `/opt/cousj/data/caddy`. A host rebuilt from a backup gets new certificates at its first deployment, which is why the DNS record must point at the new host first.

If DuckDNS is down, design 01 §7.1 names a fallback: a name of the form `api-<ip-dashed>.sslip.io`. It ties every URL to the IP, and the issuer, the app builds and the console's config would all change with it. It is a design option only: no script or runbook supports it, so it is NOT BUILT.

## Production: ACME or STI's certificates

Design 01 §7.2 gives STI two choices, and the production names are STI's to pick (the design proposes `api.cousj.usj.edu.lb`, `console.cousj.usj.edu.lb` and `tiles.cousj.usj.edu.lb`, with the bare `cousj.usj.edu.lb` for the public pages; open question OQ-4). One mismatch to settle before go-live: the template serves the public pages at `www.<PUBLIC_BASE_DOMAIN>`, not at the bare name, so with `PUBLIC_BASE_DOMAIN=cousj.usj.edu.lb` they would be at `www.cousj.usj.edu.lb` and the bare name would answer nothing. Serving the bare name is NOT BUILT; STI either accepts the `www.` name (and registers that one, chapter 05, item 10 of the registration checklist) or asks for a change to the template.

1. **ACME on the production names.** The same configuration as staging, with `PUBLIC_BASE_DOMAIN` set to the production domain. It needs USJ's DNS to point every name at the host (or at the WAF in front of it), ports 80 and 443 open from the internet to Caddy, and a real mailbox in `ACME_EMAIL`. Behind a WAF that terminates TLS and does not forward the challenge, this does not work; STI then uses the second choice. UNVERIFIED: nothing has run on a production-like host.
2. **STI's own certificates (HARICA), re-encrypted from the WAF.** Set `EDGE_TLS_MODE=files` in the host's environment file. The operator (not the repository) puts the full chain, leaf first and cross-certificate included, in `/opt/cousj/data/certs/fullchain.pem` and the key in `/opt/cousj/data/certs/privkey.pem`, owned by root (Caddy runs as root without the right to read other users' files), the key with mode 600, both plain files (a link is refused). The key must not be encrypted. One pair serves every name, so it must cover `api.`, `console.`, `tiles.` and `www.<domain>` (a wildcard does). Caddy then has a `tls` line on each site and asks Let's Encrypt for nothing; port 80 only redirects. The WAF must send the site's name (SNI) when it connects, since Caddy has no default certificate, and `TRUSTED_PROXY_CIDRS` should list the WAF so that each client keeps its own rate-limit bucket (otherwise every client is the WAF's address). `preflight.sh` refuses the deploy when a file is missing, the key is readable by others, the certificate has no subjectAltName, does not cover a name, has expired or expires within a day, or the key is not the certificate's; it never prints either file. Caddy reads the pair when it starts: after STI renews, put the new files in place and run a deploy (or restart the `caddy` container). The WAF connects to Caddy on 443 and checks this certificate. UNVERIFIED on a real host: a stock Caddy build served the pair and started no ACME, and the preflight tests ran; no WAF was in front.
3. **Plain HTTP from the WAF on an isolated network.** Set `EDGE_TLS_MODE=http`, `TRUSTED_PROXY_CIDRS` to the WAF's addresses and `EDGE_BIND_ADDRESS` to the one address of this host on the isolated network (a private address: 10/8, 172.16/12 or 192.168/16; a public, loopback or all-addresses value is refused, since Docker would pass a loopback connection on from its bridge gateway and the traffic is not encrypted). Caddy then serves `http://` sites on port 80 of that address only, with automatic HTTPS off, and Caddy does not listen on 443 (the compose file still publishes port 443 on that address, so a connection to it is accepted by Docker and then closed). The WAF must send `X-Forwarded-For` and `X-Forwarded-Proto: https`, which Caddy believes from those addresses only. `smoke.sh` calls the bind address on port 80. The network's isolation is STI's: nothing but the WAF may reach that address, since the traffic is not encrypted. The Docker aliases `api.<domain>` and `idp.<domain>` lead to a Caddy with no 443 here, so a container that called the public name over HTTPS would fail; none is known to in production (the idp site is staging only), but no run has proved it. UNVERIFIED on a real host.

If USJ's WAF fronts the names (the default of design 01 §7.4), two more facts matter: the WAF presents STI's HARICA certificate to browsers and the phone, and the certificate chain it serves must be complete, cross-certificate included, because the app trusts the system's certificate authorities only (design 01 §7.4; the oldest Android of the device matrix is tested against that chain before go-live, UNVERIFIED). Caddy behind the WAF must trust only the WAF's addresses: `TRUSTED_PROXY_CIDRS` lists them, and `preflight.sh` refuses an entry wider than a /8 (/16 for IPv6) and any value that trusts every address. The WAF chapter holds the rest (chapter 14, `docs/dg/waf-integration.md`).

## Certificates and the apps

- **The mobile app trusts the system's certificate authorities** and talks only to `https://` URLs. Only a development build may use plain HTTP (the `cleartext-guard` check keeps that out of staging and production builds; design 01 §5.2.4). So an expired or wrong certificate shows up as a failing sign-in, not as a warning the member can click through.
- **The console** is served with HSTS, so a browser that has seen the name once refuses plain HTTP and refuses a bad certificate without an override.
- **Changing the base domain** changes the issuer, the redirect URIs registered with the identity provider (chapter 05), the console's `config.js` and every app build. Treat it as a migration of the whole installation, not a setting.

## Checks

- [ ] Every name of the table above resolves to the host (`getent hosts api.<domain>` from outside the host).
- [ ] `curl -sSI https://api.<domain>/healthz` answers `200`, and the browser shows a valid certificate for each name with an expiry date weeks away.
- [ ] `curl -sSI http://api.<domain>/` redirects to HTTPS.
- [ ] `smoke.sh` ended with `smoke: OK` (chapter 06a); its checks run through Caddy with the real certificate.
- [ ] Production: STI has recorded which certificate path it chose (ACME or HARICA), who renews it and the reminder date, in the go-live checklist (chapter 12). Certificates that ACME does not renew are an item of the maintenance calendar (chapter 15).
