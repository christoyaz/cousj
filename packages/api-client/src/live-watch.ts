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

/** The least time between two reads of the session row. */
export const LIVE_WATCH_MIN_GAP_MS = 2_000;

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
  /** What the row says now: no session, or the session being watched (its topic is not handed on). */
  onSession(session: { status: 'none' } | { status: 'active'; sessionId: string }): void;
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
  let lastReadAt = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let current: { id: string; channel: LiveWatchChannel; seq: number } | null = null;

  const leave = () => {
    const held = current;
    current = null;
    if (held !== null)
      void Promise.resolve(ports.channels.removeChannel(held.channel)).catch(() => undefined);
  };

  const join = (sessionId: string, topic: string) => {
    leave();
    const channel = ports.channels.channel(topic, { config: { private: true } });
    const held = { id: sessionId, channel, seq: -1 };
    current = held;
    const live = () => !closed && current === held;
    channel.on('broadcast', { event: LIVE_POS_EVENT }, ({ event, payload }) => {
      if (!live() || event !== LIVE_POS_EVENT) return;
      const pos = parseLivePos(payload);
      if (pos === null || pos.seq <= held.seq) return;
      held.seq = pos.seq;
      handlers.onPos(pos);
    });
    channel.on('broadcast', { event: LIVE_ENDED_EVENT }, () => {
      if (live()) refresh();
    });
    channel.subscribe((status) => {
      if (!live()) return;
      if (status === 'SUBSCRIBED') handlers.onJoin('joined');
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED')
        handlers.onJoin('lost');
    });
  };

  const read = async () => {
    const controller = new AbortController();
    reading = controller;
    lastReadAt = Date.now();
    let result: RpcResult<WatchedSession>;
    try {
      result = await ports.readSession(controller.signal);
    } catch {
      result = { data: null, error: { code: 'network' } as never };
    }
    if (reading === controller) reading = null;
    if (!closed && result.error === null) {
      const session = result.data;
      if (session.status === 'none') {
        leave();
        handlers.onSession({ status: 'none' });
      } else {
        if (current?.id !== session.sessionId) join(session.sessionId, session.topic);
        handlers.onSession({ status: 'active', sessionId: session.sessionId });
      }
    }
    if (again && !closed) {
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
    const wait = Math.max(0, lastReadAt + LIVE_WATCH_MIN_GAP_MS - Date.now());
    timer = setTimeout(() => {
      timer = null;
      if (!closed) void read();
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
