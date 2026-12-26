# Test WAF, recorded local run of Thu 24 Dec 2026 (B50a; design 08 §23 ADD-SEC-WAF)

Command: `WAF_SKIP_BUILD=1 pnpm waf:test --reporter=verbose`, at commit `2867f410614bf7a1c00d82c638d834550a18bcf4` (a branch commit on top of
`main` commit `a557033bc`; `infra/waf`, `infra/caddy` and `tools/waf` are the same there).

The two images were built first from `infra/waf/Dockerfile` and `infra/caddy/Dockerfile` with one added line that
copies the build machine's proxy certificate into the builder stage; every pin is unchanged and the certificate is
not in the final image.

This run is local, with a stand-in for the API. It does not show anything about the staging host or USJ's own WAF
(STI's).

```text
✓ waf/lane.int.test.ts > detection mode (the lane’s default) > passes every normal call, and no rule matches one 310ms
✓ waf/lane.int.test.ts > detection mode (the lane’s default) > still matches rule 932240 outside its exclusion (0) 180ms
✓ waf/lane.int.test.ts > detection mode (the lane’s default) > still matches rule 931130 outside its exclusion (1) 179ms
✓ waf/lane.int.test.ts > detection mode (the lane’s default) > still matches rule 931130 outside its exclusion (2) 177ms
✓ waf/lane.int.test.ts > detection mode (the lane’s default) > still matches rule 932236 outside its exclusion (3) 176ms
✓ waf/lane.int.test.ts > detection mode (the lane’s default) > still matches rule 942150 outside its exclusion (4) 182ms
✓ waf/lane.int.test.ts > detection mode (the lane’s default) > keeps tokens and coordinates out of every log (PT-LOG-01) 256ms
✓ waf/lane.int.test.ts > detection mode (the lane’s default) > logs an injection it lets through 106ms
✓ waf/lane.int.test.ts > blocking mode > still passes every normal call (PT-WAF-02, the shapes) 213ms
✓ waf/lane.int.test.ts > blocking mode > blocks an injection with a JSON 403 and a support ID, which the client reads (PT-WAF-06) 18ms
✓ waf/lane.int.test.ts > blocking mode > is read as edge_blocked from an F5-style page sent at 200 (PT-WAF-06) 4ms
✓ waf/lane.int.test.ts > blocking mode > still sees an injection in an argument that has an exclusion 4ms
✓ waf/lane.int.test.ts > blocking mode > refuses a JSON body above 64 KiB itself, with the block answer 1ms
✓ waf/lane.int.test.ts > blocking mode > answers a body it cannot parse with the block answer too 2ms
✓ waf/lane.int.test.ts > blocking mode > keeps each exclusion narrow: another argument 4ms
✓ waf/lane.int.test.ts > blocking mode > keeps each exclusion narrow: another function 4ms
✓ waf/lane.int.test.ts > blocking mode > keeps each exclusion narrow: a token argument elsewhere 4ms
✓ waf/lane.int.test.ts > what the log of a matched request holds (PT-LOG-01) > writes no header, body or query string, and masks the client address 496ms
✓ waf/lane.int.test.ts > what the log of a matched request holds (PT-LOG-01) > keeps no message text, position, name or e-mail of a matched request 1045ms
✓ waf/lane.int.test.ts > what the log of a matched request holds (PT-LOG-01) > keeps answering after one request that matches many rules many times 273ms
✓ waf/lane.int.test.ts > what the log of a matched request holds (PT-LOG-01) > copies nothing from a line it cannot read 174ms
✓ waf/lane.int.test.ts > what the log of a matched request holds (PT-LOG-01) > keeps no token or query when the server behind it is down 3319ms
✓ waf/lane.int.test.ts > what the log of a matched request holds (PT-LOG-01) > comes up again after a restart 2652ms
✓ waf/lane.int.test.ts > what the log of a matched request holds (PT-LOG-01) > logs the support ID the block answer gives 93ms
✓ waf/lane.int.test.ts > the client address through the WAF (PT-WAF-03) > gives the API the client’s own address, whatever the client claims 643ms
✓ waf/lane.int.test.ts > the client address through the WAF (PT-WAF-03) > counts each client apart, and a forged address buys no new count 4177ms
Test Files  1 passed (1)
Tests  26 passed (26)
Start at  09:59:55
Duration  69.38s (tests 99%)
```
