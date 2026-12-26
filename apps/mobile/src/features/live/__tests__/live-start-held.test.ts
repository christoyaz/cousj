// The campus arrival never goes ahead of an arrival tap still waiting for the network (05 §9.1; B47): an Absent
// would be recorded as arrived. The default ports, with the task, the calls and the queue's answer mocked.
import { beginLiveSharing, endLiveSharing } from '../live-start';
import type { LiveSession } from '../live-task';

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const S1 = 'a3a00000-0000-4000-8000-000000000001';

let mockWaiting = false;
const mockReport = jest.fn(() =>
  Promise.resolve({ data: { arrivedAt: '2026-12-22T07:50:05Z' }, error: null }),
);
const mockSessions: LiveSession[] = [];

jest.mock('../../trip/tap-queue', () => ({ tapsWaiting: () => mockWaiting }));
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  startLiveSession: () =>
    Promise.resolve({
      data: {
        sessionId: S1,
        topic: `live:${S1}`,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      },
      error: null,
    }),
  reportGeofenceArrival: () => mockReport(),
}));
jest.mock('../live-task', () => ({
  startLiveSharing: (session: LiveSession) => {
    mockSessions.push(session);
    return Promise.resolve();
  },
  stopLiveSharing: () => Promise.resolve(),
}));
jest.mock('../live-readiness', () => ({ checkLiveReadiness: () => Promise.resolve('ready') }));
jest.mock('../live-restart', () => ({ watchLiveRestart: () => ({ stop: () => undefined }) }));
jest.mock('../live-account', () => ({ watchSignedIn: () => ({ stop: () => undefined }) }));
jest.mock('../arrival-target', () => ({
  readArrivalTarget: () =>
    Promise.resolve({ center: { latitude: 33.9, longitude: 35.5 }, radiusM: 300 }),
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: {
      getSession: () =>
        Promise.resolve({
          data: { session: { user: { id: '3c9d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f' } } },
        }),
    },
    realtime: { setAuth: () => Promise.resolve() },
  }),
}));

beforeEach(() => jest.useFakeTimers());
afterEach(async () => {
  await endLiveSharing(TRIP);
  jest.useRealTimers();
});

it('holds the campus arrival while a tap of the trip waits, then reports it', async () => {
  mockWaiting = true;
  expect(await beginLiveSharing(TRIP, jest.fn())).toEqual({ kind: 'sharing' });
  mockSessions[0]?.arrival?.onArrival({
    evidence: { dwellS: 60, distBucket: 'le150', accBucket: 'le20', liveShare: true },
    confirmedAtMs: Date.now(),
  });
  await jest.advanceTimersByTimeAsync(0);
  expect(mockReport).not.toHaveBeenCalled();
  mockWaiting = false;
  await jest.advanceTimersByTimeAsync(60_000);
  expect(mockReport).toHaveBeenCalledTimes(1);
});
