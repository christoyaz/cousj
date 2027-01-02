// X4 ratings (03 §4.8; 05 M48), as 20261225347300_b75_ratings.sql and, for the summary,
// 20261225347800_b76_rating_summary.sql answer: the caller's completed rides still open to
// rate, and what a rating answers. A malformed answer is null and keeps nothing the server sent.
import { z } from 'zod';
import { TRIP_DIRECTIONS, type TripDirection } from './search.ts';
import { hasPhotoShape, toHasPhoto } from './has-photo.ts';

/** The tags a member may give a driver; a passenger takes the first two only (03 §3.14). */
export const DRIVER_RATING_TAGS = ['punctual', 'safe_driving', 'friendly', 'clean_car'] as const;
export const PASSENGER_RATING_TAGS = ['punctual', 'friendly'] as const;
export type RatingTag = (typeof DRIVER_RATING_TAGS)[number];
export type RatedRole = 'driver' | 'passenger';

export interface PendingRating {
  bookingId: string;
  tripId: string;
  /** The other member's part on the ride. */
  rateeRole: RatedRole;
  other: { userId: string; name: string; verified: boolean; hasPhoto?: boolean };
  direction: TripDirection;
  campusCode: string;
  departureAt: string;
}

export interface RatingSubmitted {
  revealed: boolean;
  offerReport: boolean;
}

const instant = z.iso.datetime({ offset: true });

const pending = z.array(
  z.object({
    booking_id: z.uuid(),
    trip_id: z.uuid(),
    ratee_role: z.enum(['driver', 'passenger']),
    other: z.object({
      user_id: z.uuid(),
      first_name: z.string().min(1),
      last_name: z.string().min(1),
      verified: z.boolean(),
      ...hasPhotoShape,
    }),
    direction: z.enum(TRIP_DIRECTIONS),
    campus_code: z.string().min(1),
    departure_at: instant,
  }),
);

export function parsePendingRatings(answer: unknown): PendingRating[] | null {
  const parsed = pending.safeParse(answer);
  if (!parsed.success) return null;
  return parsed.data.map((r) => ({
    bookingId: r.booking_id,
    tripId: r.trip_id,
    rateeRole: r.ratee_role,
    other: {
      userId: r.other.user_id,
      name: `${r.other.first_name} ${r.other.last_name}`,
      verified: r.other.verified,
      ...toHasPhoto(r.other),
    },
    direction: r.direction,
    campusCode: r.campus_code,
    departureAt: r.departure_at,
  }));
}

const submitted = z.object({ revealed: z.boolean(), offer_report: z.boolean() });

export function parseRatingSubmitted(answer: unknown): RatingSubmitted | null {
  const parsed = submitted.safeParse(answer);
  return parsed.success
    ? { revealed: parsed.data.revealed, offerReport: parsed.data.offer_report }
    : null;
}

/** The caller's own summary (05 M49); `on: false` while features.ratings is off. */
export type RatingSummary =
  | { on: false }
  | {
      on: true;
      /** Null until `minForAverage` revealed ratings. */
      average: number | null;
      count: number;
      minForAverage: number;
      tags: Partial<Record<RatingTag, number>>;
      reliability: { lateCancellations: number; noShows: number; lateArrivals: number };
    };

const whole = z.number().int().nonnegative();

const summary = z.object({
  average: z.number().min(1).max(5).nullable(),
  count: whole,
  min_for_average: whole,
  tags: z.partialRecord(z.enum(DRIVER_RATING_TAGS), whole),
  reliability: z.object({ late_cancellations: whole, no_shows: whole, late_arrivals: whole }),
});

export function parseRatingSummary(answer: unknown): RatingSummary | null {
  if (answer === null) return { on: false };
  const parsed = summary.safeParse(answer);
  if (!parsed.success) return null;
  const { average, count, min_for_average, tags, reliability } = parsed.data;
  return {
    on: true,
    average,
    count,
    minForAverage: min_for_average,
    tags,
    reliability: {
      lateCancellations: reliability.late_cancellations,
      noShows: reliability.no_shows,
      lateArrivals: reliability.late_arrivals,
    },
  };
}
