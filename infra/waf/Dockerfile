# The test WAF (design 01 §7.4; ADR 0026): a second build of our Caddy with coraza-caddy (OWASP Coraza) and the
# OWASP Core Rule Set 4.25 LTS. A stand-in for USJ's WAF; never part of production. Every input is pinned: the
# base images by digest, the module by version (checked against the Go checksum database), the rules by checksum.
FROM caddy:2.11.9-builder@sha256:409a9e515de42fb07fda78ac23b0c37f75d6a039858c399cad3de5c1c97eeeeb AS build
RUN xcaddy build v2.11.9 \
    --with github.com/corazawaf/coraza-caddy/v2@v2.6.2

FROM caddy:2.11.9@sha256:ba5419d52b77fc3e52d78418342ed27f009d9d36dbae790d12a5dfbbde1b4ab7
ADD --checksum=sha256:1cadbaa1fd9b916d0f55a7645a64912695bbfaa9468700c41e4dae01c96dc3c7 \
    https://github.com/coreruleset/coreruleset/releases/download/v4.25.3/coreruleset-4.25.3-minimal.tar.gz /tmp/crs.tgz
RUN mkdir -p /etc/coraza/crs && tar -xzf /tmp/crs.tgz -C /etc/coraza/crs --strip-components=1 && rm /tmp/crs.tgz
COPY --from=build /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
COPY coraza.conf cousj-exclusions.conf redact.awk /etc/coraza/
# Not root: the port is above 1024, and only Caddy's two state folders need to be writable.
RUN mkdir -p /data /config && chown -R 10001:10001 /data /config
USER 10001:10001
# Every line passes through redact.awk before Docker keeps it, the audit entries through their own pipe.
# Caddy stays process 1.
CMD ["/bin/sh", "-c", "rm -f /tmp/log /tmp/audit && mkfifo /tmp/log /tmp/audit && { awk -f /etc/coraza/redact.awk < /tmp/audit & awk -f /etc/coraza/redact.awk < /tmp/log & exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile > /tmp/log 2>&1; }"]
