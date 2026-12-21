// B38a client part 6 (02 §7.2; 08 L-5): openLiveChannel hands on the live.ended the database sends on the session's
// own topic. The listener is added before the join (the listener must be there before any message can arrive); a payload that is not the
// topic's own session, or arrives after close, reaches nobody.
import { describe, expect, it, vi } from 'vitest';
import { openLiveChannel, type LiveChannelClient } from '../index.ts';

const SESSION = 'a3a00000-0000-4000-8000-000000000001';
const OTHER = 'a3a00000-0000-4000-8000-000000000002';
const TOPIC = `live:${SESSION}`;

type Listener = (message: { event: string; payload: unknown }) => void;

function fake() {
  const listeners: Array<{ event: string; callback: Listener }> = [];
  const order: string[] = [];
  const channel = {
    on: vi.fn((_type: 'broadcast', filter: { event: string }, callback: Listener) => {
      order.push('on');
      listeners.push({ event: filter.event, callback });
      return channel;
    }),
    subscribe: vi.fn((callback: (status: string) => void) => {
      order.push('subscribe');
      callback('SUBSCRIBED');
      return channel;
    }),
    send: vi.fn(() => Promise.resolve('ok')),
  };
  const client = {
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(() => Promise.resolve('ok')),
  } satisfies LiveChannelClient;
  const emit = (event: string, payload: unknown) => {
    for (const l of listeners) if (l.event === event) l.callback({ event, payload });
  };
  return { client, channel, emit, order, listeners };
}

describe('openLiveChannel: live.ended', () => {
  it('listens for live.ended before it joins, and hands on the session that ended', async () => {
    const f = fake();
    const onEnded = vi.fn();
    await openLiveChannel(f.client, TOPIC, onEnded);
    expect(f.order).toEqual(['on', 'subscribe']);
    expect(f.listeners.map((l) => l.event)).toEqual(['live.ended']);
    f.emit('live.ended', { session_id: SESSION, reason: 'ended' });
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(onEnded).toHaveBeenCalledWith({ sessionId: SESSION });
  });

  it('listens for nothing when nobody asked (the earlier call form is unchanged)', async () => {
    const f = fake();
    await openLiveChannel(f.client, TOPIC);
    expect(f.channel.on).not.toHaveBeenCalled();
  });

  it('joins nothing when the channel cannot listen but a listener was asked for', async () => {
    const { client, channel } = fake();
    (channel as { on?: unknown }).on = undefined;
    await expect(openLiveChannel(client, TOPIC, vi.fn())).rejects.toThrow('live_join_failed');
    expect(channel.subscribe).not.toHaveBeenCalled();
  });

  it('drops a malformed payload, another session, and an event of another name', async () => {
    const f = fake();
    const onEnded = vi.fn();
    await openLiveChannel(f.client, TOPIC, onEnded);
    f.emit('live.ended', { session_id: OTHER, reason: 'ended' });
    f.emit('live.ended', { session_id: SESSION, reason: 'cap' });
    f.emit('live.ended', { session_id: SESSION, reason: 'ended', lat: 1 });
    f.emit('live.ended', null);
    f.listeners[0]?.callback({ event: 'pos', payload: { session_id: SESSION, reason: 'ended' } });
    expect(onEnded).not.toHaveBeenCalled();
  });

  it('compares the ids without regard to case', async () => {
    const f = fake();
    const onEnded = vi.fn();
    await openLiveChannel(f.client, TOPIC, onEnded);
    f.emit('live.ended', { session_id: SESSION.toUpperCase(), reason: 'ended' });
    expect(onEnded).toHaveBeenCalledTimes(1);
  });

  it('hears the event as Realtime delivers it, with the message id it adds', async () => {
    const f = fake();
    const onEnded = vi.fn();
    await openLiveChannel(f.client, TOPIC, onEnded);
    f.emit('live.ended', {
      id: 'f6c6d68a-749b-492a-a10f-f4afcf86e844',
      session_id: SESSION,
      reason: 'ended',
    });
    expect(onEnded.mock.calls).toEqual([[{ sessionId: SESSION }]]);
  });

  it('says nothing after close, and a handler that throws harms nothing', async () => {
    const f = fake();
    const onEnded = vi.fn(() => {
      throw new Error('boom');
    });
    const live = await openLiveChannel(f.client, TOPIC, onEnded);
    expect(() => {
      f.emit('live.ended', { session_id: SESSION, reason: 'ended' });
    }).not.toThrow();
    expect(onEnded).toHaveBeenCalledTimes(1);
    await live.close();
    f.emit('live.ended', { session_id: SESSION, reason: 'ended' });
    expect(onEnded).toHaveBeenCalledTimes(1);
  });

  it('goes quiet when the join fails, even if the channel is not removed', async () => {
    const f = fake();
    f.channel.subscribe.mockImplementation((callback: (status: string) => void) => {
      callback('TIMED_OUT');
      return f.channel;
    });
    // realtime-js keeps a channel whose removal did not answer "ok": its listener could still fire
    f.client.removeChannel.mockResolvedValue('timed out');
    const onEnded = vi.fn();
    await expect(openLiveChannel(f.client, TOPIC, onEnded)).rejects.toThrow('live_join_failed');
    f.emit('live.ended', { session_id: SESSION, reason: 'ended' });
    expect(onEnded).not.toHaveBeenCalled();
  });
});
