# Runbook RB-CERT: certificates and expiring credentials (B100)

The end-date command below was run on a test host. **No certificate has been replaced on staging.**

## Purpose

No certificate or credential reaches its end date unnoticed.

## Trigger

The [watchdog](uptime-probe.md) fails on a certificate with less than 14 days left; a date in the calendar.

## Steps

1. Read the end date, from any machine:

   ```sh
   echo | openssl s_client -connect api.<domain>:443 -servername api.<domain> 2>/dev/null | openssl x509 -noout -enddate -subject
   ```

2. **Caddy's own certificates** (ACME): they renew by themselves while ports 80 and 443 reach the host and the names resolve to it. If one did not: check the name (`dns-update.sh` on DuckDNS), the firewall, then `compose logs caddy`.
3. **STI's certificates** (`EDGE_TLS_MODE=files`): put the new full chain and key in `/opt/cousj/data/certs` (`fullchain.pem`, `privkey.pem`, key mode 600), run `preflight.sh`, then deploy the running commit or restart the `caddy` container ([DG 04](../dg/04-tls.md)).
4. **The identity provider's client secret** and the backup SAS are rotated, not renewed: [RB-03](rotation.md).

## Verification

Step 1 shows the new date; `smoke: OK`; the console opens in a browser and a phone signs in (a wrong chain shows as a failed sign-in).

## Rollback

Put the previous pair back, if it is still valid, and restart `caddy`.
