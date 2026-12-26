// X4 (B76; 03 §3.14): what a read says about another member's ratings and reliability. Every read that shows a
// member sends the same two keys, or neither while features.ratings is off (private.card_ratings).
import { z } from 'zod';

export interface MemberRatings {
  /** The counts behind the three neutral lines. */
  reliability?: { lateCancellations: number; noShows: number; lateArrivals: number };
  /** The grouped average; null under the server's minimum number of ratings. */
  rating?: { average: number; count: number } | null;
}

/** The two keys, to spread into the zod object of a member. */
export const memberRatingsShape = {
  reliability: z
    .object({
      late_cancellations: z.int().min(0),
      no_shows: z.int().min(0),
      late_arrivals: z.int().min(0),
    })
    .optional(),
  rating: z
    .object({ average: z.number().min(1).max(5), count: z.int().min(1) })
    .nullable()
    .optional(),
};

type Wire = z.output<z.ZodObject<typeof memberRatingsShape>>;

export function toMemberRatings({ reliability, rating }: Wire): MemberRatings {
  return {
    ...(reliability === undefined
      ? {}
      : {
          reliability: {
            lateCancellations: reliability.late_cancellations,
            noShows: reliability.no_shows,
            lateArrivals: reliability.late_arrivals,
          },
        }),
    ...(rating === undefined ? {} : { rating }),
  };
}
