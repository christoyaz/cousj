// M67's read (05 M67; B26): the public support address from get_public_config(), through @cousj/api-client and
// parsed by @cousj/schemas (`supportEmail`, one plain address or null). anon may call it (02 DM-2), so Help
// works before sign-in. 10 s, then it is given up (05 §4.4); a read still running when the screen goes is
// aborted. A failed read, or one that gives up, is "none": the screen says the contact is not available; it is read
// again twice, a few seconds apart (B36, DS-09 walk), and the screen offers Try again (`retry`, 05 §4.1 S-ERR). A
// config that has no address is an answer, not a failure.
import { getPublicConfig } from '@cousj/api-client';
import { useEffect, useState } from 'react';
import { useReadAgainAfterFailure } from '../../lib/retry-read';
import { getSupabase } from '../../lib/supabase';

export const SUPPORT_TIMEOUT_MS = 10_000;

/** `failed`: the read did not answer, so there may be an address and Try again can find it (05 §4.1 S-ERR). */
export type SupportAddress =
  { status: 'loading' } | { status: 'ready'; address: string | null; failed?: boolean };

export function useSupportAddress(): SupportAddress & { retry: () => void } {
  const [state, setState] = useState<SupportAddress>({ status: 'loading' });
  // Try again, pressed: one more read of its own, on top of the two the page makes by itself.
  const [attempt, setAttempt] = useState(0);
  // The try that last failed, for the wait before the next one.
  const [failedAt, setFailedAt] = useState<number | null>(null);
  const tries = useReadAgainAfterFailure(failedAt, 'support-address');
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      if (live) {
        setState({ status: 'ready', address: null, failed: true });
        setFailedAt(tries);
      }
      // Given up: an answer that still comes is dropped.
      live = false;
    }, SUPPORT_TIMEOUT_MS);
    getPublicConfig(getSupabase(), controller.signal)
      .then((config) => {
        if (!live) return;
        setState({
          status: 'ready',
          address: config?.supportEmail ?? null,
          failed: config === null,
        });
        setFailedAt(config === null ? tries : null);
      })
      .catch(() => {
        if (!live) return;
        setState({ status: 'ready', address: null, failed: true });
        setFailedAt(tries);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [tries, attempt]);
  const retry = () => {
    setState({ status: 'loading' });
    // The read of this press stands alone: a wait already running for the page's own try is dropped.
    setFailedAt(null);
    setAttempt((n) => n + 1);
  };
  return { ...state, retry };
}
