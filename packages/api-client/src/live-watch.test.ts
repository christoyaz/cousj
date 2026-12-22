// B38a passenger side (04 §5.5, 08 L-1, L-5): the booked passenger's end of the trip's live: topic. The session row
// says which topic to join (the server's word, never the client's); each `pos` is parsed as strictly as the driver's
// own send; a `live.ended` is only a hint to read the row again, since the driver can send any event name on a
// topic it may write to; a position is never logged or kept.
import type { LivePos, WatchedSession } from '@cousj/schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createClient,
  getWatchedSession,
  liveWatchPorts,
  watchLiveCar,
  type Database,
  type LiveWatchChannel,
  type ReadError,
  type LiveWatchHandlers,
  type LiveWatchPorts,
} from '../index.ts';

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const S1 = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const S2 = '3c9d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const EXPIRES = '2026-12-22T09:30:00+00:00';
const active = (id: string): WatchedSession => ({
  status: 'active',
  sessionId: id,
  topic: `live:${id}`,
  expiresAt: EXPIRES,
});
const POS: LivePos = {
  v: 2,
  seq: 5,
  ts: 1_800_000_000_000,
  status: 'moving',
  lat: 33.9012,
  lng: 35.5199,
  acc: 20,
  hdg: 90,
  eta: { stops: [{ seq: 1, s: 300 }], src: 'model' },
};

type Listener = (message: { event: string; payload: unknown }) => void;

function fakeChannel(status: string | null = 'SUBSCRIBED') {
  const listeners = new Map<string, Listener>();
  const channel: LiveWatchChannel = {
    on: (_type, filter, callback) => {
      listeners.set(filter.event, callback);
      return channel;
    },
    subscribe: (callback) => {
      if (status !== null) callback(status);
      return channel;
    },
  };
  return {
    channel,
    emit: (event: string, payload: unknown) => listeners.get(event)?.({ event, payload }),
  };
}

function setup(reads: Array<WatchedSession | 'error'>, joinStatus: string | null = 'SUBSCRIBED') {
  const queue = [...reads];
  const made: Array<ReturnType<typeof fakeChannel>> = [];
  const readSession = vi.fn((signal: AbortSignal): ReturnType<LiveWatchPorts['readSession']> => {
    expect(signal).toBeInstanceOf(AbortSignal);
    const next = queue.length > 1 ? queue.shift() : queue[0];
    return Promise.resolve(
      next === 'error' || next === undefined
        ? { data: null, error: { kind: 'transport', reason: 'network' } as unknown as ReadError }
        : { data: next, error: null },
    );
  });
  const open = vi.fn((topic: string, options: { config: { private: true } }) => {
    expect([topic, options.config.private]).toEqual([expect.any(String), true]);
    const one = fakeChannel(joinStatus);
    made.push(one);
    return one.channel;
  });
  const removeChannel = vi.fn(() => Promise.resolve('ok'));
  const ports: LiveWatchPorts = { readSession, channels: { channel: open, removeChannel } };
  const handlers = {
    onPos: vi.fn(),
    onSession: vi.fn(),
    onJoin: vi.fn(),
  } satisfies LiveWatchHandlers;
  return { ports, handlers, channels: made, readSession, open, removeChannel };
}

const settleReads = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('watchLiveCar', () => {
  it('reads the session, joins its private topic and hands on each parsed position', async () => {
    const { ports, handlers, channels, open } = setup([active(S1)]);
    watchLiveCar(ports, handlers);
    await settleReads();
    expect(open).toHaveBeenCalledWith(`live:${S1}`, {
      config: { private: true },
    });
    expect(handlers.onSession).toHaveBeenCalledWith({ status: 'active', sessionId: S1 });
    expect(handlers.onJoin).toHaveBeenCalledWith('joined');
    channels[0]?.emit('pos', POS);
    expect(handlers.onPos).toHaveBeenCalledWith(POS);
  });

  it('hands on a copy built from the parsed fields, not the received object', async () => {
    const { ports, handlers, channels } = setup([active(S1)]);
    watchLiveCar(ports, handlers);
    await settleReads();
    const received = { ...POS };
    channels[0]?.emit('pos', received);
    expect(handlers.onPos.mock.calls[0]?.[0]).not.toBe(received);
  });

  it.each([
    ['an extra key', { ...POS, speed: 12 }],
    ['an unrounded coordinate', { ...POS, lat: 33.90123 }],
    ['free text', { ...POS, label: 'home' }],
    ['a coordinate while starting', { ...POS, status: 'starting' }],
    ['a string', 'pos'],
    ['null', null],
  ])('drops a position with %s', async (_name, payload) => {
    const { ports, handlers, channels } = setup([active(S1)]);
    watchLiveCar(ports, handlers);
    await settleReads();
    channels[0]?.emit('pos', payload);
    expect(handlers.onPos).not.toHaveBeenCalled();
  });

  it('drops a position that is not newer than the last one of the session', async () => {
    const { ports, handlers, channels } = setup([active(S1)]);
    watchLiveCar(ports, handlers);
    await settleReads();
    channels[0]?.emit('pos', POS);
    channels[0]?.emit('pos', POS);
    channels[0]?.emit('pos', { ...POS, seq: 4 });
    channels[0]?.emit('pos', { ...POS, seq: 6 });
    expect(handlers.onPos.mock.calls.map(([p]) => (p as LivePos).seq)).toEqual([5, 6]);
  });

  it('takes a live.ended of any payload as a hint to read the row again, and trusts nothing in it', async () => {
    const { ports, handlers, channels, readSession, removeChannel } = setup([
      active(S1),
      { status: 'none' },
    ]);
    watchLiveCar(ports, handlers);
    await settleReads();
    channels[0]?.emit('live.ended', { session_id: S2, reason: 'anything' });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(readSession).toHaveBeenCalledTimes(2);
    expect(handlers.onSession).toHaveBeenLastCalledWith({ status: 'none' });
    expect(removeChannel).toHaveBeenCalledTimes(1);
  });

  it('keeps the session when a live.ended is only claimed: the row still says active', async () => {
    const { ports, handlers, channels, readSession, open, removeChannel } = setup([active(S1)]);
    watchLiveCar(ports, handlers);
    await settleReads();
    channels[0]?.emit('live.ended', { session_id: S1, reason: 'ended' });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(readSession).toHaveBeenCalledTimes(2);
    expect(removeChannel).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledTimes(1);
    channels[0]?.emit('pos', POS);
    expect(handlers.onPos).toHaveBeenCalledTimes(1);
  });

  it('reads the row at most once in two seconds however often live.ended arrives', async () => {
    const { ports, channels, readSession } = setup([active(S1)]);
    watchLiveCar(ports, { onPos: vi.fn(), onSession: vi.fn(), onJoin: vi.fn() });
    await settleReads();
    for (let i = 0; i < 50; i += 1) channels[0]?.emit('live.ended', {});
    await vi.advanceTimersByTimeAsync(2_000);
    expect(readSession).toHaveBeenCalledTimes(2);
  });

  it('moves to the new topic when the row names another session, and leaves the old one first', async () => {
    const { ports, handlers, channels, open, removeChannel } = setup([active(S1), active(S2)]);
    const watch = watchLiveCar(ports, handlers);
    await settleReads();
    watch.refresh();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(removeChannel).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenLastCalledWith(`live:${S2}`, {
      config: { private: true },
    });
    // the old session's channel hands on nothing now, and the new one starts its own count
    channels[0]?.emit('pos', { ...POS, seq: 9 });
    expect(handlers.onPos).not.toHaveBeenCalled();
    channels[1]?.emit('pos', { ...POS, seq: 1 });
    expect(handlers.onPos).toHaveBeenCalledTimes(1);
  });

  it('keeps what it has when a read fails, and says nothing of it', async () => {
    const { ports, handlers, channels, removeChannel } = setup([active(S1), 'error', active(S1)]);
    const watch = watchLiveCar(ports, handlers);
    await settleReads();
    watch.refresh();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(removeChannel).not.toHaveBeenCalled();
    expect(handlers.onSession).toHaveBeenCalledTimes(1);
    channels[0]?.emit('pos', POS);
    expect(handlers.onPos).toHaveBeenCalledTimes(1);
  });

  it('says none, and joins nothing, while the trip has no active session', async () => {
    const { ports, handlers, open } = setup([{ status: 'none' }]);
    watchLiveCar(ports, handlers);
    await settleReads();
    expect(handlers.onSession).toHaveBeenCalledWith({ status: 'none' });
    expect(open).not.toHaveBeenCalled();
  });

  it.each(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'])(
    'reports a join that ends in %s as lost',
    async (status) => {
      const { ports, handlers } = setup([active(S1)], status);
      watchLiveCar(ports, handlers);
      await settleReads();
      expect(handlers.onJoin).toHaveBeenCalledWith('lost');
    },
  );

  it('close leaves the topic, aborts a read in flight and silences every later event', async () => {
    const { ports, handlers, channels, readSession, removeChannel } = setup([active(S1)]);
    const watch = watchLiveCar(ports, handlers);
    await settleReads();
    watch.close();
    watch.close();
    expect(removeChannel).toHaveBeenCalledTimes(1);
    channels[0]?.emit('pos', POS);
    watch.refresh();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(handlers.onPos).not.toHaveBeenCalled();
    expect(readSession).toHaveBeenCalledTimes(1);
  });

  it('a read still in flight at close joins nothing when it answers', async () => {
    const { ports, handlers, open } = setup([active(S1)]);
    const watch = watchLiveCar(ports, handlers);
    watch.close();
    await settleReads();
    expect(open).not.toHaveBeenCalled();
    expect(handlers.onSession).not.toHaveBeenCalled();
  });
});

describe('getWatchedSession and liveWatchPorts', () => {
  type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  const client = (fetch: Fetch) =>
    createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch },
    });
  const serve =
    (body: unknown, urls: string[] = []): Fetch =>
    (request) => {
      urls.push(request instanceof Request ? request.url : request.toString());
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    };
  const row = { id: S1, trip_id: TRIP, expires_at: EXPIRES, ended_at: null };

  beforeEach(() => vi.useRealTimers());

  it("selects the trip's active row, four columns only, and parses it", async () => {
    const urls: string[] = [];
    const result = await getWatchedSession(
      client(serve([row], urls)),
      TRIP,
      new AbortController().signal,
    );
    expect(result).toEqual({ data: active(S1), error: null });
    const url = new URL(urls[0] ?? '');
    expect(url.pathname).toBe('/rest/v1/live_sessions');
    expect(url.searchParams.get('select')).toBe('id,trip_id,expires_at,ended_at');
    expect(url.searchParams.get('trip_id')).toBe(`eq.${TRIP}`);
    expect(url.searchParams.get('ended_at')).toBe('is.null');
    expect(url.searchParams.get('limit')).toBe('2');
  });

  it('is a malformed-answer error for two rows, never a session', async () => {
    const result = await getWatchedSession(
      client(serve([row, row])),
      TRIP,
      new AbortController().signal,
    );
    expect(result.data).toBeNull();
    expect(result.error).not.toBeNull();
  });

  it('offers the read and the client as the watcher takes them', () => {
    const real = client(serve([]));
    const ports = liveWatchPorts(real, TRIP);
    expect(typeof ports.readSession).toBe('function');
    expect(ports.channels).toBe(real);
  });
});
