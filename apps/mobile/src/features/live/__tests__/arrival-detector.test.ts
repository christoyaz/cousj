// B38c app part (04 §6.1, §6.6): the on-device arrival detector, a pure function over a fix stream. Synthetic streams only.
import {
  CAMPUS_FALLBACK_RADIUS_M,
  createArrivalDetector,
  type ArrivalEvent,
  type ArrivalTarget,
} from '../arrival-detector';
import { reportGeofenceArrival } from '@cousj/api-client';
import type { Fix } from '../live-position';

const CAMPUS = { latitude: 33.9, longitude: 35.5 };
const TARGET: ArrivalTarget = { center: CAMPUS, radiusM: CAMPUS_FALLBACK_RADIUS_M };
const T0 = Date.UTC(2026, 11, 22, 7, 0, 0);

// 1 m of latitude is about 1/111195 degree
const north = (m: number): { latitude: number; longitude: number } => ({
  latitude: CAMPUS.latitude + m / 111_195,
  longitude: CAMPUS.longitude,
});
/** A fix `m` metres north of the campus point, `s` seconds after T0; the device clock reads the fix's time. */
const fix = (m: number, s: number, extra: Partial<Fix> = {}): Fix => ({
  ...north(m),
  accuracy: 12,
  heading: null,
  timestamp: T0 + s * 1000,
  ...extra,
});

function run(
  fixes: Fix[],
  target: ArrivalTarget = TARGET,
): { events: ArrivalEvent[]; detector: ReturnType<typeof createArrivalDetector> } {
  const detector = createArrivalDetector(target);
  const events: ArrivalEvent[] = [];
  for (const f of fixes) {
    const event = detector.consider(f, f.timestamp);
    if (event !== null) events.push(event);
  }
  return { events, detector };
}

describe('createArrivalDetector (04 §6.1)', () => {
  it('confirms a dwell of 60 s inside the zone and reports the seconds since the entry', () => {
    const { events } = run([fix(100, 0), fix(105, 62)]);
    expect(events).toHaveLength(1);
    expect(events[0]?.evidence.dwellS).toBe(60);
    expect(events[0]?.confirmedAtMs).toBe(T0 + 62_000);
  });

  it('rounds the dwell down to a multiple of 10 s', () => {
    expect(run([fix(100, 0), fix(100, 79)]).events[0]?.evidence.dwellS).toBe(70);
  });

  it('confirms transit: 3 moving fixes spanning 32 s inside, each far from the last', () => {
    const { events } = run([fix(0, 0), fix(60, 16), fix(120, 32)]);
    expect(events).toHaveLength(1);
    expect(events[0]?.evidence.dwellS).toBe(30);
  });

  it('gives no event for a 45 s queue at the gate followed by leaving', () => {
    const { events } = run([fix(250, 0), fix(252, 45), fix(600, 60, { accuracy: 8 })]);
    expect(events).toEqual([]);
  });

  it('does not confirm 2 fixes 60 s apart when the car moved more than 40 m between them', () => {
    expect(run([fix(100, 0), fix(160, 60)]).events).toEqual([]);
  });

  it('reads a platform speed over 1.4 m/s as not stopped, and a negative speed (iOS, invalid) as none', () => {
    expect(run([fix(100, 0, { speed: 8 }), fix(101, 60, { speed: 8 })]).events).toEqual([]);
    expect(run([fix(100, 0, { speed: -1 }), fix(101, 60, { speed: -1 })]).events).toHaveLength(1);
  });

  it('ignores a fix with accuracy over 50 m: it neither starts nor breaks a streak', () => {
    expect(run([fix(100, 0, { accuracy: 80 }), fix(100, 70, { accuracy: 80 })]).events).toEqual([]);
    const { events } = run([
      fix(100, 0),
      fix(900, 20, { accuracy: 80 }), // far away but unsure: no reset
      fix(100, 61),
    ]);
    expect(events).toHaveLength(1);
    expect(events[0]?.evidence.dwellS).toBe(60);
  });

  it('resets the streak on an accurate fix outside, and counts a new entry from the next inside fix', () => {
    const { events } = run([
      fix(100, 0),
      fix(100, 40),
      fix(800, 50, { accuracy: 10 }), // out and sure
      fix(100, 60),
      fix(100, 121),
    ]);
    expect(events).toHaveLength(1);
    expect(events[0]?.evidence.dwellS).toBe(60); // from 60 s, not 0
  });

  it('is inside within the radius of the campus point and outside beyond it', () => {
    expect(run([fix(290, 0), fix(290, 61)]).events).toHaveLength(1);
    expect(run([fix(310, 0), fix(310, 61)]).events).toEqual([]);
    expect(run([fix(310, 0), fix(310, 61)], { center: CAMPUS, radiusM: 350 }).events).toHaveLength(
      1,
    );
  });

  it('carries mocked and teleport flags as evidence, never as a block', () => {
    const mocked = run([fix(100, 0, { mocked: true }), fix(100, 61)]).events[0];
    expect(mocked?.evidence.mockedSeen).toBe(true);
    // two accurate fixes 6 km apart in 10 s (600 m/s), the second inside
    const jump = run([fix(6000, 0), fix(100, 10), fix(100, 71)]).events[0];
    expect(jump?.evidence.teleportSeen).toBe(true);
    // the design's own 60 m/s: 600 m in 10 s, each fix sure to 40 m
    const sixty = run([fix(700, 0, { accuracy: 40 }), fix(100, 10, { accuracy: 40 }), fix(100, 71)])
      .events[0];
    expect(sixty?.evidence.teleportSeen).toBe(true);
    const clean = run([fix(100, 0), fix(100, 61)]).events[0];
    expect(clean?.evidence.mockedSeen).toBe(false);
    expect(clean?.evidence.teleportSeen).toBe(false);
  });

  it('buckets the distance as le150 (inside the zone) and the accuracy of the confirming fix', () => {
    const event = run([fix(100, 0), fix(100, 61, { accuracy: 18 })]).events[0];
    expect(event?.evidence.distBucket).toBe('le150');
    expect(event?.evidence.accBucket).toBe('le20');
    expect(event?.evidence.liveShare).toBe(true);
    expect(run([fix(100, 0), fix(100, 61, { accuracy: 35 })]).events[0]?.evidence.accBucket).toBe(
      'le50',
    );
  });

  it('emits nothing but the whitelisted keys, and no coordinate anywhere', () => {
    const event = run([fix(100, 0), fix(100, 61)]).events[0];
    expect(Object.keys(event?.evidence ?? {}).sort()).toEqual([
      'accBucket',
      'distBucket',
      'dwellS',
      'liveShare',
      'mockedSeen',
      'teleportSeen',
    ]);
    const text = JSON.stringify(event);
    expect(text).not.toContain(String(CAMPUS.latitude).slice(0, 5));
    expect(text).not.toMatch(/lat|lng|lon/i);
  });

  it('caps the dwell at 600 s', () => {
    expect(run([fix(100, 0), fix(100, 700)]).events[0]?.evidence.dwellS).toBe(600);
  });

  it('ignores a cached fix: stamped over 30 s from the device clock, or without a usable accuracy', () => {
    const detector = createArrivalDetector(TARGET);
    expect(detector.consider(fix(100, 0), T0 + 31_000)).toBeNull();
    expect(detector.consider(fix(100, 61), T0 + 61_000 + 31_000)).toBeNull();
    expect(detector.consider(fix(100, 0, { accuracy: null }), T0)).toBeNull();
    expect(detector.consider(fix(100, 0, { timestamp: Number.NaN }), T0)).toBeNull();
  });

  it('fires once; rearm lets the next confirmation fire again', () => {
    const { events, detector } = run([fix(100, 0), fix(100, 61), fix(100, 90), fix(100, 130)]);
    expect(events).toHaveLength(1);
    detector.rearm();
    expect(detector.consider(fix(100, 140), T0 + 140_000)).not.toBeNull();
  });

  describe("streams at the live task's real rate (a fix every 10 s)", () => {
    const every10 = (m: (i: number) => number, count: number, extra: Partial<Fix> = {}) =>
      Array.from({ length: count }, (_, i) => fix(m(i), i * 10, extra));

    it('gives no event for a 40 s queue of a car that does not move, then leaving (04 §6.6)', () => {
      const queue = [...every10((i) => 250 + (i % 2), 5), fix(600, 60, { accuracy: 8 })];
      expect(run(queue).events).toEqual([]);
    });

    it('gives no event for a car that drives into the queue and then waits, however fast it came', () => {
      const approach = [fix(370, -10), fix(290, 0), ...every10(() => 240, 5, { speed: 0 })];
      const queue = approach.map((f, i) =>
        i < 2 ? f : { ...f, timestamp: T0 + (i - 1) * 10_000 },
      );
      expect(run([...queue, fix(600, 60, { accuracy: 8 })]).events).toEqual([]);
    });

    it('confirms a car that parks by its dwell, 60 s after the entry', () => {
      const { events } = run(every10((i) => 100 + (i % 2), 8));
      expect(events).toHaveLength(1);
      expect(events[0]?.evidence.dwellS).toBe(60);
    });

    it('confirms a car that drives on inside by transit, 30 s after the entry', () => {
      const { events } = run(every10((i) => 20 * i, 6));
      expect(events).toHaveLength(1);
      expect(events[0]?.evidence.dwellS).toBe(30);
    });
  });

  it('dates the entry however late the fix was delivered: one clock for the time and the dwell', () => {
    const detector = createArrivalDetector(TARGET);
    detector.consider(fix(100, 0), T0);
    const event = detector.consider(fix(100, 60), T0 + 85_000); // delivered 25 s late (still within 30 s)
    const entryMs = T0;
    const a = (event?.confirmedAtMs ?? 0) - (event?.evidence.dwellS ?? 0) * 1000;
    expect(a - entryMs).toBeGreaterThanOrEqual(0);
    expect(a - entryMs).toBeLessThanOrEqual(9000);
  });

  describe('flags and bad input', () => {
    it('flags a jump in a stream of fixes a second apart (iOS asks for no time interval)', () => {
      // 20 s at 6 km, then a jump to the campus, parked: every gap is 1 s
      const far = Array.from({ length: 20 }, (_, i) => fix(6000, i));
      const near = Array.from({ length: 70 }, (_, i) => fix(100, 20 + i));
      expect(run([...far, ...near]).events[0]?.evidence.teleportSeen).toBe(true);
      // and an honest drive at 8 m/s, a fix a second, is not flagged
      const drive = Array.from({ length: 80 }, (_, i) => fix(600 - 8 * i, i));
      expect(run(drive).events[0]?.evidence.teleportSeen).toBe(false);
    });

    it('does not judge two fixes 1 s apart for a jump, however far apart they read', () => {
      const noisy = [fix(100, 0, { accuracy: 45 }), fix(160, 1, { accuracy: 45 }), fix(160, 62)];
      expect(run(noisy).events[0]?.evidence.teleportSeen).toBe(false);
    });

    it('counts a mock flag on any fix of the session: unsure, outside, or before a re-entry', () => {
      expect(
        run([fix(100, 0), fix(100, 20, { accuracy: 80, mocked: true }), fix(100, 61)]).events[0]
          ?.evidence.mockedSeen,
      ).toBe(true);
      const reentry = [
        fix(100, 0, { mocked: true }),
        fix(800, 10, { accuracy: 10 }),
        fix(100, 20),
        fix(100, 81),
      ];
      expect(run(reentry).events[0]?.evidence.mockedSeen).toBe(true);
    });

    it('drops a (0, 0) or out-of-range fix like the throttle does: no jump, no reset', () => {
      const glitch = { latitude: 0, longitude: 0 };
      const stream = [
        fix(100, 0),
        { ...fix(0, 10), ...glitch },
        { ...fix(0, 15), latitude: 91 },
        fix(100, 62),
      ];
      const event = run(stream).events[0];
      expect(event?.evidence.teleportSeen).toBe(false);
      expect(event?.evidence.dwellS).toBe(60);
    });

    it('does not count a repeated fix, and ignores one that arrives out of order', () => {
      expect(run([fix(0, 0), fix(60, 32), fix(60, 32)]).events).toEqual([]); // 2 distinct fixes: no transit
      const repeated = [fix(0, 0), fix(60, 20), fix(60, 20), fix(60, 25)];
      expect(run(repeated).events).toEqual([]);
      const late = [fix(100, 0), fix(100, 40), fix(800, -5, { accuracy: 10 }), fix(100, 61)];
      expect(run(late).events).toHaveLength(1);
    });
  });
});

// report_arrival takes a geofence as a replacement only with these keys (03 §3.10): a real report must carry them.
describe('the detector’s report as the server receives it', () => {
  it('carries every piece of evidence a replacing geofence needs', async () => {
    const event = run([fix(100, 0), fix(105, 62)]).events[0];
    if (event === undefined) throw new Error('the detector gave no event');
    const sent: unknown[] = [];
    const client = {
      rpc: (_name: string, args: unknown) => {
        sent.push(args);
        return { abortSignal: () => Promise.resolve({ data: null, error: null, status: 200 }) };
      },
    };
    await reportGeofenceArrival(
      client,
      {
        tripId: '11111111-1111-4111-8111-111111111111',
        clientEventId: '22222222-2222-4222-8222-222222222222',
        clientTs: new Date(event.confirmedAtMs).toISOString(),
        evidence: event.evidence,
      },
      new AbortController().signal,
    );
    expect(sent[0]).toMatchObject({
      p_source: 'geofence',
      p_evidence: {
        dist_bucket: 'le150',
        acc_bucket: 'le20',
        dwell_s: 60,
        mocked_seen: false,
        teleport_seen: false,
      },
    });
  });
});
