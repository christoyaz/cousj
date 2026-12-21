// B38a client part 4 (04 §5.2; 08 L-6): the driver's end of a session restart. startLiveSession is
// start_live_session as one call under the caller's signal (parsed with @cousj/schemas, settled as the day actions
// are). subscribeLiveRestart joins the driver's own `user:<uid>` topic, which only that user may join (02 §7.2),
// and hands on each live.restart the server sends after a roster change, with the id of the session that ended.
// The event carries no name, topic or position. The topic is shared with the app's other listeners of it (user-topic.ts,
// B25): one channel for all, since realtime-js hands back the channel it still holds for a topic.
import {
  parseLiveSessionCheck,
  parseLiveSessionStarted,
  type LiveRestart,
  type LiveSessionCheck,
  type LiveSessionStarted,
} from '@cousj/schemas';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';
import { joinLiveRestart, type UserTopicChannel, type UserTopicClient } from './user-topic.ts';

type Functions = Database['public']['Functions'];

/** The part of a client startLiveSession uses; a SupabaseClient typed with the generated Database has it. */
export interface LiveSessionClient {
  rpc(
    name: 'start_live_session',
    args: Functions['start_live_session']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/**
 * The trip's driver starts a session (an older one of the trip is ended). Asked again for the session in use it
 * returns that one. An answer that is not a session of its own topic is a fault, never taken for one.
 */
export async function startLiveSession(
  client: LiveSessionClient,
  input: { tripId: string },
  signal: AbortSignal,
): Promise<RpcResult<LiveSessionStarted>> {
  const answer = await client
    .rpc('start_live_session', { p_trip_id: input.tripId })
    .abortSignal(signal);
  return settle(answer, signal, parseLiveSessionStarted);
}

/**
 * The driver's own live_sessions row of one session (live_sessions_select lets the driver read it, 02 §6.10.1): a
 * read that never makes a session, which start_live_session would after a cap or a last drop-off (08 L-1, L-5). It
 * is how the app learns, on each join of its user: topic, of a live.restart or an end it never heard. A table read
 * takes the real client (a narrow interface of the query builder is too deep for TypeScript, TS2589). No row the
 * driver can see is `missing`; a fault on the way is an error, never a state.
 */
export async function getOwnLiveSession(
  client: SupabaseClient<Database>,
  input: { sessionId: string; driverId: string },
  signal: AbortSignal,
): Promise<RpcResult<LiveSessionCheck>> {
  const answer = await client
    .from('live_sessions')
    .select('id,driver_id,expires_at,ended_at,end_reason')
    .eq('id', input.sessionId)
    .eq('driver_id', input.driverId)
    .limit(1)
    .abortSignal(signal);
  return settle(answer, signal, (rows) =>
    parseLiveSessionCheck(rows, input.sessionId, input.driverId),
  );
}

/** The part of a realtime-js channel subscribeLiveRestart uses: the shared user: topic's (user-topic.ts). */
export type LiveRestartChannel = UserTopicChannel;

/** The part of a client subscribeLiveRestart uses; a SupabaseClient has it. */
export type LiveRestartClient = UserTopicClient;

export interface LiveRestartHandlers {
  /** A live.restart arrived: the session that ended with a roster change. */
  onRestart(restart: LiveRestart): void;
  /**
   * The topic is joined, the first time and after each loss. An event sent while it was not joined is never
   * replayed, so the caller reads its own session row again then (getOwnLiveSession; never start_live_session, which MAKES a
   * session after a cap or a last drop-off).
   */
  onJoined(): void;
}

/**
 * Joins `user:<userId>` and hands on each well-formed live.restart; null, joining nothing, for a bad id. The topic is
 * shared with the app's other listeners of it (user-topic.ts): one channel, left after the last listener.
 */
export function subscribeLiveRestart(
  client: LiveRestartClient,
  userId: string,
  handlers: LiveRestartHandlers,
): { unsubscribe(): void } | null {
  return joinLiveRestart(client, userId, handlers);
}
