// B38a client part 4 (04 §5.2; 08 L-6): after a roster change the server ends the session and tells the driver's
// app (live.restart); the app starts a session on a new topic and switches the running task to it. A switch that
// fails leaves the old channel on an ended session, so any failure stops sharing. Ports mocked; no device run.
import type { LiveSessionCheck, LiveSessionStarted } from '@cousj/schemas';
import { createLiveRestart, watchLiveRestart, type LiveRestartPorts } from '../live-restart';

const S1 = 'a3a00000-0000-4000-8000-000000000001';
const S2 = 'a3a00000-0000-4000-8000-000000000002';
const S3 = 'a3a00000-0000-4000-8000-000000000003';
const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const UID = '3c9d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const started = (id: string): LiveSessionStarted => ({
  sessionId: id,
  topic: `live:${id}`,
  expiresAt: '2026-12-19T09:30:00+00:00',
});
const NOW = Date.parse('2026-12-18T07:30:00Z');
const LATER = '2026-12-18T09:30:00+00:00';
const active = (id: string, expiresAt = LATER): LiveSessionCheck => ({
  status: 'active',
  sessionId: id,
  expiresAt,
});
const ended = (id: string, endReason: string, expiresAt = LATER): LiveSessionCheck => ({
  status: 'ended',
  sessionId: id,
  expiresAt,
  endReason,
});
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

/** Ports that behave like the task: a switch moves the current session, a stop clears it. */
function fake(first = S1) {
  const calls: string[] = [];
  const next: Array<LiveSessionStarted | null | Error> = [];
  const state = {
    current: first as string | undefined,
    switchError: undefined as Error | undefined,
    stopError: undefined as Error | undefined,
    check: null as LiveSessionCheck | 'fault' | Error | null,
  };
  const reads: string[] = [];
  const ports: LiveRestartPorts = {
    currentSessionId: () => state.current,
    readSession: jest.fn((id: string) => {
      reads.push(id);
      if (state.check instanceof Error) return Promise.reject(state.check);
      if (state.check === 'fault') return Promise.resolve(null);
      return Promise.resolve(state.check ?? active(id));
    }),
    now: () => NOW,
    start: jest.fn(() => {
      calls.push('start');
      const answer = next.shift();
      if (answer instanceof Error) return Promise.reject(answer);
      return Promise.resolve(answer ?? null);
    }),
    switchTopic: jest.fn((session) => {
      calls.push(`switch:${session.sessionId}`);
      if (state.switchError !== undefined) return Promise.reject(state.switchError);
      state.current = session.sessionId;
      return Promise.resolve();
    }),
    stop: jest.fn(() => {
      calls.push('stop');
      state.current = undefined;
      return state.stopError === undefined ? Promise.resolve() : Promise.reject(state.stopError);
    }),
  };
  return { ports, calls, next, state, reads };
}

describe('createLiveRestart', () => {
  it('starts a session and switches the task to its topic, and stops nothing', async () => {
    const f = fake();
    f.next.push(started(S2));
    await createLiveRestart(f.ports)({ sessionId: S1 });
    expect(f.calls).toEqual(['start', `switch:${S2}`]);
    expect(f.ports.switchTopic).toHaveBeenCalledWith({ sessionId: S2, topic: `live:${S2}` });
  });

  it('ignores a restart for a session the task is no longer on', async () => {
    const f = fake(S2);
    await createLiveRestart(f.ports)({ sessionId: S1 });
    expect(f.calls).toEqual([]);
  });

  it('starts nothing when no sharing runs (a restart must never begin a session by itself)', async () => {
    const f = fake();
    f.state.current = undefined;
    await createLiveRestart(f.ports)({ sessionId: S1 });
    expect(f.calls).toEqual([]);
  });

  it('stops sharing when the new session cannot be started', async () => {
    const f = fake();
    f.next.push(null);
    await createLiveRestart(f.ports)({ sessionId: S1 });
    expect(f.calls).toEqual(['start', 'stop']);
  });

  it('stops sharing when the start throws', async () => {
    const f = fake();
    f.next.push(new Error('network'));
    await createLiveRestart(f.ports)({ sessionId: S1 });
    expect(f.calls).toEqual(['start', 'stop']);
  });

  it('stops sharing when the switch is rejected, and does not start a second time', async () => {
    const f = fake();
    f.next.push(started(S2));
    f.state.switchError = new Error('live_join_failed');
    await createLiveRestart(f.ports)({ sessionId: S1 });
    expect(f.calls).toEqual(['start', `switch:${S2}`, 'stop']);
  });

  it('never rejects, even when the stop itself fails', async () => {
    const f = fake();
    f.next.push(started(S2));
    f.state.switchError = new Error('live_join_failed');
    f.state.stopError = new Error('native');
    await expect(createLiveRestart(f.ports)({ sessionId: S1 })).resolves.toBeUndefined();
  });

  it('does not move or stop a task that started on another trip while the start was running', async () => {
    const f = fake();
    f.next.push(started(S2));
    (f.ports.start as jest.Mock).mockImplementationOnce(() => {
      f.calls.push('start');
      f.state.current = S3; // sharing on trip A ended and trip B began meanwhile
      return Promise.resolve(started(S2));
    });
    await createLiveRestart(f.ports)({ sessionId: S1 });
    expect(f.calls).toEqual(['start']);
  });

  it('does not stop a task that started on another trip when the start failed', async () => {
    const f = fake();
    (f.ports.start as jest.Mock).mockImplementationOnce(() => {
      f.calls.push('start');
      f.state.current = S3;
      return Promise.resolve(null);
    });
    await createLiveRestart(f.ports)({ sessionId: S1 });
    expect(f.calls).toEqual(['start']);
  });

  it('does not stop a task that started on another trip while the switch was joining and then failed', async () => {
    const f = fake();
    f.next.push(started(S2));
    (f.ports.switchTopic as jest.Mock).mockImplementationOnce(() => {
      f.calls.push(`switch:${S2}`);
      f.state.current = S3; // trip B began sharing while the switch joined; the join then failed
      return Promise.reject(new Error('live_join_failed'));
    });
    await createLiveRestart(f.ports)({ sessionId: S1 });
    expect(f.calls).toEqual(['start', `switch:${S2}`]);
  });

  it('runs two restarts one after the other, the second for the session the first started', async () => {
    const f = fake();
    f.next.push(started(S2), started(S3));
    const onRestart = createLiveRestart(f.ports);
    const first = onRestart({ sessionId: S1 });
    const second = onRestart({ sessionId: S2 }); // S2 ended again before the first switch finished
    await Promise.all([first, second]);
    expect(f.calls).toEqual(['start', `switch:${S2}`, 'start', `switch:${S3}`]);
  });

  it('starts nothing for a queued restart once an earlier one has stopped sharing', async () => {
    const f = fake();
    f.next.push(null);
    const onRestart = createLiveRestart(f.ports);
    await Promise.all([onRestart({ sessionId: S1 }), onRestart({ sessionId: S2 })]);
    expect(f.calls).toEqual(['start', 'stop']);
  });
});

describe('createLiveRestart, what the caller hears', () => {
  it('tells the caller the new session after the switch worked, and not before', async () => {
    const f = fake();
    f.next.push(started(S2));
    const heard: string[] = [];
    f.ports.switched = (session) => heard.push(`${f.calls.join('>')}|${session.expiresAt}`);
    await createLiveRestart(f.ports)({ sessionId: S1 });
    expect(heard).toEqual([`start>switch:${S2}|2026-12-19T09:30:00+00:00`]);
  });

  it('tells the caller after a stop, once, and nothing when the restart was stale', async () => {
    const f = fake();
    f.next.push(null);
    let stopped = 0;
    f.ports.stopped = () => (stopped += 1);
    const restart = createLiveRestart(f.ports);
    await restart({ sessionId: S1 });
    await restart({ sessionId: S1 }); // sharing is gone: the second event is old
    expect(f.calls).toEqual(['start', 'stop']);
    expect(stopped).toBe(1);
  });

  it('says nothing for a switch that failed while sharing moved to another trip', async () => {
    const f = fake();
    f.next.push(started(S2));
    f.state.switchError = new Error('join');
    f.ports.switchTopic = jest.fn(() => {
      f.state.current = S3;
      return Promise.reject(new Error('join'));
    });
    let stopped = 0;
    f.ports.stopped = () => (stopped += 1);
    await createLiveRestart(f.ports)({ sessionId: S1 });
    expect(stopped).toBe(0);
  });
});

describe('watchLiveRestart', () => {
  type Handlers = { onRestart(restart: { sessionId: string }): void; onJoined(): void };
  function watching() {
    const f = fake();
    const unsubscribe = jest.fn();
    let heard: Handlers | undefined;
    const subscribe = jest.fn((_uid: string, handlers: Handlers) => {
      heard = handlers;
      return { unsubscribe };
    });
    return {
      f,
      unsubscribe,
      subscribe,
      restart: (id: string) => heard?.onRestart({ sessionId: id }),
      joined: () => heard?.onJoined(),
    };
  }

  it("listens on the driver's own user topic and runs the restart it hears", async () => {
    const w = watching();
    w.f.next.push(started(S2));
    watchLiveRestart(UID, TRIP, { subscribe: w.subscribe, ports: w.f.ports });
    expect(w.subscribe).toHaveBeenCalledWith(UID, expect.any(Object));
    w.restart(S1);
    await flush();
    expect(w.f.calls).toEqual(['start', `switch:${S2}`]);
  });

  it('never starts a session when the topic is joined and the session is fine', async () => {
    const w = watching();
    watchLiveRestart(UID, TRIP, { subscribe: w.subscribe, ports: w.f.ports });
    w.joined();
    await flush();
    expect(w.f.calls).toEqual([]);
  });

  it('leaves the topic once on stop, and hears nothing after it', async () => {
    const w = watching();
    const watch = watchLiveRestart(UID, TRIP, { subscribe: w.subscribe, ports: w.f.ports });
    watch.stop();
    watch.stop();
    w.restart(S1);
    await flush();
    expect(w.unsubscribe).toHaveBeenCalledTimes(1);
    expect(w.f.calls).toEqual([]);
  });

  it('hands the switch and the stop to the hooks it is given', async () => {
    const w = watching();
    const heard: string[] = [];
    w.f.next.push(started(S2), null);
    watchLiveRestart(
      UID,
      TRIP,
      { subscribe: w.subscribe, ports: w.f.ports },
      {
        switched: (session) => heard.push(`switched:${session.sessionId}`),
        stopped: () => heard.push('stopped'),
      },
    );
    w.restart(S1);
    await flush();
    w.restart(S2);
    await flush();
    expect(heard).toEqual([`switched:${S2}`, 'stopped']);
  });

  it('does nothing and does not throw when the topic cannot be joined', () => {
    const f = fake();
    const watch = watchLiveRestart(UID, TRIP, { subscribe: () => null, ports: f.ports });
    expect(() => watch.stop()).not.toThrow();
  });
});

// A live.restart or an end sent before the user: topic was joined is never replayed: on each join the app reads the
// driver's own session row (never start_live_session, which MAKES a session after a cap or a last drop-off).
describe('the session check on each join of the user topic', () => {
  type Handlers = { onRestart(restart: { sessionId: string }): void; onJoined(): void };
  function watching(hooks: { ended?: (reason: 'expired' | 'ended') => void } = {}) {
    const f = fake();
    let heard: Handlers | undefined;
    const unsubscribe = jest.fn();
    const subscribe = jest.fn((_uid: string, handlers: Handlers) => {
      heard = handlers;
      return { unsubscribe };
    });
    const ended: string[] = [];
    f.ports.ended = (reason) => {
      ended.push(reason);
      hooks.ended?.(reason);
    };
    const watch = watchLiveRestart(UID, TRIP, { subscribe, ports: f.ports });
    return {
      f,
      ended,
      watch,
      joined: () => heard?.onJoined(),
      restart: (id: string) => heard?.onRestart({ sessionId: id }),
    };
  }

  it('reads the session the task shares on, for the driver, and changes nothing while it is active', async () => {
    const w = watching();
    w.joined();
    await flush();
    expect(w.f.reads).toEqual([S1]);
    expect(w.f.ports.readSession).toHaveBeenCalledWith(S1);
    expect(w.f.calls).toEqual([]);
    expect(w.ended).toEqual([]);
  });

  it('reads again on every join (a rejoin after a dropped connection)', async () => {
    const w = watching();
    w.joined();
    await flush();
    w.joined();
    await flush();
    expect(w.f.reads).toEqual([S1, S1]);
  });

  it.each([
    'cap',
    'last_dropoff',
    'trip_cancelled',
    'trip_completed',
    'switched_off',
    'driver_stop',
  ])(
    'stops sharing and says so when the session ended (%s), and starts nothing',
    async (reason) => {
      const w = watching();
      w.f.state.check = ended(S1, reason);
      w.joined();
      await flush();
      expect(w.f.calls).toEqual(['stop']);
      expect(w.ended).toEqual(['ended']);
    },
  );

  it('stops sharing when the driver can see no row of the session', async () => {
    const w = watching();
    w.f.state.check = { status: 'missing' };
    w.joined();
    await flush();
    expect(w.f.calls).toEqual(['stop']);
    expect(w.ended).toEqual(['ended']);
  });

  it('stops sharing, as expired, when the row is active but its time has come', async () => {
    const w = watching();
    w.f.state.check = active(S1, '2026-12-18T07:30:00+00:00');
    w.joined();
    await flush();
    expect(w.f.calls).toEqual(['stop']);
    expect(w.ended).toEqual(['expired']);
  });

  it('runs the restart a lost live.restart owes when the session ended with a roster change', async () => {
    const w = watching();
    w.f.state.check = ended(S1, 'roster_changed');
    w.f.next.push(started(S2));
    w.joined();
    await flush();
    expect(w.f.calls).toEqual(['start', `switch:${S2}`]);
    expect(w.ended).toEqual([]);
  });

  it('stops, as expired, instead of restarting, when the roster-change row is past its time', async () => {
    const w = watching();
    w.f.state.check = ended(S1, 'roster_changed', '2026-12-18T07:30:00+00:00');
    w.f.next.push(started(S2));
    w.joined();
    await flush();
    expect(w.f.calls).toEqual(['stop']);
    expect(w.ended).toEqual(['expired']);
  });

  it('says ended, not expired, for another end whose time has also passed', async () => {
    const w = watching();
    w.f.state.check = ended(S1, 'cap', '2026-12-18T07:00:00+00:00');
    w.joined();
    await flush();
    expect(w.ended).toEqual(['ended']);
  });

  it('does not restart twice when the live.restart arrives as well', async () => {
    const w = watching();
    w.f.state.check = ended(S1, 'roster_changed');
    w.f.next.push(started(S2));
    w.joined();
    w.restart(S1);
    await flush();
    expect(w.f.calls).toEqual(['start', `switch:${S2}`]);
  });

  it('keeps sharing when the read failed or its answer was a fault: only the server ends a session', async () => {
    const w = watching();
    w.f.state.check = 'fault';
    w.joined();
    await flush();
    w.f.state.check = new Error('network');
    w.joined();
    await flush();
    expect(w.f.reads).toEqual([S1, S1]);
    expect(w.f.calls).toEqual([]);
    expect(w.ended).toEqual([]);
  });

  it('reads nothing when the task shares on no session', async () => {
    const w = watching();
    w.f.state.current = undefined;
    w.joined();
    await flush();
    expect(w.f.reads).toEqual([]);
  });

  it('ignores an answer for a session the task has left while the read ran', async () => {
    const w = watching();
    let answer: ((check: LiveSessionCheck) => void) | undefined;
    (w.f.ports.readSession as jest.Mock).mockReturnValueOnce(
      new Promise<LiveSessionCheck>((resolve) => (answer = resolve)),
    );
    w.joined();
    await flush();
    w.f.state.current = S2;
    answer?.(ended(S1, 'cap'));
    await flush();
    expect(w.f.calls).toEqual([]);
    expect(w.ended).toEqual([]);
  });

  it('ignores an answer that comes after the listener was stopped', async () => {
    const w = watching();
    let answer: ((check: LiveSessionCheck) => void) | undefined;
    (w.f.ports.readSession as jest.Mock).mockReturnValueOnce(
      new Promise<LiveSessionCheck>((resolve) => (answer = resolve)),
    );
    w.joined();
    await flush();
    w.watch.stop();
    answer?.(ended(S1, 'cap'));
    await flush();
    expect(w.f.calls).toEqual([]);
    expect(w.ended).toEqual([]);
  });

  it('reads nothing for a join that comes after the listener was stopped', async () => {
    const w = watching();
    w.watch.stop();
    w.joined();
    await flush();
    expect(w.f.reads).toEqual([]);
  });

  it('still tells the driver when the stop itself failed', async () => {
    const w = watching();
    w.f.state.check = ended(S1, 'cap');
    w.f.state.stopError = new Error('stop failed');
    w.joined();
    await flush();
    expect(w.ended).toEqual(['ended']);
  });
});
