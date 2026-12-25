// search-trips' ranking (B30 part 2; 04 §2.4, §2.9). The rows are search_trips' own, in its own order (the cheap
// estimate, then the time fit). With a refine answer (trip-quote's `refine`, narrowed to what a member may read: the
// detour in whole buckets, its minutes and the promise flag), the first ten rows are re-ranked by that bucketed detour,
// then |Δt|, the departure and the trip id; a candidate refine left out is dropped (over `match.max_detour_s`, not
// routable, or no longer visible); the rows past the first ten keep their estimate and follow in their own order. With
// no usable refine answer the rows go back exactly as they came: today's estimate and today's order (04 §2.9).
export type SearchRow = Record<string, unknown> & {
  trip_id: string;
  departure_at: string;
  time_delta_s: number;
};

export interface RefinedRow {
  trip_id: string;
  route_version: number;
  detour_s: number;
  detour_min_display: number;
  breaks_promise: boolean;
}

export interface RefineAnswer {
  mode: 'refined' | 'estimates_only';
  results: RefinedRow[];
}

export interface Ranked {
  mode: 'refined' | 'estimates_only';
  results: Record<string, unknown>[];
}

const at = (iso: string): number => {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
};

/**
 * `asked` is the ids the refine was asked about (the first ten rows). A row's own fields are never changed: a refined
 * row is a copy with `detour_s`, `detour_min_display` and `breaks_promise` added, and `est_detour_s` stays.
 */
export function rankRows(rows: SearchRow[], answer: RefineAnswer | null, asked: string[]): Ranked {
  if (rows.length === 0) return { mode: 'refined', results: [] };
  if (answer === null || answer.mode !== 'refined' || asked.length === 0)
    return { mode: 'estimates_only', results: rows };
  const askedSet = new Set(asked.map((a) => a.toLowerCase()));
  const refined = new Map<string, RefinedRow>();
  for (const r of answer.results) {
    const key = r.trip_id.toLowerCase();
    if (askedSet.has(key) && !refined.has(key)) refined.set(key, r);
  }
  const ranked: Record<string, unknown>[] = [];
  for (const row of rows) {
    const r = refined.get(row.trip_id.toLowerCase());
    if (r === undefined) continue;
    ranked.push({
      ...row,
      detour_s: r.detour_s,
      detour_min_display: r.detour_min_display,
      breaks_promise: r.breaks_promise,
    });
  }
  ranked.sort(
    (a, b) =>
      (a.detour_s as number) - (b.detour_s as number) ||
      Math.abs(a.time_delta_s as number) - Math.abs(b.time_delta_s as number) ||
      at(a.departure_at as string) - at(b.departure_at as string) ||
      (a.trip_id as string).localeCompare(b.trip_id as string),
  );
  const rest = rows.filter((row) => !askedSet.has(row.trip_id.toLowerCase()));
  return { mode: 'refined', results: [...ranked, ...rest] };
}
