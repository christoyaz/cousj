// The trip: topic (B38 part 1d; 02 §7.2; 05 §8): subscribeTrip joins the trip's private topic (the server lets in
// only the driver and the booked passengers, 08 §6.8) and hands on each trip.updated of that trip whose payload
// parses, nothing else. The event carries no text, name or position, only the counters: the app reads get_trip
// again; roster.changed (the trip's own id) is heard when asked for. The id must be a UUID, so no other topic can be named through it. It follows subscribeConversation
// (chat.ts): a rejoin waits for the old channel's removal, a client that throws reads as `lost`.
import {
  parseRosterChanged,
  parseTripTopicUpdated,
  type RosterChanged,
  type TripTopicUpdated,
} from '@cousj/schemas';

/** The part of a realtime-js channel subscribeTrip uses. */
export interface TripChannel {
  on(
    type: 'broadcast',
    filter: { event: string },
    callback: (message: { event: string; payload: unknown }) => void,
  ): TripChannel;
  subscribe(callback: (status: string, error?: Error) => void): unknown;
}

/** The part of a client subscribeTrip uses; a SupabaseClient has it. */
export interface TripTopicClient {
  channel(topic: string, options: { config: { private: true } }): TripChannel;
  removeChannel(channel: TripChannel): Promise<unknown>;
}

export interface TripTopicHandlers {
  /** The trip changed (an edit, a booking, a start, an arrival): read get_trip again. */
  onUpdated(update: TripTopicUpdated): void;
  /**
   * A seat entered or left the trip (roster.changed, B38 part 1e): the trip's own id, nothing else. Listened to
   * only when given. The server also sends trip.updated for each roster change, so this is a spare hint to read
   * get_trip again.
   */
  onRosterChanged?(changed: RosterChanged): void;
  /**
   * `joined` once the server let the caller in (again); `lost` on an error, a time-out or a close, after which
   * realtime-js tries again. After a `lost`, the next `joined` should read what came in between.
   */
  onStatus(status: 'joined' | 'lost'): void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// The removals still running, per client and topic: realtime-js hands back the channel it still holds for a topic,
// so a join made while the old channel is closing would get the closing one and lose its events (chat.ts, F1).
const removing = new WeakMap<TripTopicClient, Map<string, Promise<unknown>>>();

/**
 * Joins the trip's trip: topic; null, joining nothing, when `tripId` is not a UUID. One subscriber per trip at a
 * time: a second one of the same trip, both live, would share one channel.
 */
export function subscribeTrip(
  client: TripTopicClient,
  tripId: string,
  handlers: TripTopicHandlers,
): { unsubscribe(): void } | null {
  if (!UUID.test(tripId)) return null;
  const topic = `trip:${tripId}`;
  let pending = removing.get(client);
  if (pending === undefined) {
    pending = new Map();
    removing.set(client, pending);
  }
  const removals = pending;
  let live = true;
  let channel: TripChannel | undefined;

  const join = () => {
    if (!live) return;
    try {
      channel = client.channel(topic, { config: { private: true } });
      channel.on('broadcast', { event: 'trip.updated' }, ({ event, payload }) => {
        if (!live || event !== 'trip.updated') return;
        const update = parseTripTopicUpdated(payload);
        // Only this trip's own event: the server sends the topic's id, and a stray one is not acted on.
        if (update !== null && update.tripId === tripId) handlers.onUpdated(update);
      });
      if (handlers.onRosterChanged !== undefined) {
        channel.on('broadcast', { event: 'roster.changed' }, ({ event, payload }) => {
          if (!live || event !== 'roster.changed') return;
          const changed = parseRosterChanged(payload);
          // Only this trip's own event, as for trip.updated.
          if (changed !== null && changed.tripId === tripId) handlers.onRosterChanged?.(changed);
        });
      }
      channel.subscribe((status) => {
        if (!live) return;
        if (status === 'SUBSCRIBED') handlers.onStatus('joined');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          handlers.onStatus('lost');
        }
      });
    } catch {
      handlers.onStatus('lost');
    }
  };

  const before = removals.get(topic);
  if (before === undefined) join();
  else void before.then(join);

  return {
    unsubscribe() {
      if (!live) return;
      live = false;
      const held = channel;
      if (held === undefined) return;
      const removal = Promise.resolve()
        .then(() => client.removeChannel(held))
        .catch(() => undefined);
      removals.set(topic, removal);
      void removal.then(() => {
        if (removals.get(topic) === removal) removals.delete(topic);
      });
    },
  };
}
