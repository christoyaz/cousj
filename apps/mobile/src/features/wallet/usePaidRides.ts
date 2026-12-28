// Whether the member has a test wallet and paid rides are on (X6). False while unknown, off or unreadable: the line
// it adds promises money back, so it is shown only when the server has said so.
import { getWalletSummary } from '@cousj/api-client';
import { useEffect, useState } from 'react';
import { useFeatureFlag } from '../../lib/feature-flags';
import { getSupabase } from '../../lib/supabase';
import { withinLimit } from '../../lib/within-limit';

export function usePaidRides(): boolean {
  const flag = useFeatureFlag('wallet');
  const [paid, setPaid] = useState(false);
  useEffect(() => {
    if (flag.state !== 'on') return undefined;
    const controller = new AbortController();
    let live = true;
    void withinLimit((signal) => getWalletSummary(getSupabase(), signal), controller).then(
      (result) => {
        if (live && result.error === null) {
          setPaid(result.data.eligible && result.data.paidRides);
        }
      },
    );
    return () => {
      live = false;
      controller.abort();
    };
  }, [flag.state]);
  return paid;
}
