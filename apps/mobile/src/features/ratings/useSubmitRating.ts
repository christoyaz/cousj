// M48's write (05 M48; B75): submit_rating with one key per rating (useWrite, 03 §4.5): a retry of the same stars and
// tags returns the first answer. A tap while it runs sends nothing (null).
import { submitRating } from '@cousj/api-client';
import type { RatingSubmitted, RatingTag } from '@cousj/schemas';
import { useCallback } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
// From its own file, not the trip feature's index (a cycle of barrels loads half-built modules).
import { appError, useWrite } from '../trip/request-mutations';

const UNKNOWN: AppError = { code: 'unknown', params: {} };

export type SubmitRatingResult =
  { ok: true; rating: RatingSubmitted } | { ok: false; error: AppError };

export function useSubmitRating(): {
  submitting: boolean;
  submit: (input: {
    bookingId: string;
    stars: number;
    tags: RatingTag[];
  }) => Promise<SubmitRatingResult | null>;
} {
  const { submitting, run } = useWrite();
  const submit = useCallback(
    (input: { bookingId: string; stars: number; tags: RatingTag[] }) =>
      run(
        JSON.stringify([input.bookingId, input.stars, input.tags]),
        async (clientRequestId, signal): Promise<SubmitRatingResult> => {
          try {
            const result = await submitRating(getSupabase(), { ...input, clientRequestId }, signal);
            return result.error === null
              ? { ok: true, rating: result.data }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      ),
    [run],
  );
  return { submitting, submit };
}
