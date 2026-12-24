// An extra's flag in the app (05 §4.5): read from app_settings after sign-in, under 05 §4.4's 10 s. A screen or
// an entry point shows only for 'on': 'loading', 'off' and 'error' show nothing of the extra (S-FLAG), and a
// page's own route tells 'error' from 'off' so that a lost connection is not read as "switched off".
import { getFeatureFlag, type FeatureName } from '@cousj/api-client';
import { useCallback, useEffect, useState } from 'react';
import { getSupabase } from './supabase';
import { withinLimit } from './within-limit';

export type FeatureState = 'loading' | 'on' | 'off' | 'error';

export function useFeatureFlag(name: FeatureName): { state: FeatureState; retry: () => void } {
  const [state, setState] = useState<FeatureState>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let live = true;
    void withinLimit((signal) => getFeatureFlag(getSupabase(), name, signal), controller).then(
      (result) => {
        if (live) setState(result.error !== null ? 'error' : result.data ? 'on' : 'off');
      },
    );
    return () => {
      live = false;
      controller.abort();
    };
  }, [name, attempt]);
  const retry = useCallback(() => {
    setState('loading');
    setAttempt((count) => count + 1);
  }, []);
  return { state, retry };
}
