// B38a client part 6 (02 §7.2; 05 §8; 08 L-5): the live.ended the database sends on the session's topic, for every
// end the app does not run itself (a block, a sanction, the kill switch, the cap job, a roster change). A roster
// change also sends live.restart to the driver; the two events have no fixed order, so a live.ended waits a short
// while for its live.restart before the sharing stops. Ports mocked; no device run.
import type { LiveSessionCheck, LiveSessionStarted } from '@cousj/schemas';
import { watchLiveRestart, type LiveRestartPorts } from '../live-restart';

const S1 = 'a3a00000-0000-4000-8000-000000000001';
const S2 = 'a3a00000-0000-4000-8000-000000000002';
const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const UID = '3c9d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const GRACE = 5_000;
const started = (id: string): LiveSessionStarted => ({
  sessionId: id,
  topic: `live:${id}`,
  expiresAt: '2026-12-19T09:30:00+00:00',
});
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

function setup(first = S1) {
  const calls: string[] = [];
  const state = {
    current: first as string | undefined,
    stopError: undefined as Error | undefined,
    check: null as LiveSessionCheck | null,
    startGate: undefined as Promise<void> | undefined,
  };
  const next: Array<LiveSessionStarted | null> = [];
  let endedHandler: ((sessionId: string) => void) | undefined;
  let restartHandler: ((r: { sessionId: string }) => void) | undefined;
  let joinedHandler: (() => void) | undefined;
  const unsubscribeEnded = jest.fn(() => {
    endedHandler = undefined;
  });
  const unsubscribeRestart = jest.fn();
  const hookEnded = jest.fn();
  const ports: LiveRestartPorts = {
    currentSessionId: () => state.current,
    readSession: jest.fn(() => Promise.resolve(state.check)),
    start: jest.fn(async () => {
      calls.push('start');
      if (state.startGate !== undefined) await state.startGate;
      return next.shift() ?? null;
    }),
    switchTopic: jest.fn((session) => {
      calls.push(`switch:${session.sessionId}`);
      state.current = session.sessionId;
      return Promise.resolve();
    }),
    stop: jest.fn(() => {
      calls.push('stop');
      state.current = undefined;
      return state.stopError === undefined ? Promise.resolve() : Promise.reject(state.stopError);
    }),
    subscribeEnded: (handler) => {
      endedHandler = handler;
      return unsubscribeEnded;
    },
    endedGraceMs: GRACE,
    ended: hookEnded,
  };
  const watch = watchLiveRestart(
    UID,
    TRIP,
    {
      subscribe: (_userId, handlers) => {
        restartHandler = (r) => handlers.onRestart(r);
        joinedHandler = () => handlers.onJoined();
        return { unsubscribe: unsubscribeRestart };
      },
      ports,
    },
    {},
  );
  return {
    calls,
    state,
    next,
    watch,
    hookEnded,
    unsubscribeEnded,
    ended: (id: string) => endedHandler?.(id),
    restart: (id: string) => restartHandler?.({ sessionId: id }),
    joined: () => joinedHandler?.(),
  };
}

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('live.ended on the session the task shares on', () => {
  it('stops the task and tells the driver once the wait has passed with no live.restart', async () => {
    const w = setup();
    w.ended(S1);
    await flush();
    expect(w.calls).toEqual([]); // not at once: a live.restart may follow
    jest.advanceTimersByTime(GRACE);
    await flush();
    expect(w.calls).toEqual(['stop']);
    expect(w.hookEnded).toHaveBeenCalledTimes(1);
    expect(w.hookEnded).toHaveBeenCalledWith('ended');
  });

  it('leaves the restart to run when its live.restart arrives within the wait', async () => {
    const w = setup();
    w.next.push(started(S2));
    w.ended(S1);
    w.restart(S1);
    await flush();
    jest.advanceTimersByTime(GRACE * 2);
    await flush();
    expect(w.calls).toEqual(['start', `switch:${S2}`]);
    expect(w.hookEnded).not.toHaveBeenCalled();
  });

  it('does not stop when the live.restart came first', async () => {
    const w = setup();
    w.next.push(started(S2));
    w.restart(S1);
    await flush();
    w.ended(S1);
    jest.advanceTimersByTime(GRACE * 2);
    await flush();
    expect(w.calls).toEqual(['start', `switch:${S2}`]);
    expect(w.hookEnded).not.toHaveBeenCalled();
  });

  it('still stops through the restart path when that restart fails, and tells the driver once', async () => {
    const w = setup();
    w.next.push(null); // start answers nothing
    w.ended(S1);
    w.restart(S1);
    await flush();
    jest.advanceTimersByTime(GRACE * 2);
    await flush();
    expect(w.calls).toEqual(['start', 'stop']);
    expect(w.hookEnded).not.toHaveBeenCalled(); // `stopped` is the restart's own hook, not this one
  });

  it('ignores an end for a session the task is not on (an old one, or none)', async () => {
    const w = setup(S2);
    w.ended(S1);
    jest.advanceTimersByTime(GRACE * 2);
    await flush();
    expect(w.calls).toEqual([]);
    w.state.current = undefined;
    w.ended(S2);
    jest.advanceTimersByTime(GRACE * 2);
    await flush();
    expect(w.calls).toEqual([]);
    expect(w.hookEnded).not.toHaveBeenCalled();
  });

  it('compares ids without regard to case', async () => {
    const w = setup();
    w.ended(S1.toUpperCase());
    jest.advanceTimersByTime(GRACE);
    await flush();
    expect(w.calls).toEqual(['stop']);
  });

  it('does not stop a task that moved to another session during the wait', async () => {
    const w = setup();
    w.ended(S1);
    w.state.current = S2; // a restart (or a new start) moved it
    jest.advanceTimersByTime(GRACE);
    await flush();
    expect(w.calls).toEqual([]);
    expect(w.hookEnded).not.toHaveBeenCalled();
  });

  it('stops only once for a repeated live.ended', async () => {
    const w = setup();
    w.ended(S1);
    w.ended(S1);
    jest.advanceTimersByTime(GRACE * 2);
    await flush();
    expect(w.calls).toEqual(['stop']);
    expect(w.hookEnded).toHaveBeenCalledTimes(1);
  });

  it('does nothing after the watcher stopped, and gives its listener back', async () => {
    const w = setup();
    w.ended(S1);
    expect(jest.getTimerCount()).toBe(1);
    w.watch.stop();
    expect(jest.getTimerCount()).toBe(0); // the wait is given back, not left to fire
    expect(w.unsubscribeEnded).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(GRACE * 2);
    await flush();
    expect(w.calls).toEqual([]);
    expect(w.hookEnded).not.toHaveBeenCalled();
  });

  it('never rejects and still tells the driver when the stop itself fails', async () => {
    const w = setup();
    w.state.stopError = new Error('native');
    w.ended(S1);
    jest.advanceTimersByTime(GRACE);
    await flush();
    expect(w.hookEnded).toHaveBeenCalledWith('ended');
  });

  it('does not cut a restart the check on a rejoin runs, however long its start takes', async () => {
    const w = setup();
    let release: () => void = () => undefined;
    w.state.startGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    w.state.check = {
      status: 'ended',
      sessionId: S1,
      expiresAt: '2099-01-01T00:00:00+00:00',
      endReason: 'roster_changed',
    };
    w.next.push(started(S2));
    w.ended(S1); // live.ended came on the live: topic; live.restart was lost with the user: channel
    w.joined(); // the user: topic rejoined and the row says roster_changed: the restart runs
    await flush();
    jest.advanceTimersByTime(GRACE * 2); // the start is still running
    await flush();
    expect(w.calls).toEqual(['start']);
    release();
    await flush();
    expect(w.calls).toEqual(['start', `switch:${S2}`]);
    expect(w.hookEnded).not.toHaveBeenCalled();
  });

  it('does not leave an unhandled rejection when the hook of the driver throws', async () => {
    const w = setup();
    w.hookEnded.mockImplementation(() => {
      throw new Error('hook');
    });
    const seen: unknown[] = [];
    const onRejection = (reason: unknown) => seen.push(reason);
    process.on('unhandledRejection', onRejection);
    w.ended(S1);
    jest.advanceTimersByTime(GRACE);
    await flush();
    jest.useRealTimers();
    await new Promise((resolve) => setImmediate(resolve));
    process.off('unhandledRejection', onRejection);
    expect(w.calls).toEqual(['stop']);
    expect(seen).toEqual([]);
  });
});
