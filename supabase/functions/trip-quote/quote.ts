// trip-quote's publish computation (B15 part 3d; 03 §4.3, 04 §3.3.2, §3.4, §3.7): the snap check, the route through
// OSRM or the straight-line fallback, the length check, the ETA model, the line simplified, and the row
// svc.store_route_quote stores. Pure apart from the OSRM client it is given; it never logs.
import { planStopTimes, type TodFactors } from '../_shared/eta-model.ts';
import { encodePolyline, fallbackLeg, simplify, type LngLat } from '../_shared/geo.ts';
import { OsrmError, type Osrm } from '../_shared/osrm.ts';
import { routeKey } from '../_shared/route-key.ts';

export type Direction = 'to_campus' | 'from_campus';

export interface PublishInput {
  campusId: string;
  direction: Direction;
  /** The driver's pin, [lng, lat], rounded to 5 decimals. */
  point: LngLat;
  departureAt: Date;
}

/** svc.quote_context's answer. */
export interface QuoteContext {
  campus: { point: LngLat; label: string };
  home_label: string;
  settings: {
    tod_factors: TodFactors;
    slice_s: number;
    dwell_s: number;
    max_snap_m: number;
    min_distance_m: number;
    simplify_tolerance_m: number;
    dataset_version: string;
  };
  holidays: string[];
}

/** A refusal in 03 §1.3's shape: the app reads it as it reads an RPC's. */
export class QuoteError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: Record<string, unknown>;
  constructor(status: number, code: string, detail: Record<string, unknown>) {
    super(code);
    this.name = 'QuoteError';
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
  body(): { code: string; message: string; details: string; hint: string } {
    return {
      code: `PT${String(this.status)}`,
      message: this.code,
      details: JSON.stringify(this.detail),
      hint: `errors.${this.code}`,
    };
  }
}

export interface PublishQuote {
  /** What svc.store_route_quote stores. */
  stored: Record<string, unknown>;
  /** What the app gets beside the quote id and its expiry. */
  view: {
    distance_m: number;
    duration_s: number;
    arrival_at: string;
    campus_eta_at: string | null;
    estimated: boolean;
    route: string;
  };
}

/** The longest a publish waits for a saved route: the app gives up at 10 s, and the route server still has to answer. */
const SAVED_ROUTE_MS = 1_000;

/** `promise`, or null after `ms`; the timer is cleared either way. */
async function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: number | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

const DATASET = /^[A-Za-z0-9._:-]{1,64}$/;

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** svc.read_route's row, or null when it is a miss or not what the cache holds. */
function savedRoute(row: unknown): { distanceM: number; durationS: number; line: LngLat[] } | null {
  const r = row as {
    distance_m?: unknown;
    duration_s?: unknown;
    route_line?: { coordinates?: unknown };
  } | null;
  const positive = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0;
  const line = r?.route_line?.coordinates;
  if (!positive(r?.distance_m) || !positive(r?.duration_s)) return null;
  if (!Array.isArray(line) || line.length < 2) return null;
  const pair = (p: unknown) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  if (!line.every(pair)) return null;
  return { distanceM: r.distance_m, durationS: r.duration_s, line: line as LngLat[] };
}

/**
 * 04 §3.3.1 `publish`: [pin, campus] to a campus, [campus, pin] from it. `readRoute` answers svc.read_route: a saved
 * route (04 §3.3.5: only curated places are saved) replaces both OSRM calls. Nothing is written here, so a member's
 * own pin is never cached.
 */
export async function publishQuote(
  input: PublishInput,
  ctx: QuoteContext,
  osrm: Osrm,
  requestedBy: string,
  readRoute?: (key: string) => Promise<unknown>,
): Promise<PublishQuote> {
  const s = ctx.settings;
  const toCampus = input.direction === 'to_campus';
  const ends: [LngLat, LngLat] = toCampus
    ? [input.point, ctx.campus.point]
    : [ctx.campus.point, input.point];

  const dataset =
    s.dataset_version === 'unset' || !DATASET.test(s.dataset_version) ? null : s.dataset_version;
  let saved: ReturnType<typeof savedRoute> = null;
  if (dataset !== null && readRoute !== undefined) {
    try {
      saved = savedRoute(await within(readRoute(await routeKey(ends, dataset)), SAVED_ROUTE_MS));
    } catch {
      // The cache is a shortcut: without it the route server answers.
    }
  }

  // 04 §3.3.2 steps 2 and 4; §3.7 when OSRM does not answer.
  let estimated = false;
  let distanceM: number;
  let durationS: number;
  let line: LngLat[];
  try {
    let route = saved;
    if (route === null) {
      const snapM = await osrm.nearest(input.point);
      if (snapM > s.max_snap_m) throw new QuoteError(400, 'pin_off_road', { field: 'pin' });
      route = await osrm.route(ends);
    }
    distanceM = route.distanceM;
    durationS = route.durationS;
    line = route.line;
  } catch (error) {
    if (error instanceof OsrmError && error.kind === 'no_route') {
      throw new QuoteError(400, 'pin_off_road', { field: 'pin' });
    }
    if (!(error instanceof OsrmError)) throw error;
    estimated = true;
    ({ distanceM, durationS } = fallbackLeg(ends[0], ends[1]));
    line = [ends[0], ends[1]];
  }
  if (distanceM < s.min_distance_m) {
    throw new QuoteError(400, 'route_too_short', { field: 'pin', min_m: s.min_distance_m });
  }

  // 04 §3.4: the ETA model, with the all-campus holidays as Sundays.
  const holidays = new Set(ctx.holidays);
  const [arrival] = planStopTimes([durationS], input.departureAt, ['destination'], [null], {
    factors: s.tod_factors,
    sliceS: s.slice_s,
    dwellS: s.dwell_s,
    isHoliday: (date) => holidays.has(date),
  });
  const arrivalAt = arrival!.toISOString();
  const departureAt = input.departureAt.toISOString();
  const campusEtaAt = toCampus ? arrivalAt : null;
  const simplified = simplify(line, s.simplify_tolerance_m);
  const version = estimated ? null : dataset;
  const labels = toCampus ? [ctx.home_label, ctx.campus.label] : [ctx.campus.label, ctx.home_label];

  const stored = {
    mode: 'publish',
    requested_by: requestedBy,
    inputs_hash: await sha256Hex(
      JSON.stringify([
        'publish',
        input.campusId,
        input.direction,
        input.point,
        departureAt,
        version,
        requestedBy,
      ]),
    ),
    stops: [
      { seq: 0, kind: 'origin', point: ends[0], label: labels[0], eta_at: departureAt },
      { seq: 1, kind: 'destination', point: ends[1], label: labels[1], eta_at: arrivalAt },
    ],
    route_line: { type: 'LineString', coordinates: simplified },
    distance_m: distanceM,
    duration_s: durationS,
    detour_m: 0,
    detour_s: 0,
    campus_eta_at: campusEtaAt,
    breaks_promise: false,
    provider: estimated ? 'fallback' : 'osrm',
    base_distance_m: distanceM,
    base_duration_s: durationS,
    osrm_dataset_version: version,
    estimated,
  };
  return {
    stored,
    view: {
      distance_m: distanceM,
      duration_s: durationS,
      arrival_at: arrivalAt,
      campus_eta_at: campusEtaAt,
      estimated,
      route: encodePolyline(simplified),
    },
  };
}
