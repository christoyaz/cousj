# b08b-lan-sign-in-host

The local stack's sign-in host can be the PC's LAN name, so a phone on the same Wi-Fi can sign in (design 01 §5.2.3; B08b device checks).

Notes as built:

- Design 01 §5.2.3 names `scripts/lan-host.sh` and a dashed `<LAN>` (`192-168-1-20`). As built: no script, the PC's address is typed (`COUSJ_LAN_IP=192.168.1.20`) and the names use dots, as the default `127.0.0.1.sslip.io` does. The compose alias for the issuer host now follows `COUSJ_LAN_IP`, so GoTrue reaches Keycloak inside Docker without public DNS.
- Proved on a local stack in the cloud VM (`/etc/hosts` standing in for sslip.io's DNS): started with `COUSJ_LAN_IP=192.168.1.20`, GoTrue held the LAN issuer and callback, kept them through `supabase db reset`, and `pnpm idp:test` passed 80 of 80 through the LAN names; started the default way, 80 of 80 again; a bare `supabase start` left the literal `env(KEYCLOAK_ISSUER_URL)` and `lan-env --check` refused it.
- NOT proven: a real phone, the PC's firewall (ports 8080, 54321 and 8081 must be open to the LAN), Docker in WSL2 publishing those ports on the LAN address, and a router that answers sslip.io names with private addresses. The USB route (`adb reverse`, default names) is unchanged.
- IG chapters 04, 06 (section 6.8, which said "NOT BUILT"), 09 (sections 9.3 and the `KC_HOSTNAME` hint) and 10 (the generated `apps/mobile/android` folder and the variable) were rewritten for this; the demo seed still writes the issuer `idp.127.0.0.1.sslip.io` into `identity_links` and `identity_data.iss` (cosmetic: nothing reads it for authorisation); none of the phone steps (firewall, `--lan` Metro on an `sslip.io` name, router DNS) was run on a phone.

## CHANGELOG

### Added

- B08b: `COUSJ_LAN_IP` (the PC's private IPv4 address) makes `pnpm dev:up` start GoTrue, Keycloak and the compose alias on `idp.<address>.sslip.io`, so a phone on the Wi-Fi can sign in to the local stack; `pnpm dev:lan` prints the phone build's two values. With it unset the sign-in names stay the `127.0.0.1.sslip.io` ones, but the stack must now be started with `pnpm dev:up` (a bare `supabase start` leaves GoTrue the literal `env(KEYCLOAK_ISSUER_URL)`; `dev:up` refuses that).

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                                                        |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fri 18 Dec 2026 | B08b | Cloud thread (Claude Sonnet): the sign-in host of `supabase/config.toml` read from the environment through `tools/dev/lan-env.ts`; proved on a real local stack in the VM (LAN name and default), no phone was used. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Recorded in full                          |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Fri 18 Dec 2026 | B08b | Decided by Claude (critical path, student reads the sign-in change): `config.toml` reads `url` and `redirect_uri` from `env(KEYCLOAK_ISSUER_URL)` and `env(GOTRUE_CALLBACK_URL)`; the Supabase CLI leaves an unset `env(...)` as literal text, so the defaults come from `tools/dev/lan-env.ts` (run by `dev:up` and `dev:down`) and from the CI step that starts the stack. One input, `COUSJ_LAN_IP`, accepts only 127.0.0.1 or a private IPv4 address, because GoTrue trusts the issuer it is given. `dev:up` ends with `lan-env --check`, which fails on a literal `env(...)` or a stack started for another address. | `tools/dev/lan-env.ts`, `lan-env.test.ts` |
