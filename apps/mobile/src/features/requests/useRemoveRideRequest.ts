// M13's "Remove my request" (05 M13, S0-99; 03 §3.3 PR-3): cancel_passenger_request under 05 §4.4's 10 s. A pin
// that is already gone (expired or removed elsewhere) counts as removed. A tap while one runs sends nothing.
import { cancelPassengerRequest } from '@cousj/api-client';
import { useCallback } from 'react';
import { getSupabase } from '../../lib/supabase';
import { appError, useWrite } from '../trip';

export type RemoveResult = 'removed' | 'gone' | 'failed';

export function useRemoveRideRequest(): {
  submitting: boolean;
  remove: (id: string) => Promise<RemoveResult | null>;
} {
  const { submitting, run } = useWrite();
  const remove = useCallback(
    (id: string) =>
      run(
        id,
        async (_key, signal): Promise<RemoveResult> => {
          try {
            const { error } = await cancelPassengerRequest(getSupabase(), id, signal);
            if (error === null) return 'removed';
            const { code } = appError(error);
            return code === 'not_found' || code === 'invalid_state' ? 'gone' : 'failed';
          } catch {
            return 'failed';
          }
        },
        (answer) => answer !== 'failed',
      ),
    [run],
  );
  return { submitting, remove };
}
