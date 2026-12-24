// B38a client part 5 (04 §5.1, §5.2, §5.3; 08 L-1, L-2, L-5): the Start trip tap shares the driver's position. After
// start_trip worked, `beginLiveSharing` checks the OS readiness, calls start_live_session, starts the task on its
// topic and listens for live.restart (live-restart.ts); the task then stops by itself at the session's `expires_at`
// (08 L-5: "Sharing ended (time limit)"), moves that deadline to the new session after a restart, and stops when the
// trip is over (`endLiveSharing`). Only a tap starts it: nothing here runs on a push, a timer or a rejoin, and any
// refusal leaves the trip running without sharing, with no penalty (04 §5.1). Foreground use only: nothing asks for
// a background permission. Nothing here holds, logs or sends a position.
import {
  reportGeofenceArrival,
  startLiveSession,
  type ArrivalReport,
  type GeofenceArrivalInput,
  type RpcResult,
} from '@cousj/api-client';
import type { LiveSessionStarted } from '@cousj/schemas';
import { randomUUID } from 'expo-crypto';
import { getSupabase } from '../../lib/supabase';
import {
  createArrivalDetector,
  type ArrivalDetector,
  type ArrivalEvent,
  type ArrivalTarget,
} from './arrival-detector';
import { readArrivalTarget } from './arrival-target';
import { tapsWaiting } from '../trip/tap-queue';
import { watchSignedIn } from './live-account';
import { checkLiveReadiness, type LiveReadiness } from './live-readiness';
import { watchLiveRestart, type LiveRestartHooks } from './live-restart';
import {
  startLiveSharing,
  stopLiveSharing,
  type ArrivalWatch,
  type LiveSession,
} from './live-task';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The longest start_live_session may take before the driver is told sharing did not start. */
const START_TIMEOUT_MS = 15_000;

export type LiveNotShared = Exclude<LiveReadiness, 'ready'> | 'consent_required' | 'unavailable';
/** `ended`: the server ended the session (the check on a join of the restart topic found it over). */
export type LiveStopReason = 'expired' | 'restart_failed' | 'ended';
export type LiveStartOutcome =
  | { kind: 'sharing' }
  | { kind: 'not_shared'; reason: LiveNotShared }
  /** A stop, or another begin, came while this one was starting: whoever came last owns the task. */
  | { kind: 'superseded' };

/** What a start takes from outside, so tests need no phone and no network. */
export interface LiveStartPorts {
  readiness: () => Promise<LiveReadiness>;
  /** The signed-in user's id, or null when there is none. */
  userId: () => Promise<string | null>;
  startSession: (tripId: string, signal: AbortSignal) => Promise<RpcResult<LiveSessionStarted>>;
  startSharing: (session: LiveSession) => Promise<void>;
  stopSharing: () => Promise<void>;
  watch: (userId: string, tripId: string, hooks: LiveRestartHooks) => { stop(): void };
  now: () => number;
  /**
   * B38c: where the trip's campus is, or null when there is nothing to watch (a trip from the campus, no campus
   * point). Left out, no detection: the driver's Arrived tap is the evidence (04 §6.4).
   */
  arrivalTarget?: (tripId: string, signal: AbortSignal) => Promise<ArrivalTarget | null>;
  /** The geofence arrival's report (source `geofence`); left out, no detection. */
  reportArrival?: (
    input: GeofenceArrivalInput,
    signal: AbortSignal,
  ) => Promise<RpcResult<ArrivalReport>>;
  /** One key per begin: a retry of the same arrival returns its first answer. */
  newId?: () => string;
  createDetector?: (target: ArrivalTarget) => ArrivalDetector;
  /** Hands the realtime socket back to the signed-in session once sharing ended (see `end`); optional for tests. */
  resetAuth?: () => Promise<void>;
  /**
   * Tells `onGone` when the signed-in account is gone (a sign-out of any kind): sharing then ends quietly (08 L-2,
   * §5.7). The returned watch is let go when sharing ends. Left out, no watch.
   */
  watchAccount?: (onGone: () => void, userId: string) => { stop(): void };
}

const defaultPorts: LiveStartPorts = {
  readiness: checkLiveReadiness,
  userId: async () => {
    const { data } = await getSupabase().auth.getSession();
    return data.session?.user.id ?? null;
  },
  startSession: (tripId, signal) => startLiveSession(getSupabase(), { tripId }, signal),
  startSharing: startLiveSharing,
  stopSharing: stopLiveSharing,
  watch: (userId, tripId, hooks) => watchLiveRestart(userId, tripId, undefined, hooks),
  now: () => Date.now(),
  arrivalTarget: (tripId, signal) => readArrivalTarget(getSupabase(), tripId, signal),
  // not ahead of a tap still waiting (an Absent would be completed as arrived): read as no network, asked again
  reportArrival: (input, signal) =>
    tapsWaiting(input.tripId)
      ? Promise.resolve({
          data: null,
          error: { code: 'network', params: {}, hint: null, status: 0 },
        })
      : reportGeofenceArrival(getSupabase(), input, signal),
  newId: () => randomUUID(),
  createDetector: createArrivalDetector,
  // No token: the socket asks the client for the session's own again, and stops holding the one live-task handed it
  resetAuth: () => getSupabase().realtime.setAuth(),
  watchAccount: (onGone, userId) => watchSignedIn(onGone, undefined, userId),
};

interface Sharing {
  tripId: string;
  watcher: { stop(): void };
  timer: ReturnType<typeof setTimeout>;
}

let current: Sharing | undefined;
/** The begin that is still starting (before it owns `current`), so an end or a newer begin can reach it. */
let starting: { tripId: string; gen: number } | undefined;
/** Counts ends and begins: a begin that finds it moved while it waited was stopped or replaced meanwhile. */
let generation = 0;
/** Why sharing last stopped by itself, kept so a screen opened later can still tell the driver (04 §5.7). */
let lastStop: { tripId: string; reason: LiveStopReason } | undefined;
/** The trip whose geofence arrival the server found early: the driver's tap confirms it (04 §6.1). */
let earlyArrival: string | undefined;
const listeners = new Set<() => void>();

/** A geofence arrival that failed on the network is asked again this long after, at most three times in all. */
const ARRIVAL_RETRY_MS = 60_000;
const ARRIVAL_ATTEMPTS = 3;
/** The longest a report may take. */
const REPORT_TIMEOUT_MS = 15_000;
/** The campus read must not hold sharing back: past this, the task starts with no detector and the tap is the evidence. */
const TARGET_TIMEOUT_MS = 3000;

function notify(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // a listener's own fault harms neither the others nor the sharing
    }
  }
}

/** Tells `listener` when what `liveSharingTripId` or `liveStopReason` answer may have changed. Returns the way out. */
export function subscribeLiveSharing(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The trip the position is shared for, or being started for, now; undefined when nothing is. */
export function liveSharingTripId(): string | undefined {
  return current?.tripId ?? starting?.tripId;
}

/** Why sharing for the trip stopped by itself (the time limit, a failed restart, an ended session), if it did. */
export function liveStopReason(tripId: string): LiveStopReason | undefined {
  return lastStop?.tripId === tripId ? lastStop.reason : undefined;
}

/** The server found this trip's detected arrival early (`confirm_early_required`): the screen asks for the tap. */
export function liveEarlyArrival(tripId: string): boolean {
  return earlyArrival === tripId;
}

/** The driver has read it, or acts again: forget the stop of that trip. */
export function clearLiveStop(tripId: string): void {
  if (lastStop?.tripId !== tripId) return;
  lastStop = undefined;
  notify();
}

/**
 * The synchronous half of an end: a new generation, and the deadline and the restart listener of what runs let go.
 * It returns whether a sharing ran or a begin was still starting, i.e. whether the task needs stopping. It is
 * synchronous on purpose: a begin takes its generation in the same turn, so no await lies between "the old one
 * ended" and "this one is the newest".
 */
function reset(): boolean {
  generation += 1;
  const sharing = current;
  const wasStarting = starting !== undefined;
  current = undefined;
  starting = undefined;
  if (sharing !== undefined) {
    clearTimeout(sharing.timer);
    sharing.watcher.stop();
  }
  notify();
  return sharing !== undefined || wasStarting;
}

async function stopTask(ports: LiveStartPorts): Promise<void> {
  await Promise.resolve()
    .then(ports.stopSharing)
    .catch(() => undefined);
}

/**
 * Ends what runs, quietly: the deadline, the restart listener and the task. Safe with nothing running. When
 * something ran, the realtime socket then gets the session's own token back (04 §5.3): live-task handed it one by
 * hand, and a socket that keeps it would stop following the app's own refresh. A newer begin that took over while
 * the task stopped owns the socket now, so it is left alone. It runs on its own, and a failure is no one's business.
 */
async function end(ports: LiveStartPorts): Promise<void> {
  const ran = reset();
  const mine = generation;
  await stopTask(ports);
  if (ran && generation === mine && ports.resetAuth !== undefined) {
    // not awaited: the driver is told, and a caller is released, without waiting for the network
    void Promise.resolve()
      .then(ports.resetAuth)
      .catch(() => undefined);
  }
}

/**
 * Stops sharing for the trip when the trip is over. Quiet, and a no-op when nothing runs for that trip (another
 * trip's sharing is never touched).
 */
export async function endLiveSharing(
  tripId: string,
  ports: LiveStartPorts = defaultPorts,
): Promise<void> {
  if (earlyArrival === tripId) {
    earlyArrival = undefined;
    notify();
  }
  clearLiveStop(tripId); // the trip is over: a stop notice kept for it (the time limit's) has nothing left to say
  if ((current?.tripId ?? starting?.tripId) !== tripId) return;
  await end(ports);
}

/** The deadline: at `expiresAt` the task stops and the driver is told (a past instant stops it at once). */
function deadline(
  expiresAt: string,
  mine: number,
  stopBy: (reason: LiveStopReason) => void,
  ports: LiveStartPorts,
): ReturnType<typeof setTimeout> {
  // A wait past what setTimeout holds (about 24 days) fires at once: the server caps a session at 2 h, so that only
  // ever fails closed.
  const wait = Math.max(0, Date.parse(expiresAt) - ports.now());
  return setTimeout(() => {
    if (generation !== mine) return;
    stopBy('expired');
  }, wait);
}

/** The campus to watch for this trip, or null: no port, a trip from the campus, a fault or a slow read. Never rejects. */
async function readTarget(tripId: string, ports: LiveStartPorts): Promise<ArrivalTarget | null> {
  if (
    ports.arrivalTarget === undefined ||
    ports.reportArrival === undefined ||
    ports.createDetector === undefined
  ) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TARGET_TIMEOUT_MS);
  try {
    return await ports.arrivalTarget(tripId, controller.signal);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The detector the task feeds and what happens when it confirms (04 §6.1): the arrival is reported as a geofence
 * arrival, and sharing stops once the server has it. An early one (`confirm_early_required`) is left to the driver's
 * tap, which the screen asks for; a network fault is sent again a minute later, three times at most, the same event with
 * the same key; any other refusal ends the attempts, the driver's tap being the evidence then (04 §6.4). No position is held.
 */
function watchArrival(
  tripId: string,
  target: ArrivalTarget,
  mine: number,
  ports: LiveStartPorts,
): { watch: ArrivalWatch; reporting: () => boolean } {
  const detector = (ports.createDetector ?? createArrivalDetector)(target);
  const key = (ports.newId ?? randomUUID)();
  let reporting = false;
  let sent = false;
  let attempts = 0;

  const report = async (event: ArrivalEvent): Promise<void> => {
    const send = ports.reportArrival;
    if (send === undefined) return;
    attempts += 1;
    reporting = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REPORT_TIMEOUT_MS);
    let result: RpcResult<ArrivalReport>;
    try {
      result = await send(
        {
          tripId,
          clientEventId: key,
          clientTs: new Date(event.confirmedAtMs).toISOString(),
          evidence: event.evidence,
        },
        controller.signal,
      );
    } catch {
      result = { data: null, error: { code: 'network', params: {}, hint: null } as never };
    } finally {
      clearTimeout(timer);
    }
    if (generation !== mine) return;
    if (result.error === null) {
      await end(ports); // the arrival is on record: sharing is over (04 §5.7)
      return;
    }
    const code = result.error.code;
    if (code === 'confirm_early_required') {
      earlyArrival = tripId; // sharing goes on; the driver's tap confirms it
      notify();
    } else if ((code === 'network' || code === 'timeout') && attempts < ARRIVAL_ATTEMPTS) {
      // The first event again, with its key and its time: a new one would carry a longer dwell, which the server
      // caps, and move the arrival later (04 §6.4: the queue replays the event, never a newer one).
      reporting = false;
      setTimeout(() => {
        if (generation === mine) void report(event);
      }, ARRIVAL_RETRY_MS);
      return;
    }
    reporting = false;
  };

  return {
    reporting: () => reporting,
    watch: {
      detector,
      onArrival: (event) => {
        if (generation !== mine || sent) return;
        sent = true;
        void report(event);
      },
    },
  };
}

function notShared(error: { code: string }): LiveNotShared {
  return error.code === 'live_consent_required' ? 'consent_required' : 'unavailable';
}

/**
 * The Start trip tap's second half (call it after start_trip answered): returns whether the position is shared
 * and, when it is not, why. It never rejects. `onStopped` is called once if sharing later stops by itself (the
 * time limit, or a restart that failed); a stop through `endLiveSharing` is not reported. It starts nothing again
 * for a trip it already shares: a new begin first ends the old one.
 */
export async function beginLiveSharing(
  tripId: string,
  onStopped: (reason: LiveStopReason) => void,
  ports: LiveStartPorts = defaultPorts,
): Promise<LiveStartOutcome> {
  const unavailable: LiveStartOutcome = { kind: 'not_shared', reason: 'unavailable' };
  // The old sharing, if any, is let go and this begin takes its generation in one turn (no await between).
  const hadTask = reset();
  const mine = generation;
  starting = { tripId, gen: mine };
  lastStop = undefined; // a new tap: the earlier stop is old news
  earlyArrival = undefined;
  notify();
  try {
    if (hadTask) await stopTask(ports);
    if (generation !== mine) return { kind: 'superseded' };
    const readiness = await ports.readiness();
    if (generation !== mine) return { kind: 'superseded' };
    if (readiness !== 'ready') return { kind: 'not_shared', reason: readiness };
    const userId = await ports.userId();
    if (generation !== mine) return { kind: 'superseded' };
    // no id, no restart listener: sharing would go on for an ended session after a roster change
    if (userId === null || !UUID.test(userId)) return unavailable;

    // B38c: where the campus is is read beside the session; it holds sharing back for 3 s at most (no detector then)
    const targetRead = readTarget(tripId, ports);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), START_TIMEOUT_MS);
    let answer: RpcResult<LiveSessionStarted>;
    try {
      answer = await ports.startSession(tripId, controller.signal);
    } finally {
      clearTimeout(timer);
    }
    if (generation !== mine) return { kind: 'superseded' };
    if (answer.error !== null) return { kind: 'not_shared', reason: notShared(answer.error) };
    const session = answer.data;
    if (!(Date.parse(session.expiresAt) > ports.now())) return unavailable;
    const target = await targetRead;
    if (generation !== mine) return { kind: 'superseded' };
    const arrival = target === null ? undefined : watchArrival(tripId, target, mine, ports);

    try {
      await ports.startSharing({
        sessionId: session.sessionId,
        topic: session.topic,
        ...(arrival === undefined ? {} : { arrival: arrival.watch }),
      });
    } catch {
      // Superseded: the end or the newer begin that did it has already stopped the task, and a stop now would
      // stop the newer begin's own. Otherwise a half-started task must not stay.
      if (generation !== mine) return { kind: 'superseded' };
      await stopTask(ports);
      return unavailable;
    }
    if (generation !== mine) return { kind: 'superseded' };

    // Sharing stopped by itself: kept for a screen opened later (`liveStopReason`), then the driver is told.
    const stopBy = (reason: LiveStopReason): void => {
      lastStop = { tripId, reason };
      void end(ports).then(() => {
        notify();
        onStopped(reason);
      });
    };
    const watcher = ports.watch(userId, tripId, {
      switched: (next) => {
        const sharing = current;
        if (generation !== mine || sharing === undefined) return;
        clearTimeout(sharing.timer);
        sharing.timer = deadline(next.expiresAt, mine, stopBy, ports);
      },
      stopped: () => {
        if (generation !== mine) return;
        stopBy('restart_failed');
      },
      ended: (reason) => {
        if (generation !== mine) return;
        // the server ends the session on the arrival it was just told of: no « stopped » notice for that
        if (reason === 'ended' && arrival?.reporting() === true) {
          void end(ports);
          return;
        }
        stopBy(reason);
      },
    });
    // A sign-out of any kind ends the sharing quietly: the account that started it is gone (08 L-2, §5.7).
    const account = ports.watchAccount?.(() => {
      if (generation === mine) void end(ports);
    }, userId);
    current = {
      tripId,
      watcher: {
        stop: () => {
          watcher.stop();
          account?.stop();
        },
      },
      timer: deadline(session.expiresAt, mine, stopBy, ports),
    };
    notify();
    return { kind: 'sharing' };
  } catch {
    // no fault of a port reaches the caller, and nothing it threw is kept
    if (generation === mine) await end(ports);
    return unavailable;
  } finally {
    if (starting?.gen === mine) {
      starting = undefined; // an end or a newer begin has cleared it already
      notify();
    }
  }
}
