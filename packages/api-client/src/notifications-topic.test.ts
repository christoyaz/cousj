// The member's notification.created (B25; 02 §7.2, 05 §8): subscribeNotifications joins the member's own user: topic and
// hands on each well-formed event; it shares the channel with the driver's live.restart listener (user-topic.test.ts).
import { describe, expect, it, vi } from 'vitest';
import {
  subscribeLiveRestart,
  subscribeNotifications,
  type UserTopicChannel,
  type UserTopicClient,
} from '../index.ts';

const uid = '3c9d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const notification = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const session = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const messageId = 'f6c6d68a-749b-492a-a10f-f4afcf86e844';
const created = { event: 'notification.created', payload: { notification_id: notification } };

/** One channel as realtime-js holds it: a callback per event, and the status callback of its subscribe. */
function topic() {
  const callbacks = new Map<string, (message: { event: string; payload: unknown }) => void>();
  const topics: unknown[] = [];
  let status: ((state: string) => void) | undefined;
  const channel: UserTopicChannel = {
    on(_type, filter, callback) {
      callbacks.set(filter.event, callback);
      return channel;
    },
    subscribe(callback) {
      status ??= callback;
      return channel;
    },
  };
  const client: UserTopicClient = {
    channel(name, options) {
      topics.push({ name, options });
      return channel;
    },
    removeChannel: vi.fn(() => Promise.resolve('ok')),
  };
  return {
    client,
    topics,
    events: () => [...callbacks.keys()],
    send: (message: { event: string; payload: unknown }) => callbacks.get(message.event)?.(message),
    status: (state: string) => status?.(state),
  };
}

const handlers = (onCreated = vi.fn(), onJoined = vi.fn()) => ({ onCreated, onJoined });

describe('subscribeNotifications', () => {
  it("joins the member's own user:<id> as a private channel and listens to notification.created only", () => {
    const fake = topic();
    subscribeNotifications(fake.client, uid, handlers());
    expect(fake.topics).toEqual([{ name: `user:${uid}`, options: { config: { private: true } } }]);
    expect(fake.events()).toEqual(['notification.created']);
  });

  it('hands on a well-formed notification.created, and drops anything else', () => {
    const fake = topic();
    const onCreated = vi.fn();
    subscribeNotifications(fake.client, uid, handlers(onCreated));
    fake.send(created);
    fake.send({ event: 'notification.created', payload: { notification_id: 'x' } });
    fake.send({
      event: 'notification.created',
      payload: { notification_id: notification, body: 'hi' },
    });
    fake.send({ event: 'live.restart', payload: created.payload });
    expect(onCreated.mock.calls).toEqual([[{ notificationId: notification }]]);
  });

  it('hears the event as Realtime delivers it, with the message id it adds', () => {
    const fake = topic();
    const onCreated = vi.fn();
    subscribeNotifications(fake.client, uid, handlers(onCreated));
    fake.send({
      event: 'notification.created',
      payload: { id: messageId, notification_id: notification },
    });
    expect(onCreated.mock.calls).toEqual([[{ notificationId: notification }]]);
  });

  it('tells when the topic is joined, the first time and after each loss, and only then', () => {
    const fake = topic();
    const onJoined = vi.fn();
    subscribeNotifications(fake.client, uid, handlers(vi.fn(), onJoined));
    for (const state of ['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED', 'SUBSCRIBED']) {
      fake.status(state);
    }
    expect(onJoined).toHaveBeenCalledTimes(2);
  });

  it('tells nothing after the unsubscribe, and joins nothing for an id that is not a UUID', () => {
    const fake = topic();
    const first = handlers();
    subscribeNotifications(fake.client, uid, first)?.unsubscribe();
    fake.status('SUBSCRIBED');
    fake.send(created);
    expect(first.onJoined).not.toHaveBeenCalled();
    expect(first.onCreated).not.toHaveBeenCalled();
    expect(subscribeNotifications(fake.client, 'user:x', handlers())).toBeNull();
  });

  it('shares the channel with the driver: each hears only its own event', () => {
    const fake = topic();
    const onCreated = vi.fn();
    const onRestart = vi.fn();
    subscribeNotifications(fake.client, uid, handlers(onCreated));
    subscribeLiveRestart(fake.client, uid, { onRestart, onJoined: vi.fn() });
    expect(fake.topics).toHaveLength(1);
    expect(fake.events()).toEqual(['notification.created', 'live.restart']);
    fake.send(created);
    fake.send({ event: 'live.restart', payload: { session_id: session } });
    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(onRestart).toHaveBeenCalledTimes(1);
  });

  it('hands on account.changed to the listener that asks for it, without its payload', () => {
    const fake = topic();
    const onAccountChanged = vi.fn();
    subscribeNotifications(fake.client, uid, { ...handlers(), onAccountChanged });
    fake.send({ event: 'account.changed', payload: { status: 'banned' } });
    expect(onAccountChanged.mock.calls).toEqual([[]]);
  });
});
