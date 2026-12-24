// B38a passenger side (04 §5.4 to §5.6.1; 08 L-1, L-5): the booked passenger's end of the trip's `live:<session>`
// topic. The trip's live_sessions row says which topic to join (the server's word: nothing the driver sends names
// one); each `pos` is parsed as strictly as the driver parses its own send, and the copy built from the parsed
// fields is what goes on; a position older than one already seen is dropped. A `live.ended` is only a hint to read
// the row again: the driver may send any event name on a topic it writes to, so its payload is trusted for nothing,
// and the row (a roster change leaves a new session, an end leaves none) decides what is watched. Reads are at most
// one in two seconds. Nothing is logged, kept or put in an error: a position leaves here only through `onPos`.
import {
  parseLivePos,
  parseWatchedSession,
  type LivePos,
  type WatchedSession,
} from '@cousj/schemas';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types.ts';
import { settle, type RpcResult } from './first-run-reads.ts';
import { LIVE_ENDED_EVENT, LIVE_POS_EVENT } from './live.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A guard, not a known fault: Realtime's SQL `send()` adds the message's own uuid `id` to the payloads of broadcasts
 * the database sends (#587), while a driver's `pos` is a client broadcast that the server forwards as sent, so none is
 * expected (read from the Realtime source, not seen on a stack). The strict `pos` parser, which is also the driver's
 * send rule, takes no `id`, so a server that did add one would silence every car. Only that one key is taken off,
 * and only when it is a uuid: any other extra key still refuses the message.
 */
function withoutRealtimeId(payload: unknown): unknown {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return payload;
  const { id, ...rest } = payload as Record<string, unknown>;
  return typeof id === 'string' && UUID.test(id) ? rest : payload;
}

/** The least time between two reads of the session row. */
export const LIVE_WATCH_MIN_GAP_MS = 2_000;
/** A read that has not answered by now is given up (the caller's signal is aborted). */
export const LIVE_WATCH_READ_TIMEOUT_MS = 15_000;
/** A failed read is tried again this many times, 5 s later each time, before the next signal is waited for. */
const RETRIES = 3;
const RETRY_STEP_MS = 5_000;
/** No wait is longer than this, whatever the wall clock did (a clock set back must not block reads). */
const MAX_WAIT_MS = 30_000;

/** The part of a realtime-js channel the watcher uses. */
export interface LiveWatchChannel {
  on(
    type: 'broadcast',
    filter: { event: string },
    callback: (message: { event: string; payload: unknown }) => void,
  ): LiveWatchChannel;
  subscribe(callback: (status: string) => void): unknown;
}

/** The part of a client the watcher joins topics with; a SupabaseClient has it. */
export interface LiveWatchChannels {
  channel(topic: string, options: { config: { private: true } }): LiveWatchChannel;
  removeChannel(channel: LiveWatchChannel): Promise<unknown>;
}

export interface LiveWatchPorts {
  readSession(signal: AbortSignal): Promise<RpcResult<WatchedSession>>;
  channels: LiveWatchChannels;
}

export interface LiveWatchHandlers {
  /** A well-formed position of the session watched, newer than the last. */
  onPos(pos: LivePos): void;
  /** What the row says now: no session, or the session being watched (its topic is not handed on; its `expires_at` is, so a phone can tell the time limit from an early end). */
  onSession(
    session: { status: 'none' } | { status: 'active'; sessionId: string; expiresAt: string },
  ): void;
  /** The topic joined, or was lost (a join that errored, timed out or closed). */
  onJoin(status: 'joined' | 'lost'): void;
}

/**
 * The trip's active live session, if the viewer may see one (a confirmed or boarded passenger, no block). A table read
 * takes the real client (a narrow interface of the query builder is too deep for TypeScript, TS2589). A fault on the
 * way is an error, never `none`.
 */
export async function getWatchedSession(
  client: SupabaseClient<Database>,
  tripId: string,
  signal: AbortSignal,
): Promise<RpcResult<WatchedSession>> {
  const answer = await client
    .from('live_sessions')
    .select('id,trip_id,expires_at,ended_at')
    .eq('trip_id', tripId)
    .is('ended_at', null)
    .limit(2)
    .abortSignal(signal);
  return settle(answer, signal, (rows) => parseWatchedSession(rows, tripId));
}

/** The watcher's two ports for one trip, from a real client. */
export function liveWatchPorts(client: SupabaseClient<Database>, tripId: string): LiveWatchPorts {
  return {
    readSession: (signal) => getWatchedSession(client, tripId, signal),
    channels: client,
  };
}

export interface LiveWatch {
  /** Reads the session row again (at most one read in two seconds): after the trip started, or a roster change. */
  refresh(): void;
  /** Leaves the topic, aborts a read in flight and silences everything after. Safe to call twice. */
  close(): void;
}

export function watchLiveCar(ports: LiveWatchPorts, handlers: LiveWatchHandlers): LiveWatch {
  let closed = false;
  let reading: AbortController | null = null;
  let again = false;
  let failures = 0;
  let lastReadAt = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | null = null;
  // `ts` and `seq` are the last accepted position's, and a new one is taken only when it is later by (ts, seq): a driver
  // who resumes sharing in the same session starts its count again (seq 0) at a later ts, while a replay or an older
  // message is behind. A driver clock set back freezes the car until it catches up (accepted: the driver's own clock).
  // `dead` is a channel the server closed: realtime-js does not rejoin it, the next read does.
  let current: {
    id: string;
    channel: LiveWatchChannel;
    seq: number;
    ts: number;
    dead: boolean;
  } | null = null;

  // closed, read afresh: a handler called in between may have closed the watcher
  const isClosed = () => closed;

  // A fault of a caller's handler or port is its own: the watcher goes on, and nothing is logged.
  const safely = (run: () => void) => {
    try {
      run();
    } catch {
      // swallowed on purpose
    }
  };

  const leave = () => {
    const held = current;
    current = null;
    if (held === null) return;
    safely(() => {
      void Promise.resolve(ports.channels.removeChannel(held.channel)).catch(() => undefined);
    });
  };

  const join = (sessionId: string, topic: string) => {
    const previous = current?.id === sessionId ? current : null;
    leave();
    let held: NonNullable<typeof current>;
    try {
      const channel = ports.channels.channel(topic, { config: { private: true } });
      held = {
        id: sessionId,
        channel,
        seq: previous?.seq ?? -1,
        ts: previous?.ts ?? -1,
        dead: false,
      };
      current = held;
      const live = () => !closed && current === held;
      channel.on('broadcast', { event: LIVE_POS_EVENT }, ({ event, payload }) => {
        if (!live() || event !== LIVE_POS_EVENT) return;
        const pos = parseLivePos(withoutRealtimeId(payload));
        if (pos === null || pos.ts < held.ts || (pos.ts === held.ts && pos.seq <= held.seq)) return;
        held.seq = pos.seq;
        held.ts = pos.ts;
        safely(() => {
          handlers.onPos(pos);
        });
      });
      channel.on('broadcast', { event: LIVE_ENDED_EVENT }, () => {
        if (live()) refresh();
      });
      channel.subscribe((status) => {
        if (!live()) return;
        if (status === 'SUBSCRIBED')
          safely(() => {
            handlers.onJoin('joined');
          });
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          safely(() => {
            handlers.onJoin('lost');
          });
          // realtime-js never rejoins a closed channel: the next read does, so one is asked for now
          if (status === 'CLOSED') {
            held.dead = true;
            refresh();
          }
        }
      });
    } catch {
      leave();
      safely(() => {
        handlers.onJoin('lost');
      });
    }
  };

  const read = async () => {
    const controller = new AbortController();
    reading = controller;
    lastReadAt = Date.now();
    const giveUp = setTimeout(() => {
      controller.abort();
    }, LIVE_WATCH_READ_TIMEOUT_MS);
    let result: RpcResult<WatchedSession> | null;
    try {
      result = await ports.readSession(controller.signal);
    } catch {
      result = null;
    }
    clearTimeout(giveUp);
    if (reading === controller) reading = null;
    if (closed) return;
    if (result === null || result.error !== null) {
      // nothing is changed or reported, but a hint that met a failed read is not lost: a few tries, spaced out
      if (failures < RETRIES) {
        failures += 1;
        lastReadAt = Date.now() + failures * RETRY_STEP_MS - LIVE_WATCH_MIN_GAP_MS;
        again = true;
      } else {
        // the series is spent; the next hint gets a series of its own
        failures = 0;
      }
    } else {
      failures = 0;
      const session = result.data;
      if (session.status === 'none') {
        leave();
        safely(() => {
          handlers.onSession({ status: 'none' });
        });
      } else {
        if (current?.id !== session.sessionId || current.dead)
          join(session.sessionId, session.topic);
        // a handler of the join may have closed the watcher: close() promises silence after it
        if (!isClosed()) {
          safely(() => {
            handlers.onSession({
              status: 'active',
              sessionId: session.sessionId,
              expiresAt: session.expiresAt,
            });
          });
        }
      }
    }
    if (again) {
      again = false;
      refresh();
    }
  };

  function refresh() {
    if (closed) return;
    if (reading !== null) {
      again = true;
      return;
    }
    if (timer !== null) return;
    const wait = Math.min(
      MAX_WAIT_MS,
      Math.max(0, lastReadAt + LIVE_WATCH_MIN_GAP_MS - Date.now()),
    );
    timer = setTimeout(() => {
      timer = null;
      if (!closed) void read().catch(() => undefined);
    }, wait);
  }

  refresh();
  return {
    refresh,
    close() {
      if (closed) return;
      closed = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      reading?.abort();
      leave();
    },
  };
}
