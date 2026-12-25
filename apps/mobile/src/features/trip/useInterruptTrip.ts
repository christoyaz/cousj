// "Interrupt trip" as a hook (03 TR-7; 05 §2: a screen calls hooks, the hooks call the api-client): interrupt_trip
// through @cousj/api-client under 05 §4.4's 10 s, with one event key per ask (request-mutations' useWrite, 03 §3.3):
// a retry of the same reason and note returns the first answer, an edited ask starts a new key. A tap while the write
// runs sends nothing (null), and a page left while it runs aborts it. The note is kept in memory beside the key and
// never logged.
import { interruptTrip } from '@cousj/api-client';
import { useCallback } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import type { InterruptReason } from './interrupt-trip';
import { appError, useWrite } from './request-mutations';
import { sendTapsNow } from './tap-queue';

const UNKNOWN: AppError = { code: 'unknown', params: {} };

export type InterruptResult = { ok: true } | { ok: false; error: AppError };

export function useInterruptTrip(tripId: string): {
  submitting: boolean;
  interrupt: (input: { reason: InterruptReason; note: string }) => Promise<InterruptResult | null>;
} {
  const { submitting, run } = useWrite();
  const interrupt = useCallback(
    (input: { reason: InterruptReason; note: string }) =>
      run(
        JSON.stringify([tripId, input.reason, input.note.trim()]),
        async (clientEventId, signal): Promise<InterruptResult> => {
          try {
            // the taps made before go first; with no connection for them there is none for this either
            if (!(await sendTapsNow(tripId))) {
              return { ok: false, error: { code: 'network', params: {} } };
            }
            const result = await interruptTrip(
              getSupabase(),
              { tripId, reason: input.reason, note: input.note.trim(), clientEventId },
              signal,
            );
            return result.error === null
              ? { ok: true }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      ),
    [run, tripId],
  );
  return { submitting, interrupt };
}
