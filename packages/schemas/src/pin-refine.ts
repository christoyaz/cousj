// B32's driver pin refine (04 §2.6): trip-quote's refine mode for one trip and its passenger pins, as
// supabase/functions/trip-quote/handler.ts answers it. A pin over the detour limit or with no route is left out;
// `estimates_only` has no result. The answer has the server's shape or it is null. A malformed answer is null.
import { z } from 'zod';

/** The most pins one call may ask (the function's own limit). */
export const PIN_REFINE_MAX = 10;

/** One refined pin of M28. */
export interface RefinedPin {
  id: string;
  /** The detour in whole buckets of `match.detour_bucket_s`. */
  detourS: number;
  /** The minutes at this hour; not shown on M28's rows (student decision, 18 Dec 2026). */
  detourMin: number;
  /** The arrival at the campus with the stop, to the minute; null from a campus. */
  campusEtaAt: string | null;
  breaksPromise: boolean;
}

export interface PinRefineAnswer {
  mode: 'refined' | 'estimates_only';
  results: RefinedPin[];
}

const answer = z.object({
  mode: z.enum(['refined', 'estimates_only']),
  results: z
    .array(
      z.object({
        passenger_request_id: z.uuid(),
        detour_s: z.int().min(0),
        detour_min_display: z.int().min(0),
        campus_eta_at: z.iso.datetime({ offset: true }).nullable(),
        breaks_promise: z.boolean(),
      }),
    )
    .max(PIN_REFINE_MAX)
    .refine(
      (list) => new Set(list.map((r) => r.passenger_request_id.toLowerCase())).size === list.length,
    ),
});

export function parsePinRefine(value: unknown): PinRefineAnswer | null {
  const parsed = answer.safeParse(value);
  if (!parsed.success) return null;
  return {
    mode: parsed.data.mode,
    results: parsed.data.results.map((r) => ({
      id: r.passenger_request_id,
      detourS: r.detour_s,
      detourMin: r.detour_min_display,
      campusEtaAt: r.campus_eta_at,
      breaksPromise: r.breaks_promise,
    })),
  };
}
