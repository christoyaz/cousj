// Whether the app can reach its server (05 §4.1 S-OFF; B47). It asks no new library: the sources are the
// app's own requests (watchFetch) and AppState. A request that got no answer at all is confirmed by a probe
// 3 s later (07 §5.9's delay), so one dropped call shows nothing; any answer, whatever its status, means
// online. While offline the probe runs every 10 s, in the foreground only, so the app comes back by itself.
// Limits: the app learns of a lost network at its next request or when it comes to the front, and a server
// that is down reads the same as no network. Nothing is stored, and no request or answer is read: only the
// path, to know when data last came.
import { useSyncExternalStore } from 'react';

export const CONFIRM_AFTER_MS = 3_000;
export const RETRY_EVERY_MS = 10_000;
const PROBE_TIMEOUT_MS = 5_000;

export interface Connection {
  offline: boolean;
  /** When data last came from the server (epoch ms), as known when the app went offline. */
  lastLoadedAt?: number;
}

/** True when the server answered at all. */
export type Probe = () => Promise<boolean>;

const ONLINE: Connection = { offline: false };
let connection: Connection = ONLINE;
let lastLoadedAt: number | undefined;
let probe: Probe | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let inFront = true;
/** Moves on every answer and reset, so a probe still in flight is not believed after one. */
let generation = 0;
const listeners = new Set<() => void>();

export function getConnection(): Connection {
  return connection;
}

export function setConnection(next: Connection): void {
  connection = next;
  for (const listener of [...listeners]) listener();
}

export function subscribeConnection(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useConnection(): Connection {
  return useSyncExternalStore(subscribeConnection, getConnection, getConnection);
}

function stopTimer(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
}

function answered(): void {
  generation += 1;
  stopTimer();
  if (connection.offline) setConnection(ONLINE);
}

/** Probes after `delay`; a failure means offline and the next try. */
function probeIn(delay: number): void {
  stopTimer();
  const ask = probe;
  if (ask === null || !inFront) return;
  const started = generation;
  const mine = setTimeout(() => {
    void ask().then((reached) => {
      // An answer, a reset or a newer timer since: this one has nothing left to say.
      if (started !== generation || timer !== mine) return;
      timer = null;
      if (reached) return answered();
      if (!connection.offline) {
        setConnection(
          lastLoadedAt === undefined ? { offline: true } : { offline: true, lastLoadedAt },
        );
      }
      probeIn(RETRY_EVERY_MS);
    });
  }, delay);
  timer = mine;
}

/** Wraps the network the app's client gets, to see whether its requests are answered. */
export function watchFetch(base: typeof fetch): typeof fetch {
  return async (input, init) => {
    let response: Response;
    try {
      response = await base(input, init);
    } catch (error) {
      // A call the caller ended counts too: a weak network hangs until the caller's time limit. The
      // probe decides, so a call ended for another reason costs one health request and no banner.
      if (!connection.offline && timer === null) probeIn(CONFIRM_AFTER_MS);
      throw error;
    }
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (response.ok && /\/(rest|functions)\/v1\//.test(url)) lastLoadedAt = Date.now();
    answered();
    return response;
  };
}

/** Asks Auth's health with the build's public key: it needs no session, and any status is an answer. */
export function healthProbe(url: string, apikey: string, base: typeof fetch): Probe {
  return async () => {
    const controller = new AbortController();
    const limit = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
    try {
      await base(`${url}/auth/v1/health`, { headers: { apikey }, signal: controller.signal });
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(limit);
    }
  };
}

/** Starts the check: probes on each return to the front, and none while the app is away. */
export function startConnectionWatch(options: {
  probe: Probe;
  appState: {
    addEventListener(type: 'change', listener: (state: string) => void): { remove(): void };
  };
}): { remove(): void } {
  probe = options.probe;
  inFront = true;
  const subscription = options.appState.addEventListener('change', (state) => {
    inFront = state === 'active';
    if (!inFront) return stopTimer();
    // At once: offline, it may be back; online, the network may have gone while the app was away.
    probeNow();
  });
  return {
    remove() {
      subscription.remove();
      stopTimer();
      probe = null;
    },
  };
}

/** A check on return: offline, one probe now; online, a failed one is confirmed like a failed request. */
function probeNow(): void {
  const ask = probe;
  if (ask === null) return;
  if (connection.offline) return probeIn(0);
  const started = generation;
  void ask().then((reached) => {
    if (!reached && started === generation && timer === null) probeIn(CONFIRM_AFTER_MS);
  });
}

/** Forgets everything heard (tests). */
export function resetConnection(): void {
  generation += 1;
  stopTimer();
  lastLoadedAt = undefined;
  inFront = true;
  setConnection(ONLINE);
}
