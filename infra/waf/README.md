# The test WAF (B50a; design 01 §7.4, ADR 0026)

Caddy with Coraza and the OWASP CRS in front of the real edge configuration, with a stand-in for the API. Local
only: the deployed stack does not include it.

- `pnpm waf:test` builds it, runs the lane's tests and removes it (Docker).
- `docker compose -f infra/waf/docker-compose.waf.yml --profile waf up -d --build --wait` leaves it running:
  `127.0.0.1:18080` with the header `Host: api.waf.test`. `WAF_ENGINE_MODE=On` blocks; the default only logs.
- Where a build needs a proxy's certificate, build the images first with a local override file, then run the
  tests with `WAF_SKIP_BUILD=1`.

## In front of the local stack

`docker-compose.stack.yml` puts the lane between the integration and sign-in suites and `supabase start` on this machine; its first lines give the command. Then run the suite with `SUPABASE_API_URL=http://127.0.0.1:18090`. Test only.
