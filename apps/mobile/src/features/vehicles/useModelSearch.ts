// M47's model search (03 §4 `search_vehicle_models`): 300 ms after the last key, the newest query alone answers.
import { searchVehicleModels, type VehicleModelOption } from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from '../../lib/supabase';
import { READ_TIMEOUT_MS } from './useMyVehicles';

export const SEARCH_DELAY_MS = 300;

export function useModelSearch() {
  const [results, setResults] = useState<VehicleModelOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    if (wait.current !== null) clearTimeout(wait.current);
    running.current?.abort();
    running.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  const search = useCallback(
    (query: string, year: number | null) => {
      stop();
      setFailed(false);
      if (query === '') {
        setResults([]);
        setSearching(false);
        return;
      }
      setSearching(true);
      wait.current = setTimeout(() => {
        const call = new AbortController();
        running.current = call;
        const limit = setTimeout(() => call.abort(), READ_TIMEOUT_MS);
        void searchVehicleModels(getSupabase(), { query, year }, call.signal)
          .then((result) => result.data)
          .catch(() => null)
          .then((found) => {
            if (running.current !== call) return;
            setResults(found ?? []);
            setFailed(found === null);
            setSearching(false);
          })
          .finally(() => clearTimeout(limit));
      }, SEARCH_DELAY_MS);
    },
    [stop],
  );

  return { results, searching, failed, search };
}
