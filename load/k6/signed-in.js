/* global __ENV, open -- the k6 runtime provides both */
// The signed-in morning peak (design 09 §4.13, 01 §15.1), part 2: members who are signed in read the app's busiest
// calls, under the design's request rate. Run it with `node tools/load/run.ts --scenario signed-in --tokens <file>`
// (ADR 0032), never by hand. The members are the demo's fictitious personas (tools/load/tokens.ts signs them in); the runner
// refuses every target but the local stack and, for PROFILE=staging, our staging API, and this script refuses again by itself.
// Reads only; the writes (request, accept, chat) are not in this scenario (see docs/runbooks/load-test.md).
//   PROFILE=smoke  5 requests a second for 20 s.   PROFILE=peak  the ramp and burst of morning-peak.js.
//   PROFILE=staging  Christo's one small run on our staging host (23 Dec 2026): 20 virtual users for 5 minutes, each
//                    one is its own member (20 different fictitious members, never a staff one), and makes ONE read
//                    every 4 seconds in turn: search, My trips, trip detail (of the first trip in that My trips answer, when the member has one).
//                    About 5 requests a second in all and 25 searches a member in the run, far inside the 60 in 10
//                    minutes of 08 §14.2. Reads only: no request, seat, message or position. k6 aborts at once above
//                    1 % failed requests or failed checks (judged from 10 s into the run); a request without an answer fails after
//                    5 s.
// Each request picks one call by weight: search 50 %, home 20 %, account state 15 %, conversations 15 %. A search
// is the first thing a signed-in member does (one of the 10 to-campus corridors of the demo data) and the member
// is the token the request number lands on, so the 60 searches in 10 minutes each member may make (08 §14.2) are
// spread. An answer that is the server's rate limit is counted as `rate_limited` and is neither a failure nor a
// timing (search_ms and rpc_ms leave them out): the run says how many there were, so a run that mostly hit the limit shows it.
// The member and the call both come from the request number, so with exactly 20 members half of them make
// every search and half none (20 divides the call cycle): on the local stack use a count that does not divide 20
// (35 is the most the token tool signs in). Every size still passes the 60 searches in 10 minutes of a peak run, so
// `rate_limited` is expected there.
import http from 'k6/http';
import exec from 'k6/execution';
import { SharedArray } from 'k6/data';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

// The local stack; our staging host's API only for PROFILE=staging (a test compares the pattern).
const ALLOWED_TARGET = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/;
const STAGING_ORIGIN = 'https://api.cousj-staging.duckdns.org';
const STAGING_VUS = 20;
const BASE_URL = __ENV.BASE_URL || '';
const PROFILE = __ENV.PROFILE || 'smoke';
const KEY = __ENV.COUSJ_LOAD_APIKEY || '';
const DAY = __ENV.SEARCH_DATE || '';

if (!ALLOWED_TARGET.test(BASE_URL) && !(PROFILE === 'staging' && BASE_URL === STAGING_ORIGIN)) {
  throw new Error(
    'refused: BASE_URL is not the local stack (the signed-in scenario runs on our staging host only with PROFILE=staging)',
  );
}
if (PROFILE !== 'smoke' && PROFILE !== 'peak' && PROFILE !== 'staging') {
  throw new Error('refused: PROFILE is smoke, peak or staging');
}
if (KEY === '') throw new Error('refused: COUSJ_LOAD_APIKEY is not set');
if (!/^\d{4}-\d{2}-\d{2}$/.test(DAY)) throw new Error('refused: SEARCH_DATE is not a day');

// The runner mounts the token file here, read-only.
const members = new SharedArray('members', () => JSON.parse(open('/tokens/tokens.json')));
if (members.length < 1) throw new Error('refused: the token file holds no member');
// The staging run is 20 virtual users and each is a different member: fewer tokens, or one token twice, would put two
// on one member. (A SharedArray is read by index: the loop avoids array methods it may not have.)
if (PROFILE === 'staging') {
  // The run uses the first 20 entries (one per virtual user): those are the ones that must be 20 different members.
  const tokens = new Set();
  const users = new Set();
  const used = Math.min(members.length, STAGING_VUS);
  for (let i = 0; i < used; i += 1) {
    tokens.add(members[i].token);
    users.add(members[i].user);
  }
  if (used < STAGING_VUS || tokens.size < STAGING_VUS || users.size < STAGING_VUS) {
    throw new Error('refused: the staging run needs 20 different members in the token file');
  }
}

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

// The run is 5 minutes, or 1 to 5 when the runner is given --minutes (the student's 24 Dec repeat is 2): never longer.
const MINUTES = Number(__ENV.STAGING_MINUTES || 5);
if (PROFILE === 'staging' && !(Number.isInteger(MINUTES) && MINUTES >= 1 && MINUTES <= 5)) {
  throw new Error('STAGING_MINUTES: a whole number from 1 to 5');
}
const STAGING = {
  executor: 'constant-vus',
  vus: STAGING_VUS,
  duration: `${String(MINUTES)}m`,
  gracefulStop: '5s',
};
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
// The staging reads time each member's FIRST search apart from the later ones: a cold start shows as the first being slow.
const searchFirstMs = new Trend('search_first_ms', true);
const searchLaterMs = new Trend('search_later_ms', true);
let searchesSeen = 0; // per virtual user: every VU has its own copy of the script's state
// The other calls' time, kept apart from the searches and from the rate-limited answers (which are quick).
const rpcMs = new Trend('rpc_ms', true);

const SCENARIO = PROFILE === 'peak' ? PEAK : PROFILE === 'staging' ? STAGING : SMOKE;
// Christo's stop rule for staging: more than 1 % failed requests, or failed checks (a wrong answer that is not a 4xx or
// 5xx), ends the run at once. Elsewhere the thresholds only judge the run at its end.
const ABORT = { abortOnFail: true, delayAbortEval: '10s' };
const FAILED = PROFILE === 'staging' ? [{ threshold: 'rate<0.01', ...ABORT }] : ['rate<0.005'];
const CHECKS =
  PROFILE === 'staging' ? [{ threshold: 'rate>0.99', ...ABORT }, 'rate>0.995'] : ['rate>0.995'];

export const options = {
  scenarios: { signed_in: SCENARIO },
  // 01 §15.1: search p95 < 300 ms, other RPCs p95 < 500 ms, errors < 0.5 %; a rate-limited answer is not an error.
  thresholds: {
    http_req_failed: FAILED,
    checks: CHECKS,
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
    timeout: PROFILE === 'staging' ? '5s' : '60s',
  });
}

// The staging run searches the way the app does since #784: the search-trips Edge Function, with the member's token
// (it reads search_trips, then one refine, then ranks). Its answer is {mode, results}.
function fn(name, body, token, kind) {
  return http.post(`${BASE_URL}/functions/v1/${name}`, JSON.stringify(body), {
    headers: headers(token),
    tags: { kind, rpc: name },
    redirects: 0,
    responseCallback: http.expectedStatuses(200, 429),
    timeout: '5s',
  });
}

// The staging run's trip detail follows the first trip of this member's own My trips answer that get_trip accepts (it is
// the trip page of a member linked to the trip: a trip a search found, or a cancelled seat, answers not_found); k6
// gives each VU its own copy.
let lastTrip = null;
const SEAT_READABLE = [
  'confirmed',
  'boarded',
  'completed',
  'no_show',
  'driver_no_show',
  'disputed',
];

/** The answer's body when it is a JSON object (the trip page), else null. */
function objectOf(response) {
  try {
    const value = response.json();
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

// The search-trips function's answer is {mode, results}: `results` is the list of rows, ranked (search-trips/rank.ts;
// the api-client's parseSearchAnswer reads the same). Read as `trips` until the 04:57Z staging run, which marked 17
// good 200 answers failed (the server's log showed 3 failures of 20, not 20): a 200 whose body has no `results`
// list is still a failed check.
function tripsOf(response) {
  const value = objectOf(response);
  return value !== null && Array.isArray(value.results) ? value.results : null;
}

function listOf(response) {
  try {
    const value = response.json();
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

// One read, then ALWAYS a pause of 4 s (finally: an answer the script cannot read must never turn the loop hot): the
// staging profile's turn (search, My trips, trip detail), reads only.
function stagingTurn(data) {
  let name = 'search_trips';
  try {
    const member = members[(exec.vu.idInTest - 1) % members.length];
    const step = exec.vu.iterationInScenario % 3;
    let response;
    if (step === 0) {
      const c =
        CASES[(exec.vu.idInTest + Math.floor(exec.vu.iterationInScenario / 3)) % CASES.length];
      response = fn(
        'search-trips',
        {
          direction: 'to_campus',
          campus_id: data.ids[c.code],
          pin: { lat: c.lat, lng: c.lng },
          local_date: DAY,
          local_time: c.time,
        },
        member.token,
        'search',
      );
    } else if (step === 2 && lastTrip !== null) {
      name = 'get_trip';
      response = rpc(name, { p_trip_id: lastTrip }, member.token, 'rpc');
    } else {
      name = 'list_my_trips';
      const from = new Date(new Date(`${DAY}T00:00:00Z`).getTime() - 24 * 3600 * 1000);
      const to = new Date(from.getTime() + 9 * 24 * 3600 * 1000);
      response = rpc(
        name,
        { p_from: from.toISOString(), p_to: to.toISOString(), p_role: 'all' },
        member.token,
        'rpc',
      );
    }
    if (response.status === 429) {
      rateLimited.add(1);
      return;
    }
    const rows =
      name === 'search_trips' && response.status === 200
        ? tripsOf(response)
        : name === 'list_my_trips' && response.status === 200
          ? listOf(response)
          : null;
    const page = name === 'get_trip' && response.status === 200 ? objectOf(response) : null;
    if (response.status === 200) {
      if (name === 'search_trips') {
        searchMs.add(response.timings.duration);
        (searchesSeen === 0 ? searchFirstMs : searchLaterMs).add(response.timings.duration);
        searchesSeen += 1;
        if (rows !== null) searchRows.add(rows.length);
      } else {
        rpcMs.add(response.timings.duration);
      }
    }
    if (name === 'list_my_trips' && rows !== null) {
      const row = rows.find(
        (r) => r !== null && (r.side === 'driving' || SEAT_READABLE.includes(r.status)),
      );
      lastTrip = row === undefined ? null : row.trip_id;
    }
    // A failed answer says what it was (status, then the first 120 characters of its error body): the run's log is
    // all there is to find a cause with. Error bodies carry a code and a message, never the member's token.
    if (response.status !== 200)
      console.error(
        `${name} answered ${String(response.status)}: ${String(response.body).slice(0, 120)}`,
      );
    // ONE check a turn: a 200 whose body is not what the call returns (a list, or the trip page object) fails it just
    // like a 4xx or 5xx, so the 1 % stop of the owner's rule counts it once.
    check(response, {
      [`${name} answers 200 with its body`]: (r) =>
        r.status === 200 && (name === 'get_trip' ? page !== null : rows !== null),
    });
  } catch {
    // The turn threw (an answer the script could not read): that is a failed check too, never a silent one.
    check(null, { [`${name} turn ran without an error`]: () => false });
  } finally {
    sleep(4);
  }
}

export default function (data) {
  if (PROFILE === 'staging') return stagingTurn(data);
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
