// quote.ts (B15 part 3d; 03 §4.3, 04 §3.3.2, §3.4, §3.7): the publish computation with a fake OSRM.
import assert from 'node:assert/strict';
import type { LngLat } from '../_shared/geo.ts';
import { OsrmError, type Osrm, type OsrmRoute } from '../_shared/osrm.ts';
import { routeKey } from '../_shared/route-key.ts';
import { publishQuote, QuoteError, type QuoteContext } from './quote.ts';

const PIN: LngLat = [35.59512, 33.92353];
const CST: LngLat = [35.5635, 33.8654];
const ME = '5b000000-0000-4000-8000-000000000001';

const ctx = (
  over: Partial<QuoteContext['settings']> = {},
  holidays: string[] = [],
): QuoteContext => ({
  campus: { point: CST, label: 'CST Mar Roukoz' },
  home_label: 'Fixture Near',
  settings: {
    tod_factors: {
      windows: [
        { days: [1, 2, 3, 4, 5], start: '06:30', end: '07:00', factor: 1.4 },
        { days: [1, 2, 3, 4, 5], start: '07:00', end: '08:30', factor: 1.8 },
      ],
      otherwise: 1.05,
    },
    slice_s: 900,
    dwell_s: 60,
    max_snap_m: 500,
    min_distance_m: 1000,
    simplify_tolerance_m: 10,
    dataset_version: '2026-12-01',
    ...over,
  },
  holidays,
});

function fakeOsrm(
  opts: { snap?: number | OsrmError; route?: OsrmRoute | OsrmError } = {},
): Osrm & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    nearest(point) {
      calls.push(`nearest ${point.join(',')}`);
      const snap = opts.snap ?? 12;
      return snap instanceof OsrmError ? Promise.reject(snap) : Promise.resolve(snap);
    },
    route(points) {
      calls.push(`route ${points.map((p) => p.join(',')).join(';')}`);
      const route = opts.route ?? {
        distanceM: 20_300,
        durationS: 1_200,
        legs: [{ distanceM: 20_300, durationS: 1_200 }],
        line: [points[0]!, [35.58, 33.9], points[1]!],
      };
      return route instanceof OsrmError ? Promise.reject(route) : Promise.resolve(route);
    },
  };
}

// ETA-1 (04 §3.8): Tue 6 Oct 2026, 07:20 Beirut (04:20Z), 1,200 s at 1.80 -> 07:56:00 (04:56Z).
const ETA1 = new Date('2026-10-06T04:20:00Z');

Deno.test(
  'to a campus: [pin, campus], the ETA model, the base route and the row the store takes',
  async () => {
    const osrm = fakeOsrm();
    const q = await publishQuote(
      { campusId: 'c', direction: 'to_campus', point: PIN, departureAt: ETA1 },
      ctx(),
      osrm,
      ME,
    );
    assert.deepEqual(osrm.calls, [
      `nearest ${PIN.join(',')}`,
      `route ${PIN.join(',')};${CST.join(',')}`,
    ]);
    assert.equal(q.view.arrival_at, '2026-10-06T04:56:00.000Z');
    assert.equal(q.view.campus_eta_at, '2026-10-06T04:56:00.000Z');
    assert.equal(q.view.duration_s, 1_200);
    assert.equal(q.view.distance_m, 20_300);
    assert.equal(q.view.estimated, false);
    assert.equal(typeof q.view.route, 'string');
    const s = q.stored;
    assert.deepEqual(s.stops, [
      {
        seq: 0,
        kind: 'origin',
        point: PIN,
        label: 'Fixture Near',
        eta_at: '2026-10-06T04:20:00.000Z',
      },
      {
        seq: 1,
        kind: 'destination',
        point: CST,
        label: 'CST Mar Roukoz',
        eta_at: '2026-10-06T04:56:00.000Z',
      },
    ]);
    assert.equal(s.mode, 'publish');
    assert.equal(s.requested_by, ME);
    assert.equal(s.provider, 'osrm');
    assert.equal(s.estimated, false);
    assert.equal(s.osrm_dataset_version, '2026-12-01');
    assert.equal(s.base_distance_m, 20_300);
    assert.equal(s.base_duration_s, 1_200);
    assert.equal(s.detour_m, 0);
    assert.equal(s.detour_s, 0);
    assert.equal(s.breaks_promise, false);
    assert.match(s.inputs_hash as string, /^[0-9a-f]{64}$/);
    assert.equal((s.route_line as { type: string }).type, 'LineString');
    assert.ok(
      !('traffic' in s) && !('price_preview_minor' in s),
      'no traffic value and no price is stored (PV-3)',
    );
  },
);

Deno.test('from a campus: [campus, pin], and no campus ETA', async () => {
  const osrm = fakeOsrm();
  const q = await publishQuote(
    { campusId: 'c', direction: 'from_campus', point: PIN, departureAt: ETA1 },
    ctx(),
    osrm,
    ME,
  );
  assert.equal(osrm.calls[1], `route ${CST.join(',')};${PIN.join(',')}`);
  assert.equal(q.view.campus_eta_at, null);
  assert.equal(q.stored.campus_eta_at, null);
  assert.deepEqual(
    (q.stored.stops as { label: string }[]).map((x) => x.label),
    ['CST Mar Roukoz', 'Fixture Near'],
  );
});

Deno.test('an all-campus holiday reads as a Sunday (ETA-6: 1.05)', async () => {
  const q = await publishQuote(
    { campusId: 'c', direction: 'to_campus', point: PIN, departureAt: ETA1 },
    ctx({}, ['2026-10-06']),
    fakeOsrm(),
    ME,
  );
  assert.equal(q.view.arrival_at, '2026-10-06T04:41:00.000Z', '1,200 s x 1.05 = 1,260 s');
});

Deno.test(
  'a pin OSRM snaps more than route.max_snap_m away is pin_off_road; at the limit it is not',
  async () => {
    await assert.rejects(
      publishQuote(
        { campusId: 'c', direction: 'to_campus', point: PIN, departureAt: ETA1 },
        ctx(),
        fakeOsrm({ snap: 500.5 }),
        ME,
      ),
      (e: unknown) => e instanceof QuoteError && e.status === 400 && e.code === 'pin_off_road',
    );
    await publishQuote(
      { campusId: 'c', direction: 'to_campus', point: PIN, departureAt: ETA1 },
      ctx(),
      fakeOsrm({ snap: 500 }),
      ME,
    );
    await assert.rejects(
      publishQuote(
        { campusId: 'c', direction: 'to_campus', point: PIN, departureAt: ETA1 },
        ctx({ max_snap_m: 100 }),
        fakeOsrm({ snap: 101 }),
        ME,
      ),
      (e: unknown) => e instanceof QuoteError && e.code === 'pin_off_road',
      'the setting is read, never built in',
    );
  },
);

Deno.test('OSRM finding no road for the pin is pin_off_road, never the fallback', async () => {
  for (const at of ['snap', 'route'] as const) {
    await assert.rejects(
      publishQuote(
        { campusId: 'c', direction: 'to_campus', point: PIN, departureAt: ETA1 },
        ctx(),
        fakeOsrm({ [at]: new OsrmError('no_route') }),
        ME,
      ),
      (e: unknown) => e instanceof QuoteError && e.code === 'pin_off_road',
    );
  }
});

Deno.test(
  'OSRM down: the straight line x 1.4 at 30 km/h, estimated, fallback, no dataset (04 §3.7)',
  async () => {
    for (const at of ['snap', 'route'] as const) {
      const q = await publishQuote(
        { campusId: 'c', direction: 'to_campus', point: PIN, departureAt: ETA1 },
        ctx(),
        fakeOsrm({ [at]: new OsrmError('unavailable') }),
        ME,
      );
      assert.equal(q.view.estimated, true);
      assert.equal(q.stored.provider, 'fallback');
      assert.equal(q.stored.estimated, true);
      assert.equal(q.stored.osrm_dataset_version, null);
      assert.deepEqual((q.stored.route_line as { coordinates: LngLat[] }).coordinates, [PIN, CST]);
      assert.ok(q.view.distance_m > 7_000 && q.view.distance_m < 11_000);
    }
  },
);

Deno.test('a route under route.min_distance_m is route_too_short', async () => {
  const short: OsrmRoute = {
    distanceM: 999,
    durationS: 120,
    legs: [{ distanceM: 999, durationS: 120 }],
    line: [PIN, CST],
  };
  await assert.rejects(
    publishQuote(
      { campusId: 'c', direction: 'to_campus', point: PIN, departureAt: ETA1 },
      ctx(),
      fakeOsrm({ route: short }),
      ME,
    ),
    (e: unknown) =>
      e instanceof QuoteError &&
      e.code === 'route_too_short' &&
      e.body().hint === 'errors.route_too_short' &&
      e.body().code === 'PT400',
  );
});

Deno.test('a dataset version the store would refuse is sent as null', async () => {
  const q = await publishQuote(
    { campusId: 'c', direction: 'to_campus', point: PIN, departureAt: ETA1 },
    ctx({ dataset_version: 'bad version!' }),
    fakeOsrm(),
    ME,
  );
  assert.equal(q.stored.osrm_dataset_version, null);
});

Deno.test('the seed value "unset" (no OSRM build yet) is sent as null', async () => {
  const q = await publishQuote(
    { campusId: 'c', direction: 'to_campus', point: PIN, departureAt: ETA1 },
    ctx({ dataset_version: 'unset' }),
    fakeOsrm(),
    ME,
  );
  assert.equal(q.stored.osrm_dataset_version, null);
});

Deno.test('the inputs hash follows the inputs', async () => {
  const one = (direction: 'to_campus' | 'from_campus', at = ETA1) =>
    publishQuote(
      { campusId: 'c', direction, point: PIN, departureAt: at },
      ctx(),
      fakeOsrm(),
      ME,
    ).then((q) => q.stored.inputs_hash);
  assert.equal(await one('to_campus'), await one('to_campus'));
  assert.notEqual(await one('to_campus'), await one('from_campus'));
  assert.notEqual(await one('to_campus'), await one('to_campus', new Date('2026-10-06T04:21:00Z')));
});

// 04 §3.3.5: a saved route (the demo's seeded place pairs) answers a publish quote without OSRM.
const SAVED = {
  distance_m: 19_900,
  duration_s: 1_200,
  route_line: { type: 'LineString', coordinates: [PIN, [35.57, 33.89], CST] },
};
const publish = (osrm: Osrm, saved: (key: string) => Promise<unknown>, context = ctx()) =>
  publishQuote(
    { campusId: 'c', direction: 'to_campus', point: PIN, departureAt: ETA1 },
    context,
    osrm,
    ME,
    saved,
  );

Deno.test('a saved route is used and OSRM is not asked', async () => {
  const osrm = fakeOsrm();
  const keys: string[] = [];
  const q = await publish(osrm, (key) => {
    keys.push(key);
    return Promise.resolve(SAVED);
  });
  assert.deepEqual(keys, [await routeKey([PIN, CST], '2026-12-01')]);
  assert.deepEqual(osrm.calls, []);
  assert.equal(q.view.distance_m, 19_900);
  assert.equal(q.view.estimated, false);
  assert.equal(q.stored.provider, 'osrm');
  assert.equal(q.stored.osrm_dataset_version, '2026-12-01');
});

Deno.test('a miss, a failed read or a malformed row goes to OSRM', async () => {
  const answers = [
    () => Promise.resolve(null),
    () => Promise.reject(new Error('down')),
    () => Promise.resolve({ ...SAVED, distance_m: 0 }),
    () => Promise.resolve({ ...SAVED, route_line: { type: 'LineString', coordinates: [PIN] } }),
  ];
  for (const answer of answers) {
    const osrm = fakeOsrm();
    const q = await publish(osrm, answer);
    assert.equal(osrm.calls.length, 2);
    assert.equal(q.view.distance_m, 20_300);
  }
});

Deno.test('with no dataset version nothing is read', async () => {
  let reads = 0;
  await publish(
    fakeOsrm(),
    () => {
      reads += 1;
      return Promise.resolve(SAVED);
    },
    ctx({ dataset_version: 'unset' }),
  );
  assert.equal(reads, 0);
});

Deno.test('the route key separates direction and dataset, and shows no coordinate', async () => {
  const key = await routeKey([PIN, CST], '2026-12-01');
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.notEqual(key, await routeKey([CST, PIN], '2026-12-01'));
  assert.notEqual(key, await routeKey([PIN, CST], '2026-12-02'));
});

Deno.test('a read that never answers holds the quote for a second at most', async () => {
  const osrm = fakeOsrm();
  const started = performance.now();
  const q = await publish(osrm, () => new Promise(() => {}));
  assert.ok(performance.now() - started < 3_000);
  assert.equal(q.view.distance_m, 20_300);
});

Deno.test('a saved route from a campus is used, and a too short one is still refused', async () => {
  const from = { campusId: 'c', direction: 'from_campus' as const, point: PIN, departureAt: ETA1 };
  const keys: string[] = [];
  const q = await publishQuote(from, ctx(), fakeOsrm(), ME, (key) => {
    keys.push(key);
    return Promise.resolve(SAVED);
  });
  assert.deepEqual(keys, [await routeKey([CST, PIN], '2026-12-01')]);
  assert.equal(q.view.distance_m, 19_900);
  await assert.rejects(
    publish(fakeOsrm(), () => Promise.resolve({ ...SAVED, distance_m: 900 })),
    (e: unknown) => e instanceof QuoteError && e.code === 'route_too_short',
  );
});
