// B38a client part 6a: the task's real ports. Every channel the app opens must carry the live.ended handler, so
// `defaultPorts` hands one to `openLiveChannel` (the api-client call and the client are mocked; no device run).
import { startLiveSharing, stopLiveSharing, onLiveEnded } from '../live-task';

const mockOpen = jest.fn<Promise<unknown>, unknown[]>();
jest.mock('@cousj/api-client', () => ({
  openLiveChannel: (...args: unknown[]) => mockOpen(...args),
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
});
