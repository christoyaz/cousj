// The data of M15b and of Profile's "Your impact" row (05 M15, M15b), each call under 05 §4.4's 10 s. Both
// hang on features.pricing (lib/feature-flags.ts): get_impact_summary() is not called unless the flag is on,
// since switched off it answers "no figures", which would read as "Not available yet". The page shows a saved
// commute answer only once the server has stored it.
import {
  getImpactSummary,
  setCommuteCounterfactual,
  type CommuteCounterfactual,
  type MyImpact,
  type ReadError,
} from '@cousj/api-client';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFeatureFlag } from '../../lib/feature-flags';
import { getSupabase } from '../../lib/supabase';
import { withinLimit } from '../../lib/within-limit';

export type ImpactState =
  | { status: 'loading' }
  | { status: 'error'; retrying?: boolean }
  | { status: 'ready'; mine: MyImpact | null; counterfactual: CommuteCounterfactual | null };

const read = (controller: AbortController) =>
  withinLimit((signal) => getImpactSummary(getSupabase(), signal), controller);

export interface ImpactPage {
  /** features.pricing is off: the route leaves. */
  off: boolean;
  state: ImpactState;
  saving: boolean;
  saveError: ReadError | null;
  answer: (value: CommuteCounterfactual) => void;
  retry: () => void;
}

export function useImpact(): ImpactPage {
  const flag = useFeatureFlag('pricing');
  const [state, setState] = useState<ImpactState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<ReadError | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (flag.state !== 'on') return undefined;
    const controller = new AbortController();
    let live = true;
    void read(controller).then((result) => {
      if (!live) return;
      setState(result.error === null ? { status: 'ready', ...result.data } : { status: 'error' });
    });
    return () => {
      live = false;
      controller.abort();
    };
  }, [flag.state, attempt]);

  const answer = (value: CommuteCounterfactual) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setSaveError(null);
    // Not aborted when the page is left: the server may already have stored it.
    void withinLimit(
      (signal) => setCommuteCounterfactual(getSupabase(), value, signal),
      new AbortController(),
    ).then((result) => {
      busy.current = false;
      setSaving(false);
      if (result.error !== null) setSaveError(result.error);
      else {
        setState((last) =>
          last.status === 'ready' ? { ...last, counterfactual: result.data } : last,
        );
      }
    });
  };

  const retry = () => {
    if (flag.state === 'error') flag.retry();
    else {
      setState({ status: 'error', retrying: true });
      setAttempt((count) => count + 1);
    }
  };

  return {
    off: flag.state === 'off',
    state: flag.state === 'error' ? { status: 'error' } : state,
    saving,
    saveError,
    answer,
    retry,
  };
}

/** What Profile's row shows: its CO₂ figure, null for "Not available yet", nothing while unknown. */
export interface ImpactRow {
  co2G?: number | null;
}

/** null while features.pricing is not on: no row (S-FLAG). Read again each time the tab comes into view. */
export function useImpactRow(): ImpactRow | null {
  const { state: flag } = useFeatureFlag('pricing');
  const [row, setRow] = useState<ImpactRow>({});
  useFocusEffect(
    useCallback(() => {
      if (flag !== 'on') return undefined;
      const controller = new AbortController();
      let live = true;
      void read(controller).then((result) => {
        if (live && result.error === null) setRow({ co2G: result.data.mine?.co2G ?? null });
      });
      return () => {
        live = false;
        controller.abort();
      };
    }, [flag]),
  );
  return flag === 'on' ? row : null;
}
