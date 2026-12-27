// edit.ts with a moved pin (B36 pin edit, part 1; 03 §3.8, 04 §3.3.2 step 6): the driver's end takes the new point,
// the base route of the pin and the campus is quoted with it, and the pin is checked like a publish pin (snap, a
// road, a distance). Without a pin nothing changes: no base keys, the stored legs, the old point.
import assert from 'node:assert/strict';
import { fallbackLeg, type LngLat } from '../_shared/geo.ts';
import { OsrmError, type Osrm } from '../_shared/osrm.ts';
import { editQuote } from './edit.ts';
import { QuoteError } from './quote.ts';
import { EARLIER, ME, STOP, context, downOsrm, legOsrm, quote } from './edit-fixtures.ts';

const PIN: LngLat = [35.605, 33.955];
const CAMPUS: LngLat = [35.5635, 33.8654];
const stopsOf = (q: Awaited<ReturnType<typeof quote>>) =>
  q.stored.stops as { point: LngLat; leg_distance_m?: number; leg_duration_s?: number }[];

/** The campus end of a from-campus trip: the campus first, the driver's drop-off point last. */
const fromCampus = () =>
  context({
    direction: 'from_campus',
    latest_arrival_at: null,
    stops: context().stops.map((s) =>
      s.seq === 0
        ? { ...s, kind: 'origin', point: CAMPUS, label: 'CST Mar Roukoz' }
        : s.seq === 1
          ? { ...s, kind: 'dropoff' }
          : { ...s, kind: 'destination', point: [35.6, 33.95] as LngLat, label: 'Home' },
    ),
  });

Deno.test(
  'to a campus: the start takes the pin and the base route is the pin to the campus',
  async () => {
    const q = await editQuote(context(), EARLIER, legOsrm, ME, 'edit', PIN);
    assert.deepEqual(stopsOf(q)[0]!.point, PIN);
    assert.deepEqual(stopsOf(q)[1]!.point, [35.595, 33.935], 'the passenger stop stays');
    assert.deepEqual(stopsOf(q)[2]!.point, CAMPUS, 'and the campus');
    assert.equal(q.stored.base_distance_m, 8_000);
    assert.equal(q.stored.base_duration_s, 800);
    assert.equal(q.stored.estimated, false);
  },
);

Deno.test(
  'from a campus: the last stop takes the pin and the base route is the campus to the pin',
  async () => {
    const seen: LngLat[][] = [];
    const spy: Osrm = {
      nearest: legOsrm.nearest,
      route: (points) => {
        seen.push(points);
        return legOsrm.route(points);
      },
    };
    const q = await editQuote(fromCampus(), EARLIER, spy, ME, 'edit', PIN);
    const stops = stopsOf(q);
    assert.deepEqual(stops[2]!.point, PIN);
    assert.deepEqual(stops[0]!.point, CAMPUS);
    assert.deepEqual(seen[0], [CAMPUS, PIN], 'the base route runs from the campus');
    assert.equal(q.stored.base_distance_m, 8_000);
  },
);

Deno.test('no pin: no base keys and the stored point', async () => {
  const q = await quote();
  assert.ok(!('base_distance_m' in q.stored) && !('base_duration_s' in q.stored));
  assert.deepEqual(stopsOf(q)[0]!.point, [35.6, 33.95]);
});

Deno.test('a pin within a metre of the stop is not a move', async () => {
  const q = await editQuote(context(), EARLIER, legOsrm, ME, 'edit', [35.600003, 33.950003]);
  assert.ok(!('base_distance_m' in q.stored));
  assert.deepEqual(stopsOf(q)[0]!.point, [35.6, 33.95], 'the stored point stays');
});

Deno.test('the hash covers the pin', async () => {
  const a = await editQuote(context(), EARLIER, legOsrm, ME, 'edit', PIN);
  const b = await editQuote(context(), EARLIER, legOsrm, ME, 'edit', [35.606, 33.955]);
  const c = await quote();
  assert.notEqual(a.stored.inputs_hash, b.stored.inputs_hash);
  assert.notEqual(a.stored.inputs_hash, c.stored.inputs_hash);
});

Deno.test('a pin far from any road is pin_off_road, before any route', async () => {
  const far: Osrm = { nearest: () => Promise.resolve(800), route: legOsrm.route };
  await assert.rejects(
    editQuote(context(), EARLIER, far, ME, 'edit', PIN),
    (e: unknown) =>
      e instanceof QuoteError &&
      e.status === 400 &&
      e.code === 'pin_off_road' &&
      e.detail.field === 'pin',
  );
});

Deno.test('a pin with no road to the campus is pin_off_road', async () => {
  const none: Osrm = {
    nearest: legOsrm.nearest,
    route: () => Promise.reject(new OsrmError('no_route')),
  };
  await assert.rejects(
    editQuote(context(), EARLIER, none, ME, 'edit', PIN),
    (e: unknown) => e instanceof QuoteError && e.code === 'pin_off_road',
  );
});

Deno.test(
  'a stop no road reaches is not the pin fault: the stops are estimated, the pin is kept',
  async () => {
    const twoOnly: Osrm = {
      nearest: legOsrm.nearest,
      route: (points) =>
        points.length > 2 ? Promise.reject(new OsrmError('no_route')) : legOsrm.route(points),
    };
    const q = await editQuote(context(), EARLIER, twoOnly, ME, 'edit', PIN);
    assert.equal(q.stored.estimated, true);
    assert.deepEqual(stopsOf(q)[0]!.point, PIN);
    assert.equal(q.stored.base_distance_m, 8_000, 'the road distance OSRM measured is kept');
    assert.equal(q.stored.base_duration_s, 800);
  },
);

Deno.test('a pin too near the campus is route_too_short, as at publish', async () => {
  const near: Osrm = {
    nearest: legOsrm.nearest,
    route: (points) =>
      Promise.resolve({
        distanceM: 400 * (points.length - 1),
        durationS: 60 * (points.length - 1),
        legs: points.slice(1).map(() => ({ distanceM: 400, durationS: 60 })),
        line: points,
      }),
  };
  await assert.rejects(
    editQuote(context(), EARLIER, near, ME, 'edit', PIN),
    (e: unknown) => e instanceof QuoteError && e.code === 'route_too_short',
  );
});

Deno.test(
  'OSRM down: the legs at the moved end and the base route are straight-line estimates',
  async () => {
    const q = await editQuote(context(), EARLIER, downOsrm, ME, 'edit', PIN);
    const stops = stopsOf(q);
    const first = fallbackLeg(PIN, [35.595, 33.935]);
    assert.equal(
      stops[1]!.leg_distance_m,
      first.distanceM,
      'the leg from the new start is not the stored one',
    );
    assert.notEqual(first.distanceM, 8_000);
    assert.equal(stops[2]!.leg_distance_m, 8_000, 'the other leg keeps its stored value');
    const base = fallbackLeg(PIN, CAMPUS);
    assert.equal(q.stored.base_distance_m, base.distanceM);
    assert.equal(q.stored.base_duration_s, base.durationS);
    assert.equal(q.stored.estimated, true);
    assert.equal(q.stored.provider, 'fallback');
  },
);

Deno.test('OSRM down, from a campus: the last leg is the estimate', async () => {
  const q = await editQuote(fromCampus(), EARLIER, downOsrm, ME, 'edit', PIN);
  const stops = stopsOf(q);
  assert.equal(stops[2]!.leg_distance_m, fallbackLeg([35.595, 33.935], PIN).distanceM);
  assert.equal(stops[1]!.leg_distance_m, 8_000);
});

Deno.test('a recompute quote takes no pin', async () => {
  await assert.rejects(editQuote(context(), EARLIER, legOsrm, ME, 'recompute', PIN));
});

Deno.test('the moved stop keeps its id and label', async () => {
  const q = await editQuote(context(), EARLIER, legOsrm, ME, 'edit', PIN);
  const first = q.stored.stops as { stop_id: string; label: string }[];
  assert.equal(first[0]!.stop_id, STOP(0));
  assert.equal(first[0]!.label, 'Fixture O');
});

Deno.test(
  'a pin outside Lebanon is pin_out_of_area, with OSRM up or down, before any call',
  async () => {
    let calls = 0;
    const spy: Osrm = {
      nearest: () => {
        calls++;
        return Promise.resolve(0);
      },
      route: (points) => {
        calls++;
        return legOsrm.route(points);
      },
    };
    for (const out of [
      [0, 0],
      [36.7, 33.9],
      [35.6, 34.8],
      [35.0, 33.9],
      [35.6, 33.0],
    ] as LngLat[]) {
      for (const osrm of [spy, downOsrm]) {
        await assert.rejects(
          editQuote(context(), EARLIER, osrm, ME, 'edit', out),
          (e: unknown) =>
            e instanceof QuoteError &&
            e.status === 400 &&
            e.code === 'pin_out_of_area' &&
            e.detail.field === 'pin',
          String(out),
        );
      }
    }
    assert.equal(calls, 0);
  },
);

Deno.test('the edges of the Lebanon box are inside', async () => {
  for (const edge of [
    [35.1, 33.9],
    [36.63, 33.9],
    [35.6, 33.05],
    [35.6, 34.7],
  ] as LngLat[]) {
    const q = await editQuote(context(), EARLIER, downOsrm, ME, 'edit', edge).catch((e) => e);
    assert.ok(!(q instanceof QuoteError && q.code === 'pin_out_of_area'), String(edge));
  }
});
