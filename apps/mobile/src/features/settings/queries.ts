// The settings pages' calls (05 §2: screens call hooks from here, never Supabase), through @cousj/api-client and
// parsed by @cousj/schemas, each under the 10 s limit of 05 §4.4. M65's switches exist only while the server
// answers them (features.notification_preferences), so M64 reads them too to decide whether to show its row.
import {
  getNotificationPreferences,
  setNotificationPreferences,
  type NotificationPreferences,
  type RpcResult,
} from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from '../../lib/supabase';

export const SETTINGS_TIMEOUT_MS = 10_000;

export type PreferencesQuery =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; switches: NotificationPreferences };

async function withTimeout(
  call: (signal: AbortSignal) => Promise<RpcResult<NotificationPreferences>>,
): Promise<NotificationPreferences | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SETTINGS_TIMEOUT_MS);
  try {
    const result = await call(controller.signal);
    return result.error === null ? result.data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const read = () => withTimeout((signal) => getNotificationPreferences(getSupabase(), signal));

function same(a: NotificationPreferences, b: NotificationPreferences): boolean {
  return (
    a.requests === b.requests &&
    a.tripChanges === b.tripChanges &&
    a.reminders === b.reminders &&
    a.messages === b.messages &&
    a.savedRides === b.savedRides
  );
}

/**
 * The caller's switches, ways to read them again, and one save at a time: the switch moves at once. A save with no
 * good answer may still have reached the server, so the switches are read again; they go back only if that read
 * fails too.
 */
export function useNotificationPreferences(): {
  query: PreferencesQuery;
  saving: boolean;
  saveFailed: boolean;
  /** Reads again from the start, with the loading state (M65's retry). */
  reload: () => void;
  /** Reads again quietly: what is shown stays unless the new read succeeds. */
  refresh: () => void;
  save: (next: NotificationPreferences) => void;
} {
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState<PreferencesQuery>({ status: 'loading' });
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  // State lags two presses in one batch; the ref does not.
  const busy = useRef(false);

  useEffect(() => {
    let live = true;
    void read().then((switches) => {
      if (!live) return;
      setQuery((shown) => {
        if (switches !== null) return { status: 'ready', switches };
        return shown.status === 'ready' ? shown : { status: 'error' };
      });
    });
    return () => {
      live = false;
    };
  }, [attempt]);

  const refresh = useCallback(() => {
    if (!busy.current) setAttempt((count) => count + 1);
  }, []);

  const reload = useCallback(() => {
    setQuery({ status: 'loading' });
    setAttempt((count) => count + 1);
  }, []);

  const save = useCallback(
    (next: NotificationPreferences) => {
      if (busy.current || query.status !== 'ready') return;
      const before = query.switches;
      busy.current = true;
      setSaving(true);
      setSaveFailed(false);
      setQuery({ status: 'ready', switches: next });
      void (async () => {
        const saved = await withTimeout((signal) =>
          setNotificationPreferences(getSupabase(), next, signal),
        );
        const stored = saved ?? (await read());
        busy.current = false;
        setSaving(false);
        setSaveFailed(saved === null && (stored === null || !same(stored, next)));
        setQuery({ status: 'ready', switches: stored ?? before });
      })();
    },
    [query],
  );

  return { query, saving, saveFailed, reload, refresh, save };
}
