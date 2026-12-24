// Whether the app is in front (05 §8): what the member sees is read again when it comes back, and nothing
// counts as seen while it is away.
import { useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useNotificationTick } from './notification-signal';

const isAway = (state: AppStateStatus) => state === 'background' || state === 'inactive';

/** False while the app is in the background (or iOS's inactive). */
export function useAppActive(): boolean {
  const [active, setActive] = useState(() => !isAway(AppState.currentState));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setActive(!isAway(state)));
    return () => subscription.remove();
  }, []);
  return active;
}

/** Calls `read` on each new notification (05 §8 `user:`), never on mount. */
export function useReadOnNotification(read: () => void): void {
  const tick = useNotificationTick();
  const lastTick = useRef(tick);
  useEffect(() => {
    if (tick === lastTick.current) return;
    lastTick.current = tick;
    read();
  }, [tick, read]);
}

/**
 * Calls `read` on each new notification and each time the app comes back to the front, never on mount: the
 * screen's own first read covers that.
 */
export function useReadAgain(read: () => void): void {
  useReadOnNotification(read);
  useEffect(() => {
    let away = isAway(AppState.currentState);
    const subscription = AppState.addEventListener('change', (state) => {
      if (away && !isAway(state)) read();
      away = isAway(state);
    });
    return () => subscription.remove();
  }, [read]);
}
