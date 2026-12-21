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
