// B38a, sign-out stops the driver's sharing (08 L-2 foreground use, §5.7 sign-out, §5.8 session end; 03 §3.16): the
// watcher tells when the signed-in account is gone: a SIGNED_OUT (the button, an expired or refused refresh, a ban's
// refused refresh) or a session that is no longer stored (the app removes one itself without an event, #209).
// The auth client is faked; no device run.
import { watchSignedIn, type AccountSource } from '../live-account';

const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

function fake(session: unknown = { user: { id: 'u' } }) {
  const state = {
    session,
    error: null as unknown,
    rejects: false,
    listener: undefined as ((e: string) => void) | undefined,
  };
  const unsubscribe = jest.fn();
  const source: AccountSource = {
    onAuthStateChange: jest.fn((cb: (event: string) => void) => {
      state.listener = cb;
      return { data: { subscription: { unsubscribe } } };
    }),
    getSession: jest.fn(() =>
      state.rejects
        ? Promise.reject(new Error('store unreadable'))
        : Promise.resolve({ data: { session: state.session }, error: state.error }),
    ),
  };
  return { source, state, unsubscribe };
}

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('watchSignedIn', () => {
  it('tells once when auth-js emits SIGNED_OUT, and ignores every other event', async () => {
    const f = fake();
    const gone = jest.fn();
    watchSignedIn(gone, () => f.source);
    await flush();
    for (const event of ['TOKEN_REFRESHED', 'USER_UPDATED', 'INITIAL_SESSION', 'SIGNED_IN'])
      f.state.listener?.(event);
    expect(gone).not.toHaveBeenCalled();
    f.state.listener?.('SIGNED_OUT');
    f.state.listener?.('SIGNED_OUT');
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('tells when no session is stored any more, at the first look and then every 20 s', async () => {
    const f = fake(null);
    const gone = jest.fn();
    watchSignedIn(gone, () => f.source);
    await flush();
    expect(gone).not.toHaveBeenCalled(); // a clean empty answer is confirmed a second later
    await jest.advanceTimersByTimeAsync(1_100);
    expect(gone).toHaveBeenCalledTimes(1); // the first look: signed out between the tap and now

    const g = fake();
    const gone2 = jest.fn();
    watchSignedIn(gone2, () => g.source);
    await flush();
    expect(gone2).not.toHaveBeenCalled();
    g.state.session = null; // the app removed the stored session itself: auth-js emits nothing (#209)
    await jest.advanceTimersByTimeAsync(19_000);
    expect(gone2).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(3_000);
    expect(gone2).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(gone2).toHaveBeenCalledTimes(1); // once, then it watches nothing
  });

  it('does not end sharing because the store could not be read', async () => {
    const f = fake();
    f.state.rejects = true;
    const gone = jest.fn();
    watchSignedIn(gone, () => f.source);
    await jest.advanceTimersByTimeAsync(100_000);
    expect(gone).not.toHaveBeenCalled();
  });

  it('stop() unsubscribes, clears the timer, and a late answer or event tells nothing', async () => {
    const f = fake(null);
    const gone = jest.fn();
    const watch = watchSignedIn(gone, () => f.source);
    watch.stop(); // before the first look answered
    await flush();
    f.state.listener?.('SIGNED_OUT');
    await jest.advanceTimersByTimeAsync(100_000);
    expect(gone).not.toHaveBeenCalled();
    expect(f.unsubscribe).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
    watch.stop(); // twice is safe
    expect(f.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('a source that throws leaves sharing alone and watching nothing', async () => {
    const gone = jest.fn();
    const watch = watchSignedIn(gone, () => {
      throw new Error('no client yet');
    });
    await jest.advanceTimersByTimeAsync(100_000);
    expect(gone).not.toHaveBeenCalled();
    watch.stop();
  });

  it('does not end sharing when the session is empty with an error: a refresh that could not reach GoTrue keeps it', async () => {
    const f = fake(null);
    f.state.error = new Error('AuthRetryableFetchError'); // token expired, network gone: auth-js answers null + error
    const gone = jest.fn();
    watchSignedIn(gone, () => f.source);
    await jest.advanceTimersByTimeAsync(100_000);
    expect(gone).not.toHaveBeenCalled();
  });

  it("does not end sharing on one empty read between a refreshed session's key and its blob", async () => {
    const f = fake(null);
    const gone = jest.fn();
    watchSignedIn(gone, () => f.source);
    await flush();
    f.state.session = { user: { id: 'u' } }; // the second look, a second later, finds it
    await jest.advanceTimersByTimeAsync(1_100);
    expect(gone).not.toHaveBeenCalled();
    f.state.session = null; // and a lasting removal is still found at a later look
    await jest.advanceTimersByTimeAsync(25_000);
    expect(gone).toHaveBeenCalledTimes(1);
  });
});
