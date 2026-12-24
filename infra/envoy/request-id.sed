# Adds one line to Envoy's HTTP connection manager: keep the X-Request-Id Caddy made (design 01 §7.2, 08 §15.6).
# Envoy treats a request that carries X-Forwarded-For (Caddy always sends one) as an outside request and replaces its
# X-Request-Id with a new one; with this line PostgREST's audit rows, Auth and the Edge Functions see the id of the
# answer and of the access log. It is safe only because Envoy listens on 127.0.0.1 behind Caddy, which overwrites the
# header on every call (infra/caddy/Caddyfile.tmpl).
s/^\( *\)use_remote_address: true$/&\
\1preserve_external_request_id: true/
