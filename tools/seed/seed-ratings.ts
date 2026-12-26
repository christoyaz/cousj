// The ratings of the demo seed (design 02 §14.4 "Ratings", demo script DS-X4-1; B76), from
// supabase/seed/demo-ratings.json. They are written as submit_rating leaves them, both of a seat revealed once
// both exist, and each rated member's figures are then worked out by private.refresh_rating, never written by
// hand. features.ratings is not touched: it stays off until the new privacy notice. Fictitious people only.
import { read } from '../checks/lib/repo.ts';
import { lit, rows, type DemoPlan } from './seed.ts';
import { ridesPlan } from './seed-rides.ts';

interface RatingSpec {
  trip: string;
  passenger: string;
  to: 'driver' | 'passenger';
  stars: number;
  tags: string[];
}

const data = JSON.parse(read('supabase/seed/demo-ratings.json')) as { ratings: RatingSpec[] };
const HOUR_MS = 3_600_000;
/** The default of ratings.window (7 days). */
const WINDOW_MS = 7 * 24 * HOUR_MS;

export interface PlanRating {
  bookingId: string;
  tripId: string;
  rater: string;
  ratee: string;
  rateeRole: 'driver' | 'passenger';
  stars: number;
  tags: string[];
  createdAt: string;
  windowClosesAt: string;
  revealedAt: string | null;
}

export function ratingsPlan(plan: DemoPlan, now: Date): PlanRating[] {
  const { bookings } = ridesPlan(plan, now);
  return data.ratings.map((spec): PlanRating => {
    const seat = bookings.find((b) => b.trip === spec.trip && b.passenger === spec.passenger);
    const trip = plan.trips.find((t) => t.key === spec.trip);
    if (seat?.status !== 'completed' || trip === undefined) {
      throw new Error(`demo ratings: no completed seat of ${spec.passenger} on ${spec.trip}`);
    }
    const arrived = Date.parse(trip.plannedArrivalAt);
    const written = Math.min(arrived + HOUR_MS, now.getTime() - HOUR_MS / 2);
    const both =
      data.ratings.filter((o) => o.trip === spec.trip && o.passenger === spec.passenger).length ===
      2;
    return {
      bookingId: seat.id,
      tripId: trip.id,
      rater: spec.to === 'driver' ? spec.passenger : trip.driver,
      ratee: spec.to === 'driver' ? trip.driver : spec.passenger,
      rateeRole: spec.to,
      stars: spec.stars,
      tags: spec.tags,
      createdAt: new Date(written).toISOString(),
      windowClosesAt: new Date(arrived + WINDOW_MS).toISOString(),
      revealedAt: both ? new Date(written).toISOString() : null,
    };
  });
}

export function ratingsSql(plan: DemoPlan, now: Date): string {
  const ratings = ratingsPlan(plan, now);
  // A member's `sub` is their user id, as the other layers write it.
  const user = (username: string): string =>
    lit(plan.members.find((m) => m.username === username)?.sub ?? '');
  const rated = [...new Set(ratings.map((r) => r.ratee))];
  return `-- The ratings (B76), then each rated member's figures.
insert into public.ratings (booking_id, trip_id, rater_id, ratee_id, ratee_role, stars, tags, window_closes_at,
  revealed_at, created_at)
values
${rows(
  ratings.map((r) => [
    lit(r.bookingId),
    lit(r.tripId),
    user(r.rater),
    user(r.ratee),
    lit(r.rateeRole),
    String(r.stars),
    `${lit(`{${r.tags.join(',')}}`)}::public.rating_tag[]`,
    lit(r.windowClosesAt),
    r.revealedAt === null ? 'null' : lit(r.revealedAt),
    lit(r.createdAt),
  ]),
)};
select private.refresh_rating(u.id::uuid) from (values ${rated.map((r) => `(${user(r)})`).join(', ')}) as u (id);
`;
}
