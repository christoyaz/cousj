/* global __ENV, __VU, open -- the k6 runtime provides them */
// The Realtime connections (design 01 §15.1, §15.2; 09 §4.13): signed-in fictitious members each hold a WebSocket to
// the local stack's Realtime and join their own private `user:<uid>` topic, the one the app joins at start-up. It
// measures the time from the socket's open to the join's answer (target: under 1 s; the connect itself is `ws_connecting`)
// and counts a refused, unanswered or lost join and a socket the server closes before the hold ends. The run fails
// when the joined count stays under the sockets asked for, when a join fails, when a socket closes early or when the
// 95th percentile of the join is 1 s or more. Run it with
// `node tools/load/run.ts --scenario realtime --tokens <file>` (ADR 0032), never by hand. LOCAL STACK ONLY: the
// runner refuses every other target and this script refuses it again by itself.
//   PROFILE=smoke  CONNECTIONS (default 50) sockets, 20 s.   PROFILE=peak  CONNECTIONS (default 500) sockets, ramp
//   over 60 s and hold 60 s. The local tenant's own limits apply (500 concurrent users, 100 joins a second, as
//   staging has): a bigger CONNECTIONS is only for a run that has raised them first (the runbook text comes with
//   the evidence part).
// The fictitious members (35 at most, tools/load/tokens.ts) share the sockets, so a member holds several: the same
// topic is joined more than once.
import { WebSocket } from 'k6/websockets';
import encoding from 'k6/encoding';
import { SharedArray } from 'k6/data';
import { Counter, Trend } from 'k6/metrics';
import exec from 'k6/execution';
import { check, sleep } from 'k6';

// Local stack only: no staging host here (a test compares the pattern).
const ALLOWED_TARGET = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/;
const BASE_URL = __ENV.BASE_URL || '';
const PROFILE = __ENV.PROFILE || 'smoke';
const KEY = __ENV.COUSJ_LOAD_APIKEY || '';
const CONNECTIONS = Number(__ENV.CONNECTIONS || (PROFILE === 'peak' ? 500 : 50));

if (!ALLOWED_TARGET.test(BASE_URL)) {
  throw new Error(
    'refused: BASE_URL is not the local stack (the Realtime scenario never runs elsewhere)',
  );
}
if (PROFILE !== 'smoke' && PROFILE !== 'peak') throw new Error('refused: PROFILE is smoke or peak');
if (KEY === '') throw new Error('refused: COUSJ_LOAD_APIKEY is not set');
if (!Number.isInteger(CONNECTIONS) || CONNECTIONS < 1 || CONNECTIONS > 2000) {
  throw new Error('refused: CONNECTIONS is a whole number from 1 to 2000');
}

const members = new SharedArray('members', () => JSON.parse(open('/tokens/tokens.json')));
if (members.length < 1) throw new Error('refused: the token file holds no member');
// A member without a token would throw after its socket opened and before any listener, so a run with zero joins
// would end green: refuse such a file before the run.
for (const m of members) {
  if (typeof m.token !== 'string' || m.token.split('.').length !== 3)
    throw new Error('refused: every member of the token file needs a token');
}

const RAMP_S = PROFILE === 'peak' ? 60 : 10;
const HOLD_S = PROFILE === 'peak' ? 60 : 10;
// A socket stays open until the hold ends (it is not closed and reopened), so the count of open sockets is the
// count asked for, not that plus the ones still closing.
const END_MS = (RAMP_S + HOLD_S) * 1000;

const joinMs = new Trend('join_ms', true);
const joined = new Counter('joined');
const joinFailed = new Counter('join_failed');
const closedEarly = new Counter('closed_early');
const received = new Counter('frames_received');

export const options = {
  scenarios: {
    realtime: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { target: CONNECTIONS, duration: `${RAMP_S}s` },
        { target: CONNECTIONS, duration: `${HOLD_S}s` },
        { target: 0, duration: '5s' },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    // 01 §15.2: Realtime join under 1 s. A refused or lost join fails the run.
    join_ms: ['p(95)<1000'],
    join_failed: ['count==0'],
    closed_early: ['count==0'],
    // Every socket asked for must have joined: a run that joins nothing is not a pass.
    joined: [`count>=${CONNECTIONS}`],
    // The join time starts at the socket's open: a handshake that stalls for long and then completes would pass it, so
    // the connect itself has a limit too.
    ws_connecting: ['max<10000'],
  },
};

/** The `sub` of a member's token: the user: topic is named by it (02 §7.2). */
function subject(token) {
  const body = token.split('.')[1];
  return JSON.parse(encoding.b64decode(body, 'rawurl', 's')).sub;
}

export default function () {
  const remainingMs = END_MS - (Date.now() - exec.scenario.startTime);
  if (remainingMs < 1000) {
    // The hold is over: this virtual user opens nothing more while the others wind down.
    sleep(1);
    return;
  }
  const member = members[(__VU - 1) % members.length];
  const wsUrl = BASE_URL.replace('http://', 'ws://');
  const socket = new WebSocket(`${wsUrl}/realtime/v1/websocket?apikey=${KEY}&vsn=1.0.0`);
  const topic = `realtime:user:${subject(member.token)}`;
  let sentAt = 0;
  let ref = 1;
  let settled = false;
  let closing = false;
  let lost = false;
  let beat = null;

  socket.addEventListener('open', () => {
    sentAt = Date.now();
    // The heartbeat starts once the socket is open (k6 throws on a send before that, which would end the iteration
    // and leave the stalled socket uncounted).
    beat = setInterval(() => {
      socket.send(
        JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(ref) }),
      );
      ref += 1;
    }, 25000);
    socket.send(
      JSON.stringify({
        topic,
        event: 'phx_join',
        payload: {
          config: {
            broadcast: { ack: false, self: false },
            presence: { key: '' },
            postgres_changes: [],
            private: true,
          },
          access_token: member.token,
        },
        ref: String(ref),
        join_ref: String(ref),
      }),
    );
    ref += 1;
  });

  socket.addEventListener('message', (event) => {
    received.add(1);
    const message = JSON.parse(event.data);
    // The server dropping the channel after the join is a lost connection, whether or not the socket stays open.
    if (
      message.topic === topic &&
      (message.event === 'phx_close' || message.event === 'phx_error') &&
      !closing &&
      !lost
    ) {
      lost = true;
      closedEarly.add(1);
      return;
    }
    if (message.topic !== topic || message.event !== 'phx_reply' || settled) return;
    settled = true;
    if (message.payload && message.payload.status === 'ok') {
      joinMs.add(Date.now() - sentAt);
      joined.add(1);
    } else {
      joinFailed.add(1);
    }
  });

  socket.addEventListener('error', (event) => {
    // The first virtual user and one in a hundred, so a failing run says why without a flood. The line holds the
    // error text only, never the key or a token (the error may name the loopback address it dialled).
    if (__VU === 1 || __VU % 100 === 0)
      console.error(`socket error: ${String(event.error || event.message || 'unknown')}`);
    if (!settled) {
      settled = true;
      joinFailed.add(1);
    }
  });

  // A socket the server closes before the hold ends is a lost connection, and its unanswered join a failed one.
  socket.addEventListener('close', () => {
    if (closing) return;
    if (beat !== null) clearInterval(beat);
    if (!lost) closedEarly.add(1);
    lost = true;
    if (!settled) {
      settled = true;
      joinFailed.add(1);
    }
  });

  setTimeout(() => {
    if (beat !== null) clearInterval(beat);
    check(settled, { 'the join was answered before the socket closed': (answered) => answered });
    if (!settled) {
      settled = true;
      joinFailed.add(1);
    }
    closing = true;
    socket.close();
  }, remainingMs);
}
