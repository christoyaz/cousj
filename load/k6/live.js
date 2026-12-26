/* global __ENV, open -- the k6 runtime provides both */
// The live-location fan-out (design 01 §15.1, §15.2; 04 §5.4): fictitious drivers send `pos` broadcasts on their
// private `live:<session>` topic and the three booked riders of each session receive them, over the local stack's
// Realtime. Measured: positions sent, received, missed (a gap in a driver's own numbering seen by a rider), and the
// time from a send to a receive. Run it with `node tools/load/run.ts --scenario live --tokens <file> --live <file>`
// (ADR 0032) after `node tools/load/live.ts plant`, never by hand. LOCAL STACK ONLY: the runner refuses every
// other target and this script refuses it again by itself.
//   PROFILE=smoke  POS_RATE (default 10) positions a second over all sessions, 20 s.
//   PROFILE=peak   POS_RATE (default 40, the design's 400 drivers one position every 10 s), 120 s.
// The sessions are few (at most 35 fictitious members sign in, tools/load/tokens.ts): the design's rate is reached with each driver
// sending more often than the app does, which loads Realtime by messages, not by topics (the evidence says so).
import { WebSocket } from 'k6/websockets';
import { SharedArray } from 'k6/data';
import { Counter, Rate, Trend } from 'k6/metrics';
import exec from 'k6/execution';
import { sleep } from 'k6';

// Local stack only: no staging host here (a test compares the pattern).
const ALLOWED_TARGET = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/;
const BASE_URL = __ENV.BASE_URL || '';
const PROFILE = __ENV.PROFILE || 'smoke';
const KEY = __ENV.COUSJ_LOAD_APIKEY || '';
const POS_RATE = Number(__ENV.POS_RATE || (PROFILE === 'peak' ? 40 : 10));

if (!ALLOWED_TARGET.test(BASE_URL)) {
  throw new Error(
    'refused: BASE_URL is not the local stack (the live scenario never runs elsewhere)',
  );
}
if (PROFILE !== 'smoke' && PROFILE !== 'peak') throw new Error('refused: PROFILE is smoke or peak');
if (KEY === '') throw new Error('refused: COUSJ_LOAD_APIKEY is not set');
if (!Number.isInteger(POS_RATE) || POS_RATE < 1 || POS_RATE > 1000) {
  throw new Error('refused: POS_RATE is a whole number from 1 to 1000');
}

const tokens = new SharedArray('tokens', () => JSON.parse(open('/tokens/tokens.json')));
const planted = JSON.parse(open('/tokens/live.json')).sessions;
if (!Array.isArray(planted) || planted.length < 1) {
  throw new Error('refused: the sessions file holds no session');
}
// Every session id is a uuid (it names the topic) and every member of it has a token: a member without one would
// throw inside its iteration, which k6 does not count as a failed run.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const hasToken = (user) => {
  const found = tokens.find((t) => t.user === user);
  return (
    found !== undefined && typeof found.token === 'string' && found.token.split('.').length === 3
  );
};
for (const s of planted) {
  if (!UUID.test(s.session)) throw new Error('refused: a session id is not a uuid');
  // A session with no rider would send positions nobody receives, and its empty rider_complete would pass.
  if (!Array.isArray(s.riders) || s.riders.length < 1) {
    throw new Error('refused: a session needs at least one rider');
  }
  for (const user of [s.driver, ...s.riders]) {
    if (!hasToken(user)) throw new Error('refused: a member of the sessions has no token');
  }
}

// One virtual user per member of a session: the driver first, then the three riders.
const members = [];
for (const s of planted) {
  members.push({ session: s.session, user: s.driver, driver: true });
  for (const r of s.riders) members.push({ session: s.session, user: r, driver: false });
}
const DURATION_S = PROFILE === 'peak' ? 120 : 20;
const SETTLE_MS = 4000; // everyone joins before the first position goes out
const SEND_EVERY_MS = Math.max(1, Math.round((1000 * planted.length) / POS_RATE));
const EXPECTED_PER_RIDER = Math.floor((0.9 * (DURATION_S * 1000 - SETTLE_MS)) / SEND_EVERY_MS);
// A rate so low (or sessions so many) that a rider is owed no position would make rider_complete pass with nothing sent.
if (EXPECTED_PER_RIDER < 1) {
  throw new Error(
    'refused: POS_RATE is too low for this many sessions (no position would be owed)',
  );
}

const sent = new Counter('pos_sent');
const received = new Counter('pos_received');
const missed = new Counter('pos_missed');
const joinFailed = new Counter('join_failed');
const joinedOk = new Counter('joined_ok');
// One value per rider: did it receive at least 90 % of the positions its driver should have sent? A rider whose
// deliveries stopped, or that never joined, counts as no (a gap-counter alone cannot see a lost tail).
const riderComplete = new Rate('rider_complete');
const deliveryMs = new Trend('delivery_ms', true);
const refused = new Counter('realtime_refusals');

export const options = {
  scenarios: {
    live: {
      executor: 'per-vu-iterations',
      vus: members.length,
      iterations: 1,
      maxDuration: `${DURATION_S + 60}s`,
    },
  },
  thresholds: {
    // Every member joined, every rider received its share, none missing in a rider's numbering, delivery under a
    // second (01 §15.2).
    join_failed: ['count==0'],
    joined_ok: [`count==${members.length}`],
    rider_complete: ['rate==1'],
    pos_missed: ['count==0'],
    delivery_ms: ['p(95)<1000'],
    // Realtime's own word about the topic (a closed channel, a limit reached) is a failure, never a note.
    realtime_refusals: ['count==0'],
    // The join time is not measured here, only the answer: a handshake that stalls and then completes must fail too.
    ws_connecting: ['max<10000'],
  },
};

export default function () {
  const me = members[exec.vu.idInTest - 1];
  const token = tokens.find((t) => t.user === me.user).token;
  const topic = `realtime:live:${me.session}`;
  const socket = new WebSocket(
    `${BASE_URL.replace('http://', 'ws://')}/realtime/v1/websocket?apikey=${KEY}&vsn=1.0.0`,
  );
  let ref = 1;
  let seq = 0;
  let last = -1;
  let timer = null;
  let got = 0;
  let closing = false;
  let unusual = 0;

  let heartbeat = null;
  socket.addEventListener('open', () => {
    // The heartbeat starts once the socket is open (k6 throws on a send before that).
    heartbeat = setInterval(() => {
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
          access_token: token,
        },
        ref: String(ref),
        join_ref: String(ref),
      }),
    );
    ref += 1;
    if (me.driver) {
      setTimeout(() => {
        timer = setInterval(() => {
          seq += 1;
          socket.send(
            JSON.stringify({
              topic,
              event: 'broadcast',
              payload: {
                type: 'broadcast',
                event: 'pos',
                payload: {
                  v: 2,
                  seq,
                  ts: Date.now(),
                  status: 'moving',
                  lat: 33.9817,
                  lng: 35.6267,
                  acc: 10,
                  hdg: 90,
                  eta: { stops: [{ seq: 1, s: 300 }], campus_s: 1200, src: 'model' },
                },
              },
              ref: String(ref),
            }),
          );
          ref += 1;
          sent.add(1);
        }, SEND_EVERY_MS);
      }, SETTLE_MS);
    }
  });

  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (
      message.event !== 'broadcast' &&
      message.event !== 'phx_reply' &&
      message.event !== 'presence_state'
    ) {
      // Realtime's own word about the topic or the tenant (a limit reached, a closed channel): counted, and the
      // first two of a socket shown (its text holds no token and no coordinate).
      refused.add(1);
      if (unusual < 2)
        console.error(
          `realtime ${message.event}: ${JSON.stringify(message.payload).slice(0, 200)}`,
        );
      unusual += 1;
    }
    if (
      message.event === 'phx_reply' &&
      message.topic === topic &&
      message.payload.status !== 'ok'
    ) {
      if (message.ref === '1') joinFailed.add(1);
      return;
    }
    if (message.event === 'phx_reply' && message.topic === topic && message.ref === '1')
      joinedOk.add(1);
    if (message.topic !== topic || message.event !== 'broadcast' || me.driver) return;
    const body = message.payload;
    if (!body || body.event !== 'pos') return;
    received.add(1);
    got += 1;
    deliveryMs.add(Date.now() - body.payload.ts);
    if (last >= 0 && body.payload.seq > last + 1) missed.add(body.payload.seq - last - 1);
    last = body.payload.seq;
  });

  socket.addEventListener('error', (event) => {
    joinFailed.add(1);
    // The first two lines of a socket say why (an error text holds no key and no token).
    if (unusual < 2)
      console.error(`socket error: ${String(event.error || event.message || 'unknown')}`);
    unusual += 1;
  });
  socket.addEventListener('close', () => {
    if (closing) return;
    // closed by the server before the end of the run: no more positions or heartbeats from this socket
    joinFailed.add(1);
    if (timer !== null) clearInterval(timer);
    if (heartbeat !== null) clearInterval(heartbeat);
  });

  setTimeout(() => {
    if (timer !== null) clearInterval(timer);
    if (heartbeat !== null) clearInterval(heartbeat);
    if (!me.driver) riderComplete.add(got >= EXPECTED_PER_RIDER);
    closing = true;
    socket.close();
  }, DURATION_S * 1000);
  sleep(0); // the socket's own timers keep the iteration open until it closes
}
