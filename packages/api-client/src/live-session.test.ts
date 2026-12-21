// B38a client part 4 (04 §5.2; 08 L-6): startLiveSession is start_live_session as one call under the caller's
// signal, and subscribeLiveRestart joins the driver's own user: topic and hands on each live.restart. The topic
// is the server's way to tell the driver's app, after a roster change, to start a session on a new topic.
import { describe, expect, it, vi } from 'vitest';
import {
  createClient,
  getOwnLiveSession,
  startLiveSession,
  subscribeLiveRestart,
  type Database,
  type LiveRestartChannel,
  type LiveRestartClient,
  type LiveRestartHandlers,
  type LiveSessionClient,
} from '../index.ts';

const trip = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const session = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const uid = '3c9d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const started = {
  session_id: session,
  topic: `live:${session}`,
  expires_at: '2026-12-19T09:30:00+00:00',
};

describe('startLiveSession', () => {
  function rpcClient(answer: { data: unknown; error: unknown; status: number }) {
    const abortSignal = vi.fn(() => Promise.resolve(answer));
    const rpc = vi.fn();
    rpc.mockReturnValue({ abortSignal });
    return { client: { rpc } as LiveSessionClient, rpc, abortSignal };
  }

  it('calls start_live_session for the trip under the signal, and parses the answer', async () => {
    const fake = rpcClient({ data: started, error: null, status: 200 });
    const signal = new AbortController().signal;
    const result = await startLiveSession(fake.client, { tripId: trip }, signal);
    expect(fake.rpc).toHaveBeenCalledWith('start_live_session', { p_trip_id: trip });
    expect(fake.abortSignal).toHaveBeenCalledWith(signal);
    expect(result).toEqual({
      data: { sessionId: session, topic: `live:${session}`, expiresAt: started.expires_at },
      error: null,
    });
  });

  it('settles a server error as an error, never as a session', async () => {
    const fake = rpcClient({
      data: null,
      error: {
        code: 'PT409',
        message: 'invalid_state',
        details: null,
        hint: 'errors.invalid_state',
      },
      status: 409,
    });
    const result = await startLiveSession(
      fake.client,
      { tripId: trip },
      new AbortController().signal,
    );
    expect(result.data).toBeNull();
    expect(result.error).not.toBeNull();
  });

  it('settles an answer that is not a session as a fault', async () => {
    const fake = rpcClient({ data: { ...started, topic: 'live:other' }, error: null, status: 200 });
    const result = await startLiveSession(
      fake.client,
      { tripId: trip },
      new AbortController().signal,
    );
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('unknown');
  });
});

interface FakeChannel extends LiveRestartChannel {
  topic: string;
  events: string[];
  broadcast?: (message: { event: string; payload: unknown }) => void;
  status?: ((state: string) => void) | undefined;
}

function topicClient() {
  const held = new Map<string, FakeChannel>();
  const made: FakeChannel[] = [];
  const topics: { topic: string; options: unknown }[] = [];
  const waiting: (() => void)[] = [];
  const removeChannel = vi.fn(
    (channel: LiveRestartChannel) =>
      new Promise<string>((resolve) => {
        waiting.push(() => {
          const fake = channel as FakeChannel;
          if (held.get(fake.topic) === fake) held.delete(fake.topic);
          resolve('ok');
        });
      }),
  );
  const client: LiveRestartClient = {
    channel(topic, options) {
      topics.push({ topic, options });
      const existing = held.get(topic);
      if (existing !== undefined) return existing;
      const channel: FakeChannel = {
        topic,
        events: [],
        on(_type, filter, callback) {
          channel.events.push(filter.event);
          channel.broadcast = callback;
          return channel;
        },
        subscribe(callback) {
          channel.status = callback;
          return channel;
        },
      };
      held.set(topic, channel);
      made.push(channel);
      return channel;
    },
    removeChannel,
  };
  return {
    client,
    topics,
    made,
    removeChannel,
    send: (message: { event: string; payload: unknown }) =>
      made[made.length - 1]?.broadcast?.(message),
    status: (state: string) => made[made.length - 1]?.status?.(state),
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

const quiet = (): LiveRestartHandlers => ({ onRestart: vi.fn(), onJoined: vi.fn() });

describe('subscribeLiveRestart', () => {
  it("joins the driver's own user:<id> as a private channel and listens to live.restart only", () => {
    const fake = topicClient();
    subscribeLiveRestart(fake.client, uid, quiet());
    expect(fake.topics).toEqual([{ topic: `user:${uid}`, options: { config: { private: true } } }]);
    expect(fake.made[0]?.events).toEqual(['live.restart']);
  });

  it('hands on a well-formed live.restart, and drops anything else', () => {
    const fake = topicClient();
    const onRestart = vi.fn();
    subscribeLiveRestart(fake.client, uid, { ...quiet(), onRestart });
    fake.send({ event: 'live.restart', payload: { session_id: session } });
    fake.send({ event: 'live.restart', payload: { session_id: 'live:x' } });
    fake.send({ event: 'live.restart', payload: { session_id: session, lat: 33.9 } });
    fake.send({ event: 'notification.created', payload: { session_id: session } });
    expect(onRestart.mock.calls).toEqual([[{ sessionId: session }]]);
  });

  it('hears the event as Realtime delivers it, with the message id it adds', () => {
    const fake = topicClient();
    const onRestart = vi.fn();
    subscribeLiveRestart(fake.client, uid, { ...quiet(), onRestart });
    fake.send({
      event: 'live.restart',
      payload: { id: 'f6c6d68a-749b-492a-a10f-f4afcf86e844', session_id: session },
    });
    expect(onRestart.mock.calls).toEqual([[{ sessionId: session }]]);
  });

  it('tells when the topic is joined, the first time and after each loss, and only then', () => {
    const fake = topicClient();
    const onJoined = vi.fn();
    subscribeLiveRestart(fake.client, uid, { ...quiet(), onJoined });
    for (const state of ['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED', 'SUBSCRIBED']) {
      fake.status(state);
    }
    expect(onJoined).toHaveBeenCalledTimes(2);
  });

  it('tells nothing after the unsubscribe', () => {
    const fake = topicClient();
    const onJoined = vi.fn();
    subscribeLiveRestart(fake.client, uid, { ...quiet(), onJoined })?.unsubscribe();
    fake.status('SUBSCRIBED');
    expect(onJoined).not.toHaveBeenCalled();
  });

  it('joins nothing for an id that is not a UUID', () => {
    const fake = topicClient();
    expect(subscribeLiveRestart(fake.client, 'live:x', quiet())).toBeNull();
    expect(fake.topics).toEqual([]);
  });

  it('removes the channel once on unsubscribe, after which nothing more is handed on', async () => {
    const fake = topicClient();
    const onRestart = vi.fn();
    const subscription = subscribeLiveRestart(fake.client, uid, { ...quiet(), onRestart });
    subscription?.unsubscribe();
    subscription?.unsubscribe();
    fake.send({ event: 'live.restart', payload: { session_id: session } });
    await fake.finishRemovals();
    expect(fake.removeChannel).toHaveBeenCalledTimes(1);
    expect(onRestart).not.toHaveBeenCalled();
  });

  it('joins again only once the old channel is removed, on a fresh channel', async () => {
    const fake = topicClient();
    subscribeLiveRestart(fake.client, uid, quiet())?.unsubscribe();
    const onRestart = vi.fn();
    subscribeLiveRestart(fake.client, uid, { ...quiet(), onRestart });
    await flush();
    expect(fake.made).toHaveLength(1);
    await fake.finishRemovals();
    expect(fake.made).toHaveLength(2);
    fake.send({ event: 'live.restart', payload: { session_id: session } });
    expect(onRestart).toHaveBeenCalledTimes(1);
  });

  it('a client that throws gives a subscription that does nothing, not a crash', () => {
    const client: LiveRestartClient = {
      channel() {
        throw new Error('no socket');
      },
      removeChannel: vi.fn(),
    };
    expect(() => subscribeLiveRestart(client, uid, quiet())?.unsubscribe()).not.toThrow();
  });
});

describe('getOwnLiveSession', () => {
  const row = {
    id: session,
    driver_id: uid,
    expires_at: started.expires_at,
    ended_at: null,
    end_reason: null,
  };
  type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  const client = (fetch: Fetch) =>
    createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch },
    });
  const serve =
    (body: unknown, status = 200, urls: string[] = []): Fetch =>
    (request) => {
      urls.push(request instanceof Request ? request.url : request.toString());
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    };
  const read = (fetch: Fetch, signal = new AbortController().signal) =>
    getOwnLiveSession(client(fetch), { sessionId: session, driverId: uid }, signal);

  it("selects the driver's own row of the session, its columns only, as a table read", async () => {
    const urls: string[] = [];
    expect(await read(serve([row], 200, urls))).toEqual({
      data: { status: 'active', sessionId: session, expiresAt: row.expires_at },
      error: null,
    });
    expect(urls).toHaveLength(1);
    const url = new URL(urls[0] ?? '');
    expect(url.pathname).toBe('/rest/v1/live_sessions');
    expect(url.searchParams.get('select')).toBe('id,driver_id,expires_at,ended_at,end_reason');
    expect(url.searchParams.get('id')).toBe(`eq.${session}`);
    expect(url.searchParams.get('driver_id')).toBe(`eq.${uid}`);
    expect(url.searchParams.get('limit')).toBe('1');
  });

  it('reads an ended row as ended and no row as missing', async () => {
    const ended = { ...row, ended_at: '2026-12-19T08:00:00+00:00', end_reason: 'cap' };
    expect((await read(serve([ended]))).data).toMatchObject({ status: 'ended', endReason: 'cap' });
    expect(await read(serve([]))).toEqual({ data: { status: 'missing' }, error: null });
  });

  it('is an error, never a state, for a malformed answer, a refusal or an abort', async () => {
    const unknown = { code: 'unknown', params: {}, hint: null };
    expect(await read(serve([{ ...row, id: trip }]))).toEqual({ data: null, error: unknown });
    expect(await read(serve({ code: 'PGRST301', message: 'JWT expired' }, 401))).toEqual({
      data: null,
      error: unknown,
    });
    const controller = new AbortController();
    controller.abort();
    const aborted: Fetch = () =>
      Promise.reject(new DOMException('This operation was aborted', 'AbortError'));
    const result = await read(aborted, controller.signal);
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('timeout');
  });
});
