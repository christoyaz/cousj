// The ranking of search-trips (B30 part 2; 04 §2.4, §2.9): the server's refined detour, then the time fit, never a
// number a member could not read from search_trips. Rows are opaque beyond the four fields the ranking reads.
import assert from 'node:assert/strict';
import { rankRows, type RefineAnswer, type SearchRow } from './rank.ts';

const id = (n: number) => `7a000000-0000-4000-8000-0000000000${String(10 + n)}`;
const row = (n: number, over: Partial<SearchRow> = {}): SearchRow => ({
  trip_id: id(n),
  departure_at: `2026-10-06T0${String(4 + (n % 3))}:00:00+00:00`,
  time_delta_s: 0,
  est_detour_s: 100 + n,
  home_label: `Home ${String(n)}`,
  ...over,
});
const refined = (
  list: [number, number, number?][],
  mode: RefineAnswer['mode'] = 'refined',
): RefineAnswer => ({
  mode,
  results: list.map(([n, detour, min]) => ({
    trip_id: id(n),
    route_version: 1,
    detour_s: detour,
    detour_min_display: min ?? Math.ceil(detour / 60),
    breaks_promise: false,
  })),
});

Deno.test("no refine answer, or estimates_only: today's rows in today's order, untouched", () => {
  const rows = [row(3), row(1), row(2)];
  for (const answer of [
    null,
    refined([], 'estimates_only'),
    refined([[1, 120]], 'estimates_only'),
  ]) {
    const out = rankRows(
      rows,
      answer,
      rows.map((r) => r.trip_id),
    );
    assert.equal(out.mode, 'estimates_only');
    assert.deepEqual(out.results, rows);
    assert.deepEqual(
      out.results.map((r) => r.trip_id),
      [id(3), id(1), id(2)],
    );
  }
});

Deno.test(
  'refined: bucketed detour first, then the time fit, the departure and the trip id',
  () => {
    const rows = [
      row(1, { time_delta_s: -600 }),
      row(2, { time_delta_s: 60 }),
      row(3, { time_delta_s: -60 }),
      row(4, { time_delta_s: 60, departure_at: '2026-10-06T03:00:00+00:00' }),
      row(5, { time_delta_s: 60, departure_at: '2026-10-06T03:00:00+00:00' }),
    ];
    const out = rankRows(
      rows,
      refined([
        [1, 240],
        [2, 120],
        [3, 240],
        [4, 240],
        [5, 240],
      ]),
      rows.map((r) => r.trip_id),
    );
    assert.equal(out.mode, 'refined');
    // 2 has the smallest bucket; then among 240 s: |Δt| 60 (3, 4, 5) before 600 (1); 4 and 5 tie on time and departure,
    // and 3 (departure later than 4 and 5) comes after them: 4, 5 by trip id, then 3.
    assert.deepEqual(
      out.results.map((r) => r.trip_id),
      [id(2), id(4), id(5), id(3), id(1)],
    );
  },
);

Deno.test(
  'refined: a candidate refine left out is dropped, the rows past the first ten keep their estimate after',
  () => {
    const rows = Array.from({ length: 14 }, (_, i) => row(i));
    const asked = rows.slice(0, 10).map((r) => r.trip_id);
    // refine answers 0, 2 and 5 only: the other seven of the first ten are over the detour cap or unroutable
    const out = rankRows(
      rows,
      refined([
        [5, 120],
        [0, 360],
        [2, 120],
      ]),
      asked,
    );
    assert.deepEqual(
      out.results.map((r) => r.trip_id),
      [id(2), id(5), id(0), id(10), id(11), id(12), id(13)],
    );
    // the refined ones carry the three member fields; the others are untouched
    const [first, , , tail] = out.results as Record<string, unknown>[];
    assert.equal(first!.detour_s, 120);
    assert.equal(first!.detour_min_display, 2);
    assert.equal(first!.breaks_promise, false);
    assert.equal(first!.est_detour_s, 102); // the estimate stays
    assert.equal('detour_s' in tail!, false);
    assert.deepEqual(tail, rows[10]);
  },
);

Deno.test(
  'refined: an id that was not asked, or twice, is ignored; the rows are never changed in place',
  () => {
    const rows = [row(1), row(2)];
    const copy = structuredClone(rows);
    const stray = refined([
      [1, 120],
      [1, 600],
      [9, 0],
      [2, 240],
    ]);
    const out = rankRows(rows, stray, [id(1), id(2)]);
    assert.deepEqual(
      out.results.map((r) => r.trip_id),
      [id(1), id(2)],
    );
    assert.equal((out.results[0] as Record<string, unknown>).detour_s, 120);
    assert.deepEqual(rows, copy);
  },
);

Deno.test(
  'refined with nothing asked is estimates_only, and an empty search is refined and empty',
  () => {
    assert.deepEqual(rankRows([], null, []), { mode: 'refined', results: [] });
    assert.equal(rankRows([row(1)], refined([[1, 120]]), []).mode, 'estimates_only');
  },
);

Deno.test(
  'equal in everything but the trip id: the smaller id first, whatever the input order',
  () => {
    const rows = [row(5), row(4)].map((r) => ({ ...r, departure_at: '2026-10-06T03:00:00+00:00' }));
    const out = rankRows(
      rows,
      refined([
        [4, 120],
        [5, 120],
      ]),
      [id(5), id(4)],
    );
    assert.deepEqual(
      out.results.map((r) => r.trip_id),
      [id(4), id(5)],
    );
  },
);

Deno.test('ids are matched without regard to case, in the answer and in the asked list', () => {
  const rows = [row(1), row(2)];
  const answer = refined([
    [2, 60],
    [1, 300],
  ]);
  answer.results = answer.results.map((r) => ({ ...r, trip_id: r.trip_id.toUpperCase() }));
  const out = rankRows(rows, answer, [id(1).toUpperCase(), id(2).toUpperCase()]);
  assert.deepEqual(
    out.results.map((r) => r.trip_id),
    [id(2), id(1)],
  );
});

Deno.test(
  'an id the refine was not asked about is ignored, even if it names a row past the first ten',
  () => {
    const rows = [row(1), row(2), row(3)];
    // Only rows 1 and 2 were asked; the answer also names row 3, which must stay a plain row after them.
    const out = rankRows(
      rows,
      refined([
        [2, 60],
        [1, 300],
        [3, 0],
      ]),
      [id(1), id(2)],
    );
    assert.deepEqual(
      out.results.map((r) => r.trip_id),
      [id(2), id(1), id(3)],
    );
    assert.ok(!('detour_s' in out.results[2]!));
  },
);
