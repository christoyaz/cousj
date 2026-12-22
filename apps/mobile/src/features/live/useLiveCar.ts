// The passenger's live car for one trip (B38a; 05 M36; 04 §5.7): joins the trip's shared watcher while `enabled`
// (the driver has tapped Start trip) and gives back the car and the status line for the clock it keeps itself. The session row is
// read again when the trip is read again (`readKey` changes on every trip.updated and roster.changed, the reads the
// trip day already makes) and when the app comes back to the front; while no session shows, the store reads it on its
// own pace (live-car.ts). Foreground only: nothing here asks for a location or runs in the background.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import {
  INITIAL_LIVE_CAR,
  liveCarView,
  readLiveCar,
  refreshLiveCar,
  subscribeLiveCar,
  type LiveCarView,
} from './live-car';

/** The clock the staleness line counts with: coarse enough to cost nothing, fine enough to count "45 s ago" up. */
const CLOCK_MS = 5_000;
const NOBODY = () => undefined;

export function useLiveCar(tripId: string, enabled: boolean, readKey: unknown): LiveCarView | null {
  const watching = enabled && tripId !== '';
  const subscribe = useCallback(
    (onChange: () => void) => (watching ? subscribeLiveCar(tripId, onChange) : NOBODY),
    [watching, tripId],
  );
  const state = useSyncExternalStore(subscribe, () =>
    watching ? readLiveCar(tripId) : INITIAL_LIVE_CAR,
  );
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!watching) return undefined;
    const app = AppState.addEventListener('change', (status) => {
      if (status === 'active') {
        // the clock stood still in the background: take it again before the first frame
        setNow(Date.now());
        refreshLiveCar(tripId);
      }
    });
    const clock = setInterval(() => {
      setNow(Date.now());
    }, CLOCK_MS);
    return () => {
      clearInterval(clock);
      app.remove();
    };
  }, [watching, tripId]);

  // the trip was read again: so is the session (the first run only joins; the watcher reads once by itself)
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    refreshLiveCar(tripId);
  }, [readKey, tripId]);

  return watching ? liveCarView(state, now) : null;
}
