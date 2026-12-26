// B38a passenger side, the app's half (04 §5.7; 05 M36 "Ride status and live states"; 08 L-1, L-3): what a booked
// passenger knows of the driver's live car, and the one watcher per trip that learns it. Pure first: `liveCarView`
// turns that knowledge and the clock into the marker and the status line. Staleness counts from the time a
// position was RECEIVED here, never from the driver's own `ts` (a driver's clock is the driver's). The car is drawn
// only from a parsed position of the session the server named (api-client's watchLiveCar); nothing is logged,
// stored or put in an error, and a coordinate leaves this module only through `liveCarView`.
import {
  liveWatchPorts,
  watchLiveCar,
  type LiveWatch,
  type LiveWatchHandlers,
} from '@cousj/api-client';
import type { LivePos } from '@cousj/schemas';
import { getSupabase } from '../../lib/supabase';

/** No position for this long and the car greys and the line counts up (`live.stale_after_s`, 04 §5.7). */
export const STALE_AFTER_MS = 45_000;
/** No session on a running trip for this long, and none ever seen: "Live location not shared for this trip". */
export const NOT_SHARED_AFTER_MS = 30_000;
/**
 * A session that was seen and then is gone reads "Sharing ended" only after this long: a roster change (a seat
 * cancelled, a passenger dropped off) ends the session at once and the driver's app starts the next one a few
 * seconds later (its start call may take up to 15 s, and the next read is up to 10 s on), and that is no end.
 */
export const ENDED_AFTER_MS = 30_000;
/**
 * A session that is gone counts as ended by the time limit when this phone first found it gone at or after the
 * `expires_at` it last read, less this slack for a phone clock behind the server (the app keeps no server time offset).
 * A passenger cannot read why a session ended (08 §8.2; `live.ended` is generic), so this is an inference.
 */
export const LIMIT_SLACK_MS = 60_000;
/** While no session is seen the row is read again this often, for the first minute, then at the slow pace. */
const POLL_FAST_MS = 10_000;
const POLL_SLOW_MS = 30_000;
const POLL_FAST_FOR_MS = 60_000;
/** While a session shows, a slow re-read still catches an end that sent no `live.ended` (an expired session). */
export const POLL_ACTIVE_MS = 60_000;

/** The driver's arrival times as instants of this phone's clock: each counted from when its message arrived. */
export interface LiveEtaSeen {
  stops: { seq: number; at: number }[];
  campusAt: number | null;
  /** The server's traffic hint fed them (`eta.src`, 05 M36); absent: an estimate without live traffic. */
  traffic?: true;
}

export interface LiveCarState {
  /** What the last read of the session row said: nothing yet, no session, or a session. */
  session: 'unknown' | 'none' | 'active';
  /** A session was seen on this trip at some point (an end after it reads "Sharing ended"). */
  sawSession: boolean;
  /** The `expires_at` of the session last read, as a time of the server's clock; null when none was read. */
  expiresAtMs: number | null;
  /** When this phone last read the session as active (kept when the session is gone); null before the first. */
  activeSeenMs: number | null;
  /** When the row was first found empty since it was last seen with a session (the clock of this phone). */
  noneSince: number | null;
  /** The last position with a coordinate, and the time it arrived; null before the first and after an end. */
  car: { lat: number; lng: number; at: number } | null;
  /** The time the last position of any status arrived (a `starting` one has no coordinate). */
  lastPosAt: number | null;
  /** When the session was first seen active (this phone's clock): the silence counts from it until a position comes. */
  activeSince: number | null;
  /** The last arrival times a position carried (04 §5.6.1); null before the first and after an end. */
  eta: LiveEtaSeen | null;
}

export const INITIAL_LIVE_CAR: LiveCarState = {
  session: 'unknown',
  sawSession: false,
  expiresAtMs: null,
  activeSeenMs: null,
  noneSince: null,
  car: null,
  lastPosAt: null,
  activeSince: null,
  eta: null,
};

/** What a position changes. */
export function withPos(state: LiveCarState, pos: LivePos, now: number): LiveCarState {
  const { lat, lng, eta } = pos;
  const { campus_s } = eta;
  return {
    ...state,
    // the driver's phone sends none until its first answer: keep what was last known
    eta:
      eta.stops.length === 0 && campus_s === undefined
        ? state.eta
        : {
            stops: eta.stops.map(({ seq, s }) => ({ seq, at: now + s * 1000 })),
            campusAt: campus_s === undefined ? null : now + campus_s * 1000,
            ...(eta.src === 'traffic' ? { traffic: true as const } : {}),
          },
    lastPosAt: now,
    car: lat !== undefined && lng !== undefined ? { lat, lng, at: now } : state.car,
  };
}

/** What a read of the session row changes. An end clears the car: a ended session's last point is no position. */
export function withSession(
  state: LiveCarState,
  session: { status: 'none' } | { status: 'active'; expiresAt?: string },
  now: number,
  /** The time of the last read that found the session active (the store keeps it outside the state, so a repeated read changes nothing, and hands it over when the session is gone). */
  lastActiveAt?: number,
): LiveCarState {
  if (session.status === 'active') {
    const parsed = session.expiresAt === undefined ? Number.NaN : Date.parse(session.expiresAt);
    const expiresAtMs = Number.isNaN(parsed) ? null : parsed;
    // a read that finds the same session changes nothing (the screens read the state again only on a change); a
    // restarted session has its own expires_at, and only that one tells why it ends
    if (state.session === 'active' && state.expiresAtMs === expiresAtMs) return state;
    return {
      ...state,
      // seen again after a real end: a new session starts with no times
      eta: state.noneSince !== null && now - state.noneSince >= ENDED_AFTER_MS ? null : state.eta,
      session: 'active',
      sawSession: true,
      expiresAtMs,
      activeSeenMs: now,
      noneSince: null,
      // the silence counts from the first time the session was seen, not from a restart read
      activeSince: state.session === 'active' ? state.activeSince : now,
    };
  }
  if (state.session === 'none') return state;
  return {
    ...state,
    session: 'none',
    activeSeenMs: lastActiveAt ?? state.activeSeenMs,
    noneSince: now,
    car: null,
    lastPosAt: null,
    activeSince: null,
  };
}

/** The status line under the map: one of 05 M36's states, as a kind (the screen holds the words). */
export type LiveCarLine =
  | { kind: 'live' }
  | { kind: 'stale'; elapsedMs: number }
  | { kind: 'ended' }
  | { kind: 'endedLimit' }
  | { kind: 'notShared' };

export interface LiveCarView {
  /** The car to draw; null while there is none (no position yet, `starting`, ended). */
  marker: { lat: number; lng: number; stale: boolean } | null;
  line: LiveCarLine;
  /** The live arrival times, while sharing runs or restarts; absent otherwise. */
  eta?: LiveEtaSeen;
}

export function liveCarView(state: LiveCarState, now: number): LiveCarView {
  if (state.session === 'none') {
    // no car is drawn while the session is gone: during the wait it may be the end of a session that is not coming back
    if (state.sawSession) {
      const gone = state.noneSince === null ? 0 : now - state.noneSince;
      if (gone < ENDED_AFTER_MS) {
        return { marker: null, line: { kind: 'live' }, ...(state.eta && { eta: state.eta }) };
      }
      const limit =
        state.expiresAtMs !== null &&
        state.noneSince !== null &&
        state.noneSince >= state.expiresAtMs - LIMIT_SLACK_MS &&
        // and the phone saw it running up to the limit: a first empty read long after an early end proves no cap
        state.activeSeenMs !== null &&
        state.activeSeenMs >= state.expiresAtMs - POLL_ACTIVE_MS - LIMIT_SLACK_MS;
      return { marker: null, line: { kind: limit ? 'endedLimit' : 'ended' } };
    }
    if (state.noneSince !== null && now - state.noneSince >= NOT_SHARED_AFTER_MS) {
      return { marker: null, line: { kind: 'notShared' } };
    }
    return { marker: null, line: { kind: 'live' } };
  }
  // 45 s without a message is stale (04 §5.7), also when none ever came: then it counts from the session's start
  const silentSince = state.lastPosAt ?? state.activeSince;
  const elapsed = silentSince === null ? 0 : Math.max(0, now - silentSince);
  const stale = silentSince !== null && elapsed >= STALE_AFTER_MS;
  const marker =
    state.car === null
      ? null
      : {
          lat: state.car.lat,
          lng: state.car.lng,
          // the point is as old as the last position that carried one
          stale: now - state.car.at >= STALE_AFTER_MS,
        };
  return {
    marker,
    line: stale ? { kind: 'stale', elapsedMs: elapsed } : { kind: 'live' },
    ...(state.eta && { eta: state.eta }),
  };
}

type Listener = (state: LiveCarState) => void;

interface Entry {
  state: LiveCarState;
  listeners: Set<Listener>;
  watch: LiveWatch;
  poll: ReturnType<typeof setTimeout> | null;
  startedAt: number;
}

/** What the store needs from outside; tests replace `watch` so they need no network. */
export interface LiveCarDeps {
  watch: (tripId: string, handlers: LiveWatchHandlers) => LiveWatch;
  now: () => number;
}

const defaultDeps: LiveCarDeps = {
  watch: (tripId, handlers) => watchLiveCar(liveWatchPorts(getSupabase(), tripId), handlers),
  now: () => Date.now(),
};

let deps: LiveCarDeps = defaultDeps;
/** Tests only: put the real watcher back with no argument. */
export function setLiveCarDeps(next?: LiveCarDeps): void {
  deps = next ?? defaultDeps;
}

// One watcher per trip however many screens ask: realtime-js hands a second watcher of the same trip on one client
// the first one's channel, so the second would never hear its own join. The last release closes it.
const entries = new Map<string, Entry & { refs: number }>();

export interface LiveCarHandle {
  state: () => LiveCarState;
  subscribe: (listener: Listener) => () => void;
  /** Reads the session row again (the watcher allows one read in two seconds). */
  refresh: () => void;
  release: () => void;
}

export function acquireLiveCar(tripId: string): LiveCarHandle {
  let entry = entries.get(tripId);
  if (entry === undefined) {
    const fresh: Entry & { refs: number } = {
      state: INITIAL_LIVE_CAR,
      listeners: new Set(),
      watch: undefined as unknown as LiveWatch,
      poll: null,
      startedAt: deps.now(),
      refs: 0,
    };
    let lastActiveAt: number | null = null;
    const set = (next: LiveCarState) => {
      fresh.state = next;
      for (const listener of [...fresh.listeners]) listener(next);
    };
    const schedule = () => {
      if (fresh.poll !== null) clearTimeout(fresh.poll);
      fresh.poll = setTimeout(
        () => {
          fresh.poll = null;
          // start_trip and start_live_session are two calls, and a roster change ends a session before the next one
          // starts: until a session shows, the row is read again, fast for the first minute from the last change
          if (entries.get(tripId) !== fresh) return;
          fresh.watch.refresh();
          schedule();
        },
        fresh.state.session === 'active'
          ? POLL_ACTIVE_MS
          : deps.now() - (fresh.state.noneSince ?? fresh.startedAt) < POLL_FAST_FOR_MS
            ? POLL_FAST_MS
            : POLL_SLOW_MS,
      );
    };
    fresh.watch = deps.watch(tripId, {
      onPos: (pos) => {
        set(withPos(fresh.state, pos, deps.now()));
      },
      onSession: (session) => {
        const at = deps.now();
        if (session.status === 'active') lastActiveAt = at;
        const next = withSession(fresh.state, session, at, lastActiveAt ?? undefined);
        if (next !== fresh.state) {
          set(next);
          // the pace follows the last change: a session just lost is read again fast
          schedule();
        }
      },
      onJoin: () => undefined,
    });
    schedule();
    entries.set(tripId, fresh);
    entry = fresh;
  }
  const held = entry;
  held.refs += 1;
  let released = false;
  return {
    state: () => held.state,
    subscribe: (listener) => {
      held.listeners.add(listener);
      return () => held.listeners.delete(listener);
    },
    refresh: () => {
      if (!released) held.watch.refresh();
    },
    release: () => {
      if (released) return;
      released = true;
      held.refs -= 1;
      if (held.refs > 0) return;
      entries.delete(tripId);
      if (held.poll !== null) clearTimeout(held.poll);
      held.poll = null;
      held.listeners.clear();
      held.watch.close();
    },
  };
}

/** The state the store holds for a trip now (the initial state when no screen watches it). */
export function readLiveCar(tripId: string): LiveCarState {
  return entries.get(tripId)?.state ?? INITIAL_LIVE_CAR;
}

/**
 * Joins the trip's shared watcher and tells `listener` each change, until the returned function is called (the
 * last of them closes the watcher). The shape React's useSyncExternalStore subscribes with.
 */
export function subscribeLiveCar(tripId: string, listener: () => void): () => void {
  const handle = acquireLiveCar(tripId);
  const off = handle.subscribe(listener);
  return () => {
    off();
    handle.release();
  };
}

/** Reads the trip's session row again, if a screen is watching it. */
export function refreshLiveCar(tripId: string): void {
  entries.get(tripId)?.watch.refresh();
}
