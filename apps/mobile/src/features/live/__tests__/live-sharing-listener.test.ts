// B38a client part 6c: the whole chain of the driver's app, with only the network and the phone mocked: beginLiveSharing
// (the Start trip tap's second half) -> the real task (live-task.ts) -> the real restart watcher (live-restart.ts).
// The question: does the live.ended listener stay on for as long as sharing is on (after a restart's topic switch, an
// hour in), and off the moment it is not (a stop, a new tap)? Channel handlers are called as the api-client's
// openLiveChannel calls them. No device run: the Realtime side is proven by tools/realtime/user-topic.int.test.ts.
import { beginLiveSharing, endLiveSharing } from '../live-start';
import { stopLiveSharing } from '../live-task';

type EndedHandler = (ended: { sessionId: string }) => void;
interface FakeChannel {
  topic: string;
  onEnded: EndedHandler | undefined;
  close: jest.Mock;
}
const channels: FakeChannel[] = [];
const mockStartSession = jest.fn<Promise<unknown>, unknown[]>();
const mockRead = jest.fn<Promise<unknown>, unknown[]>();
let userHandlers:
  { onRestart: (r: { sessionId: string }) => void; onJoined: () => void } | undefined;
const mockUnsubscribe = jest.fn();

jest.mock('@cousj/api-client', () => ({
  openLiveChannel: (_client: unknown, topic: string, onEnded?: EndedHandler) => {
    // like the real openLiveChannel: nothing is handed on once the channel was closed
    let open = true;
    const channel: FakeChannel = {
      topic,
      onEnded: onEnded === undefined ? undefined : (ended) => (open ? onEnded(ended) : undefined),
      close: jest.fn(() => {
        open = false;
        return Promise.resolve();
      }),
    };
    channels.push(channel);
    return Promise.resolve({ send: jest.fn(), close: channel.close });
  },
  startLiveSession: (...args: unknown[]) => mockStartSession(...args),
  getOwnLiveSession: (...args: unknown[]) => mockRead(...args),
  subscribeLiveRestart: (_client: unknown, _uid: string, handlers: typeof userHandlers) => {
    userHandlers = handlers;
    return { unsubscribe: mockUnsubscribe };
  },
}));
const UID = '3c9d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: UID } } } }) },
  }),
}));
jest.mock('../../../lib/i18n', () => ({ appI18n: { t: (key: string) => key } }));
jest.mock('../live-readiness', () => ({ checkLiveReadiness: () => Promise.resolve('ready') }));
jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
const mockRemoveWatch = jest.fn<void, []>();
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  startLocationUpdatesAsync: jest.fn(() => Promise.resolve()),
  stopLocationUpdatesAsync: jest.fn(() => Promise.resolve()),
  hasStartedLocationUpdatesAsync: jest.fn(() => Promise.resolve(false)),
  watchPositionAsync: jest.fn(() =>
    Promise.resolve({
      remove: () => {
        mockRemoveWatch();
      },
    }),
  ),
}));

const S1 = 'a3a00000-0000-4000-8000-000000000001';
const S2 = 'a3a00000-0000-4000-8000-000000000002';
const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const HOUR = 3_600_000;

const started = (id: string) => ({
  data: {
    sessionId: id,
    topic: `live:${id}`,
    expiresAt: new Date(Date.now() + 2 * HOUR).toISOString(),
  },
  error: null,
});
const settle = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  channels.length = 0;
  userHandlers = undefined;
  await stopLiveSharing();
  mockStartSession.mockResolvedValue(started(S1));
  mockRead.mockResolvedValue({ data: { status: 'missing' }, error: null });
});
afterEach(async () => {
  await endLiveSharing(TRIP);
  jest.useRealTimers();
});

describe('Start trip: the live.ended listener while sharing is on', () => {
  it('stops sharing and tells the driver once, 5 s after the live.ended of the shared session', async () => {
    const onStopped = jest.fn();
    await expect(beginLiveSharing(TRIP, onStopped)).resolves.toEqual({ kind: 'sharing' });
    expect(channels[0]?.topic).toBe(`live:${S1}`);
    expect(channels[0]?.onEnded).toEqual(expect.any(Function));
    channels[0]?.onEnded?.({ sessionId: S1 });
    jest.advanceTimersByTime(4_999);
    await settle();
    expect(onStopped).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    await settle();
    expect(onStopped.mock.calls).toEqual([['ended']]);
    expect(channels[0]?.close).toHaveBeenCalled();
    expect(mockRemoveWatch).toHaveBeenCalled(); // the position updates stopped (iOS watch in the jest preset)
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it('still listens an hour into the sharing', async () => {
    const onStopped = jest.fn();
    await beginLiveSharing(TRIP, onStopped);
    jest.advanceTimersByTime(HOUR);
    await settle();
    expect(onStopped).not.toHaveBeenCalled();
    expect(channels[0]?.close).not.toHaveBeenCalled(); // the channel is still the open one that hears it
    channels[0]?.onEnded?.({ sessionId: S1 });
    jest.advanceTimersByTime(5_000);
    await settle();
    expect(onStopped.mock.calls).toEqual([['ended']]);
  });

  it("keeps listening after a restart's topic switch: the new topic's live.ended stops it, the old one's is ignored", async () => {
    const onStopped = jest.fn();
    await beginLiveSharing(TRIP, onStopped);
    mockStartSession.mockResolvedValue(started(S2));
    userHandlers?.onRestart({ sessionId: S1 });
    await settle();
    expect(channels.map((c) => c.topic)).toEqual([`live:${S1}`, `live:${S2}`]);
    expect(channels[0]?.close).toHaveBeenCalled();
    expect(onStopped).not.toHaveBeenCalled();
    // an event of the session that ended with the roster change is old news
    channels[0]?.onEnded?.({ sessionId: S1 });
    jest.advanceTimersByTime(10_000);
    await settle();
    expect(onStopped).not.toHaveBeenCalled();
    expect(channels[1]?.close).not.toHaveBeenCalled();
    channels[1]?.onEnded?.({ sessionId: S2 });
    jest.advanceTimersByTime(5_000);
    await settle();
    expect(onStopped.mock.calls).toEqual([['ended']]);
  });

  it('lets a restart that follows the live.ended of the same session move the task instead of stopping it', async () => {
    const onStopped = jest.fn();
    await beginLiveSharing(TRIP, onStopped);
    channels[0]?.onEnded?.({ sessionId: S1 });
    mockStartSession.mockResolvedValue(started(S2));
    userHandlers?.onRestart({ sessionId: S1 });
    jest.advanceTimersByTime(10_000);
    await settle();
    expect(onStopped).not.toHaveBeenCalled();
    expect(channels[1]?.topic).toBe(`live:${S2}`);
  });

  it('listens no more once sharing ended for the trip, and a second tap leaves one listener, not two', async () => {
    const first = jest.fn();
    await beginLiveSharing(TRIP, first);
    const second = jest.fn();
    await beginLiveSharing(TRIP, second);
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1); // the first tap's restart watcher was let go
    channels[1]?.onEnded?.({ sessionId: S1 });
    jest.advanceTimersByTime(5_000);
    await settle();
    expect(first).not.toHaveBeenCalled();
    expect(second.mock.calls).toEqual([['ended']]);

    const third = jest.fn();
    await beginLiveSharing(TRIP, third);
    await endLiveSharing(TRIP);
    channels[channels.length - 1]?.onEnded?.({ sessionId: S1 });
    jest.advanceTimersByTime(10_000);
    await settle();
    expect(third).not.toHaveBeenCalled();
  });
});
