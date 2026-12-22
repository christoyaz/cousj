// B38c app part (04 §6.1, §6.4): the Start trip sharing reads the campus target, hands the detector to the task, reports a
// confirmed arrival, stops sharing on it, and leaves an early one to the driver's tap. Ports mocked; no device run.
import type { ArrivalReport, RpcResult } from '@cousj/api-client';
import type { LiveSessionStarted } from '@cousj/schemas';
import type { ArrivalEvent } from '../arrival-detector';
import {
  beginLiveSharing,
  endLiveSharing,
  liveEarlyArrival,
  liveSharingTripId,
  liveStopReason,
  subscribeLiveSharing,
  type LiveStartPorts,
} from '../live-start';
import type { LiveSession } from '../live-task';

jest.mock('../live-task', () => ({ startLiveSharing: jest.fn(), stopLiveSharing: jest.fn() }));
jest.mock('../live-readiness', () => ({ checkLiveReadiness: jest.fn() }));
jest.mock('../live-restart', () => ({ watchLiveRestart: jest.fn() }));
jest.mock('../../../lib/supabase', () => ({ getSupabase: jest.fn() }));

const S1 = 'a3a00000-0000-4000-8000-000000000001';
const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const UID = '3c9d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const NOW = Date.parse('2026-12-22T07:30:00Z');
const TARGET = { center: { latitude: 33.9, longitude: 35.5 }, radiusM: 300 };
const EVENT: ArrivalEvent = {
  evidence: { dwellS: 60, distBucket: 'le150', accBucket: 'le20', liveShare: true },
  confirmedAtMs: Date.parse('2026-12-22T07:50:05Z'),
};
const session: LiveSessionStarted = {
  sessionId: S1,
  topic: `live:${S1}`,
  expiresAt: '2026-12-22T09:30:00+00:00',
};
const REPORT = { arrivedAt: 'x' } as unknown as ArrivalReport;
const answer = (code?: string): RpcResult<ArrivalReport> =>
  code === undefined
    ? { data: REPORT, error: null }
    : { data: null, error: { code, params: {}, hint: null } as never };

function fake(reports: Array<RpcResult<ArrivalReport>> = [answer()]) {
  const sessions: LiveSession[] = [];
  const watches: Array<{ ended?: (r: 'expired' | 'ended') => void }> = [];
  const detector = { consider: jest.fn(), rearm: jest.fn() };
  const ports: LiveStartPorts = {
    readiness: jest.fn(() => Promise.resolve('ready' as never)),
    userId: jest.fn(() => Promise.resolve(UID)),
    startSession: jest.fn(() => Promise.resolve({ data: session, error: null })),
    startSharing: jest.fn((s: LiveSession) => {
      sessions.push(s);
      return Promise.resolve();
    }),
    stopSharing: jest.fn(() => Promise.resolve()),
    watch: jest.fn((_u, _t, hooks) => {
      watches.push(hooks);
      return { stop: jest.fn() };
    }),
    now: () => NOW,
    arrivalTarget: jest.fn(() => Promise.resolve(TARGET)),
    reportArrival: jest.fn(() => Promise.resolve(reports.shift() ?? answer())),
    newId: () => 'key-1',
    createDetector: () => detector,
  };
  return { ports, sessions, watches, detector };
}
const flush = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};
/** Starts sharing and returns what the task would be given. */
async function begin(f: ReturnType<typeof fake>, onStopped = jest.fn()) {
  const out = await beginLiveSharing(TRIP, onStopped, f.ports);
  expect(out).toEqual({ kind: 'sharing' });
  const watch = f.sessions[0]?.arrival;
  if (watch === undefined) throw new Error('no arrival watch was given to the task');
  return { watch, onStopped };
}

beforeEach(async () => {
  jest.useFakeTimers();
  await endLiveSharing(TRIP);
});
afterEach(() => {
  jest.useRealTimers();
});

describe('the target', () => {
  it('reads the trip campus and hands the task a detector for it', async () => {
    const f = fake();
    await begin(f);
    expect(f.ports.arrivalTarget).toHaveBeenCalledWith(TRIP, expect.any(AbortSignal));
    expect(f.sessions[0]?.arrival?.detector).toBe(f.detector);
  });

  it.each([
    ['no target (a from_campus trip, or no campus point)', () => Promise.resolve(null)],
    ['a read that fails', () => Promise.reject(new Error('network'))],
  ])('shares all the same with %s, and the driver taps Arrived', async (_name, read) => {
    const f = fake();
    f.ports.arrivalTarget = jest.fn(read);
    const out = await beginLiveSharing(TRIP, jest.fn(), f.ports);
    expect(out).toEqual({ kind: 'sharing' });
    expect(f.sessions[0]?.arrival).toBeUndefined();
  });

  it('shares without a detector when the ports have no arrival call (nothing else changes)', async () => {
    const f = fake();
    delete f.ports.arrivalTarget;
    await beginLiveSharing(TRIP, jest.fn(), f.ports);
    expect(f.sessions[0]).toEqual({ sessionId: S1, topic: `live:${S1}` });
  });
});

describe('a confirmed arrival', () => {
  it('reports it as a geofence arrival, then stops sharing quietly', async () => {
    const f = fake();
    const { watch, onStopped } = await begin(f);
    watch.onArrival(EVENT);
    await flush();
    expect(f.ports.reportArrival).toHaveBeenCalledWith(
      {
        tripId: TRIP,
        clientEventId: 'key-1',
        clientTs: '2026-12-22T07:50:05.000Z',
        evidence: EVENT.evidence,
      },
      expect.any(AbortSignal),
    );
    expect(f.ports.stopSharing).toHaveBeenCalledTimes(1);
    expect(liveSharingTripId()).toBeUndefined();
    expect(liveStopReason(TRIP)).toBeUndefined();
    expect(onStopped).not.toHaveBeenCalled();
  });

  it('keeps sharing until the report is answered', async () => {
    const f = fake();
    let release: (r: RpcResult<ArrivalReport>) => void = () => undefined;
    f.ports.reportArrival = jest.fn(() => new Promise((resolve) => (release = resolve)));
    const { watch } = await begin(f);
    watch.onArrival(EVENT);
    await flush();
    expect(liveSharingTripId()).toBe(TRIP);
    release(answer());
    await flush();
    expect(liveSharingTripId()).toBeUndefined();
  });

  it('takes the live.ended the server sends for the arrival as no stop of its own: no notice', async () => {
    const f = fake();
    let release: (r: RpcResult<ArrivalReport>) => void = () => undefined;
    f.ports.reportArrival = jest.fn(() => new Promise((resolve) => (release = resolve)));
    const { watch, onStopped } = await begin(f);
    watch.onArrival(EVENT);
    await flush();
    f.watches[0]?.ended?.('ended'); // the end can reach the app before the report's answer does
    release(answer());
    await flush();
    expect(liveStopReason(TRIP)).toBeUndefined();
    expect(onStopped).not.toHaveBeenCalled();
    expect(liveSharingTripId()).toBeUndefined();
  });

  it('is ignored when sharing ended or began again before the answer came', async () => {
    const f = fake();
    let release: (r: RpcResult<ArrivalReport>) => void = () => undefined;
    f.ports.reportArrival = jest.fn(() => new Promise((resolve) => (release = resolve)));
    const { watch } = await begin(f);
    watch.onArrival(EVENT);
    await flush();
    await endLiveSharing(TRIP);
    await beginLiveSharing(TRIP, jest.fn(), f.ports);
    const stops = (f.ports.stopSharing as jest.Mock).mock.calls.length;
    release(answer());
    await flush();
    expect(liveSharingTripId()).toBe(TRIP); // the newer begin is not ended by the old report
    expect((f.ports.stopSharing as jest.Mock).mock.calls.length).toBe(stops);
  });

  it('reports once however often the detector speaks', async () => {
    const f = fake();
    const { watch } = await begin(f);
    watch.onArrival(EVENT);
    watch.onArrival(EVENT);
    await flush();
    expect(f.ports.reportArrival).toHaveBeenCalledTimes(1);
  });
});

describe('what the end of the session does while an arrival is being sent', () => {
  it('silences only the live.ended the arrival itself brings, never the time limit', async () => {
    const f = fake();
    f.ports.reportArrival = jest.fn(() => new Promise(() => undefined));
    const { watch, onStopped } = await begin(f);
    watch.onArrival(EVENT);
    await flush();
    f.watches[0]?.ended?.('expired');
    await flush();
    expect(liveStopReason(TRIP)).toBe('expired');
    expect(onStopped).toHaveBeenCalledWith('expired');
  });

  it('does not silence an end that comes while a failed report waits to be sent again', async () => {
    const f = fake([answer('network')]);
    const { watch, onStopped } = await begin(f);
    watch.onArrival(EVENT);
    await flush(); // answered network: the retry waits a minute
    f.watches[0]?.ended?.('ended');
    await flush();
    expect(liveStopReason(TRIP)).toBe('ended');
    expect(onStopped).toHaveBeenCalledWith('ended');
    jest.advanceTimersByTime(60_000);
    await flush();
    expect(f.ports.reportArrival).toHaveBeenCalledTimes(1); // the end stopped the retries
  });
});

describe('a slow campus read', () => {
  it('holds sharing back for 3 s at most, then shares with no detector', async () => {
    const f = fake();
    f.ports.arrivalTarget = jest.fn(
      (_trip: string, signal: AbortSignal) =>
        new Promise<null>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const out = beginLiveSharing(TRIP, jest.fn(), f.ports);
    await flush();
    expect(f.ports.startSharing).not.toHaveBeenCalled();
    jest.advanceTimersByTime(3000);
    expect(await out).toEqual({ kind: 'sharing' });
    expect(f.sessions[0]?.arrival).toBeUndefined();
  });
});

describe('an arrival the server finds early (04 §6.1: the driver taps instead)', () => {
  it('keeps sharing and tells the screen, and the tap or the end of the trip clears it', async () => {
    const f = fake([answer('confirm_early_required')]);
    const heard = jest.fn();
    const off = subscribeLiveSharing(heard);
    const { watch } = await begin(f);
    watch.onArrival(EVENT);
    await flush();
    expect(liveEarlyArrival(TRIP)).toBe(true);
    expect(liveEarlyArrival('someone-elses-trip')).toBe(false);
    expect(liveSharingTripId()).toBe(TRIP);
    expect(heard).toHaveBeenCalled();
    expect(f.detector.rearm).not.toHaveBeenCalled(); // asking again would be refused again
    await endLiveSharing(TRIP);
    expect(liveEarlyArrival(TRIP)).toBe(false);
    off();
  });

  it('forgets it when sharing starts again', async () => {
    const f = fake([answer('confirm_early_required')]);
    const { watch } = await begin(f);
    watch.onArrival(EVENT);
    await flush();
    await beginLiveSharing(TRIP, jest.fn(), f.ports);
    expect(liveEarlyArrival(TRIP)).toBe(false);
  });
});

describe('a report that fails', () => {
  it('sends the first event again, with the same key and time, a minute after a network fault, three times in all', async () => {
    const f = fake([answer('network'), answer('timeout'), answer('network'), answer('network')]);
    const { watch } = await begin(f);
    watch.onArrival(EVENT);
    await flush();
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      jest.advanceTimersByTime(60_000);
      await flush();
    }
    expect(f.ports.reportArrival).toHaveBeenCalledTimes(3);
    const calls = (f.ports.reportArrival as jest.Mock<unknown, [unknown, unknown]>).mock.calls;
    const sent = calls.map(([input]) => input);
    expect(new Set(sent.map((input) => JSON.stringify(input)))).toHaveProperty('size', 1);
    expect(sent[0]).toMatchObject({ clientEventId: 'key-1', evidence: EVENT.evidence });
    expect(f.detector.rearm).not.toHaveBeenCalled(); // a new event would carry a longer dwell (the server caps it)
    expect(liveSharingTripId()).toBe(TRIP);
  });

  it('ends sharing when a later try gets through', async () => {
    const f = fake([answer('network'), answer()]);
    const { watch } = await begin(f);
    watch.onArrival(EVENT);
    await flush();
    jest.advanceTimersByTime(60_000);
    await flush();
    expect(liveSharingTripId()).toBeUndefined();
  });

  it('stops trying when sharing ended or began again meanwhile', async () => {
    const f = fake([answer('network')]);
    const { watch } = await begin(f);
    watch.onArrival(EVENT);
    await flush();
    await endLiveSharing(TRIP);
    jest.advanceTimersByTime(60_000);
    await flush();
    expect(f.ports.reportArrival).toHaveBeenCalledTimes(1);
  });

  it.each(['invalid_input', 'forbidden', 'unknown'])(
    'gives up on %s: asking again would be refused again, and the driver taps Arrived',
    async (code) => {
      const f = fake([answer(code)]);
      const { watch } = await begin(f);
      watch.onArrival(EVENT);
      await flush();
      jest.advanceTimersByTime(120_000);
      expect(f.ports.reportArrival).toHaveBeenCalledTimes(1);
      expect(liveSharingTripId()).toBe(TRIP);
      expect(liveEarlyArrival(TRIP)).toBe(false);
    },
  );

  it('survives a report that throws', async () => {
    const f = fake();
    f.ports.reportArrival = jest.fn(() => Promise.reject(new Error('boom')));
    const { watch } = await begin(f);
    watch.onArrival(EVENT);
    await flush();
    expect(liveSharingTripId()).toBe(TRIP);
  });
});
