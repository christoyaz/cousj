// B38b, the driver's arrival times (04 §5.6): every 60 s or 500 m the sharing task asks eta-live for the legs still
// ahead, and turns them into `eta.stops` and `eta.campus_s`: legs × factor + a dwell for each pickup (from a campus, drop-off) before the
// stop.
// The factor is the pace observed once the car has been on the road for 5 minutes, else the server's factor for the
// hour. Between answers, and when a call fails, the last answer is counted down. The position of the last call is
// held in memory only, to measure the 500 m; nothing is stored or logged (08 L-1).
import type { RpcResult } from '@cousj/api-client';
import type { EtaLegs, LiveEta } from '@cousj/schemas';
import { distanceM } from './live-position';

const REFRESH_MS = 60_000; // `live.eta_refresh_s` (04 §9)
const REFRESH_MOVE_M = 500; // `live.eta_refresh_move_m`
const TIMEOUT_MS = 10_000;
const PACE_AFTER_MS = 300_000;
const PACE_ALPHA = 0.3;
const PACE_MIN = 0.8;
const PACE_MAX = 3;
/** Under this much free-flow road covered, a pace says more about a red light than about traffic. */
const PACE_MIN_COVERED_S = 60;
/** Every seq a trip's passenger stops can have; the server routes only those still pending. */
const ALL_SEQS = [1, 2, 3, 4, 5];

interface Point {
  latitude: number;
  longitude: number;
}

export interface LiveEtaPorts {
  call: (
    input: { sessionId: string; pos: { lat: number; lng: number }; remainingSeqs: number[] },
    signal: AbortSignal,
  ) => Promise<RpcResult<EtaLegs>>;
  now: () => number;
}

export interface LiveEtaEstimator {
  /** A fix the task accepted; `moving` once the car has left the start zone. Asks the server when a refresh is due. */
  observe(sessionId: string, fix: Point, moving: boolean): void;
  /** The times to broadcast now. */
  current(): LiveEta;
}

/** Where the pace is measured from: the first answer after the car left the start zone. */
interface Baseline {
  at: number;
  roadS: number;
  waits: number;
}

const roadOf = (answer: EtaLegs): number =>
  answer.legs.reduce((sum, leg) => sum + leg.durationS, 0);
/** Where the car waits: a pickup to a campus, a drop-off from one (04 §3.4; the campus and the end are no wait). */
const waitsAt = (kind: EtaLegs['legs'][number]['kind']): boolean =>
  kind === 'pickup' || kind === 'dropoff';
const waitsOf = (answer: EtaLegs): number => answer.legs.filter((leg) => waitsAt(leg.kind)).length;

export function createLiveEta(ports: LiveEtaPorts): LiveEtaEstimator {
  let session: string | undefined;
  let answer: { legs: EtaLegs; at: number } | undefined;
  let asked: { at: number; pos: Point } | undefined;
  let inFlight: string | undefined;
  let failed = false;
  let baseline: Baseline | undefined;
  let pace: number | undefined;

  function learn(legs: EtaLegs, at: number): void {
    const roadS = roadOf(legs);
    const waits = waitsOf(legs);
    if (baseline === undefined) {
      baseline = { at, roadS, waits };
      return;
    }
    const covered = baseline.roadS - roadS;
    // the waits at the stops already made are no traffic
    const dwellMs = Math.max(0, baseline.waits - waits) * legs.dwellS * 1000;
    const elapsed = at - baseline.at;
    if (elapsed < PACE_AFTER_MS || covered < PACE_MIN_COVERED_S) return;
    const sample = Math.max(0, elapsed - dwellMs) / 1000 / covered;
    const next = pace === undefined ? sample : PACE_ALPHA * sample + (1 - PACE_ALPHA) * pace;
    pace = Math.min(PACE_MAX, Math.max(PACE_MIN, next));
  }

  function ask(sessionId: string, fix: Point, moving: boolean): void {
    const at = ports.now();
    asked = { at, pos: { latitude: fix.latitude, longitude: fix.longitude } };
    inFlight = sessionId;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    const settle = (legs: EtaLegs | null) => {
      clearTimeout(timer);
      if (session !== sessionId) return; // the session rotated while the call ran
      inFlight = undefined;
      failed = legs === null;
      if (legs === null) return;
      answer = { legs, at };
      if (moving) learn(legs, at);
    };
    const input = {
      sessionId,
      pos: { lat: fix.latitude, lng: fix.longitude },
      remainingSeqs: ALL_SEQS,
    };
    // called now, and a throw of the call is a rejection like any other
    new Promise<RpcResult<EtaLegs>>((resolve) => resolve(ports.call(input, abort.signal))).then(
      (result) => settle(result.data),
      () => settle(null),
    );
  }

  return {
    observe(sessionId, fix, moving) {
      if (sessionId !== session) {
        // a roster change: other stops, so the old times and the road measured so far no longer compare
        session = sessionId;
        answer = asked = inFlight = baseline = undefined;
      }
      if (inFlight !== undefined) return;
      const due =
        asked === undefined ||
        ports.now() - asked.at >= REFRESH_MS ||
        distanceM(asked.pos, fix) >= REFRESH_MOVE_M;
      if (due) ask(sessionId, fix, moving);
    },

    current() {
      if (answer === undefined) return { stops: [], src: 'model' };
      const { legs, todFactor, dwellS } = answer.legs;
      const factor = pace ?? todFactor;
      const elapsed = Math.max(0, ports.now() - answer.at) / 1000;
      const eta: LiveEta = { stops: [], src: pace === undefined || failed ? 'model' : 'pace' };
      let road = 0;
      let waits = 0;
      for (const leg of legs) {
        road += leg.durationS;
        const s = Math.max(0, Math.round(road * factor + waits * dwellS - elapsed));
        if (leg.kind === 'campus') eta.campus_s = s;
        else if (leg.kind !== 'destination' && leg.seq !== null)
          eta.stops.push({ seq: leg.seq, s });
        if (waitsAt(leg.kind)) waits += 1;
      }
      return eta;
    },
  };
}
