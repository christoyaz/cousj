// "A new inbox row may exist" (B25; 05 §8): the shell's one listener on the member's user: topic (notifications/
// useNotificationTopic.ts) raises it on each notification.created and each join of the topic, and the bell and an
// open inbox read again when it changes. The event is only a hint (02 §6.10: a cold tenant can lose it), so nothing
// is kept of it but a counter: a hook compares it with the value it saw when it mounted, so a mount never reads
// for a signal raised before it.
import { useSyncExternalStore } from 'react';

let tick = 0;
const listeners = new Set<() => void>();

/** A notification may have come in: the bell and an open inbox read again. */
export function signalNotification(): void {
  tick += 1;
  for (const listener of [...listeners]) listener();
}

/** The number of signals raised so far; it only grows. */
export function getNotificationTick(): number {
  return tick;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The current tick, re-rendering the caller on each signal. */
export function useNotificationTick(): number {
  return useSyncExternalStore(subscribe, getNotificationTick, getNotificationTick);
}

// "Rows were marked read": the inbox's mark answers after its own screen may have gone, and a count read sent
// before the server committed it still has the old rows, so the bell reads again when the mark has answered.
let reads = 0;
const readListeners = new Set<() => void>();

export function signalRead(): void {
  reads += 1;
  for (const listener of [...readListeners]) listener();
}

function subscribeRead(listener: () => void): () => void {
  readListeners.add(listener);
  return () => {
    readListeners.delete(listener);
  };
}

const getReads = () => reads;

/** The number of marks answered so far, re-rendering the caller on each. */
export function useReadTick(): number {
  return useSyncExternalStore(subscribeRead, getReads, getReads);
}
