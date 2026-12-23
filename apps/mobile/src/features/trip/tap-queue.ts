// The arrival taps made without network (05 §9.1; B47): Arrived, I've arrived, Absent and Driver didn't come
// wait here, in memory only, and go out in the order tapped: when the network is back, and every 10 s. Each
// keeps its tap's client event id and time, so a send that did reach the server returns its first answer
// (03 §1.4). A refusal is kept for the trip's screen. A sign-out, or another member, empties the queue.
// The durable queue is X7's (05 §9.3).
import type { RpcResult } from '@cousj/api-client';
import { useSyncExternalStore } from 'react';
import { getConnection, subscribeConnection } from '../../lib/connection';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import { watchSignedIn } from '../live/live-account';

export const TAP_RETRY_MS = 10_000;
const SEND_LIMIT_MS = 10_000;

export interface QueuedTap {
  /** One per intent ("trip:arrived"): a second tap of it changes nothing. */
  key: string;
  tripId: string;
  send: (signal: AbortSignal) => Promise<RpcResult<unknown>>;
}

export interface TripTaps {
  waiting: boolean;
  /** Why the server refused a waiting tap of this trip. */
  refused: AppError | null;
  /** Taps of this trip that got through so far: the screen reads the trip again when it moves. */
  delivered: number;
}

const NONE: TripTaps = { waiting: false, refused: null, delivered: 0 };

let queue: QueuedTap[] = [];
const trips = new Map<string, TripTaps>();
const listeners = new Set<() => void>();
/** Moves on every clear, so the answer of a send it overtook is dropped. */
let generation = 0;
let sending = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let account: { stop(): void } | null = null;
let unwatchConnection: (() => void) | null = null;

function changed(tripId: string, change: Partial<TripTaps>): void {
  const waiting = queue.some((tap) => tap.tripId === tripId);
  trips.set(tripId, { ...(trips.get(tripId) ?? NONE), ...change, waiting });
  for (const listener of [...listeners]) listener();
}

/** Lets go of the timer and the watches once nothing waits. */
function rest(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  account?.stop();
  account = null;
  unwatchConnection?.();
  unwatchConnection = null;
}

function schedule(): void {
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void flush();
  }, TAP_RETRY_MS);
}

/** Sends one tap; no answer at all reads as `network`. */
async function attempt(tap: QueuedTap): Promise<AppError | null> {
  const controller = new AbortController();
  const limit = setTimeout(() => controller.abort(), SEND_LIMIT_MS);
  try {
    return (await tap.send(controller.signal)).error;
  } catch {
    return { code: 'network', params: {} };
  } finally {
    clearTimeout(limit);
  }
}

async function flush(): Promise<void> {
  if (sending) return;
  sending = true;
  const started = generation;
  try {
    for (let tap = queue[0]; tap !== undefined; tap = queue[0]) {
      const error = await attempt(tap);
      if (started !== generation) return;
      if (error?.code === 'network' || error?.code === 'timeout') break;
      queue = queue.slice(1);
      const before = trips.get(tap.tripId) ?? NONE;
      changed(
        tap.tripId,
        error === null
          ? { delivered: before.delivered + 1 }
          : { refused: { code: error.code, params: error.params ?? {} } },
      );
    }
  } finally {
    sending = false;
  }
  if (queue.length === 0) rest();
  else schedule();
}

/** Watches that the member who tapped is still the one signed in, while anything waits. */
async function watchAccount(): Promise<void> {
  const started = generation;
  let id: unknown;
  try {
    id = (await getSupabase().auth.getSession()).data.session?.user.id;
  } catch {
    // Unread: the watch then only sees a session that is gone.
  }
  if (started !== generation || account !== null || queue.length === 0) return;
  account = watchSignedIn(clearTapQueue, undefined, typeof id === 'string' ? id : undefined);
}

export function queueTap(tap: QueuedTap): void {
  if (!queue.some((waiting) => waiting.key === tap.key)) queue = [...queue, tap];
  changed(tap.tripId, { refused: null });
  if (account === null) void watchAccount();
  unwatchConnection ??= subscribeConnection(() => {
    if (!getConnection().offline) void flush();
  });
  if (timer === null) schedule();
}

/** A new tap of the trip: the last refusal is no longer news. */
export function forgetRefusal(tripId: string): void {
  if ((trips.get(tripId)?.refused ?? null) !== null) changed(tripId, { refused: null });
}

export function clearTapQueue(): void {
  generation += 1;
  queue = [];
  trips.clear();
  rest();
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTapQueue(tripId: string): TripTaps {
  const read = () => trips.get(tripId) ?? NONE;
  return useSyncExternalStore(subscribe, read, read);
}
