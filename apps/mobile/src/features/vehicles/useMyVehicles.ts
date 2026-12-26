// M46's read (03 §4 `list_my_vehicles`), again each time the screen comes back, under 05 §4.4's 10 s. `off` is the
// server's answer while features.vehicles is off (invalid_input, not_available): nothing offers the extra then.
import { listMyVehicles } from '@cousj/api-client';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { getSupabase } from '../../lib/supabase';
import type { MyCarsState } from './screens/MyCarsScreen';

export const READ_TIMEOUT_MS = 10_000;

// The last answer was "off": the next read starts from it, so a page does not wait on an extra that is off.
let lastWasOff = false;

export function useMyVehicles(): {
  state: MyCarsState | { status: 'off' };
  retry: () => void;
} {
  const [state, setState] = useState<MyCarsState | { status: 'off' }>(() =>
    lastWasOff ? { status: 'off' } : { status: 'loading' },
  );
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      const read = new AbortController();
      const timer = setTimeout(() => read.abort(), READ_TIMEOUT_MS);
      let live = true;
      // Cars already on screen stay while, and if, a later read fails. An empty list is read again as loading:
      // a car may have just been added.
      const failed = () =>
        setState((last) =>
          last.status === 'ready' || last.status === 'off' ? last : { status: 'error' },
        );
      setState((last) =>
        last.status === 'ready' && last.cars.length === 0 ? { status: 'loading' } : last,
      );
      void listMyVehicles(getSupabase(), read.signal)
        .then((result) => {
          if (!live) return;
          if (result.error === null) {
            lastWasOff = false;
            setState({ status: 'ready', cars: result.data });
          } else if ((result.error.params as Record<string, unknown>)['rule'] === 'not_available') {
            lastWasOff = true;
            setState({ status: 'off' });
          } else failed();
        })
        .catch(() => {
          if (live) failed();
        })
        .finally(() => clearTimeout(timer));
      return () => {
        live = false;
        clearTimeout(timer);
        read.abort();
      };
      // `attempt` is Try again: the same read once more.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [attempt]),
  );

  const retry = useCallback(() => {
    setState((last) => (last.status === 'error' ? { status: 'error', retrying: true } : last));
    setAttempt((count) => count + 1);
  }, []);

  return { state, retry };
}
