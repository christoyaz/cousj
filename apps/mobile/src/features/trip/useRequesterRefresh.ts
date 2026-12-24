// The open trip page's read on the member's own signals (05 §8, M26). A requester is not let into trip:<id> (08 §6.8),
// so the page reads the trip again on what they do get, a new notification of their own (the driver accepted or
// declined, the request expired, the trip changed), and when the app comes back to the front, since one sent while
// it was away is never replayed. Nothing is read on mount (useTrip's first read covers it), nor while `active` is false.
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useNotificationTick } from '../../lib/notification-signal';

export function useRequesterRefresh(refetch: () => void, active: boolean): void {
  const tick = useNotificationTick();
  const seen = useRef(tick);
  useEffect(() => {
    const raised = tick !== seen.current;
    seen.current = tick;
    if (raised && active) refetch();
  }, [tick, active, refetch]);

  useEffect(() => {
    if (!active) return undefined;
    let away = false;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') away = true;
      else if (away) {
        away = false;
        refetch();
      }
    });
    return () => subscription.remove();
  }, [active, refetch]);
}
