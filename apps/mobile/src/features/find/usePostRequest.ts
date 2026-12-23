// M24's write (05 M24 Writes; 03 §3.3 PR-1; B32): create_passenger_request for the search M22 asked: the searched point
// and its label, the Beirut day and time, the note (trimmed; empty sends none), under 05 §4.4's 10 s. One idempotency
// key per ask (03 §4.5), as the request writes have it: kept after a refusal while the same thing is asked again,
// new for an edited note (the server would refuse the old key with idempotency_key_reused) or after a success. A tap
// while a post runs sends nothing (null). The point and the note are personal data: sent, kept in memory beside the
// key, never logged.
import { createPassengerRequest } from '@cousj/api-client';
import { useCallback } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import { appError, useWrite } from '../trip';
import type { FindSearch } from './session';

const UNKNOWN: AppError = { code: 'unknown', params: {} };

export type PostRequestResult =
  { ok: true; id: string; expiresAt: string } | { ok: false; error: AppError };

export function usePostRequest(search: FindSearch): {
  submitting: boolean;
  post: (note: string) => Promise<PostRequestResult | null>;
} {
  const { submitting, run } = useWrite();
  const post = useCallback(
    (note: string) => {
      const { query, place } = search;
      const trimmed = note.trim();
      return run(
        JSON.stringify([
          query.campusId,
          query.direction,
          query.pin.lat,
          query.pin.lng,
          place.label,
          query.localDate,
          query.localTime,
          trimmed,
        ]),
        async (clientRequestId, signal): Promise<PostRequestResult> => {
          try {
            const result = await createPassengerRequest(
              getSupabase(),
              {
                direction: query.direction,
                campusId: query.campusId,
                pin: query.pin,
                pinLabel: place.label,
                localDate: query.localDate,
                localTime: query.localTime,
                ...(trimmed === '' ? {} : { note: trimmed }),
                clientRequestId,
              },
              signal,
            );
            return result.error === null
              ? { ok: true, id: result.data.id, expiresAt: result.data.expiresAt }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      );
    },
    [run, search],
  );
  return { submitting, post };
}
