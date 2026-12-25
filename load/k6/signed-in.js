/* global __ENV, open -- the k6 runtime provides both */
// The signed-in morning peak (design 09 §4.13, 01 §15.1), part 2: members who are signed in read the app's busiest
// calls, under the design's request rate. Run it with `node tools/load/run.ts --scenario signed-in --tokens <file>`
// (ADR 0032), never by hand. LOCAL STACK ONLY: the members are the demo's fictitious personas (tools/load/tokens.ts
// signs them in), the runner refuses every other target and this script refuses it again by itself.
// Reads only; the writes (request, accept, chat) are not in this scenario (see docs/runbooks/load-test.md).
//   PROFILE=smoke  5 requests a second for 20 s.   PROFILE=peak  the ramp and burst of morning-peak.js.
// Each request picks one call by weight: search 50 %, home 20 %, account state 15 %, conversations 15 %. A search
// is the first thing a signed-in member does (one of the 10 to-campus corridors of the demo data) and the member
// is the token the request number lands on, so the 60 searches in 10 minutes each member may make (08 §14.2) are
// spread. An answer that is the server's rate limit is counted as `rate_limited` and is neither a failure nor a
// timing (search_ms and rpc_ms leave them out): the run says how many there were, so a run that mostly hit the limit
// shows it. The member and the call both come from the request number, so with exactly 20 members half of them make
// every search and half none (20 divides the call cycle): use a count that does not divide 20 (35 is the most the
// token tool signs in). Every size still passes the 60 searches in 10 minutes of a peak run, so `rate_limited` is
// expected there. The staging read profile (Christo's small run) is a later part, with its evidence.
import http from 'k6/http';
import exec from 'k6/execution';
import { SharedArray } from 'k6/data';
import { check } from 'k6';
import { Counter, Trend } from 'k6/metrics';

// The local stack, and nothing else.
const ALLOWED_TARGET = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/;
const BASE_URL = __ENV.BASE_URL || '';
const PROFILE = __ENV.PROFILE || 'smoke';
const KEY = __ENV.COUSJ_LOAD_APIKEY || '';
const DAY = __ENV.SEARCH_DATE || '';

if (!ALLOWED_TARGET.test(BASE_URL)) {
  throw new Error(
    'refused: BASE_URL is not the local stack (the signed-in scenario is local only)',
  );
}
if (PROFILE !== 'smoke' && PROFILE !== 'peak') {
  throw new Error('refused: PROFILE is smoke or peak');
}
if (KEY === '') throw new Error('refused: COUSJ_LOAD_APIKEY is not set');
if (!/^\d{4}-\d{2}-\d{2}$/.test(DAY)) throw new Error('refused: SEARCH_DATE is not a day');

// The runner mounts the token file here, read-only.
const members = new SharedArray('members', () => JSON.parse(open('/tokens/tokens.json')));
if (members.length < 1) throw new Error('refused: the token file holds no member');

// One search per to-campus corridor of the demo data: campus code, the pin of the demo trip and its arrival time.
const CASES = [
  { code: 'CFDSS', lat: 33.915, lng: 35.585, time: '07:50' },
  { code: 'CIS', lat: 33.855, lng: 35.54, time: '08:15' },
  { code: 'CLN', lat: 34.4367, lng: 35.834, time: '07:55' },
  { code: 'CLS', lat: 33.561, lng: 35.376, time: '08:05' },
  { code: 'CSH', lat: 33.9817, lng: 35.6267, time: '08:05' },
  { code: 'CSM', lat: 33.9817, lng: 35.6267, time: '08:10' },
  { code: 'CST', lat: 33.9817, lng: 35.6267, time: '08:10' },
  { code: 'CST', lat: 34.017, lng: 35.662, time: '08:15' },
  { code: 'CZB', lat: 33.846, lng: 35.902, time: '07:45' },
  { code: 'CZB-TAA', lat: 33.819, lng: 35.855, time: '07:55' },
];

const SMOKE = {
  executor: 'constant-arrival-rate',
  rate: 5,
  timeUnit: '1s',
  duration: '20s',
  preAllocatedVUs: 10,
  maxVUs: 20,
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

const rateLimited = new Counter('rate_limited');
const searchMs = new Trend('search_ms', true);
const searchRows = new Trend('search_rows');
// The other calls' time, kept apart from the searches and from the rate-limited answers (which are quick).
const rpcMs = new Trend('rpc_ms', true);

export const options = {
  scenarios: { signed_in: PROFILE === 'peak' ? PEAK : SMOKE },
  // 01 §15.1: search p95 < 300 ms, other RPCs p95 < 500 ms, errors < 0.5 %; a rate-limited answer is not an error.
  thresholds: {
    http_req_failed: ['rate<0.005'],
    checks: ['rate>0.995'],
    search_ms: ['p(95)<300'],
    rpc_ms: ['p(95)<500'],
  },
};

export function setup() {
  // The campus ids are the local database's own: read them once, as the first member.
  const response = http.get(`${BASE_URL}/rest/v1/campuses?select=id,code&active=eq.true`, {
    headers: headers(members[0].token),
    redirects: 0,
  });
  if (response.status !== 200) throw new Error('setup: campuses did not answer 200');
  const ids = {};
  for (const row of response.json()) ids[row.code] = row.id;
  return { ids };
}

function headers(token) {
  return { apikey: KEY, authorization: `Bearer ${token}`, 'content-type': 'application/json' };
}

function rpc(name, body, token, kind) {
  return http.post(`${BASE_URL}/rest/v1/rpc/${name}`, JSON.stringify(body), {
    headers: headers(token),
    tags: { kind, rpc: name },
    // Never follow a redirect: it could leave the local stack, with a member's token (08 §25.2).
    redirects: 0,
    // 429 is the server's own rate limit, handled below; every other 4xx or 5xx is a failed request.
    responseCallback: http.expectedStatuses(200, 429),
    timeout: '60s',
  });
}

export default function (data) {
  const n = exec.scenario.iterationInTest;
  const member = members[n % members.length];
  const pick = (n * 7 + 3) % 20;
  let name = 'search_trips';
  let response;
  if (pick < 10) {
    const c = CASES[Math.floor(n / members.length + n) % CASES.length];
    const campusId = data.ids[c.code];
    response = rpc(
      name,
      {
        p_direction: 'to_campus',
        p_campus_id: campusId,
        p_pin_lat: c.lat,
        p_pin_lng: c.lng,
        p_local_date: DAY,
        p_local_time: c.time,
      },
      member.token,
      'search',
    );
    if (response.status === 200) {
      const rows = bodyOf(response);
      if (Array.isArray(rows)) {
        searchMs.add(response.timings.duration);
        searchRows.add(rows.length);
      }
    }
  } else if (pick < 14) {
    name = 'get_home';
    response = rpc(name, {}, member.token, 'rpc');
  } else if (pick < 17) {
    name = 'get_my_account_state';
    response = rpc(name, {}, member.token, 'rpc');
  } else {
    name = 'list_conversations';
    response = rpc(name, {}, member.token, 'rpc');
  }
  if (response.status === 429) {
    rateLimited.add(1);
    return;
  }
  if (name !== 'search_trips' && response.status === 200) rpcMs.add(response.timings.duration);
  // A 200 whose body is not what the read returns (a list for the search, JSON for the others) fails the check too:
  // k6 does not fail a run on an exception in the script, so the body is read without throwing.
  check(response, {
    [`${name} answers 200`]: (r) =>
      r.status === 200 && (name === 'search_trips' ? Array.isArray(bodyOf(r)) : bodyOf(r) !== null),
  });
}

function bodyOf(response) {
  try {
    return response.json();
  } catch {
    return null;
  }
}
