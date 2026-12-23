// B38a passenger side (04 §5.5; 08 L-1): what a booked passenger's app takes from its read of the trip's
// `live_sessions` rows (live_sessions_select shows a passenger only an active session of a trip they are booked on,
// 02 §6.10.1). One row of this trip that has not ended is the session to join and its topic is `live:` and the row's
// own id; no row is no session. Anything else (two rows, a row of another trip, an ended row, a further column, a
// malformed value) is a fault, never a session, so the app joins no topic the server did not name for it.
import { z } from 'zod';

/** The trip's live session as the passenger may watch it. */
export type WatchedSession =
  { status: 'none' } | { status: 'active'; sessionId: string; topic: string; expiresAt: string };

const row = z.strictObject({
  id: z.uuid(),
  trip_id: z.uuid(),
  expires_at: z.iso.datetime({ offset: true }),
  ended_at: z.null(),
});

/** The rows of `select id,trip_id,expires_at,ended_at from live_sessions where trip_id = … and ended_at is null`. */
export function parseWatchedSession(rows: unknown, tripId: string): WatchedSession | null {
  if (!Array.isArray(rows) || rows.length > 1) return null;
  if (rows.length === 0) return { status: 'none' };
  const parsed = row.safeParse(rows[0]);
  if (!parsed.success || parsed.data.trip_id.toLowerCase() !== tripId.toLowerCase()) return null;
  const { id, expires_at: expiresAt } = parsed.data;
  return { status: 'active', sessionId: id, topic: `live:${id}`, expiresAt };
}
