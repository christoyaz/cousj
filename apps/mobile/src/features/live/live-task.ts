// B38a client part 1 (04 §5.2 to §5.4, §5.7; 08 L-1, L-2): the driver's sharing task. It starts and stops the
// location updates and sends each due position as a `pos` Broadcast on the session's private `live:<uuid>` topic.
// Foreground use only (CLAUDE.md, Q8b, ADR 0019): no background permission, no geofence, no iOS background mode.
// Android runs expo-task-manager's task with a foreground service; iOS watches while the app is in front.
// A coordinate is held for one call, then dropped: never stored, never logged, never in an error (08 L-1).
// Wiring into Start trip (M36) and the passenger's side are later parts.
import { etaLive, openLiveChannel, type LiveChannel } from '@cousj/api-client';
import type { LiveEnded } from '@cousj/schemas';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { appI18n } from '../../lib/i18n';
import { getSupabase } from '../../lib/supabase';
import type { ArrivalDetector, ArrivalEvent } from './arrival-detector';
import { createLiveEta } from './live-eta';
import { buildPos, createThrottle, type Fix, type LiveEta, type Throttle } from './live-position';

/** The one task name; the task is defined once, below, at module scope (04 §5.3). */
export const LIVE_TASK = 'cousj-live-location';

/** The least time between two token checks while sharing (the app's refresh ticker stops in the background). */
const AUTH_CHECK_MS = 60_000;

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** What `start_live_session` returns that this task needs (04 §5.2). */
export interface LiveSession {
  sessionId: string;
  topic: string;
  startMaskM?: number;
  /** B38c: the campus arrival detector fed by every fix while sharing; `onArrival` is called once it confirms. */
  arrival?: ArrivalWatch;
}

/** The detector the task feeds (04 §6.1) and who hears of its event. Held by the task, not by the session copy a switch makes. */
export interface ArrivalWatch {
  detector: ArrivalDetector;
  onArrival: (event: ArrivalEvent) => void;
}

/** What the task takes from outside, so tests need no phone and no network. */
export interface LiveTaskPorts {
  /** `onEnded` is the task's listener for the live.ended the database sends on the topic (see `onLiveEnded`). */
  openChannel: (topic: string, onEnded?: (ended: LiveEnded) => void) => Promise<LiveChannel>;
  eta: () => LiveEta;
  /** B38b: each accepted fix, so the arrival times are asked for again when due (04 §5.6). */
  observe?: (sessionId: string, fix: Fix, moving: boolean) => void;
  /** B38b: sharing ends: the call in flight is aborted and no position is held. */
  stop?: () => void;
  copy: () => { title: string; body: string };
  refreshAuth?: () => Promise<void>;
}

interface Active {
  session: LiveSession;
  ports: LiveTaskPorts;
  arrival: ArrivalWatch | undefined;
  throttle: Throttle;
  channel: LiveChannel | undefined;
  seq: number;
  lastAuthAt: number | undefined;
  queue: Promise<void>;
  /** iOS only: the foreground watch (the task path needs a background mode there, which we never set). */
  watcher: Location.LocationSubscription | undefined;
}

let active: Active | undefined;
const endedListeners = new Set<(sessionId: string) => void>();

/**
 * Tells `listener` the id of a session whose topic carried live.ended (02 §7.2) while the task runs: the id is the
 * server's word, so the listener judges it (is it the session shared on now?). Returns the way to take it back.
 * Nothing is sent after the task stopped, and a listener that throws harms neither the task nor the others.
 */
export function onLiveEnded(listener: (sessionId: string) => void): () => void {
  endedListeners.add(listener);
  return () => {
    endedListeners.delete(listener);
  };
}

/** The handler every channel of the task gets: one live.ended goes to the listeners while sharing is on. */
function emitLiveEnded(ended: LiveEnded): void {
  if (active === undefined) return;
  for (const listener of [...endedListeners]) {
    try {
      listener(ended.sessionId);
    } catch {
      // a listener's own fault: the others still hear it, nothing is logged
    }
  }
}
/** Counts stops: a start that finds it moved while it joined was stopped meanwhile and must not go on. */
let generation = 0;
/** Counts switches: of two overlapping `switchLiveTopic` calls only the last one may take the channel. */
let switchCount = 0;

function defaultPorts(): LiveTaskPorts {
  // one per sharing: the pace and the last answer end with it
  const times = createLiveEta({
    call: (input, signal) => etaLive(getSupabase(), input, signal),
    now: () => Date.now(),
  });
  return {
    openChannel: (topic, onEnded) => openLiveChannel(getSupabase(), topic, onEnded),
    eta: () => times.current(),
    observe: (sessionId, fix, moving) => times.observe(sessionId, fix, moving),
    stop: () => times.stop(),
    copy: () => ({
      title: appI18n.t('live.service.title'),
      body: appI18n.t('live.service.body'),
    }),
    refreshAuth: async () => {
      // getSession renews a token that is about to expire; the socket needs it handed over (04 §5.3)
      const client = getSupabase();
      const { data } = await client.auth.getSession();
      if (data.session !== null) await client.realtime.setAuth(data.session.access_token);
    },
  };
}

function checkSession(session: LiveSession): void {
  if (!SESSION_ID.test(session.sessionId) || session.topic !== `live:${session.sessionId}`) {
    throw new Error('live_topic_invalid');
  }
}

async function send(current: Active, fix: Fix): Promise<void> {
  if (active !== current) return; // a fix queued before a stop is dropped, not sent
  // The device clock goes in as the third argument: a cached fix of minutes or days ago must never become
  // the start zone (live-position.ts, security review round 2).
  const fields = current.throttle.consider(fix, fix.timestamp, Date.now());
  if (fields === null) return;
  const { ports } = current;
  if (
    ports.refreshAuth !== undefined &&
    (current.lastAuthAt === undefined ||
      fix.timestamp < current.lastAuthAt || // the clock went back: do not wait for it to catch up
      fix.timestamp - current.lastAuthAt >= AUTH_CHECK_MS)
  ) {
    current.lastAuthAt = fix.timestamp;
    await Promise.resolve()
      .then(ports.refreshAuth)
      .catch(() => undefined);
    if (active !== current) return;
  }
  ports.observe?.(current.session.sessionId, fix, fields.status === 'moving');
  const pos = buildPos({ seq: ++current.seq, ts: fix.timestamp, fields, eta: ports.eta() });
  const topic = current.session.topic;
  let used = current.channel;
  try {
    if (used === undefined) {
      const opened = await ports.openChannel(topic, emitLiveEnded);
      if (active !== current || current.session.topic !== topic) {
        // sharing stopped, or moved to a new topic, while the join ran
        await opened.close();
        return;
      }
      used = current.channel = opened;
    }
    await used.send(pos);
  } catch {
    // A lost channel or a refused send: drop that channel (not a newer one a switch has set), the next due fix
    // joins again. Nothing is logged.
    if (used !== undefined) {
      if (current.channel === used) current.channel = undefined;
      await used.close().catch(() => undefined);
    }
  }
}

function toFix(location: unknown): Fix | undefined {
  const l = location as Partial<Location.LocationObject> | null;
  const c = l?.coords;
  if (c === undefined || typeof c.latitude !== 'number' || typeof c.longitude !== 'number') {
    return undefined;
  }
  return {
    latitude: c.latitude,
    longitude: c.longitude,
    accuracy: typeof c.accuracy === 'number' ? c.accuracy : null,
    heading: typeof c.heading === 'number' ? c.heading : null,
    timestamp: typeof l?.timestamp === 'number' ? l.timestamp : 0,
    mocked: l?.mocked === true,
    speed: typeof c.speed === 'number' ? c.speed : null,
  };
}

/**
 * The arrival detector sees every fix, before and apart from the throttle (04 §6.1): the throttle decides what is
 * sent, the detector what the car is doing. A fault of the detector or of whoever hears the event is nobody's business
 * but its own: the position goes out all the same.
 */
function watchArrival(current: Active, fix: Fix): void {
  const watch = current.arrival;
  if (watch === undefined || active !== current) return;
  try {
    const event = watch.detector.consider(fix, Date.now());
    if (event !== null) watch.onArrival(event);
  } catch {
    // nothing is logged: a fix holds a coordinate
  }
}

/** Hands the fixes to the one queue, so two sends never open the channel twice; a failed send never blocks it. */
function enqueue(current: Active, locations: unknown[]): Promise<void> {
  for (const fix of locations.map(toFix)) {
    if (fix === undefined) continue;
    watchArrival(current, fix);
    current.queue = current.queue.then(() => send(current, fix)).catch(() => undefined);
  }
  return current.queue;
}

async function stopUpdates(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(LIVE_TASK)) {
    await Location.stopLocationUpdatesAsync(LIVE_TASK);
  }
}

// Defined while the module loads, as expo-task-manager needs (04 §5.3).
TaskManager.defineTask<{ locations?: unknown[] }>(LIVE_TASK, async ({ data, error }) => {
  const current = active;
  if (current === undefined) {
    // The task outlived the app's state (a restart): nobody to share with, so stop rather than collect,
    // whatever this delivery holds
    await stopUpdates().catch(() => undefined);
    return;
  }
  if (error !== null || !Array.isArray(data?.locations)) return;
  await enqueue(current, data.locations);
});

/**
 * Joins the session's topic, then starts the position updates: on Android 04 §5.3's task with its foreground
 * service, on iOS a foreground watch (expo-location's iOS task needs `UIBackgroundModes: location`, which is
 * refused, 08 L-2, ADR 0019). Call it after `start_live_session`, from the Start trip tap with the app in front.
 * Rejects with `live_topic_invalid` or the start's error and starts nothing then; a stop during the start wins.
 * A registered task is never registered again (a re-register with partial options resets the rest to defaults).
 */
export async function startLiveSharing(
  session: LiveSession,
  ports: LiveTaskPorts = defaultPorts(),
): Promise<void> {
  checkSession(session);
  await stopLiveSharing();
  const started = generation;
  const channel = await ports.openChannel(session.topic, emitLiveEnded);
  if (generation !== started) {
    await channel.close().catch(() => undefined); // stopped, or started again, while the join ran
    return;
  }
  const current: Active = {
    session: { ...session }, // a copy: the topic checked above is the topic used
    ports,
    arrival: session.arrival,
    throttle: createThrottle({ startMaskM: session.startMaskM }),
    channel,
    seq: 0,
    lastAuthAt: undefined,
    queue: Promise.resolve(),
    watcher: undefined,
  };
  active = current;
  try {
    if (Platform.OS === 'ios') {
      current.watcher = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 0 }, // a stopped car must still get fixes
        (location) => void enqueue(current, [location]),
      );
    } else if (!(await Location.hasStartedLocationUpdatesAsync(LIVE_TASK))) {
      const { title, body } = ports.copy();
      await Location.startLocationUpdatesAsync(LIVE_TASK, {
        accuracy: Location.Accuracy.High,
        timeInterval: 10_000, // at most one fix every 10 s
        distanceInterval: 0, // a stopped car must still get fixes, or the dwell never completes
        foregroundService: {
          notificationTitle: title,
          notificationBody: body,
          killServiceOnDestroy: true, // swiping the app away stops sharing
        },
      });
    }
  } catch (error) {
    if (active === current) active = undefined;
    ports.stop?.();
    await channel.close().catch(() => undefined);
    // a switch during the start may have joined another topic: leave that one too
    if (current.channel !== undefined && current.channel !== channel) {
      await current.channel.close().catch(() => undefined);
    }
    throw error;
  }
  if (active !== current) await release(current); // stopped while the updates were starting
}

/**
 * Moves the running task to a new session's topic (`roster_changed`, 04 §5.2): only the channel changes; the
 * updates, the start zone and the message count carry on; the session already in use is a no-op. Rejects with `live_not_active` when nothing is shared,
 * with `live_topic_invalid` for a bad session, or with the join's error; the task then keeps its old channel, whose
 * session the server has already ended (08 L-6), so the caller must stop sharing or retry and then stop. A stop
 * during the join wins, and of two overlapping switches the last call wins: the earlier call returns without
 * error, so the caller treats only the rejection of the latest call as a failed switch.
 */
export async function switchLiveTopic(session: LiveSession): Promise<void> {
  const current = active;
  if (current === undefined) throw new Error('live_not_active');
  checkSession(session);
  // The session already in use (a repeated roster_changed, or a retry after a switch that worked): nothing to
  // move. Joining it again would hand back the channel already joined and never settle.
  if (session.topic === current.session.topic) return;
  const mine = ++switchCount;
  const next = await current.ports.openChannel(session.topic, emitLiveEnded);
  if (active !== current || mine !== switchCount) {
    // stopped meanwhile, or a later switch was asked for: this channel is not wanted
    await next.close().catch(() => undefined);
    return;
  }
  const old = current.channel;
  current.session = { ...session }; // a copy: the topic checked above is the topic used
  current.channel = next;
  await old?.close().catch(() => undefined);
}

/** The session the task shares on now (the one it started, or the one it last switched to); undefined when idle. */
export function activeLiveSessionId(): string | undefined {
  return active?.session.sessionId;
}

/** Stops the updates and leaves the topic. Safe to call twice, and with nothing running. */
export async function stopLiveSharing(): Promise<void> {
  const current = active;
  active = undefined;
  generation += 1;
  current?.ports.stop?.(); // before any await: no position leaves after a stop
  await current?.channel?.close().catch(() => undefined);
  if (current !== undefined) await release(current);
}

async function release(current: Active): Promise<void> {
  current.watcher?.remove();
  // A newer start owns the native updates: stopping them here would leave its session with none.
  if (active === undefined) await stopUpdates();
}
