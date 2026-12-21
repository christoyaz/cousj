// B38a client part 4 (04 §5.2, §5.3; 08 L-6): the driver's app after a roster change. The server ends the session
// with `roster_changed` and sends live.restart on the driver's own user: topic; the app then calls
// start_live_session (an HTTP call: the location task and its foreground service keep running) and moves the
// running task to the new session's topic with switchLiveTopic. A new topic is the only instant revocation, since
// Realtime keeps a connection's authorisation until the channel is closed. ANY failure stops sharing: a failed
// switch keeps the old channel on an ended session, and the passengers then see "Last position … ago", no penalty
// (04 §5.1). A restart acts only for the session the task is on and never starts sharing by itself. Foreground use
// only (CLAUDE.md, Q8b): nothing here asks for a background permission. Nothing is logged and no position is held.
import {
  getOwnLiveSession,
  startLiveSession,
  subscribeLiveRestart,
  type LiveRestartHandlers,
} from '@cousj/api-client';
import type { LiveRestart, LiveSessionCheck, LiveSessionStarted } from '@cousj/schemas';
import { getSupabase } from '../../lib/supabase';
import {
  activeLiveSessionId,
  onLiveEnded,
  stopLiveSharing,
  switchLiveTopic,
  type LiveSession,
} from './live-task';

/** The longest start_live_session may take before the restart counts as failed (and sharing stops). */
const START_TIMEOUT_MS = 15_000;

/** The longest the read of the session's row may take before the check gives up (sharing then goes on). */
const READ_TIMEOUT_MS = 10_000;

/**
 * How long a live.ended waits for the live.restart of the same session before sharing stops. A roster change sends
 * both (the first on the session's topic, the second on the driver's `user:` topic) in no fixed order, and the restart
 * must win: it moves the task to the new session. Any other end sends only live.ended.
 */
const ENDED_GRACE_MS = 5_000;

/** What a restart takes from outside, so tests need no phone and no network. */
export interface LiveRestartPorts {
  /** The session the task shares on now, or undefined when it shares on none. */
  currentSessionId: () => string | undefined;
  /** start_live_session for the trip; null when it failed, whatever the reason. */
  start: () => Promise<LiveSessionStarted | null>;
  switchTopic: (session: LiveSession) => Promise<void>;
  stop: () => Promise<void>;
  /**
   * The driver's own row of that session (a read, never start_live_session); null when the read failed, whatever
   * the reason: only the server's answer ends a session, so a fault on the way changes nothing.
   */
  readSession: (sessionId: string) => Promise<LiveSessionCheck | null>;
  /** The clock of the expiry test (milliseconds); the device's own by default. */
  now?: () => number;
  /** The task moved to the new session (the caller moves its deadline). Never called for a stale restart. */
  switched?: (session: LiveSessionStarted) => void;
  /** The restart stopped the task after a failure (the caller tells the driver). Not called for a stale restart. */
  stopped?: () => void;
  /**
   * Tells the listener the id of each session whose topic carried live.ended; returns the way to take it back.
   * The app's own deps pass the task's (`onLiveEnded`). Without it no live.ended is heard.
   */
  subscribeEnded?: (listener: (sessionId: string) => void) => () => void;
  /** The wait for a live.restart after a live.ended, in milliseconds (`ENDED_GRACE_MS` by default). */
  endedGraceMs?: number;
  /** The check on a join, or a live.ended no restart followed, and stopped the task (the caller tells the driver). */
  ended?: (reason: 'ended' | 'expired') => void;
}

/** What a caller of watchLiveRestart hears about the restarts it does not run itself. */
export type LiveRestartHooks = Pick<LiveRestartPorts, 'switched' | 'stopped' | 'ended'>;

/** True while the task still shares on the session the restart names (ids are lowercase UUIDs on both sides). */
function isCurrent(ports: LiveRestartPorts, restart: LiveRestart): boolean {
  return ports.currentSessionId()?.toLowerCase() === restart.sessionId.toLowerCase();
}

/**
 * Returns the handler of one live.restart. Restarts run one after the other, each judged when its turn comes: a
 * second event for the session the first one just started (a roster change right after another) is then not taken
 * for a stale one. It never rejects.
 */
export function createLiveRestart(
  ports: LiveRestartPorts,
): (restart: LiveRestart) => Promise<void> {
  let queue: Promise<void> = Promise.resolve();

  async function run(restart: LiveRestart): Promise<void> {
    // nothing shared, or the task is already on a newer session: the event is old
    if (!isCurrent(ports, restart)) return;
    try {
      const next = await ports.start();
      // The start can take seconds. If sharing moved on meanwhile (stopped, or started on another trip), this
      // restart is no longer the task's own: it must neither move the new task nor stop it.
      if (!isCurrent(ports, restart)) return;
      if (next === null) throw new Error('live_start_failed');
      await ports.switchTopic({ sessionId: next.sessionId, topic: next.topic });
      ports.switched?.(next);
    } catch {
      // a failed start or switch leaves the old channel on an ended session: stop it, but only while that is still
      // this restart's task (a switch that was joining while sharing moved to another trip must not end the new one)
      if (!isCurrent(ports, restart)) return;
      await ports.stop().catch(() => undefined);
      ports.stopped?.();
    }
  }

  return (restart) => {
    queue = queue.then(() => run(restart));
    return queue;
  };
}

export interface LiveRestartDeps {
  subscribe: (userId: string, handlers: LiveRestartHandlers) => { unsubscribe(): void } | null;
  ports: LiveRestartPorts;
}

function defaultDeps(tripId: string, userId: string): LiveRestartDeps {
  return {
    subscribe: (userId, handlers) => subscribeLiveRestart(getSupabase(), userId, handlers),
    ports: {
      currentSessionId: activeLiveSessionId,
      start: async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), START_TIMEOUT_MS);
        try {
          const result = await startLiveSession(getSupabase(), { tripId }, controller.signal);
          return result.data;
        } catch {
          return null;
        } finally {
          clearTimeout(timer);
        }
      },
      switchTopic: switchLiveTopic,
      stop: stopLiveSharing,
      subscribeEnded: onLiveEnded,
      readSession: async (sessionId) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
        try {
          const result = await getOwnLiveSession(
            getSupabase(),
            { sessionId, driverId: userId },
            controller.signal,
          );
          return result.data;
        } catch {
          return null;
        } finally {
          clearTimeout(timer);
        }
      },
    },
  };
}

/**
 * Listens for the driver's live.restart while the app shares on `tripId`: call it after `startLiveSharing`, and
 * `stop()` it when sharing ends. Joins nothing for an id that is not a UUID. A restart that is already running when
 * `stop()` is called finishes (it still moves or stops the task, so no ended session stays open).
 *
 * An event sent while the topic was not joined is never replayed (the first join, a rejoin after a dropped
 * connection), so on EACH join the app reads the driver's own row of the session the task shares on. A session that
 * ended with a roster change is the restart the lost live.restart owed, run as that event would be; any other end,
 * an expiry, or a row the driver cannot see stops the task and tells the driver. The read is never
 * start_live_session: that MAKES a session when the trip's last one has ended (a cap, a last drop-off), which would
 * begin sharing without the driver's tap (08 L-1, L-5). A read that fails changes nothing: only the server ends a
 * session, and the next join reads again.
 */
export function watchLiveRestart(
  userId: string,
  tripId: string,
  deps: LiveRestartDeps = defaultDeps(tripId, userId),
  hooks: LiveRestartHooks = {},
): { stop(): void } {
  const ports = { ...deps.ports, ...hooks };
  const runRestart = createLiveRestart(ports);
  let listening = true;

  // live.ended (02 §7.2): the session's topic says it ended, for any reason. When a live.restart for the same session
  // also arrives, in either order, the restart runs and decides (it moves the task, or stops it and tells the driver);
  // when none arrives within the wait the end stands and sharing stops. Ids are compared in lowercase.
  const restarts = new Set<string>();
  const waiting = new Map<string, ReturnType<typeof setTimeout>>();
  const lower = (id: string) => id.toLowerCase();

  /** Every restart goes through here, the event's and the join check's: a live.ended then leaves it to run. */
  function onRestart(restart: LiveRestart): Promise<void> {
    restarts.add(lower(restart.sessionId));
    if (restarts.size > 16) restarts.delete(restarts.values().next().value as string);
    return runRestart(restart);
  }

  function onEnded(sessionId: string): void {
    if (!listening) return;
    const id = lower(sessionId);
    if (lower(ports.currentSessionId() ?? '') !== id) return; // an old session, or nothing shared
    if (restarts.has(id) || waiting.has(id)) return;
    waiting.set(
      id,
      setTimeout(() => {
        waiting.delete(id);
        // judged when the wait is over: moved on (a restart, a new start), stopped, or a restart came meanwhile
        if (!listening || restarts.has(id) || lower(ports.currentSessionId() ?? '') !== id) return;
        void ports
          .stop()
          .catch(() => undefined)
          .then(() => ports.ended?.('ended'))
          .catch(() => undefined);
      }, ports.endedGraceMs ?? ENDED_GRACE_MS),
    );
  }
  const unsubscribeEnded = ports.subscribeEnded?.(onEnded);

  async function checkSession(): Promise<void> {
    const id = ports.currentSessionId();
    if (id === undefined) return;
    const check = await ports.readSession(id).catch(() => null);
    // stopped meanwhile, or the task left that session (a restart moved it, an expiry stopped it): the answer is old
    if (!listening || check === null) return;
    if (ports.currentSessionId()?.toLowerCase() !== id.toLowerCase()) return;
    // A row past its time (by the device clock, as the deadline timer judges it) is over, whatever it says: a
    // restart for it would make a session beyond the limit the driver's tap granted.
    const late =
      check.status !== 'missing' && !(Date.parse(check.expiresAt) > (ports.now ?? Date.now)());
    if (check.status === 'active' && !late) return;
    if (check.status === 'ended' && check.endReason === 'roster_changed' && !late) {
      await onRestart({ sessionId: id });
      return;
    }
    await ports.stop().catch(() => undefined);
    // here an active row is late, and a roster change is only reached late
    const expired =
      check.status === 'active' ||
      (check.status === 'ended' && check.endReason === 'roster_changed');
    ports.ended?.(expired ? 'expired' : 'ended');
  }

  const subscription = deps.subscribe(userId, {
    onRestart: (restart) => {
      if (listening) void onRestart(restart);
    },
    onJoined: () => {
      if (listening) void checkSession().catch(() => undefined);
    },
  });
  return {
    stop() {
      if (!listening) return;
      listening = false;
      unsubscribeEnded?.();
      for (const timer of waiting.values()) clearTimeout(timer);
      waiting.clear();
      subscription?.unsubscribe();
    },
  };
}
