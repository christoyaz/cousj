// The passenger's live car (B38a; 04 §5.7; 05 M36): what the app knows of the driver's car, the status line it
// makes, and the one watcher per trip. Staleness counts from the time a position was RECEIVED here, never from the
// driver's own `ts`; an end clears the car; the session row is read again while no session shows.
import type { LiveWatch, LiveWatchHandlers } from '@cousj/api-client';
import type { LivePos } from '@cousj/schemas';
import {
  ENDED_AFTER_MS,
  INITIAL_LIVE_CAR,
  LIMIT_SLACK_MS,
  POLL_ACTIVE_MS,
  NOT_SHARED_AFTER_MS,
  STALE_AFTER_MS,
  acquireLiveCar,
  liveCarView,
  setLiveCarDeps,
  withPos,
  withSession,
  type LiveCarState,
} from '../live-car';

const POS: LivePos = {
  v: 2,
  seq: 1,
  // the driver's own clock: nothing below may depend on it
  ts: 1_000,
  status: 'moving',
  lat: 33.9,
  lng: 35.4,
  acc: 10,
  hdg: 90,
  eta: { stops: [], src: 'model' },
};
const STARTING: LivePos = {
  v: 2,
  seq: 0,
  ts: 900,
  status: 'starting',
  eta: { stops: [], src: 'model' },
};
const ACTIVE = { status: 'active' } as const;
const NONE = { status: 'none' } as const;
const T0 = 1_000_000;
const LATER = new Date(T0 + 7_200_000).toISOString();

describe('liveCarView', () => {
  it('shows "live" and no car before anything is known', () => {
    expect(liveCarView(INITIAL_LIVE_CAR, T0)).toEqual({ marker: null, line: { kind: 'live' } });
  });

  it('shows no car while the driver is starting (no coordinate), but a session', () => {
    const state = withPos(withSession(INITIAL_LIVE_CAR, ACTIVE, T0), STARTING, T0);
    expect(liveCarView(state, T0 + 1000)).toEqual({ marker: null, line: { kind: 'live' } });
  });

  it('draws the car where the last position put it, fresh until 45 s after it arrived', () => {
    const state = withPos(withSession(INITIAL_LIVE_CAR, ACTIVE, T0), POS, T0);
    expect(liveCarView(state, T0 + STALE_AFTER_MS - 1)).toEqual({
      marker: { lat: 33.9, lng: 35.4, stale: false },
      line: { kind: 'live' },
    });
  });

  it('greys the car and counts the line up from the time the position ARRIVED, not the driver ts', () => {
    const state = withPos(withSession(INITIAL_LIVE_CAR, ACTIVE, T0), POS, T0);
    expect(liveCarView(state, T0 + STALE_AFTER_MS)).toEqual({
      marker: { lat: 33.9, lng: 35.4, stale: true },
      line: { kind: 'stale', elapsedMs: STALE_AFTER_MS },
    });
    expect(liveCarView(state, T0 + 200_000).line).toEqual({ kind: 'stale', elapsedMs: 200_000 });
  });

  it('a starting position after a moving one keeps the last point, and restarts the silence', () => {
    const moving = withPos(withSession(INITIAL_LIVE_CAR, ACTIVE, T0), POS, T0);
    const state = withPos(moving, STARTING, T0 + 40_000);
    // the car's own point is as old as the position that carried it; the line counts from the last message
    expect(liveCarView(state, T0 + 50_000)).toEqual({
      marker: { lat: 33.9, lng: 35.4, stale: true },
      line: { kind: 'live' },
    });
  });

  it.each([
    ['model', undefined],
    ['pace', undefined],
    ['traffic', true],
  ] as const)('keeps that times from "%s" include traffic: %s (05 M36)', (src, traffic) => {
    const state = withPos(
      withSession(INITIAL_LIVE_CAR, ACTIVE, T0),
      { ...POS, eta: { stops: [{ seq: 1, s: 60 }], src } },
      T0,
    );
    expect(liveCarView(state, T0).eta?.traffic).toBe(traffic);
  });

  // 04 §5.7: no message for 45 s is stale, also when none ever came (the coordinator's decision of 24 Dec 2026: the design wins)
  it('reads stale after 45 s without a position, also when none ever arrived', () => {
    const state = withSession(INITIAL_LIVE_CAR, ACTIVE, T0);
    expect(liveCarView(state, T0 + 44_999).line).toEqual({ kind: 'live' });
    expect(liveCarView(state, T0 + 45_000).line).toEqual({ kind: 'stale', elapsedMs: 45_000 });
    expect(liveCarView(state, T0 + 600_000).line).toEqual({ kind: 'stale', elapsedMs: 600_000 });
    expect(liveCarView(state, T0 + 600_000).marker).toBeNull();
  });

  it('counts the silence from the first position once one came, not from the session', () => {
    const state = withPos(withSession(INITIAL_LIVE_CAR, ACTIVE, T0), POS, T0 + 100_000);
    expect(liveCarView(state, T0 + 120_000).line).toEqual({ kind: 'live' });
  });

  // the thresholds are the design's own numbers (04 §5.7: 45 s; a roster change's restart takes up to 15 s), pinned here
  it('keeps the thresholds at 45 s, 30 s and 30 s', () => {
    expect([STALE_AFTER_MS, NOT_SHARED_AFTER_MS, ENDED_AFTER_MS]).toEqual([45_000, 30_000, 30_000]);
  });

  it('says "Sharing ended" only after 30 s without a session, and draws no car from the first second', () => {
    const live = withPos(withSession(INITIAL_LIVE_CAR, ACTIVE, T0), POS, T0);
    const gone = withSession(live, NONE, T0 + 5000);
    // a roster change ends the session for a moment: no car, and no false end
    expect(liveCarView(gone, T0 + 5000)).toEqual({ marker: null, line: { kind: 'live' } });
    expect(liveCarView(gone, T0 + 5000 + 29_999)).toEqual({ marker: null, line: { kind: 'live' } });
    expect(liveCarView(gone, T0 + 5000 + 30_000)).toEqual({
      marker: null,
      line: { kind: 'ended' },
    });
  });

  it('a session that comes back after a roster change cancels the end, with a fresh car to come', () => {
    const live = withPos(withSession(INITIAL_LIVE_CAR, ACTIVE, T0), POS, T0);
    const back = withSession(withSession(live, NONE, T0 + 5000), ACTIVE, T0 + 8000);
    expect(liveCarView(back, T0 + 20_000)).toEqual({ marker: null, line: { kind: 'live' } });
    // no position for 45 s after it came back reads stale, as for any session (04 §5.7)
    expect(liveCarView(back, T0 + 60_000).line).toEqual({ kind: 'stale', elapsedMs: 52_000 });
    const moving = withPos(back, POS, T0 + 9000);
    expect(liveCarView(moving, T0 + 9500).marker).toEqual({ lat: 33.9, lng: 35.4, stale: false });
  });

  it('says "not shared" only after a session was never seen for 30 s of a running trip', () => {
    const none = withSession(INITIAL_LIVE_CAR, NONE, T0);
    expect(liveCarView(none, T0 + NOT_SHARED_AFTER_MS - 1).line).toEqual({ kind: 'live' });
    expect(liveCarView(none, T0 + NOT_SHARED_AFTER_MS).line).toEqual({ kind: 'notShared' });
    // a second read that finds none again does not restart the clock
    const again = withSession(none, NONE, T0 + 20_000);
    expect(liveCarView(again, T0 + NOT_SHARED_AFTER_MS).line).toEqual({ kind: 'notShared' });
  });

  it('a session that shows after a first empty read cancels "not shared"', () => {
    const state = withSession(withSession(INITIAL_LIVE_CAR, NONE, T0), ACTIVE, T0 + 20_000);
    expect(liveCarView(state, T0 + 60_000).line).toEqual({ kind: 'live' });
  });

  it('keeps the car across a roster change (a new session read as active again)', () => {
    const live = withPos(withSession(INITIAL_LIVE_CAR, ACTIVE, T0), POS, T0);
    expect(withSession(live, ACTIVE, T0 + 1000)).toBe(live);
  });
});

describe('the time-limit end (05 M36: "Sharing ended (time limit)", read from the session\'s expires_at)', () => {
  // The phone cannot read why a session ended (08 §8.2: a passenger reads it only while active, and live.ended is
  // generic on purpose), so the line is inferred: the session was gone at or after the expires_at the phone last read.
  const EXPIRES = T0 + 2 * 60 * 60 * 1000;
  const withLimit = (at: string | number) =>
    ({ status: 'active', expiresAt: new Date(at).toISOString() }) as const;
  // `lastActive`: when this phone last read the session as still active (default: just before it was found gone)
  const goneAt = (when: number, session = withLimit(EXPIRES), lastActive = when - 30_000) =>
    withSession(withSession(INITIAL_LIVE_CAR, session, T0), NONE, when, lastActive);
  const lineAfterWait = (state: LiveCarState) =>
    liveCarView(state, (state.noneSince ?? 0) + ENDED_AFTER_MS).line;

  it('reads "time limit" once a session that ran to its expires_at is gone', () => {
    expect(lineAfterWait(goneAt(EXPIRES + 20_000))).toEqual({ kind: 'endedLimit' });
  });

  it('keeps "live" for the first seconds: a restart is no end, limit or not', () => {
    const state = goneAt(EXPIRES + 20_000);
    expect(liveCarView(state, (state.noneSince ?? 0) + ENDED_AFTER_MS - 1).line).toEqual({
      kind: 'live',
    });
  });

  it('reads the plain "Sharing ended" for a session that ended well before its expires_at (a block, an interrupt)', () => {
    expect(lineAfterWait(goneAt(EXPIRES - 10 * 60_000))).toEqual({ kind: 'ended' });
    expect(lineAfterWait(goneAt(T0 + 5_000))).toEqual({ kind: 'ended' });
  });

  it('allows a small slack for a phone clock a little behind the server', () => {
    expect(lineAfterWait(goneAt(EXPIRES - LIMIT_SLACK_MS + 1))).toEqual({ kind: 'endedLimit' });
    expect(lineAfterWait(goneAt(EXPIRES - LIMIT_SLACK_MS - 60_000))).toEqual({ kind: 'ended' });
  });

  it('pins the boundary: found gone exactly LIMIT_SLACK_MS before expires_at still reads "time limit"', () => {
    expect(lineAfterWait(goneAt(EXPIRES - LIMIT_SLACK_MS))).toEqual({ kind: 'endedLimit' });
  });

  it('reads the plain line when the phone last saw the session active long before its expires_at', () => {
    // the passenger blocked at minute 10, the phone asleep, the first empty read after the limit: no proof of a cap
    const state = goneAt(EXPIRES + 10 * 60_000, withLimit(EXPIRES), T0 + 5 * 60_000);
    expect(lineAfterWait(state)).toEqual({ kind: 'ended' });
  });

  it('reads "time limit" when the last active read was within a poll and the slack of expires_at', () => {
    const state = goneAt(EXPIRES + 40_000, withLimit(EXPIRES), EXPIRES - POLL_ACTIVE_MS);
    expect(lineAfterWait(state)).toEqual({ kind: 'endedLimit' });
    const early = goneAt(
      EXPIRES + 40_000,
      withLimit(EXPIRES),
      EXPIRES - POLL_ACTIVE_MS - LIMIT_SLACK_MS - 1,
    );
    expect(lineAfterWait(early)).toEqual({ kind: 'ended' });
  });

  it('reads the plain line when no expires_at was ever read', () => {
    expect(lineAfterWait(goneAt(EXPIRES + 20_000, ACTIVE as never))).toEqual({ kind: 'ended' });
  });

  it('follows a restarted session: the new expires_at counts, not the old one', () => {
    const first = withSession(INITIAL_LIVE_CAR, withLimit(T0 + 30 * 60_000), T0);
    const restarted = withSession(first, withLimit(EXPIRES), T0 + 60_000);
    expect(restarted).not.toBe(first);
    // gone after the first session's expiry but long before the second's: an early end
    const gone = withSession(restarted, NONE, T0 + 31 * 60_000);
    expect(lineAfterWait(gone)).toEqual({ kind: 'ended' });
  });

  it('notes when the session was last read active, from the read that found it', () => {
    expect(withSession(INITIAL_LIVE_CAR, withLimit(EXPIRES), T0).activeSeenMs).toBe(T0);
  });

  it('keeps the same object for a read of the same session', () => {
    const live = withSession(INITIAL_LIVE_CAR, withLimit(EXPIRES), T0);
    expect(withSession(live, withLimit(EXPIRES), T0 + 1000)).toBe(live);
  });

  it('keeps counting the silence from the first read when a restarted session shows up with no position', () => {
    const first = withSession(INITIAL_LIVE_CAR, withLimit(EXPIRES), T0);
    const restarted = withSession(first, withLimit(EXPIRES + 60_000), T0 + 30_000);
    expect(liveCarView(restarted, T0 + STALE_AFTER_MS).line).toEqual({
      kind: 'stale',
      elapsedMs: STALE_AFTER_MS,
    });
  });

  it('never reads "time limit" for a trip that has no session ever seen', () => {
    const none = withSession(INITIAL_LIVE_CAR, NONE, T0);
    expect(liveCarView(none, T0 + NOT_SHARED_AFTER_MS).line).toEqual({ kind: 'notShared' });
  });
});

describe('the live arrival times (04 §5.6.1)', () => {
  const eta = { stops: [{ seq: 1, s: 120 }], campus_s: 900, src: 'pace' as const };
  const seen = withPos(withSession(INITIAL_LIVE_CAR, ACTIVE, T0), { ...POS, eta }, T0);
  const times = { stops: [{ seq: 1, at: T0 + 120_000 }], campusAt: T0 + 900_000 };

  it('counts each time from when the position arrived, also while the car is still masked', () => {
    expect(liveCarView(seen, T0 + 5000).eta).toEqual(times);
    const masked = withPos(withSession(INITIAL_LIVE_CAR, ACTIVE, T0), { ...STARTING, eta }, T0);
    expect(liveCarView(masked, T0).eta).toEqual(times);
  });

  it('keeps the last times over a position without any, and over the gap of a restart', () => {
    const empty = { ...POS, eta: { stops: [], src: 'model' as const } };
    expect(liveCarView(withPos(seen, empty, T0 + 5000), T0 + 5000).eta).toEqual(times);
    expect(liveCarView(withSession(seen, NONE, T0 + 5000), T0 + 6000).eta).toEqual(times);
  });

  it('has none before a position, and none once sharing ended', () => {
    expect(liveCarView(withSession(INITIAL_LIVE_CAR, ACTIVE, T0), T0).eta).toBeUndefined();
    const gone = withSession(seen, NONE, T0 + 5000);
    expect(liveCarView(gone, T0 + 3_600_000).eta).toBeUndefined();
    const again = withSession(gone, ACTIVE, T0 + 3_600_000);
    expect(liveCarView(again, T0 + 3_600_000).eta).toBeUndefined();
  });
});

describe('withPos and withSession hand back the same object when nothing changed', () => {
  it('an empty read of an empty row', () => {
    const none: LiveCarState = withSession(INITIAL_LIVE_CAR, NONE, T0);
    expect(withSession(none, NONE, T0 + 1)).toBe(none);
  });
});

describe('the shared watcher', () => {
  interface Made {
    tripId: string;
    handlers: LiveWatchHandlers;
    refresh: jest.Mock;
    close: jest.Mock;
  }
  let made: Made[];
  let clock: number;

  beforeEach(() => {
    jest.useFakeTimers();
    made = [];
    clock = T0;
    setLiveCarDeps({
      watch: (tripId, handlers) => {
        const one: Made = { tripId, handlers, refresh: jest.fn(), close: jest.fn() };
        made.push(one);
        const watch: LiveWatch = { refresh: one.refresh, close: one.close };
        return watch;
      },
      now: () => clock,
    });
  });
  afterEach(() => {
    setLiveCarDeps();
    jest.useRealTimers();
  });

  it('makes one watcher per trip however many ask, and closes it with the last release', () => {
    const a = acquireLiveCar('trip-1');
    const b = acquireLiveCar('trip-1');
    expect(made).toHaveLength(1);
    a.release();
    expect(made[0]?.close).not.toHaveBeenCalled();
    b.release();
    expect(made[0]?.close).toHaveBeenCalledTimes(1);
    // a release twice is one
    b.release();
    expect(made[0]?.close).toHaveBeenCalledTimes(1);
    // the next screen makes a new watcher
    acquireLiveCar('trip-1').release();
    expect(made).toHaveLength(2);
  });

  it('keeps two trips apart', () => {
    const a = acquireLiveCar('trip-1');
    const b = acquireLiveCar('trip-2');
    expect(made.map((m) => m.tripId)).toEqual(['trip-1', 'trip-2']);
    a.release();
    expect(made[1]?.close).not.toHaveBeenCalled();
    b.release();
  });

  it('tells every listener each position and session, with the time it arrived here', () => {
    const handle = acquireLiveCar('trip-1');
    const seen: LiveCarState[] = [];
    handle.subscribe((s) => seen.push(s));
    made[0]?.handlers.onSession({ status: 'active', sessionId: 's', expiresAt: LATER });
    clock = T0 + 7000;
    made[0]?.handlers.onPos(POS);
    expect(seen).toHaveLength(2);
    expect(handle.state().car).toEqual({ lat: 33.9, lng: 35.4, at: T0 + 7000 });
    expect(handle.state().session).toBe('active');
    handle.release();
  });

  it('keeps the expires_at the watcher read, so a session gone after it reads "time limit"', () => {
    const handle = acquireLiveCar('trip-1');
    const expiresAt = new Date(T0 + 3_600_000).toISOString();
    made[0]?.handlers.onSession({ status: 'active', sessionId: 's', expiresAt });
    // the minute read keeps finding it active up to the limit
    clock = T0 + 3_560_000;
    made[0]?.handlers.onSession({ status: 'active', sessionId: 's', expiresAt });
    clock = T0 + 3_605_000;
    made[0]?.handlers.onSession({ status: 'none' });
    expect(liveCarView(handle.state(), clock + ENDED_AFTER_MS).line).toEqual({
      kind: 'endedLimit',
    });
    handle.release();
  });

  it('stops telling a listener that unsubscribed', () => {
    const handle = acquireLiveCar('trip-1');
    const seen: LiveCarState[] = [];
    const off = handle.subscribe((s) => seen.push(s));
    off();
    made[0]?.handlers.onPos(POS);
    expect(seen).toHaveLength(0);
    handle.release();
  });

  it('reads a lost session again fast, from the time it was lost, however long the watcher ran', () => {
    const handle = acquireLiveCar('trip-1');
    made[0]?.handlers.onSession({ status: 'active', sessionId: 's', expiresAt: LATER });
    // five minutes of a live session
    clock = T0 + 300_000;
    jest.advanceTimersByTime(300_000);
    made[0]?.refresh.mockClear();
    // a roster change: the row is empty for a moment
    made[0]?.handlers.onSession({ status: 'none' });
    clock += 10_000;
    jest.advanceTimersByTime(10_000);
    expect(made[0]?.refresh).toHaveBeenCalledTimes(1);
    handle.release();
  });

  it('reads the row again every 10 s while no session shows, then every 30 s after the first minute', () => {
    const handle = acquireLiveCar('trip-1');
    const refresh = made[0]?.refresh;
    jest.advanceTimersByTime(9_999);
    expect(refresh).not.toHaveBeenCalled();
    clock += 10_000;
    jest.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    // past the first minute the pace is 30 s
    clock = T0 + 61_000;
    jest.advanceTimersByTime(10_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(10_000);
    jest.advanceTimersByTime(10_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(10_000);
    expect(refresh).toHaveBeenCalledTimes(3);
    handle.release();
  });

  it('reads only once a minute while a session shows, and stops for good on release', () => {
    const handle = acquireLiveCar('trip-1');
    made[0]?.handlers.onSession({ status: 'active', sessionId: 's', expiresAt: LATER });
    jest.advanceTimersByTime(59_999);
    expect(made[0]?.refresh).not.toHaveBeenCalled();
    clock += 60_000;
    jest.advanceTimersByTime(1);
    expect(made[0]?.refresh).toHaveBeenCalledTimes(1);
    handle.release();
    made[0]?.refresh.mockClear();
    jest.advanceTimersByTime(120_000);
    expect(made[0]?.refresh).not.toHaveBeenCalled();
  });

  it('a handle that was released no longer refreshes the shared watcher', () => {
    const a = acquireLiveCar('trip-1');
    const b = acquireLiveCar('trip-1');
    a.release();
    a.refresh();
    expect(made[0]?.refresh).not.toHaveBeenCalled();
    b.refresh();
    expect(made[0]?.refresh).toHaveBeenCalledTimes(1);
    b.release();
  });
});
