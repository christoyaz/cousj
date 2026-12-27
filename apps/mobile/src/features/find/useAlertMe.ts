// "Alert me about new matches" on M23 (B91). The saved rides are read once when the page opens: an answer means
// the feature is on and the button shows; a refusal (features.saved_searches is off) or a failed read hides it.
// Saving runs one at a time under 05 §4.4's 10 s. The pin and place are personal data: never logged.
import { listSavedSearches, saveSearch, type SaveSearchInput } from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from '../../lib/supabase';

const TIMEOUT_MS = 10_000;

export type AlertOutcome = 'saved' | 'limit' | 'failed';

export function useAlertMe(): {
  offered: boolean;
  saving: boolean;
  save: (input: SaveSearchInput) => Promise<AlertOutcome | null>;
} {
  const [offered, setOffered] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const read = new AbortController();
    const timer = setTimeout(() => read.abort(), TIMEOUT_MS);
    // A client that throws is the same as a refusal: no button.
    void Promise.resolve()
      .then(() => listSavedSearches(getSupabase(), read.signal))
      .then((result) => {
        if (mounted.current) setOffered(result.error === null);
      })
      .catch(() => undefined)
      .finally(() => clearTimeout(timer));
    return () => {
      mounted.current = false;
      clearTimeout(timer);
      read.abort();
    };
  }, []);

  const save = useCallback(async (input: SaveSearchInput): Promise<AlertOutcome | null> => {
    if (busy.current) return null;
    busy.current = true;
    setSaving(true);
    const call = new AbortController();
    const timer = setTimeout(() => call.abort(), TIMEOUT_MS);
    let outcome: AlertOutcome;
    try {
      const result = await saveSearch(getSupabase(), input, call.signal);
      outcome =
        result.error === null
          ? 'saved'
          : result.error.code === 'limit_reached'
            ? 'limit'
            : 'failed';
    } catch {
      outcome = 'failed';
    }
    clearTimeout(timer);
    busy.current = false;
    if (!mounted.current) return null;
    setSaving(false);
    return outcome;
  }, []);

  return { offered, saving, save };
}
