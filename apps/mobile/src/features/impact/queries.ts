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
  | {
      status: 'ready';
      mine: MyImpact | null;
      community: MyImpact | null;
      counterfactual: CommuteCounterfactual | null;
    };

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
    const save = async () => {
      const result = await withinLimit(
        (signal) => setCommuteCounterfactual(getSupabase(), value, signal),
        new AbortController(),
      );
      let failure = result.error;
      // undefined: not known. null: the server holds no answer.
      let stored: CommuteCounterfactual | null | undefined =
        result.error === null ? result.data : undefined;
      // Read the summary again, so that the page shows what the server holds.
      if (failure !== null && UNSURE.includes(failure.code)) {
        const again = await read(new AbortController());
        if (again.error === null) {
          stored = again.data.counterfactual;
          if (stored === value) failure = null;
        }
      }
      busy.current = false;
      setSaving(false);
      setSaveError(failure);
      if (stored !== undefined) {
        const counterfactual = stored;
        setState((last) => (last.status === 'ready' ? { ...last, counterfactual } : last));
      }
    };
    void save();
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

/** A save that ends like this may still have reached the server. */
const UNSURE: readonly string[] = ['timeout', 'network', 'unknown'];

/**
 * null while features.pricing is not on: no row (S-FLAG). Read again each time the tab comes into view, the
 * flag too when it could not be read.
 */
export function useImpactRow(): ImpactRow | null {
  const { state: flag, retry } = useFeatureFlag('pricing');
  const [row, setRow] = useState<ImpactRow>({});
  // A ref, so that the retry runs when the tab comes into view and not each time a read fails.
  const flagNow = useRef(flag);
  useEffect(() => {
    flagNow.current = flag;
  }, [flag]);
  useFocusEffect(
    useCallback(() => {
      if (flagNow.current === 'error') retry();
    }, [retry]),
  );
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
