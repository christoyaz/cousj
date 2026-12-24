// "How CoUSJ works" belongs to the member whose first run asked for it (05 M11 S0-88; B24): the next member who
// signs in on the same phone, without the app being closed, does not get it.
import { act, renderHook } from '@testing-library/react-native';
import { showHowItWorksOnce, useHowItWorksIntro } from '../how-it-works-intro';

type Session = { user: { id: string } } | null;
let mockSession: Session = null;
const mockListeners = new Set<(event: string, session: Session) => void>();
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: {
      getSession: () => Promise.resolve({ data: { session: mockSession }, error: null }),
      onAuthStateChange: (callback: (event: string, session: Session) => void) => {
        mockListeners.add(callback);
        return { data: { subscription: { unsubscribe: () => mockListeners.delete(callback) } } };
      },
    },
  }),
}));

const YARA = { user: { id: 'yara' } };
const KARIM = { user: { id: 'karim' } };

const wait = (ms = 0) => act(() => jest.advanceTimersByTimeAsync(ms));
async function emit(event: string, session: Session) {
  mockSession = session;
  await act(async () => {
    for (const listener of [...mockListeners]) listener(event, session);
    await Promise.resolve();
  });
}
async function asked() {
  const hook = await renderHook(() => useHowItWorksIntro());
  await act(async () => {
    showHowItWorksOnce();
    await Promise.resolve();
  });
  await wait();
  return hook;
}

beforeEach(() => {
  jest.useFakeTimers();
  mockSession = YARA;
});
afterEach(async () => {
  const { result } = await renderHook(() => useHowItWorksIntro());
  await act(async () => {
    result.current.gotIt();
    await Promise.resolve();
  });
  jest.useRealTimers();
});

describe('How CoUSJ works stays with its member (05 M11, S0-88)', () => {
  it('is dropped when the session ends, so the next member does not get it', async () => {
    const { result } = await asked();
    await emit('SIGNED_OUT', null);
    await emit('SIGNED_IN', KARIM);
    expect(result.current.visible).toBe(false);
  });

  it('is dropped when another member signs in after a removal that emitted nothing (#209)', async () => {
    const { result } = await asked();
    await emit('SIGNED_IN', KARIM);
    expect(result.current.visible).toBe(false);
  });

  it('is dropped when the stored session is gone without any event (#209)', async () => {
    const { result } = await asked();
    mockSession = null;
    await wait(21_000);
    expect(result.current.visible).toBe(false);
  });

  it('stays through the same member’s own session events', async () => {
    const { result } = await asked();
    await emit('SIGNED_IN', YARA);
    await emit('TOKEN_REFRESHED', YARA);
    await wait(21_000);
    expect(result.current.visible).toBe(true);
  });

  it('stops watching the account once Got it closes it', async () => {
    const { result } = await asked();
    await act(async () => {
      result.current.gotIt();
      await Promise.resolve();
    });
    expect(mockListeners.size).toBe(0);
  });
});
