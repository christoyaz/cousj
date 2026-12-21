// The member's user: topic, shared (B25, B38a part 4; 02 §7.2; 05 §8): realtime-js hands back the channel it still
// holds for a topic, so listeners that joined on their own would be given a channel already joined, and the first to
// leave would remove it for the rest. The listeners of one client and topic therefore share one channel, made for the
// first and removed after the last leaves. The listeners here are subscribeLiveRestart's; a single one (the rejoin
// after a removal, a bad id, a client that throws) is tested in live-session.test.ts.
import { describe, expect, it, vi } from 'vitest';
import { subscribeLiveRestart, type UserTopicChannel, type UserTopicClient } from '../index.ts';

const uid = '3c9d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const otherUid = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const session = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const restart = { event: 'live.restart', payload: { session_id: session } };

interface FakeChannel extends UserTopicChannel {
  topic: string;
  /** The events listened to, in the order added (a late listener may add one after the join). */
  events: string[];
  callbacks: Map<string, (message: { event: string; payload: unknown }) => void>;
  status?: (state: string) => void;
  subscribed: number;
}

/** The part of realtime-js the topic uses; as RealtimeClient does, it hands back the channel it still holds. */
function topicClient() {
  const held = new Map<string, FakeChannel>();
  const made: FakeChannel[] = [];
  const waiting: (() => void)[] = [];
  const removeChannel = vi.fn(
    (channel: UserTopicChannel) =>
      new Promise<string>((resolve) => {
        waiting.push(() => {
          const fake = channel as FakeChannel;
          if (held.get(fake.topic) === fake) held.delete(fake.topic);
          resolve('ok');
        });
      }),
  );
  const client: UserTopicClient = {
    channel(topic) {
      const existing = held.get(topic);
      if (existing !== undefined) return existing;
      const channel: FakeChannel = {
        topic,
        events: [],
        callbacks: new Map(),
        subscribed: 0,
        on(_type, filter, callback) {
          channel.events.push(filter.event);
          channel.callbacks.set(filter.event, callback);
          return channel;
        },
        subscribe(callback) {
          channel.subscribed += 1;
          if (channel.status === undefined && callback !== undefined) channel.status = callback;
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
    made,
    removeChannel,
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

/** The same client with its `channel` or its channels' `subscribe` made to throw once: no socket. */
function flaky(fake: ReturnType<typeof topicClient>, fault: 'channel' | 'subscribe') {
  let broken = true;
  const client: UserTopicClient = {
    channel(topic, options) {
      if (fault === 'channel' && broken) {
        broken = false;
        throw new Error('no socket');
      }
      const channel = fake.client.channel(topic, options);
      const subscribe = channel.subscribe.bind(channel);
      channel.subscribe = (callback) => {
        if (fault === 'subscribe' && broken) {
          broken = false;
          throw new Error('WebSocket not available');
        }
        return subscribe(callback);
      };
      return channel;
    },
    removeChannel: fake.client.removeChannel.bind(fake.client),
  };
  return client;
}

async function flush() {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

const listener = (onRestart = vi.fn(), onJoined = vi.fn()) => ({ onRestart, onJoined });

describe('one channel for every listener of the user: topic', () => {
  it('joins the topic once for two listeners, and each hears the event', () => {
    const fake = topicClient();
    const first = listener();
    const second = listener();
    subscribeLiveRestart(fake.client, uid, first);
    subscribeLiveRestart(fake.client, uid, second);
    expect(fake.made).toHaveLength(1);
    expect(fake.made[0]?.subscribed).toBe(1);
    expect(fake.made[0]?.events).toEqual(['live.restart']);
    fake.send(restart);
    expect(first.onRestart).toHaveBeenCalledTimes(1);
    expect(second.onRestart).toHaveBeenCalledTimes(1);
  });

  it('a listener that comes after the join is told at once, one that comes while the topic is lost is not', async () => {
    const fake = topicClient();
    const early = listener();
    subscribeLiveRestart(fake.client, uid, early);
    fake.status('SUBSCRIBED');
    const late = listener();
    subscribeLiveRestart(fake.client, uid, late);
    await flush();
    expect(late.onJoined).toHaveBeenCalledTimes(1);
    fake.status('SUBSCRIBED');
    expect([early.onJoined.mock.calls.length, late.onJoined.mock.calls.length]).toEqual([2, 2]);
    fake.status('CHANNEL_ERROR');
    const lost = listener();
    subscribeLiveRestart(fake.client, uid, lost);
    await flush();
    expect(lost.onJoined).not.toHaveBeenCalled();
    fake.status('SUBSCRIBED');
    expect(lost.onJoined).toHaveBeenCalledTimes(1);
  });

  it('the first to leave does not remove the channel; the last does, once', async () => {
    const fake = topicClient();
    const stays = listener();
    const leaves = listener();
    const kept = subscribeLiveRestart(fake.client, uid, stays);
    const gone = subscribeLiveRestart(fake.client, uid, leaves);
    gone?.unsubscribe();
    gone?.unsubscribe();
    await fake.finishRemovals();
    expect(fake.removeChannel).not.toHaveBeenCalled();
    fake.send(restart);
    expect([stays.onRestart.mock.calls.length, leaves.onRestart.mock.calls.length]).toEqual([1, 0]);
    kept?.unsubscribe();
    kept?.unsubscribe();
    await fake.finishRemovals();
    expect(fake.removeChannel).toHaveBeenCalledTimes(1);
    expect(fake.removeChannel).toHaveBeenCalledWith(fake.made[0]);
  });

  it('a listener that leaves before the old channel is gone joins nothing', async () => {
    const fake = topicClient();
    subscribeLiveRestart(fake.client, uid, listener())?.unsubscribe();
    subscribeLiveRestart(fake.client, uid, listener())?.unsubscribe();
    await fake.finishRemovals();
    await fake.finishRemovals();
    expect(fake.made).toHaveLength(1);
    expect(fake.removeChannel).toHaveBeenCalledTimes(1);
  });

  it("another member's topic and another client share nothing", () => {
    const fake = topicClient();
    subscribeLiveRestart(fake.client, uid, listener());
    subscribeLiveRestart(fake.client, otherUid, listener());
    expect(fake.made.map((channel) => channel.topic)).toEqual([`user:${uid}`, `user:${otherUid}`]);
    const another = topicClient();
    subscribeLiveRestart(another.client, uid, listener());
    expect(another.made).toHaveLength(1);
  });

  it('a handler that throws starves neither the next event nor the other listener', () => {
    const fake = topicClient();
    const throwing = vi.fn(() => {
      throw new Error('boom');
    });
    const other = listener();
    subscribeLiveRestart(fake.client, uid, listener(throwing));
    subscribeLiveRestart(fake.client, uid, other);
    fake.send(restart);
    fake.send(restart);
    expect(throwing).toHaveBeenCalledTimes(2);
    expect(other.onRestart).toHaveBeenCalledTimes(2);
  });

  it('a listener an earlier handler unsubscribed hears nothing more, nor is told of the join', () => {
    const fake = topicClient();
    const second = listener();
    let later: { unsubscribe(): void } | null = null;
    subscribeLiveRestart(fake.client, uid, {
      onRestart: () => later?.unsubscribe(),
      onJoined: () => later?.unsubscribe(),
    });
    later = subscribeLiveRestart(fake.client, uid, second);
    fake.status('SUBSCRIBED');
    expect(second.onJoined).not.toHaveBeenCalled();
    later = subscribeLiveRestart(fake.client, uid, second);
    fake.send(restart);
    expect(second.onRestart).not.toHaveBeenCalled();
  });
});

describe('a topic whose join failed (no socket)', () => {
  it('is tried again by the next listener, for both', () => {
    const fake = topicClient();
    const client = flaky(fake, 'channel');
    const first = listener();
    subscribeLiveRestart(client, uid, first);
    expect(fake.made).toHaveLength(0);
    subscribeLiveRestart(client, uid, listener());
    expect(fake.made).toHaveLength(1);
    fake.status('SUBSCRIBED');
    expect(first.onJoined).toHaveBeenCalledTimes(1);
    fake.send(restart);
    expect(first.onRestart).toHaveBeenCalledTimes(1);
  });

  it('binds each event once when realtime-js hands the same channel back after a subscribe that threw', () => {
    const fake = topicClient();
    const client = flaky(fake, 'subscribe');
    const first = listener();
    subscribeLiveRestart(client, uid, first);
    subscribeLiveRestart(client, uid, listener());
    expect(fake.made).toHaveLength(1);
    expect(fake.made[0]?.events).toEqual(['live.restart']);
    fake.send(restart);
    expect(first.onRestart).toHaveBeenCalledTimes(1);
  });

  it('is heard through by the next topic of the client, after the last listener left and the held channel stayed', () => {
    const fake = topicClient();
    const client = flaky(fake, 'subscribe');
    subscribeLiveRestart(client, uid, listener())?.unsubscribe();
    const next = listener();
    subscribeLiveRestart(client, uid, next);
    fake.send(restart);
    expect(next.onRestart).toHaveBeenCalledTimes(1);
  });
});
