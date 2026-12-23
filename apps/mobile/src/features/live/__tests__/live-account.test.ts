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
    listener: undefined as ((e: string, session?: unknown) => void) | undefined,
  };
  const unsubscribe = jest.fn();
  const source: AccountSource = {
    onAuthStateChange: jest.fn((cb: (event: string, session?: unknown) => void) => {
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

describe('watchSignedIn for one account (a different member signing in is not the member who shares)', () => {
  const other = { user: { id: 'v' } };

  it('ends sharing when an auth event brings a session of another account', async () => {
    for (const event of ['SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED', 'INITIAL_SESSION']) {
      const f = fake();
      const gone = jest.fn();
      watchSignedIn(gone, () => f.source, 'u');
      await flush();
      f.state.listener?.(event, { user: { id: 'u' } }); // the same account: nothing
      f.state.listener?.(event, null); // no session in the event: not a reason
      f.state.listener?.(event); // none given at all
      expect(gone).not.toHaveBeenCalled();
      f.state.listener?.(event, other);
      expect(gone).toHaveBeenCalledTimes(1);
    }
  });

  it('ends sharing when a look finds another account stored, with no event in between', async () => {
    const f = fake();
    const gone = jest.fn();
    watchSignedIn(gone, () => f.source, 'u');
    await flush();
    f.state.session = other; // removed without an event, then the next member signed in within 20 s
    await jest.advanceTimersByTimeAsync(21_000);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('keeps sharing for the same account, and for a session it cannot read an id from', async () => {
    const f = fake();
    const gone = jest.fn();
    watchSignedIn(gone, () => f.source, 'u');
    await flush();
    f.state.session = { user: {} };
    await jest.advanceTimersByTimeAsync(100_000);
    f.state.session = { user: { id: 'u' } };
    await jest.advanceTimersByTimeAsync(100_000);
    expect(gone).not.toHaveBeenCalled();
  });

  it('without an account to hold to, other sessions are not a reason (the earlier behaviour)', async () => {
    const f = fake();
    const gone = jest.fn();
    watchSignedIn(gone, () => f.source);
    await flush();
    f.state.listener?.('SIGNED_IN', other);
    f.state.session = other;
    await jest.advanceTimersByTimeAsync(100_000);
    expect(gone).not.toHaveBeenCalled();
  });

  it('ends sharing when the confirming look, a second after an empty one, finds another account', async () => {
    const f = fake(null);
    const gone = jest.fn();
    watchSignedIn(gone, () => f.source, 'u');
    await flush();
    f.state.session = other;
    await jest.advanceTimersByTimeAsync(1_100);
    expect(gone).toHaveBeenCalledTimes(1);
  });
});
