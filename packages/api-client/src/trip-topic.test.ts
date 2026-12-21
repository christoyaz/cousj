// The trip: topic (B38 part 1d; 02 §7.2; 05 §8): subscribeTrip joins the trip's private topic, hands on each
// well-formed trip.updated of that trip (the counters only: the app reads get_trip again) and tells when the topic
// is joined or lost, so the screen can fill the gap after a rejoin. It joins nothing for an id that is not a UUID.
import { describe, expect, it, vi } from 'vitest';
import { subscribeTrip, type TripChannel, type TripTopicClient } from '../index.ts';

const tripId = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const otherTripId = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const updated = { trip_id: tripId, edit_seq: 3, route_version: 2 };

interface FakeChannel extends TripChannel {
  topic: string;
  events: string[];
  callbacks: Map<string, (message: { event: string; payload: unknown }) => void>;
  status?: (state: string, error?: Error) => void;
}

/** The part of realtime-js subscribeTrip uses; as RealtimeClient does, it hands back the channel it still holds. */
function topicClient() {
  const held = new Map<string, FakeChannel>();
  const made: FakeChannel[] = [];
  const topics: { topic: string; options: unknown }[] = [];
  const waiting: (() => void)[] = [];
  const removeChannel = vi.fn(
    (channel: TripChannel) =>
      new Promise<string>((resolve) => {
        waiting.push(() => {
          const fake = channel as FakeChannel;
          if (held.get(fake.topic) === fake) held.delete(fake.topic);
          resolve('ok');
        });
      }),
  );
  const client: TripTopicClient = {
    channel(topic, options) {
      topics.push({ topic, options });
      const existing = held.get(topic);
      if (existing !== undefined) return existing;
      const channel: FakeChannel = {
        topic,
        events: [],
        callbacks: new Map(),
        on(_type, filter, callback) {
          channel.events.push(filter.event);
          channel.callbacks.set(filter.event, callback);
          return channel;
        },
        subscribe(callback) {
          if (channel.status === undefined) channel.status = callback;
          return channel;
        },
      };
      held.set(topic, channel);
      made.push(channel);
      return channel;
    },
    removeChannel,
  };
  const latest = () => made[made.length - 1];
  return {
    client,
    topics,
    made,
    removeChannel,
    // A message goes to the listener of its own event, as realtime-js does; with none, nowhere.
    send: (message: { event: string; payload: unknown }) =>
      latest()?.callbacks.get(message.event)?.(message),
    status: (state: string) => latest()?.status?.(state),
    async finishRemovals() {
      await flush();
      for (const done of waiting.splice(0)) done();
      await flush();
    },
  };
}

async function flush() {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

describe('subscribeTrip', () => {
  it('joins trip:<id> as a private channel and listens to trip.updated only', () => {
    const fake = topicClient();
    subscribeTrip(fake.client, tripId, { onUpdated: vi.fn(), onStatus: vi.fn() });
    expect(fake.topics).toEqual([
      { topic: `trip:${tripId}`, options: { config: { private: true } } },
    ]);
    expect(fake.made[0]?.events).toEqual(['trip.updated']);
  });

  it('hands on a well-formed trip.updated of this trip, and drops anything else', () => {
    const fake = topicClient();
    const onUpdated = vi.fn();
    subscribeTrip(fake.client, tripId, { onUpdated, onStatus: vi.fn() });
    fake.send({ event: 'trip.updated', payload: updated });
    fake.send({ event: 'trip.updated', payload: { ...updated, trip_id: otherTripId } });
    fake.send({ event: 'trip.updated', payload: { ...updated, edit_seq: '4' } });
    fake.send({ event: 'trip.updated', payload: { ...updated, lat: 33.9 } });
    fake.send({ event: 'message.created', payload: updated });
    expect(onUpdated.mock.calls).toEqual([[{ tripId, editSeq: 3, routeVersion: 2 }]]);
  });

  it("hands on a trip.updated that carries Realtime's own message id, as the server delivers it", () => {
    const fake = topicClient();
    const onUpdated = vi.fn();
    subscribeTrip(fake.client, tripId, { onUpdated, onStatus: vi.fn() });
    fake.send({
      event: 'trip.updated',
      payload: { ...updated, id: '0f5c1a2e-7b3d-4e8a-9c6b-2d4f6a8c0e1b' },
    });
    expect(onUpdated.mock.calls).toEqual([[{ tripId, editSeq: 3, routeVersion: 2 }]]);
  });

  it("reports 'joined' when subscribed and 'lost' on an error, a time-out or a close", () => {
    const fake = topicClient();
    const onStatus = vi.fn();
    subscribeTrip(fake.client, tripId, { onUpdated: vi.fn(), onStatus });
    for (const state of ['SUBSCRIBED', 'CHANNEL_ERROR', 'SUBSCRIBED', 'TIMED_OUT', 'CLOSED']) {
      fake.status(state);
    }
    expect(onStatus.mock.calls).toEqual([['joined'], ['lost'], ['joined'], ['lost'], ['lost']]);
  });

  it('removes the channel once on unsubscribe, after which nothing more is handed on', async () => {
    const fake = topicClient();
    const onUpdated = vi.fn();
    const onStatus = vi.fn();
    const subscription = subscribeTrip(fake.client, tripId, { onUpdated, onStatus });
    subscription?.unsubscribe();
    subscription?.unsubscribe();
    fake.send({ event: 'trip.updated', payload: updated });
    fake.status('CLOSED');
    await fake.finishRemovals();
    expect(fake.removeChannel).toHaveBeenCalledTimes(1);
    expect(onUpdated).not.toHaveBeenCalled();
    expect(onStatus).not.toHaveBeenCalled();
  });

  it('joins a trip opened again only once the old channel is removed, on a fresh channel', async () => {
    const fake = topicClient();
    const first = subscribeTrip(fake.client, tripId, { onUpdated: vi.fn(), onStatus: vi.fn() });
    fake.status('SUBSCRIBED');
    first?.unsubscribe();
    const onUpdated = vi.fn();
    const onStatus = vi.fn();
    subscribeTrip(fake.client, tripId, { onUpdated, onStatus });
    await flush();
    // The old channel is still closing: nothing joined yet, so the closing one is not handed back.
    expect(fake.made).toHaveLength(1);
    await fake.finishRemovals();
    expect(fake.made).toHaveLength(2);
    fake.status('SUBSCRIBED');
    fake.send({ event: 'trip.updated', payload: updated });
    expect(onStatus.mock.calls).toEqual([['joined']]);
    expect(onUpdated).toHaveBeenCalledTimes(1);
  });

  it('joins nothing when unsubscribed while waiting for the old removal', async () => {
    const fake = topicClient();
    subscribeTrip(fake.client, tripId, { onUpdated: vi.fn(), onStatus: vi.fn() })?.unsubscribe();
    subscribeTrip(fake.client, tripId, { onUpdated: vi.fn(), onStatus: vi.fn() })?.unsubscribe();
    await fake.finishRemovals();
    expect(fake.made).toHaveLength(1);
    expect(fake.removeChannel).toHaveBeenCalledTimes(1);
  });

  it("reads as 'lost' when the client throws while joining", () => {
    const onStatus = vi.fn();
    const broken: TripTopicClient = {
      channel() {
        throw new Error('the socket is gone');
      },
      removeChannel: () => Promise.resolve('ok'),
    };
    expect(subscribeTrip(broken, tripId, { onUpdated: vi.fn(), onStatus })).not.toBeNull();
    expect(onStatus.mock.calls).toEqual([['lost']]);
  });

  it('joins nothing for an id that is not a UUID, so no other topic can be named', () => {
    const fake = topicClient();
    for (const id of [`${tripId}:x`, 'user:7a8b9c0d', '', `${tripId.toUpperCase()} `]) {
      expect(subscribeTrip(fake.client, id, { onUpdated: vi.fn(), onStatus: vi.fn() })).toBeNull();
    }
    expect(fake.topics).toEqual([]);
  });
});

describe('subscribeTrip, roster.changed', () => {
  it('listens to roster.changed only when asked to', () => {
    const fake = topicClient();
    subscribeTrip(fake.client, tripId, {
      onUpdated: vi.fn(),
      onStatus: vi.fn(),
      onRosterChanged: vi.fn(),
    });
    expect(fake.made[0]?.events).toEqual(['trip.updated', 'roster.changed']);
  });

  it("hands on a well-formed roster.changed of this trip, and drops anything else (the topic's own id only)", () => {
    const fake = topicClient();
    const onRosterChanged = vi.fn();
    const onUpdated = vi.fn();
    subscribeTrip(fake.client, tripId, { onUpdated, onStatus: vi.fn(), onRosterChanged });
    fake.send({ event: 'roster.changed', payload: { trip_id: tripId } });
    fake.send({ event: 'roster.changed', payload: { trip_id: otherTripId } });
    fake.send({ event: 'roster.changed', payload: { trip_id: tripId, seats_left: 1 } });
    fake.send({ event: 'roster.changed', payload: updated });
    fake.send({ event: 'roster.changed', payload: { trip_id: 'x' } });
    expect(onRosterChanged.mock.calls).toEqual([[{ tripId }]]);
    expect(onUpdated).not.toHaveBeenCalled();
  });

  it('hears roster.changed as Realtime delivers it, with the message id it adds', () => {
    const fake = topicClient();
    const onRosterChanged = vi.fn();
    subscribeTrip(fake.client, tripId, { onUpdated: vi.fn(), onStatus: vi.fn(), onRosterChanged });
    fake.send({
      event: 'roster.changed',
      payload: { id: 'f6c6d68a-749b-492a-a10f-f4afcf86e844', trip_id: tripId },
    });
    expect(onRosterChanged.mock.calls).toEqual([[{ tripId }]]);
  });

  it('hears nothing after the unsubscribe', () => {
    const fake = topicClient();
    const onRosterChanged = vi.fn();
    const subscription = subscribeTrip(fake.client, tripId, {
      onUpdated: vi.fn(),
      onStatus: vi.fn(),
      onRosterChanged,
    });
    subscription?.unsubscribe();
    fake.send({ event: 'roster.changed', payload: { trip_id: tripId } });
    expect(onRosterChanged).not.toHaveBeenCalled();
  });
});
