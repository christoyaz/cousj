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
/** The car stands at a stop when the next one is this close and the road left has barely changed: no traffic. */
const AT_STOP_S = 60;
const STILL_S = 15;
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
  /** Sharing ended: aborts the call in flight, forgets the position and the times, and asks no more. */
  stop(): void;
}

/** The driving measured for the pace since the car left the start zone, over one session's answers. */
interface Measure {
  last: { at: number; legs: EtaLegs };
  driveMs: number;
  roadS: number;
  /** The time stood since the last stop was passed: it stands in for that stop's dwell. */
  stoodMs: number;
  /**
   * The road crept since the car stood at a stop, while it is under STILL_S in all: the wait goes on after that
   * stop is marked done, and a crawl soon adds up to traffic. Undefined once the car has left.
   */
  creptS: number | undefined;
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
  let abortCall: AbortController | undefined;
  let stopped = false;
  let failed = false;
  let measure: Measure | undefined;
  let pace: number | undefined;

  function learn(legs: EtaLegs, at: number): void {
    if (measure === undefined) {
      measure = { last: { at, legs }, driveMs: 0, roadS: 0, stoodMs: 0, creptS: undefined };
      return;
    }
    const { last } = measure;
    measure.last = { at, legs };
    const covered = roadOf(last.legs) - roadOf(legs);
    const atStop = [last.legs, legs].some((answered) => {
      const next = answered.legs[0];
      return next !== undefined && waitsAt(next.kind) && next.durationS <= AT_STOP_S;
    });
    const passed = waitsOf(last.legs) - waitsOf(legs);
    const still = Math.abs(covered) < STILL_S;
    if (atStop && still) measure.creptS = 0;
    else if (measure.creptS !== undefined) {
      const crept = measure.creptS + covered;
      measure.creptS = still && Math.abs(crept) < STILL_S ? crept : undefined;
    }
    if (measure.creptS !== undefined) {
      // a stop marked done while still: its wait is left out here, and counts for no later stop
      if (passed > 0) measure.stoodMs = 0;
      else if (atStop) measure.stoodMs += at - last.at;
      return;
    }
    measure.driveMs += at - last.at;
    measure.roadS += covered;
    if (passed > 0) {
      // the dwell of a stop passed is no traffic either; what was already left out as standing counts for it
      measure.driveMs -= Math.max(0, passed * legs.dwellS * 1000 - measure.stoodMs);
      measure.stoodMs = 0;
    }
    if (measure.driveMs < PACE_AFTER_MS || measure.roadS < PACE_MIN_COVERED_S) return;
    const sample = measure.driveMs / 1000 / measure.roadS;
    const next = pace === undefined ? sample : PACE_ALPHA * sample + (1 - PACE_ALPHA) * pace;
    pace = Math.min(PACE_MAX, Math.max(PACE_MIN, next));
  }

  function forget(): void {
    abortCall?.abort();
    abortCall = undefined;
    session = undefined;
    answer = asked = inFlight = measure = undefined;
  }

  function ask(sessionId: string, fix: Point, moving: boolean): void {
    const at = ports.now();
    asked = { at, pos: { latitude: fix.latitude, longitude: fix.longitude } };
    inFlight = sessionId;
    const abort = new AbortController();
    abortCall = abort;
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    const settle = (legs: EtaLegs | null) => {
      clearTimeout(timer);
      if (abort.signal !== abortCall?.signal) return; // the session rotated, or sharing stopped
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
    stop() {
      stopped = true;
      forget();
    },

    observe(sessionId, fix, moving) {
      if (stopped) return;
      if (sessionId !== session) {
        // a roster change: other stops, so the old times and the road measured so far no longer compare
        forget();
        session = sessionId;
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
