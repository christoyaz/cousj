// B38a client part 6a: the task's real ports. Every channel the app opens must carry the live.ended handler, so
// `defaultPorts` hands one to `openLiveChannel` (the api-client call and the client are mocked; no device run).
import { watchPositionAsync } from 'expo-location';
import { startLiveSharing, stopLiveSharing, onLiveEnded } from '../live-task';

const mockOpen = jest.fn<Promise<unknown>, unknown[]>();
const mockEta = jest.fn<Promise<unknown>, unknown[]>();
jest.mock('@cousj/api-client', () => ({
  openLiveChannel: (...args: unknown[]) => mockOpen(...args),
  etaLive: (...args: unknown[]) => mockEta(...args),
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({ marker: 'client' }) }));
jest.mock('../../../lib/i18n', () => ({ appI18n: { t: (key: string) => key } }));
jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  startLocationUpdatesAsync: jest.fn(() => Promise.resolve()),
  stopLocationUpdatesAsync: jest.fn(() => Promise.resolve()),
  hasStartedLocationUpdatesAsync: jest.fn(() => Promise.resolve(false)),
  watchPositionAsync: jest.fn(() => Promise.resolve({ remove: jest.fn() })),
}));

const SESSION = 'a3a00000-0000-4000-8000-000000000001';

beforeEach(async () => {
  jest.clearAllMocks();
  await stopLiveSharing();
  mockOpen.mockResolvedValue({ send: jest.fn(), close: jest.fn(() => Promise.resolve()) });
});

describe('the task with its real ports', () => {
  it('opens the session topic on the app client with a live.ended handler that reaches onLiveEnded', async () => {
    await startLiveSharing({ sessionId: SESSION, topic: `live:${SESSION}` });
    expect(mockOpen).toHaveBeenCalledTimes(1);
    const [client, topic, handler] = mockOpen.mock.calls[0] ?? [];
    expect(client).toEqual({ marker: 'client' });
    expect(topic).toBe(`live:${SESSION}`);
    expect(typeof handler).toBe('function');
    const heard: string[] = [];
    const off = onLiveEnded((id) => heard.push(id));
    (handler as (ended: { sessionId: string }) => void)({ sessionId: SESSION });
    expect(heard).toEqual([SESSION]);
    off();
  });

  // B38b: the arrival times are part of the real ports
  it('asks eta-live for a fix, sends its times on the next one, and aborts a call on stop', async () => {
    const send = jest.fn<Promise<void>, [{ eta?: unknown }]>(() => Promise.resolve());
    mockOpen.mockResolvedValue({ send, close: jest.fn(() => Promise.resolve()) });
    let deliver: (location: unknown) => void = () => undefined;
    jest.mocked(watchPositionAsync).mockImplementation((_options, callback) => {
      deliver = callback as (location: unknown) => void;
      return Promise.resolve({ remove: jest.fn() });
    });
    mockEta.mockResolvedValue({
      data: { legs: [{ seq: null, kind: 'campus', durationS: 600 }], todFactor: 1, dwellS: 60 },
      error: null,
    });
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const fix = (ts: number, latitude: number) => ({
      timestamp: ts,
      coords: { latitude, longitude: 35.6, accuracy: 5, heading: 0, speed: 10 },
    });
    const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
    await startLiveSharing({ sessionId: SESSION, topic: `live:${SESSION}` });
    deliver(fix(1_000_000, 33.9));
    await settle();
    expect(mockEta).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(1_030_000);
    deliver(fix(1_030_000, 33.91)); // over 500 m on: asked again, and this answer stays out
    await settle();
    expect(send.mock.calls.at(-1)?.[0]).toMatchObject({ eta: { campus_s: 570, src: 'model' } });
    mockEta.mockReturnValue(new Promise(() => undefined));
    clock.mockReturnValue(1_100_000);
    deliver(fix(1_100_000, 33.92));
    await settle();
    const signal = mockEta.mock.calls.at(-1)?.[2] as AbortSignal;
    expect(signal.aborted).toBe(false);
    await stopLiveSharing();
    expect(signal.aborted).toBe(true);
    clock.mockRestore();
  });
});
