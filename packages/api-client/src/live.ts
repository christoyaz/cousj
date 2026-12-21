// B38a client part 1 (04 §5.4, §5.5): the driver's end of the private topic `live:<session uuid>`. A position goes
// out as one Realtime Broadcast message and is never stored (PV-1); the table-backed "Broadcast from Database" is
// never used for it, because those rows are kept. The RLS on `realtime.messages` (02 §7.2) decides who may send.
import { parseLiveEnded, parseLivePos, type LiveEnded, type LivePos } from '@cousj/schemas';

/** The event name of a driver position message. */
export const LIVE_POS_EVENT = 'pos';

/** The event the database sends on the topic when the session ends, for any reason (02 §7.2). */
export const LIVE_ENDED_EVENT = 'live.ended';

const LIVE_TOPIC = /^live:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The part of a realtime-js channel openLiveChannel uses. */
export interface LiveRealtimeChannel {
  on?(
    type: 'broadcast',
    filter: { event: string },
    callback: (message: { event: string; payload: unknown }) => void,
  ): LiveRealtimeChannel;
  subscribe(callback: (status: string, error?: Error) => void): unknown;
  send(message: { type: 'broadcast'; event: string; payload: unknown }): Promise<string>;
}

/** The part of a client openLiveChannel uses; a SupabaseClient has it. */
export interface LiveChannelClient {
  channel(topic: string, options: { config: { private: true } }): LiveRealtimeChannel;
  removeChannel(channel: LiveRealtimeChannel): Promise<unknown>;
}

export interface LiveChannel {
  /**
   * Sends one `pos` message. It is parsed with @cousj/schemas first and the parsed copy is what goes out
   * (L4: the server cannot check a Broadcast body): a payload that is not exactly a `LivePos` is not sent and
   * rejects with `live_payload_invalid`. Rejects with `live_send_failed` when the server did not take it.
   */
  send(payload: LivePos): Promise<void>;
  /** Leaves the topic; later sends fail. Safe to call twice. */
  close(): Promise<void>;
}

/**
 * Joins `live:<uuid>` as a private channel and resolves once the server let the caller in. Rejects with
 * `live_topic_invalid` before joining anything for another topic, and with `live_join_failed` (after leaving the
 * channel) when the join errors, times out or closes. The errors carry no coordinate, session or topic.
 *
 * With `onEnded` it also hands on the live.ended the database sends on this topic when the session ends. The
 * listener is added before the join, so no message can arrive without it. An event that is not exactly `{session_id, reason:
 * 'ended'}` for this topic's own session, or arrives after `close()`, reaches nobody; a handler that throws is
 * swallowed (the channel stays up).
 */
export async function openLiveChannel(
  client: LiveChannelClient,
  topic: string,
  onEnded?: (ended: LiveEnded) => void,
): Promise<LiveChannel> {
  if (!LIVE_TOPIC.test(topic)) throw new Error('live_topic_invalid');
  const channel = client.channel(topic, { config: { private: true } });
  let open = true;
  if (onEnded !== undefined) {
    // a channel that cannot listen would share on past an end the server announced: join nothing instead
    if (channel.on === undefined) throw new Error('live_join_failed');
    channel.on('broadcast', { event: LIVE_ENDED_EVENT }, ({ event, payload }) => {
      if (!open || event !== LIVE_ENDED_EVENT) return;
      const ended = parseLiveEnded(payload);
      if (ended === null || `live:${ended.sessionId.toLowerCase()}` !== topic.toLowerCase()) return;
      try {
        onEnded(ended);
      } catch {
        // a fault of the caller's handler is its own: the channel goes on, and nothing is logged
      }
    });
  }
  try {
    await new Promise<void>((resolve, reject) => {
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve();
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          reject(new Error('live_join_failed'));
        }
      });
    });
  } catch (error) {
    // realtime-js keeps a channel whose removal did not answer "ok": it must stay quiet whatever it holds
    open = false;
    await Promise.resolve(client.removeChannel(channel)).catch(() => undefined);
    throw error;
  }
  return {
    async send(payload) {
      const parsed = parseLivePos(payload);
      if (parsed === null) throw new Error('live_payload_invalid');
      let result: string | undefined;
      try {
        if (open)
          result = await channel.send({
            type: 'broadcast',
            event: LIVE_POS_EVENT,
            payload: parsed,
          });
      } catch {
        result = undefined;
      }
      if (result !== 'ok') throw new Error('live_send_failed');
    },
    async close() {
      if (!open) return;
      open = false;
      await Promise.resolve(client.removeChannel(channel)).catch(() => undefined);
    },
  };
}
