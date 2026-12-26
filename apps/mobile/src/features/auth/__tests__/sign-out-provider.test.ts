// The app's Sign out also ends the test server's own session (05 §6.1 Sign-out; 08 §5.7, the student's "B on test
// server only"): without it the next persona on the phone is refused by Keycloak. These tests run the sign-out the
// screens run (signOutOnThisPhone with its production ports); only the device and the network are stood in for.
import { signOutOnThisPhone } from '../sign-out-here';

const END = 'http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev/protocol/openid-connect/logout';
const BACK = 'cousj-dev://auth/signed-out';

const mockOrder: string[] = [];
let mockStored = new Map<string, string>();
let mockSignal: AbortSignal | undefined;
let mockProvider: (signal?: AbortSignal) => Promise<{ provider: string } | null>;
let mockEndSessionUrl: string | undefined;
let mockAppEnv = 'development';
const mockBrowser = jest.fn();
const mockRemoveExport = jest.fn();

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { scheme: 'cousj-dev', extra: { appEnv: mockAppEnv } };
    },
  },
}));
const mockClearCards = jest.fn(() => Promise.resolve());
jest.mock('../../offline-card', () => ({ clearOfflineCards: () => mockClearCards() }));
jest.mock('../../../lib/export-file', () => ({
  removeExportCopy: () => mockRemoveExport() as unknown,
}));
jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: (...args: unknown[]) => mockBrowser(...args) as unknown,
}));
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  getPublicConfig: (_client: unknown, signal: AbortSignal) => mockProvider(signal),
}));
jest.mock('../../../lib/env', () => ({ getEnv: () => ({ idpEndSessionUrl: mockEndSessionUrl }) }));
jest.mock('../../../lib/supabase', () => ({
  SESSION_STORAGE_KEY: 'session',
  getSupabase: () => ({
    removeAllChannels: () => Promise.resolve([]),
    auth: {
      signOut: () => {
        mockOrder.push('signed out');
        return Promise.resolve({ error: null });
      },
      admin: { signOut: () => Promise.resolve({ error: null }) },
    },
  }),
}));
jest.mock('../../../lib/large-secure-store', () => ({
  LargeSecureStore: jest.fn(() => ({
    getItem: (key: string) => Promise.resolve(mockStored.get(key) ?? null),
    removeItem: (key: string) => Promise.resolve(void mockStored.delete(key)),
  })),
}));
jest.mock('../../../lib/push-native', () => ({ unregisterPush: () => Promise.resolve() }));
jest.mock('../../live/live-start', () => ({
  liveSharingTripId: () => undefined,
  endLiveSharing: () => Promise.resolve(),
}));
jest.mock('../../live/live-task', () => ({ stopLiveSharing: () => Promise.resolve() }));

beforeEach(() => {
  mockOrder.length = 0;
  mockStored = new Map([['session', '{}']]);
  mockProvider = () => Promise.resolve({ provider: 'keycloak' });
  mockEndSessionUrl = END;
  mockAppEnv = 'development';
  mockBrowser.mockReset().mockImplementation(() => {
    mockOrder.push(`page, ${mockStored.size} stored`);
    return Promise.resolve({ type: 'success' });
  });
});

describe('the app’s Sign out and the sign-in server’s own session', () => {
  it('removes a data export the phone still holds (05 M60)', async () => {
    mockRemoveExport.mockClear();
    await signOutOnThisPhone();
    expect(mockRemoveExport).toHaveBeenCalledTimes(1);
  });

  it('removes the offline trip cards (05 §9.3, B96)', async () => {
    mockClearCards.mockClear();
    await signOutOnThisPhone();
    expect(mockClearCards).toHaveBeenCalledTimes(1);
  });

  it('on the test server: the phone signs out, then Keycloak’s logout page opens with the way back', async () => {
    await signOutOnThisPhone();
    expect(mockOrder).toEqual(['signed out', 'page, 0 stored']);
    expect(mockBrowser).toHaveBeenCalledWith(
      `${END}?client_id=cousj-supabase&post_logout_redirect_uri=${encodeURIComponent(BACK)}`,
      BACK,
    );
  });

  it.each([
    [
      'no network (the provider cannot be read)',
      () => (mockProvider = () => Promise.resolve(null)),
    ],
    ['a read that throws', () => (mockProvider = () => Promise.reject(new TypeError('offline')))],
    ['Microsoft Entra', () => (mockProvider = () => Promise.resolve({ provider: 'azure' }))],
    ['the production build', () => (mockAppEnv = 'production')],
    ['a build that names no logout page', () => (mockEndSessionUrl = undefined)],
  ])('%s: signs out on the phone and opens no page', async (_label, arrange) => {
    arrange();
    await signOutOnThisPhone();
    expect(mockStored.size).toBe(0);
    expect(mockOrder).toEqual(['signed out']);
    expect(mockBrowser).not.toHaveBeenCalled();
  });

  it('a page that cannot open leaves the app signed out', async () => {
    mockBrowser.mockReset().mockRejectedValue(new Error('no browser'));
    await expect(signOutOnThisPhone()).resolves.toBeUndefined();
    expect(mockStored.size).toBe(0);
  });

  it('a provider read that never answers: the phone is signed out before it, and it is given up after 3 s', async () => {
    jest.useFakeTimers();
    mockProvider = (signal) => {
      mockSignal = signal;
      return new Promise(() => undefined);
    };
    let done = false;
    void signOutOnThisPhone().then(() => (done = true));
    await jest.advanceTimersByTimeAsync(2_999);
    expect([mockStored.size, mockOrder, done]).toEqual([0, ['signed out'], false]);
    await jest.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
    expect(mockSignal?.aborted).toBe(true);
    jest.useRealTimers();
  });

  it('the sign-out is over only when the page has been left, so the screen moves on after it', async () => {
    let leave: () => void = () => undefined;
    mockBrowser
      .mockReset()
      .mockImplementation(
        () => new Promise((resolve) => (leave = () => resolve({ type: 'dismiss' }))),
      );
    let done = false;
    const signingOut = signOutOnThisPhone().then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect([mockBrowser.mock.calls.length, done]).toEqual([1, false]);
    leave();
    await signingOut;
    expect(done).toBe(true);
  });
});
