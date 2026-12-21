// The trip: topic's roster.changed (B38 part 1e; 02 §7.2, 05 §8): `{trip_id}`, the topic's own trip, and nothing
// else: a seat count or a person would show a rider that a rider hidden from them by a block exists (DM-7). The
// event says only that a seat entered or left the trip; the app reads get_trip again. Realtime adds the message's
// own `id` (a uuid) to every payload it delivers: that one field is allowed and dropped (as live-ended.ts).
import { z } from 'zod';

/** roster.changed: the trip whose confirmed seats changed. */
export interface RosterChanged {
  tripId: string;
}

const changed = z.strictObject({
  id: z.uuid().optional(),
  trip_id: z.uuid(),
});

export function parseRosterChanged(payload: unknown): RosterChanged | null {
  const parsed = changed.safeParse(payload);
  return parsed.success ? { tripId: parsed.data.trip_id } : null;
}
