// M67's read (05 M67; B26): the public support address from get_public_config(), through @cousj/api-client and
// parsed by @cousj/schemas (`supportEmail`, one plain address or null). anon may call it (02 DM-2), so Help
// works before sign-in. 10 s, then it is given up (05 §4.4); a read still running when the screen goes is
// aborted. A failed read, or one that gives up, is "none": the screen says the contact is not available; it is read
// again twice, a few seconds apart (B36, DS-09 walk). A config that has no address is an answer, not a failure.
import { getPublicConfig } from '@cousj/api-client';
import { useEffect, useState } from 'react';
import { useReadAgainAfterFailure } from '../../lib/retry-read';
import { getSupabase } from '../../lib/supabase';

export const SUPPORT_TIMEOUT_MS = 10_000;

export type SupportAddress = { status: 'loading' } | { status: 'ready'; address: string | null };

export function useSupportAddress(): SupportAddress {
  const [state, setState] = useState<SupportAddress>({ status: 'loading' });
  // The try that last failed, for the wait before the next one.
  const [failedAt, setFailedAt] = useState<number | null>(null);
  const tries = useReadAgainAfterFailure(failedAt, 'support-address');
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      if (live) {
        setState({ status: 'ready', address: null });
        setFailedAt(tries);
      }
      // Given up: an answer that still comes is dropped.
      live = false;
    }, SUPPORT_TIMEOUT_MS);
    getPublicConfig(getSupabase(), controller.signal)
      .then((config) => {
        if (!live) return;
        setState({ status: 'ready', address: config?.supportEmail ?? null });
        setFailedAt(config === null ? tries : null);
      })
      .catch(() => {
        if (!live) return;
        setState({ status: 'ready', address: null });
        setFailedAt(tries);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [tries]);
  return state;
}
