// The settings pages' calls (05 §2: screens call hooks from here, never Supabase), through @cousj/api-client and
// parsed by @cousj/schemas, each under the 10 s limit of 05 §4.4.
import {
  getFeatureFlag,
  getNotificationPreferences,
  setNotificationPreferences,
  type NotificationPreferences,
} from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useReadAgainAfterFailure } from '../../lib/retry-read';
import { getSupabase } from '../../lib/supabase';
import { withinLimit } from '../../lib/within-limit';

export type PreferencesQuery =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; switches: NotificationPreferences };

async function read(): Promise<NotificationPreferences | null> {
  const result = await withinLimit(
    (signal) => getNotificationPreferences(getSupabase(), signal),
    new AbortController(),
  );
  return result.error === null ? result.data : null;
}

/**
 * Whether M64 shows the "Notification types" row (features.notification_preferences, 05 §4.5). A lost read changes
 * nothing shown, and is tried twice more by itself (lib/retry-read); `refresh` reads again, as on a return.
 */
export function useNotificationTypesRow(): { shown: boolean; refresh: () => void } {
  const [shown, setShown] = useState(false);
  const [asked, setAsked] = useState(0);
  const [failedAt, setFailedAt] = useState<number | null>(null);
  const retry = useReadAgainAfterFailure(failedAt, String(asked));

  useEffect(() => {
    const controller = new AbortController();
    let live = true;
    void withinLimit(
      (signal) => getFeatureFlag(getSupabase(), 'notification_preferences', signal),
      controller,
    ).then((result) => {
      if (!live) return;
      setFailedAt(result.error === null ? null : retry);
      if (result.error === null) setShown(result.data);
    });
    return () => {
      live = false;
      controller.abort();
    };
  }, [asked, retry]);

  const refresh = useCallback(() => {
    setFailedAt(null);
    setAsked((count) => count + 1);
  }, []);

  return { shown, refresh };
}

/**
 * The caller's switches, a way to read them again, and one save at a time: only the switch pressed is sent, and it
 * moves at once. A save with no good answer may still have reached the server, so the switches are read again; the
 * one pressed goes back only if that read fails too.
 */
export function useNotificationPreferences(): {
  query: PreferencesQuery;
  saving: boolean;
  saveFailed: boolean;
  /** Reads again from the start, with the loading state (M65's retry). */
  reload: () => void;
  save: (key: keyof NotificationPreferences, on: boolean) => void;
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
      if (live) setQuery(switches === null ? { status: 'error' } : { status: 'ready', switches });
    });
    return () => {
      live = false;
    };
  }, [attempt]);

  const reload = useCallback(() => {
    setQuery({ status: 'loading' });
    setAttempt((count) => count + 1);
  }, []);

  const save = useCallback(
    (key: keyof NotificationPreferences, on: boolean) => {
      if (busy.current || query.status !== 'ready') return;
      const before = query.switches;
      busy.current = true;
      setSaving(true);
      setSaveFailed(false);
      setQuery({ status: 'ready', switches: { ...before, [key]: on } });
      void (async () => {
        const result = await withinLimit(
          (signal) => setNotificationPreferences(getSupabase(), { [key]: on }, signal),
          new AbortController(),
        );
        const saved = result.error === null ? result.data : null;
        const stored = saved ?? (await read());
        busy.current = false;
        setSaving(false);
        setSaveFailed(saved === null && stored?.[key] !== on);
        setQuery({ status: 'ready', switches: stored ?? before });
      })();
    },
    [query],
  );

  return { query, saving, saveFailed, reload, save };
}
