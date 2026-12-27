// The data of M51, M54, M55 and of Profile's wallet row (05; X6). All hang on features.wallet: with the flag off
// nothing is read. The server says who has a wallet (get_wallet_summary().eligible).
import {
  getWalletSummary,
  listWalletHistory,
  listWalletHolds,
  type RpcResult,
  type WalletEntry,
  type WalletHold,
  type WalletSummary,
} from '@cousj/api-client';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFeatureFlag } from '../../lib/feature-flags';
import { getSupabase } from '../../lib/supabase';
import { withinLimit } from '../../lib/within-limit';

export type WalletState<T> =
  | { status: 'loading' }
  | { status: 'error'; retrying?: boolean }
  /** stale: a later read failed, and this is what the last good one answered (05 §4.1 S-ERR). */
  | { status: 'ready'; data: T; stale?: boolean; retrying?: boolean };

type Read<T> = (signal: AbortSignal) => Promise<RpcResult<T>>;

const readSummary: Read<WalletSummary> = (signal) => getWalletSummary(getSupabase(), signal);
const readHolds: Read<WalletHold[]> = (signal) => listWalletHolds(getSupabase(), signal);
const readPage = (cursor: number | null) => (signal: AbortSignal) =>
  listWalletHistory(getSupabase(), cursor, signal);

export interface Overview {
  summary: WalletSummary;
  entries: WalletEntry[];
}

const readOverview: Read<Overview> = async (signal) => {
  const [summary, page] = await Promise.all([readSummary(signal), readPage(null)(signal)]);
  if (summary.error !== null) return summary;
  if (page.error !== null) return page;
  return { data: { summary: summary.data, entries: page.data.items }, error: null };
};

export interface WalletPage<T> {
  /** features.wallet is off: the route leaves. */
  off: boolean;
  state: WalletState<T>;
  retry: () => void;
}

/** One read behind the flag, done again each time the page comes into view. */
function useWalletRead<T>(read: Read<T>): WalletPage<T> {
  const flag = useFeatureFlag('wallet');
  const [state, setState] = useState<WalletState<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // The flag too, when it could not be read. A ref, so that it runs on coming into view and not on each failure.
  const flagNow = useRef(flag.state);
  useEffect(() => {
    flagNow.current = flag.state;
  }, [flag.state]);
  const retryFlag = flag.retry;
  useFocusEffect(
    useCallback(() => {
      if (flagNow.current === 'error') retryFlag();
    }, [retryFlag]),
  );
  useFocusEffect(
    useCallback(() => {
      if (flag.state !== 'on') return undefined;
      const controller = new AbortController();
      let live = true;
      void withinLimit(read, controller).then((result) => {
        if (!live) return;
        setState((last) => {
          if (result.error === null) return { status: 'ready', data: result.data };
          if (last.status !== 'ready') return { status: 'error' };
          return { status: 'ready', data: last.data, stale: true };
        });
      });
      return () => {
        live = false;
        controller.abort();
      };
      // Try again changes `attempt`, which makes a new effect and so reads anew.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [flag.state, read, attempt]),
  );
  const retry = () => {
    if (flag.state === 'error') flag.retry();
    else {
      setState((last) =>
        last.status === 'ready' ? { ...last, retrying: true } : { status: 'error', retrying: true },
      );
      setAttempt((count) => count + 1);
    }
  };
  return {
    off: flag.state === 'off',
    state: flag.state === 'error' ? { status: 'error' } : state,
    retry,
  };
}

export const useWalletOverview = () => useWalletRead(readOverview);
export const useWalletHolds = () => useWalletRead(readHolds);

export interface WalletRow {
  balanceMinor: number;
}

/** Profile's row: null unless the flag is on and the member has a wallet. */
export function useWalletRow(): WalletRow | null {
  const { state } = useWalletRead(readSummary);
  return state.status === 'ready' && state.data.eligible
    ? { balanceMinor: state.data.availableMinor + state.data.heldMinor }
    : null;
}
