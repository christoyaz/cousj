// B38a client part 5 (04 §5.1, §5.2, §5.3; 08 L-1, L-5): the Start trip tap shares the driver's position only after
// start_trip, the readiness checks and start_live_session, listens for live.restart, and stops by itself at
// expires_at. Any refusal leaves the trip running without sharing. Ports mocked; no device run.
import type { RpcResult } from '@cousj/api-client';
import type { LiveSessionStarted } from '@cousj/schemas';
import {
  beginLiveSharing,
  clearLiveStop,
  endLiveSharing,
  liveSharingTripId,
  liveStopReason,
  subscribeLiveSharing,
  type LiveStartPorts,
  type LiveStopReason,
} from '../live-start';

// The real ports reach expo-location, expo-task-manager and Supabase; the module under test is given its own.
jest.mock('../live-task', () => ({ startLiveSharing: jest.fn(), stopLiveSharing: jest.fn() }));
jest.mock('../live-readiness', () => ({ checkLiveReadiness: jest.fn() }));
jest.mock('../live-restart', () => ({ watchLiveRestart: jest.fn() }));
jest.mock('../../../lib/supabase', () => ({ getSupabase: jest.fn() }));

const S1 = 'a3a00000-0000-4000-8000-000000000001';
const S2 = 'a3a00000-0000-4000-8000-000000000002';
const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const OTHER_TRIP = '7a1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const UID = '3c9d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const NOW = Date.parse('2026-12-18T07:30:00Z');
const started = (id: string, expiresAt = '2026-12-18T09:30:00+00:00'): LiveSessionStarted => ({
  sessionId: id,
  topic: `live:${id}`,
  expiresAt,
});
const ok = (data: LiveSessionStarted): RpcResult<LiveSessionStarted> => ({ data, error: null });
const refused = (code: string): RpcResult<LiveSessionStarted> => ({
  data: null,
  error: { code, params: {}, hint: null } as never,
});
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

interface Watch {
  stop: jest.Mock;
  hooks: {
    switched?: (s: LiveSessionStarted) => void;
    stopped?: () => void;
    ended?: (reason: 'expired' | 'ended') => void;
  };
}

function fake() {
  const calls: string[] = [];
  const state = {
    readiness: 'ready' as string,
    uid: UID as string | null,
    session: ok(started(S1)),
    shareError: undefined as Error | undefined,
  };
  const watches: Watch[] = [];
  const accounts: { stop: jest.Mock; onGone: () => void }[] = [];
  const ports: LiveStartPorts = {
    readiness: jest.fn(() => {
      calls.push('readiness');
      return Promise.resolve(state.readiness as never);
    }),
    userId: jest.fn(() => Promise.resolve(state.uid)),
    startSession: jest.fn(() => {
      calls.push('startSession');
      return Promise.resolve(state.session);
    }),
    startSharing: jest.fn((session) => {
      calls.push(`share:${session.sessionId}`);
      return state.shareError === undefined ? Promise.resolve() : Promise.reject(state.shareError);
    }),
    stopSharing: jest.fn(() => {
      calls.push('stopSharing');
      return Promise.resolve();
    }),
    watch: jest.fn((_uid, _trip, hooks) => {
      calls.push('watch');
      const w: Watch = { stop: jest.fn(), hooks };
      watches.push(w);
      return w;
    }),
    now: () => NOW,
    resetAuth: jest.fn(() => {
      calls.push('resetAuth');
      return Promise.resolve();
    }),
    watchAccount: jest.fn((onGone: () => void, userId: string) => {
      const w = { stop: jest.fn(), onGone, userId };
      accounts.push(w);
      return w;
    }),
  };
  return { ports, calls, state, watches, accounts };
}

beforeEach(async () => {
  jest.useFakeTimers();
  await endLiveSharing(TRIP);
  await endLiveSharing(OTHER_TRIP);
});
afterEach(() => {
  jest.useRealTimers();
});

describe('beginLiveSharing', () => {
  it('checks readiness, starts the session, shares on its topic, then listens for restarts', async () => {
    const f = fake();
    const out = await beginLiveSharing(TRIP, () => undefined, f.ports);
    expect(out).toEqual({ kind: 'sharing' });
    expect(f.calls).toEqual(['readiness', 'startSession', `share:${S1}`, 'watch']);
    expect(f.ports.startSharing).toHaveBeenCalledWith({ sessionId: S1, topic: `live:${S1}` });
    expect(f.ports.watch).toHaveBeenCalledWith(UID, TRIP, expect.any(Object));
  });

  it.each(['services_off', 'permission_denied', 'precise_required'])(
    'asks for no session when readiness says %s, and shares nothing',
    async (reason) => {
      const f = fake();
      f.state.readiness = reason;
      const out = await beginLiveSharing(TRIP, () => undefined, f.ports);
      expect(out).toEqual({ kind: 'not_shared', reason });
      expect(f.calls).toEqual(['readiness']);
    },
  );

  it('shares nothing without a consent, and says so', async () => {
    const f = fake();
    f.state.session = refused('live_consent_required');
    const out = await beginLiveSharing(TRIP, () => undefined, f.ports);
    expect(out).toEqual({ kind: 'not_shared', reason: 'consent_required' });
    expect(f.calls).toEqual(['readiness', 'startSession']);
  });

  it.each(['not_available', 'live_not_open_yet', 'network', 'unknown'])(
    'shares nothing when start_live_session fails with %s',
    async (code) => {
      const f = fake();
      f.state.session = refused(code);
      const out = await beginLiveSharing(TRIP, () => undefined, f.ports);
      expect(out).toEqual({ kind: 'not_shared', reason: 'unavailable' });
      expect(f.ports.startSharing).not.toHaveBeenCalled();
      expect(f.ports.watch).not.toHaveBeenCalled();
    },
  );

  it('shares nothing without a signed-in user id, since a restart could never be heard', async () => {
    const f = fake();
    f.state.uid = null;
    const out = await beginLiveSharing(TRIP, () => undefined, f.ports);
    expect(out).toEqual({ kind: 'not_shared', reason: 'unavailable' });
    expect(f.ports.startSharing).not.toHaveBeenCalled();
  });

  it('shares nothing for a user id that is not a lowercase UUID, since no restart could be heard', async () => {
    const f = fake();
    f.state.uid = UID.toUpperCase();
    const out = await beginLiveSharing(TRIP, () => undefined, f.ports);
    expect(out).toEqual({ kind: 'not_shared', reason: 'unavailable' });
    expect(f.ports.startSharing).not.toHaveBeenCalled();
  });

  it('shares nothing when the session is already past its end', async () => {
    const f = fake();
    f.state.session = ok(started(S1, '2026-12-18T07:29:00+00:00'));
    const out = await beginLiveSharing(TRIP, () => undefined, f.ports);
    expect(out).toEqual({ kind: 'not_shared', reason: 'unavailable' });
    expect(f.ports.startSharing).not.toHaveBeenCalled();
  });

  it('listens for nothing when the task could not start, and stops what it began', async () => {
    const f = fake();
    f.state.shareError = new Error('boom');
    const out = await beginLiveSharing(TRIP, () => undefined, f.ports);
    expect(out).toEqual({ kind: 'not_shared', reason: 'unavailable' });
    expect(f.ports.watch).not.toHaveBeenCalled();
    expect(f.ports.stopSharing).toHaveBeenCalled();
  });

  it('never rejects, whatever a port throws', async () => {
    const f = fake();
    (f.ports.readiness as jest.Mock).mockRejectedValue(new Error('x'));
    await expect(beginLiveSharing(TRIP, () => undefined, f.ports)).resolves.toEqual({
      kind: 'not_shared',
      reason: 'unavailable',
    });
  });

  it('a second begin ends the first one (its watcher is left, its sharing stopped) before it starts', async () => {
    const f = fake();
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    await beginLiveSharing(OTHER_TRIP, () => undefined, f.ports);
    expect(f.watches[0]?.stop).toHaveBeenCalledTimes(1);
    expect(f.calls.slice(4)).toEqual([
      'stopSharing',
      'readiness',
      'startSession',
      `share:${S1}`,
      'watch',
    ]);
  });
});

describe('an end or a newer begin while one is still starting', () => {
  const deferred = <T>() => {
    let resolve!: (value: T) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };

  it('starts nothing when the trip ends while start_live_session is still answering', async () => {
    const f = fake();
    const answer = deferred<RpcResult<LiveSessionStarted>>();
    (f.ports.startSession as jest.Mock).mockReturnValue(answer.promise);
    const begun = beginLiveSharing(TRIP, () => undefined, f.ports);
    await flush();
    await endLiveSharing(TRIP, f.ports);
    answer.resolve(ok(started(S1)));
    expect(await begun).toEqual({ kind: 'superseded' });
    expect(f.ports.startSharing).not.toHaveBeenCalled();
    expect(f.ports.watch).not.toHaveBeenCalled();
  });

  it('stops the task when the trip ends while it is starting, and listens for nothing', async () => {
    const f = fake();
    const sharing = deferred<void>();
    (f.ports.startSharing as jest.Mock).mockReturnValue(sharing.promise);
    const begun = beginLiveSharing(TRIP, () => undefined, f.ports);
    await flush();
    await endLiveSharing(TRIP, f.ports);
    expect(f.ports.stopSharing).toHaveBeenCalledTimes(1);
    sharing.resolve();
    expect(await begun).toEqual({ kind: 'superseded' });
    expect(f.ports.watch).not.toHaveBeenCalled();
  });

  it('a newer begin stops the task of the older one still starting, so a newer failure leaves none running', async () => {
    const f = fake();
    const sharing = deferred<void>();
    (f.ports.startSharing as jest.Mock).mockReturnValueOnce(sharing.promise);
    const older = beginLiveSharing(TRIP, () => undefined, f.ports);
    await flush();
    f.state.session = refused('live_consent_required');
    const newer = await beginLiveSharing(TRIP, () => undefined, f.ports);
    expect(newer).toEqual({ kind: 'not_shared', reason: 'consent_required' });
    expect(f.ports.stopSharing).toHaveBeenCalledTimes(1);
    sharing.resolve();
    expect(await older).toEqual({ kind: 'superseded' });
    expect(f.ports.watch).not.toHaveBeenCalled();
  });

  it("a late failure of the older start never stops the newer begin's task", async () => {
    const f = fake();
    const sharing = deferred<void>();
    (f.ports.startSharing as jest.Mock).mockReturnValueOnce(sharing.promise);
    const older = beginLiveSharing(TRIP, () => undefined, f.ports);
    await flush();
    expect(await beginLiveSharing(TRIP, () => undefined, f.ports)).toEqual({ kind: 'sharing' });
    const stopsBefore = (f.ports.stopSharing as jest.Mock).mock.calls.length;
    sharing.reject(new Error('native start failed'));
    expect(await older).toEqual({ kind: 'superseded' });
    expect((f.ports.stopSharing as jest.Mock).mock.calls.length).toBe(stopsBefore);
  });

  it('asks for no session when the trip ends while the user id is being read', async () => {
    const f = fake();
    const uid = deferred<string | null>();
    (f.ports.userId as jest.Mock).mockReturnValue(uid.promise);
    const begun = beginLiveSharing(TRIP, () => undefined, f.ports);
    await flush();
    await endLiveSharing(TRIP, f.ports);
    uid.resolve(UID);
    expect(await begun).toEqual({ kind: 'superseded' });
    expect(f.ports.startSession).not.toHaveBeenCalled();
  });

  it('two begins while the old sharing is still being stopped: only the last one shares, and nothing leaks', async () => {
    const f = fake();
    await beginLiveSharing(TRIP, () => undefined, f.ports); // one is running
    const slow = deferred<void>();
    (f.ports.stopSharing as jest.Mock).mockReturnValue(slow.promise);
    const first = beginLiveSharing(TRIP, () => undefined, f.ports);
    const second = beginLiveSharing(TRIP, () => undefined, f.ports);
    slow.resolve();
    expect(await first).toEqual({ kind: 'superseded' });
    expect(await second).toEqual({ kind: 'sharing' });
    expect(f.watches).toHaveLength(2); // the running one and the last begin's
    expect(f.watches[0]?.stop).toHaveBeenCalledTimes(1);
    expect(f.watches[1]?.stop).not.toHaveBeenCalled();
  });

  it('an end for the trip while the old sharing is still being stopped starts nothing', async () => {
    const f = fake();
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    const slow = deferred<void>();
    (f.ports.stopSharing as jest.Mock).mockReturnValue(slow.promise);
    const begun = beginLiveSharing(TRIP, () => undefined, f.ports);
    const ended = endLiveSharing(TRIP, f.ports); // its stop waits for the slow one, as the begin's does
    slow.resolve();
    await ended;
    expect(await begun).toEqual({ kind: 'superseded' });
    expect(f.ports.startSession).toHaveBeenCalledTimes(1); // only the first begin's
  });

  it("leaves another trip's start alone", async () => {
    const f = fake();
    const answer = deferred<RpcResult<LiveSessionStarted>>();
    (f.ports.startSession as jest.Mock).mockReturnValue(answer.promise);
    const begun = beginLiveSharing(TRIP, () => undefined, f.ports);
    await flush();
    await endLiveSharing(OTHER_TRIP, f.ports);
    answer.resolve(ok(started(S1)));
    expect(await begun).toEqual({ kind: 'sharing' });
  });
});

describe('the end of a session', () => {
  it('stops sharing at expires_at, tells the driver once, and leaves the topic', async () => {
    const f = fake();
    const stopped: LiveStopReason[] = [];
    await beginLiveSharing(TRIP, (reason) => stopped.push(reason), f.ports);
    jest.advanceTimersByTime(2 * 3_600_000 - 1);
    await flush();
    expect(stopped).toEqual([]);
    jest.advanceTimersByTime(1);
    await flush();
    expect(stopped).toEqual(['expired']);
    expect(f.ports.stopSharing).toHaveBeenCalled();
    expect(f.watches[0]?.stop).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(10 * 3_600_000);
    await flush();
    expect(stopped).toEqual(['expired']);
  });

  it('moves the deadline to the new session after a restart switched the topic', async () => {
    const f = fake();
    const stopped: LiveStopReason[] = [];
    await beginLiveSharing(TRIP, (reason) => stopped.push(reason), f.ports);
    f.watches[0]?.hooks.switched?.(started(S2, '2026-12-18T10:30:00+00:00'));
    jest.advanceTimersByTime(2 * 3_600_000);
    await flush();
    expect(stopped).toEqual([]);
    jest.advanceTimersByTime(3_600_000);
    await flush();
    expect(stopped).toEqual(['expired']);
  });

  it('tells the driver, and leaves the topic, when a restart failed and stopped the task', async () => {
    const f = fake();
    const stopped: LiveStopReason[] = [];
    await beginLiveSharing(TRIP, (reason) => stopped.push(reason), f.ports);
    f.watches[0]?.hooks.stopped?.();
    await flush();
    expect(stopped).toEqual(['restart_failed']);
    expect(f.watches[0]?.stop).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(10 * 3_600_000);
    await flush();
    expect(stopped).toEqual(['restart_failed']);
  });

  it.each(['ended', 'expired'] as const)(
    'tells the driver, and leaves the topic, when the session check found the session over (%s)',
    async (reason) => {
      const f = fake();
      const stopped: LiveStopReason[] = [];
      await beginLiveSharing(TRIP, (r) => stopped.push(r), f.ports);
      f.watches[0]?.hooks.ended?.(reason);
      await flush();
      expect(stopped).toEqual([reason]);
      expect(f.watches[0]?.stop).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(10 * 3_600_000);
      await flush();
      expect(stopped).toEqual([reason]);
    },
  );

  it('endLiveSharing stops it quietly for its own trip only, and twice is harmless', async () => {
    const f = fake();
    const stopped: LiveStopReason[] = [];
    await beginLiveSharing(TRIP, (reason) => stopped.push(reason), f.ports);
    await endLiveSharing(OTHER_TRIP, f.ports);
    expect(f.watches[0]?.stop).not.toHaveBeenCalled();
    await endLiveSharing(TRIP, f.ports);
    await endLiveSharing(TRIP, f.ports);
    expect(f.watches[0]?.stop).toHaveBeenCalledTimes(1);
    expect(f.ports.stopSharing).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(10 * 3_600_000);
    await flush();
    expect(stopped).toEqual([]);
  });

  it('a restart event after the sharing ended changes nothing', async () => {
    const f = fake();
    const stopped: LiveStopReason[] = [];
    await beginLiveSharing(TRIP, (reason) => stopped.push(reason), f.ports);
    await endLiveSharing(TRIP, f.ports);
    f.watches[0]?.hooks.switched?.(started(S2));
    f.watches[0]?.hooks.stopped?.();
    f.watches[0]?.hooks.ended?.('ended');
    jest.advanceTimersByTime(10 * 3_600_000);
    await flush();
    expect(stopped).toEqual([]);
  });
});

describe('what a screen reads: the trip shared now, and why it stopped by itself', () => {
  it('names the trip while it starts and while it shares, and none after an end', async () => {
    const f = fake();
    expect(liveSharingTripId()).toBeUndefined();
    const begun = beginLiveSharing(TRIP, () => undefined, f.ports);
    expect(liveSharingTripId()).toBe(TRIP);
    await begun;
    expect(liveSharingTripId()).toBe(TRIP);
    await endLiveSharing(TRIP, f.ports);
    expect(liveSharingTripId()).toBeUndefined();
  });

  it('tells a subscriber each change, and nothing after it left', async () => {
    const f = fake();
    const seen: Array<string | undefined> = [];
    const leave = subscribeLiveSharing(() => seen.push(liveSharingTripId()));
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    expect(seen).toContain(TRIP);
    await endLiveSharing(TRIP, f.ports);
    expect(seen[seen.length - 1]).toBeUndefined();
    leave();
    const before = seen.length;
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    expect(seen).toHaveLength(before);
  });

  it.each([
    ['the time limit', 'expired'],
    ['a failed restart', 'restart_failed'],
    ['an ended session', 'ended'],
  ] as const)(
    'keeps the stop by %s for the trip, though the screen that began it is gone',
    async (_name, reason) => {
      const f = fake();
      await beginLiveSharing(TRIP, () => undefined, f.ports); // a caller that no longer listens
      if (reason === 'expired') jest.advanceTimersByTime(2 * 3_600_000);
      else if (reason === 'restart_failed') f.watches[0]?.hooks.stopped?.();
      else f.watches[0]?.hooks.ended?.('ended');
      await flush();
      expect(liveStopReason(TRIP)).toBe(reason);
      expect(liveStopReason(OTHER_TRIP)).toBeUndefined();
      expect(liveSharingTripId()).toBeUndefined();
    },
  );

  it('a quiet end for the trip (it is over) forgets its stop, even when nothing runs', async () => {
    const f = fake();
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    jest.advanceTimersByTime(2 * 3_600_000);
    await flush();
    expect(liveStopReason(TRIP)).toBe('expired');
    await endLiveSharing(OTHER_TRIP, f.ports);
    expect(liveStopReason(TRIP)).toBe('expired');
    await endLiveSharing(TRIP, f.ports);
    expect(liveStopReason(TRIP)).toBeUndefined();
  });

  it('forgets the stop when it is cleared, and when a new begin starts', async () => {
    const f = fake();
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    f.watches[0]?.hooks.ended?.('ended');
    await flush();
    clearLiveStop(OTHER_TRIP);
    expect(liveStopReason(TRIP)).toBe('ended');
    clearLiveStop(TRIP);
    expect(liveStopReason(TRIP)).toBeUndefined();
    f.watches[0]?.hooks.ended?.('ended'); // an old watcher: nothing
    await flush();
    expect(liveStopReason(TRIP)).toBeUndefined();

    await beginLiveSharing(TRIP, () => undefined, f.ports);
    f.watches[1]?.hooks.ended?.('expired');
    await flush();
    expect(liveStopReason(TRIP)).toBe('expired');
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    expect(liveStopReason(TRIP)).toBeUndefined();
  });
});

describe('the realtime socket after an end (04 §5.3)', () => {
  const tail = (calls: string[]) => calls.slice(-2);

  it('gets the session token back once the task stopped, when the time limit ended it', async () => {
    const f = fake();
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    jest.advanceTimersByTime(2 * 3_600_000);
    await flush();
    expect(f.ports.resetAuth).toHaveBeenCalledTimes(1);
    expect(tail(f.calls)).toEqual(['stopSharing', 'resetAuth']);
  });

  it('gets it back after a failed restart, an ended session and the trip being over', async () => {
    const f = fake();
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    f.watches[0]?.hooks.stopped?.();
    await flush();
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    f.watches[1]?.hooks.ended?.('ended');
    await flush();
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    await endLiveSharing(TRIP, f.ports);
    expect(f.ports.resetAuth).toHaveBeenCalledTimes(3);
  });

  it("is not asked when nothing ran, and not by another trip's end", async () => {
    const f = fake();
    await endLiveSharing(TRIP, f.ports);
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    await endLiveSharing(OTHER_TRIP, f.ports);
    expect(f.ports.resetAuth).not.toHaveBeenCalled();
  });

  it('is left alone when a newer begin took over while the task was stopping', async () => {
    const f = fake();
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    let release: () => void = () => undefined;
    (f.ports.stopSharing as jest.Mock).mockImplementationOnce(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    const ended = endLiveSharing(TRIP, f.ports);
    await flush();
    void beginLiveSharing(TRIP, () => undefined, f.ports);
    release();
    await ended;
    await flush();
    expect(f.ports.resetAuth).not.toHaveBeenCalled();
  });

  it('a refused reset never reaches the caller, and the driver is still told', async () => {
    const f = fake();
    (f.ports.resetAuth as jest.Mock).mockRejectedValueOnce(new Error('token refused'));
    const stopped: LiveStopReason[] = [];
    await beginLiveSharing(TRIP, (reason) => stopped.push(reason), f.ports);
    jest.advanceTimersByTime(2 * 3_600_000);
    await flush();
    expect(stopped).toEqual(['expired']);
  });
});

describe('sign-out and the signed-in account (08 L-2, §5.7)', () => {
  it('watches the account while sharing, and lets that watch go when the trip ends', async () => {
    const f = fake();
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    expect(f.accounts).toHaveLength(1);
    expect(f.accounts[0]?.stop).not.toHaveBeenCalled();
    await endLiveSharing(TRIP, f.ports);
    expect(f.accounts[0]?.stop).toHaveBeenCalledTimes(1);
  });

  it('the account going away stops the task, quietly: no notice, no onStopped, nothing shared for the trip', async () => {
    const f = fake();
    const stopped = jest.fn();
    await beginLiveSharing(TRIP, stopped, f.ports);
    expect(liveSharingTripId()).toBe(TRIP);
    f.accounts[0]?.onGone();
    await flush();
    expect(f.ports.stopSharing).toHaveBeenCalledTimes(1);
    expect(f.watches[0]?.stop).toHaveBeenCalledTimes(1);
    expect(f.accounts[0]?.stop).toHaveBeenCalledTimes(1);
    expect(liveSharingTripId()).toBeUndefined();
    expect(liveStopReason(TRIP)).toBeUndefined();
    expect(stopped).not.toHaveBeenCalled();
  });

  it("an old begin's account watch cannot end a newer begin", async () => {
    const f = fake();
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    const old = f.accounts[0];
    f.state.session = ok(started(S2));
    await beginLiveSharing(OTHER_TRIP, () => undefined, f.ports);
    expect(old?.stop).toHaveBeenCalledTimes(1);
    old?.onGone();
    await flush();
    expect(liveSharingTripId()).toBe(OTHER_TRIP);
  });

  it("no account port, no watch: the other tests' ports are unchanged", async () => {
    const f = fake();
    const without: LiveStartPorts = { ...f.ports };
    delete without.watchAccount;
    await expect(beginLiveSharing(TRIP, () => undefined, without)).resolves.toEqual({
      kind: 'sharing',
    });
  });
});

describe('the account watch holds to the member who started sharing', () => {
  it('is given the signed-in member id the begin read', async () => {
    const f = fake();
    await beginLiveSharing(TRIP, () => undefined, f.ports);
    expect(f.ports.watchAccount).toHaveBeenCalledWith(expect.any(Function), UID);
  });
});
