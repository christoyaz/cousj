// B38a client part 4 (04 §5.2; 08 L-6): what the driver's app takes from start_live_session's answer, as
// 20261219090000_b38a_live_switch_race.sql builds it, and from the live.restart event the server sends on the
// driver's own user: topic after a roster change. Neither holds a position. A parser answers null for a malformed
// answer or one that breaks the server's own rule (the topic is `live:` and the session's own id), and keeps
// nothing of what it refused.
import { z } from 'zod';

/** start_live_session's answer, the three fields the task needs (later parts add the geofence and the stops). */
export interface LiveSessionStarted {
  sessionId: string;
  topic: string;
  expiresAt: string;
}

const started = z.object({
  session_id: z.uuid(),
  topic: z.string(),
  expires_at: z.iso.datetime({ offset: true }),
});

export function parseLiveSessionStarted(answer: unknown): LiveSessionStarted | null {
  const parsed = started.safeParse(answer);
  if (!parsed.success) return null;
  const { session_id: sessionId, topic, expires_at: expiresAt } = parsed.data;
  // the server builds the topic as `live:` and the id exactly: anything else, a case change included, is a fault
  return topic === `live:${sessionId}` ? { sessionId, topic, expiresAt } : null;
}

/** live.restart: the session that just ended with a roster change; the app starts a new one. */
export interface LiveRestart {
  sessionId: string;
}

// Realtime adds the message's own `id` (a uuid) to the payload it delivers: allowed and dropped (see live-ended.ts).
const restart = z.strictObject({ id: z.uuid().optional(), session_id: z.uuid() });

export function parseLiveRestart(payload: unknown): LiveRestart | null {
  const parsed = restart.safeParse(payload);
  return parsed.success ? { sessionId: parsed.data.session_id } : null;
}

/**
 * What the driver's own live_sessions row says of the session the task shares on (the read behind the check on each
 * join of the user: topic). `ended` keeps the server's reason: the app acts only on `roster_changed` (the restart a
 * lost live.restart owes) and stops on any other. `missing` is no row the driver can see.
 */
export type LiveSessionCheck =
  | { status: 'missing' }
  | { status: 'active'; sessionId: string; expiresAt: string }
  | { status: 'ended'; sessionId: string; expiresAt: string; endReason: string };

const sessionRow = z.object({
  id: z.uuid(),
  driver_id: z.uuid().nullable(),
  expires_at: z.iso.datetime({ offset: true }),
  ended_at: z.iso.datetime({ offset: true }).nullable(),
  end_reason: z.string().nullable(),
});

/**
 * The rows of `select … from live_sessions where id = … and driver_id = …` (at most one). A row of another session
 * or driver, two rows, or an end with no reason (or the reverse: the table's own check) is a fault, never a state.
 */
export function parseLiveSessionCheck(
  rows: unknown,
  sessionId: string,
  driverId: string,
): LiveSessionCheck | null {
  if (!Array.isArray(rows) || rows.length > 1) return null;
  if (rows.length === 0) return { status: 'missing' };
  const parsed = sessionRow.safeParse(rows[0]);
  if (!parsed.success) return null;
  const row = parsed.data;
  if (row.id.toLowerCase() !== sessionId.toLowerCase()) return null;
  if (row.driver_id === null || row.driver_id.toLowerCase() !== driverId.toLowerCase()) return null;
  if ((row.ended_at === null) !== (row.end_reason === null)) return null;
  if (row.end_reason === null)
    return { status: 'active', sessionId: row.id, expiresAt: row.expires_at };
  return {
    status: 'ended',
    sessionId: row.id,
    expiresAt: row.expires_at,
    endReason: row.end_reason,
  };
}
