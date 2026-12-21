// The trip: topic's trip.updated event (B38 part 1d; 02 §7.2; 05 §8; 20261216017000_b35_conversation_topic.sql's
// private.broadcast): the trip's id and its two counters (digits only, at most 2^31 - 1), nothing else, bar Realtime's
// own `id` (a UUID it adds to every broadcast it delivers), which is let through and dropped. The event says only
// that the trip changed; the app reads get_trip again. A malformed or padded payload is null.
import { z } from 'zod';

/** A trip: topic's trip.updated: which trip, and its edit and route counters. Never a name, a stop or a position. */
export interface TripTopicUpdated {
  tripId: string;
  editSeq: number;
  routeVersion: number;
}

const counter = z.number().int().min(0).max(2_147_483_647);
const updated = z.strictObject({
  id: z.uuid().optional(),
  trip_id: z.uuid(),
  edit_seq: counter,
  route_version: counter,
});

export function parseTripTopicUpdated(payload: unknown): TripTopicUpdated | null {
  const parsed = updated.safeParse(payload);
  return parsed.success
    ? {
        tripId: parsed.data.trip_id,
        editSeq: parsed.data.edit_seq,
        routeVersion: parsed.data.route_version,
      }
    : null;
}
