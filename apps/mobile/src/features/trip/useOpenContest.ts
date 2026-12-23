// M41's write as a hook (B38; 05 §2: a screen calls hooks, the hooks call the api-client): open_contest through
// @cousj/api-client under 05 §4.4's 10 s, with one idempotency key per contest asked (request-mutations' useWrite,
// 03 §4.5): a retry of the same reason and note returns the first dispute, an edited one starts a new key. A tap
// while the write runs sends nothing (null), and a page left while it runs aborts it. The note is personal data:
// sent, kept in memory beside the key, never logged.
import { openContest } from '@cousj/api-client';
import type { ContestReasonCode, ContestSubject } from '@cousj/schemas';
import { useCallback } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import { appError, useWrite } from './request-mutations';

const UNKNOWN: AppError = { code: 'unknown', params: {} };

export type OpenContestResult = { ok: true } | { ok: false; error: AppError };

export interface OpenContestRequest {
  bookingId: string;
  subject: ContestSubject;
  reasonCode: ContestReasonCode;
  /** Trimmed; empty sends none. */
  note: string;
}

export function useOpenContest(): {
  submitting: boolean;
  open: (input: OpenContestRequest) => Promise<OpenContestResult | null>;
} {
  const { submitting, run } = useWrite();
  const open = useCallback(
    (input: OpenContestRequest) =>
      run(
        JSON.stringify([input.bookingId, input.subject, input.reasonCode, input.note.trim()]),
        async (clientRequestId, signal): Promise<OpenContestResult> => {
          try {
            const result = await openContest(
              getSupabase(),
              { ...input, note: input.note.trim(), clientRequestId },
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
    [run],
  );
  return { submitting, open };
}
