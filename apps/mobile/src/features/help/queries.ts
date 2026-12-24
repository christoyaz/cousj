// M67's read (05 M67; B26): the public support address from get_public_config(), through @cousj/api-client and
// parsed by @cousj/schemas (`supportEmail`, one plain address or null). anon may call it (02 DM-2), so Help
// works before sign-in. 10 s, then it is given up (05 §4.4); a read still running when the screen goes is
// aborted. A failed or empty read is "none": the screen says the contact is not available.
import { getPublicConfig } from '@cousj/api-client';
import { useEffect, useState } from 'react';
import { getSupabase } from '../../lib/supabase';

export const SUPPORT_TIMEOUT_MS = 10_000;

/** `failed`: the read did not answer, so there may be an address and Try again can find it (05 §4.1 S-ERR). */
export type SupportAddress =
  { status: 'loading' } | { status: 'ready'; address: string | null; failed?: boolean };

export function useSupportAddress(): SupportAddress & { retry: () => void } {
  const [state, setState] = useState<SupportAddress>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      if (live) setState({ status: 'ready', address: null, failed: true });
      // Given up: an answer that still comes is dropped.
      live = false;
    }, SUPPORT_TIMEOUT_MS);
    getPublicConfig(getSupabase(), controller.signal)
      .then((config) => {
        if (live) {
          setState({
            status: 'ready',
            address: config?.supportEmail ?? null,
            failed: config === null,
          });
        }
      })
      .catch(() => {
        if (live) setState({ status: 'ready', address: null, failed: true });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);
  const retry = () => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  };
  return { ...state, retry };
}
