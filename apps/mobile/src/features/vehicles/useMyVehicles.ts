// M46's read (03 §4 `list_my_vehicles`), again each time the screen comes back, under 05 §4.4's 10 s. `off` is the
// server's answer while features.vehicles is off (invalid_input, not_available): nothing offers the extra then.
import { listMyVehicles } from '@cousj/api-client';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { getSupabase } from '../../lib/supabase';
import type { MyCarsState } from './screens/MyCarsScreen';

export const READ_TIMEOUT_MS = 10_000;

export function useMyVehicles(): {
  state: MyCarsState | { status: 'off' };
  retry: () => void;
} {
  const [state, setState] = useState<MyCarsState | { status: 'off' }>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      const read = new AbortController();
      const timer = setTimeout(() => read.abort(), READ_TIMEOUT_MS);
      let live = true;
      // Cars already on screen stay while, and if, a later read fails.
      const failed = () =>
        setState((last) => (last.status === 'ready' ? last : { status: 'error' }));
      void listMyVehicles(getSupabase(), read.signal)
        .then((result) => {
          if (!live) return;
          if (result.error === null) setState({ status: 'ready', cars: result.data });
          else if ((result.error.params as Record<string, unknown>)['rule'] === 'not_available')
            setState({ status: 'off' });
          else failed();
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
