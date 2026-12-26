// The arrival taps (05 §9.1; B47): Arrived, I've arrived, Absent and Driver didn't come go through here, in the
// order tapped. Each is sent at once; one that gets no answer waits, in memory only, and goes out when the network
// is back, and every 10 s. The queue owns the tap from the first send, so leaving the screen loses nothing. Each
// keeps its client event id and tap time, so a send that did reach the server returns its first answer (03 §1.4).
// A refusal is kept for the trip's screen, and takes the trip-wide Arrived queued behind it with it: that one
// would complete the seat the refused tap was about. A sign-out, or another member, empties the queue. The
// durable queue is X7's (05 §9.3).
import type { RpcResult } from '@cousj/api-client';
import { randomUUID } from 'expo-crypto';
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
  /** The trip-wide Arrived: not sent once a tap before it was refused. */
  wholeTrip?: boolean;
  /** Changes nothing the trip page shows (a quick reply): its delivery does not read the trip again. */
  quiet?: boolean;
  send: (eventId: string, signal: AbortSignal) => Promise<RpcResult<unknown>>;
}

interface Entry extends QueuedTap {
  eventId: string;
  /** A send got no answer, for this one or one ahead of it. */
  held: boolean;
}

export interface TripTaps {
  /** A tap of this trip is on its way for the first time. */
  sending: boolean;
  /** A tap of this trip waits for the network. */
  waiting: boolean;
  /** Why the server refused a tap of this trip. */
  refused: AppError | null;
  /** The refused tap was a quiet one (a quick reply), which says nothing about the trip itself. */
  refusedQuiet: boolean;
  /** Taps of this trip that got through so far: the screen reads the trip again when it moves. */
  delivered: number;
}

const NONE: TripTaps = {
  sending: false,
  waiting: false,
  refused: null,
  refusedQuiet: false,
  delivered: 0,
};

let queue: Entry[] = [];
/** The event id of a refused tap, so the same tap asked again keeps it (03 §1.4). */
const refusedIds = new Map<string, string>();
const trips = new Map<string, TripTaps>();
const listeners = new Set<() => void>();
/** Moves on every clear, so the answer of a send it overtook is dropped. */
let generation = 0;
/** The round of sends under way, so a second caller waits for it instead of starting another. */
let round: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let account: { stop(): void } | null = null;
let unwatchConnection: (() => void) | null = null;

function changed(tripId: string, change: Partial<TripTaps>): void {
  const mine = queue.filter((tap) => tap.tripId === tripId);
  const waiting = mine.some((tap) => tap.held);
  const state = { waiting, sending: !waiting && mine.length > 0 };
  trips.set(tripId, { ...(trips.get(tripId) ?? NONE), ...change, ...state });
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
async function attempt(tap: Entry): Promise<AppError | null> {
  const controller = new AbortController();
  const limit = setTimeout(() => controller.abort(), SEND_LIMIT_MS);
  try {
    return (await tap.send(tap.eventId, controller.signal)).error;
  } catch {
    return { code: 'network', params: {} };
  } finally {
    clearTimeout(limit);
  }
}

function flush(): Promise<void> {
  round ??= sendAll().finally(() => {
    round = null;
  });
  return round;
}

async function sendAll(): Promise<void> {
  const started = generation;
  for (let tap = queue[0]; tap !== undefined; tap = queue[0]) {
    const error = await attempt(tap);
    if (started !== generation) return;
    if (error?.code === 'network' || error?.code === 'timeout') {
      for (const waiting of queue) waiting.held = true;
      for (const waiting of queue) changed(waiting.tripId, {});
      break;
    }
    // withdrawn while on its way: whatever the answer, the member has since done something else
    const withdrawn = !queue.includes(tap);
    queue = queue.filter((other) => other !== tap);
    if (error !== null && withdrawn) {
      changed(tap.tripId, {});
    } else if (error === null) {
      refusedIds.delete(tap.key);
      changed(
        tap.tripId,
        tap.quiet === true ? {} : { delivered: (trips.get(tap.tripId) ?? NONE).delivered + 1 },
      );
    } else {
      refusedIds.set(tap.key, tap.eventId);
      queue = queue.filter((other) => !(other.wholeTrip && other.tripId === tap.tripId));
      changed(tap.tripId, {
        refused: { code: error.code, params: error.params ?? {} },
        refusedQuiet: tap.quiet === true,
      });
    }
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
  if (!queue.some((waiting) => waiting.key === tap.key)) {
    const eventId = refusedIds.get(tap.key) ?? randomUUID();
    queue = [...queue, { ...tap, eventId, held: queue.some((waiting) => waiting.held) }];
  }
  changed(tap.tripId, { refused: null });
  if (account === null) void watchAccount();
  unwatchConnection ??= subscribeConnection(() => {
    if (!getConnection().offline) void flush();
  });
  if (timer === null) schedule();
  void flush();
}

/** Drops a tap the member's next action made wrong (the seat is boarding after all). */
export function withdrawTap(key: string): void {
  const tap = queue.find((waiting) => waiting.key === key);
  if (tap === undefined) return;
  queue = queue.filter((other) => other !== tap);
  // it may have reached the server: asked again, it keeps its id
  refusedIds.set(key, tap.eventId);
  changed(tap.tripId, {});
  if (queue.length === 0) rest();
}

export function tapsWaiting(tripId: string): boolean {
  return queue.some((tap) => tap.tripId === tripId);
}

/**
 * Sends what waits now, for a write that must not overtake the trip's taps (Interrupt trip would cancel the
 * seat a waiting Absent is about). False when one of them still has no answer.
 */
export async function sendTapsNow(tripId: string): Promise<boolean> {
  if (tapsWaiting(tripId)) await flush();
  return !tapsWaiting(tripId);
}

/** A new tap of the trip: the last refusal is no longer news. */
export function forgetRefusal(tripId: string): void {
  if ((trips.get(tripId)?.refused ?? null) !== null) changed(tripId, { refused: null });
}

export function clearTapQueue(): void {
  generation += 1;
  queue = [];
  trips.clear();
  refusedIds.clear();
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
