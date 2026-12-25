/* global __ENV -- the k6 runtime provides it */
// The morning peak (design 09 §4.13, 01 §15.1), part 1: the public config RPC under the design's request rate.
// Run it with `node tools/load/run.ts` (ADR 0032), never by hand: the runner refuses every target but the local stack
// and our own staging host, and this script refuses them again by itself. Fictitious data only; no member signs in
// here (the signed-in search, request, accept and chat steps are the next part).
//   PROFILE=smoke  5 requests a second for 20 s.
//   PROFILE=peak   ramp to 10 requests a second (the average, 01 §15.1), hold, a burst of 100 for 30 s, back down.
//   PROFILE=staging  the small run Christo allowed on staging: 20 virtual users for 5 minutes, one request a second each,
//                    aborted by k6 itself when more than 1 % of the requests fail.
import http from 'k6/http';
import { check, sleep } from 'k6';

// Keep this text equal to K6_ALLOWED_TARGET of tools/load/target-guard.ts (a test compares them).
const ALLOWED_TARGET =
  /^(?:http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}|https:\/\/(?:api\.)?cousj-staging\.duckdns\.org)$/;
const BASE_URL = __ENV.BASE_URL || '';
const PROFILE = __ENV.PROFILE || 'smoke';
const KEY = __ENV.COUSJ_LOAD_APIKEY || '';

if (!ALLOWED_TARGET.test(BASE_URL)) {
  throw new Error('refused: BASE_URL is neither the local stack nor our staging host');
}
if (PROFILE !== 'smoke' && PROFILE !== 'peak' && PROFILE !== 'staging') {
  throw new Error('refused: PROFILE is smoke, peak or staging');
}
if (PROFILE !== 'staging' && BASE_URL.startsWith('https://')) {
  throw new Error('refused: on our staging host only the staging profile runs');
}
if (PROFILE === 'staging' && !BASE_URL.startsWith('https://')) {
  throw new Error('refused: the staging profile is for our staging host');
}
if (KEY === '') throw new Error('refused: COUSJ_LOAD_APIKEY is not set');

const SMOKE = {
  executor: 'constant-arrival-rate',
  rate: 5,
  timeUnit: '1s',
  duration: '20s',
  preAllocatedVUs: 10,
  maxVUs: 20,
};
const STAGING = {
  executor: 'constant-vus',
  vus: 20,
  duration: '5m',
  gracefulStop: '5s',
};
const PEAK = {
  executor: 'ramping-arrival-rate',
  startRate: 1,
  timeUnit: '1s',
  preAllocatedVUs: 100,
  maxVUs: 400,
  stages: [
    { target: 10, duration: '1m' },
    { target: 10, duration: '3m' },
    { target: 100, duration: '10s' },
    { target: 100, duration: '30s' },
    { target: 10, duration: '10s' },
    { target: 0, duration: '30s' },
  ],
};

const SCENARIO = PROFILE === 'peak' ? PEAK : PROFILE === 'staging' ? STAGING : SMOKE;
// Christo's stop rule for staging (23 Dec 2026): more than 1 % errors ends the run at once. A redirect or any other
// wrong answer is a failed check, not a failed request, so the checks abort too; a request that hangs fails after 5 s.
const ABORT = { abortOnFail: true, delayAbortEval: '10s' };
const FAILED = PROFILE === 'staging' ? [{ threshold: 'rate<0.01', ...ABORT }] : ['rate<0.005'];
const CHECKS =
  PROFILE === 'staging' ? [{ threshold: 'rate>0.99', ...ABORT }, 'rate>0.995'] : ['rate>0.995'];

export const options = {
  scenarios: { public_config: SCENARIO },
  // 09 §4.13: RPC p95 < 500 ms, error rate < 0.5 %.
  thresholds: {
    http_req_failed: FAILED,
    // A redirect or any other answer than 200 is not a pass (k6 counts a 3xx as not failed).
    checks: CHECKS,
    'http_req_duration{kind:rpc}': ['p(95)<500'],
  },
};

export default function () {
  const response = http.post(`${BASE_URL}/rest/v1/rpc/get_public_config`, '{}', {
    headers: { apikey: KEY, 'content-type': 'application/json' },
    tags: { kind: 'rpc' },
    timeout: PROFILE === 'staging' ? '5s' : '60s',
    // Never follow a redirect: it could leave our own hosts, with the key (08 §25.2).
    redirects: 0,
  });
  check(response, { 'public config answers 200': (r) => r.status === 200 });
  // The staging profile paces each virtual user to one request a second: 20 users, at most about 20 requests a second.
  if (PROFILE === 'staging') sleep(1);
}
