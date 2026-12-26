// search-trips (B30 part 2; design 03 §4.4, 04 §2.4, §2.5, §2.9): POST with the member's token. The member's own
// public.search_trips (PostgREST checks the token and SQL the rest: the active member, the campus, the pin's area, the
// rows' visibility), then ONE trip-quote `refine` for the first `match.refine_top_n` (10) rows, again with the member's
// token, then the ranking (rank.ts). This function holds no service key. Anything wrong with the refine (OSRM down,
// over its budget, a 429, not deployed, a malformed answer) is `estimates_only`: the rows exactly as search_trips
// gave them. With routing off (no OSRM_URL) the refine is not called at all. The one log line holds the outcome only, never a pin, a token or a trip.
import { projectFetch } from '../_shared/project-fetch.ts';
import { rankRows, type RefineAnswer, type RefinedRow, type SearchRow } from './rank.ts';

export interface SearchTripsConfig {
  supabaseUrl: string | undefined;
  /** The publishable (anon) key PostgREST and the functions gateway ask of a member's call. */
  publicKey: string | undefined;
  /** OSRM_URL, as trip-quote reads it: unset, routing is off and there is no refine to ask for. */
  osrmUrl: string | undefined;
}

export interface SearchTripsOptions {
  config: SearchTripsConfig;
  fetch?: typeof fetch;
  /** How long the refine call may take (04 §2.3's 4 s, with the hop); a test shortens it. */
  refineTimeoutMs?: number;
  /** How long search_trips may take (a test shortens it). */
  searchTimeoutMs?: number;
  log?: (line: string) => void;
}

/** 04 §2.3: the refine's budget with the hop to trip-quote (which keeps its own 4 s for OSRM). */
export const REFINE_TIMEOUT_MS = 4_500;
/** search_trips answers in about 50 ms (04 §2.8); the app gives the whole function 7 s (api-client), so 2 s + 4.5 s fit. */
export const SEARCH_TIMEOUT_MS = 2_000;
/** `match.refine_top_n` (03 §1.6): the rows the refine is asked about. */
export const REFINE_TOP_N = 10;
/** The V-1 cap: search_trips answers at most this many rows. */
const MAX_ROWS = 20;
const MAX_BODY = 4_096;
const KEYS = new Set(['direction', 'campus_id', 'pin', 'local_date', 'local_time']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const present = (v: string | undefined): v is string => v !== undefined && v !== '';

class InvalidInput extends Error {
  constructor(
    readonly field: string,
    readonly rule: string,
  ) {
    super('invalid_input');
  }
  body() {
    return {
      code: 'PT400',
      message: 'invalid_input',
      details: JSON.stringify({ field: this.field, rule: this.rule }),
      hint: 'errors.invalid_input',
    };
  }
}
class UpstreamTimeout {
  body() {
    return {
      code: 'PT504',
      message: 'upstream_timeout',
      details: null,
      hint: 'errors.upstream_timeout',
    };
  }
}
class Fault extends Error {
  constructor(readonly kind: string) {
    super('fault');
  }
}

/** A time limit of ours (AbortSignal.timeout) that ran out: a slow database or hop, not a bug (03 §1.3). */
const isTimeout = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { name?: unknown }).name === 'TimeoutError';

/** The log's name for any other fault: the error's kind (its class, or a Fault's), never its text or a value. */
function faultKind(error: unknown): string {
  if (error instanceof Fault) return error.kind;
  const name =
    typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : null;
  return typeof name === 'string' && /^[A-Za-z]{1,40}$/.test(name) ? name : 'unknown';
}

interface Search {
  direction: 'to_campus' | 'from_campus';
  campusId: string;
  lat: number;
  lng: number;
  localDate: string;
  localTime: string;
}

const round5 = (n: number): number => Math.round(n * 1e5) / 1e5;

function parse(raw: unknown): Search {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    throw new InvalidInput('body', 'object');
  const body = raw as Record<string, unknown>;
  const unknown = Object.keys(body)
    .filter((k) => !KEYS.has(k))
    .sort()[0];
  if (unknown !== undefined) throw new InvalidInput(unknown, 'unknown_key');
  if (body.direction !== 'to_campus' && body.direction !== 'from_campus')
    throw new InvalidInput('direction', 'one_of');
  if (typeof body.campus_id !== 'string' || !UUID.test(body.campus_id))
    throw new InvalidInput('campus_id', 'uuid');
  const point = body.pin as Record<string, unknown> | null | undefined;
  const lat = point?.lat;
  const lng = point?.lng;
  if (
    typeof point !== 'object' ||
    point === null ||
    Object.keys(point).some((k) => k !== 'lat' && k !== 'lng') ||
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !(Math.abs(lat) <= 90) ||
    !(Math.abs(lng) <= 180)
  )
    throw new InvalidInput('pin', 'lat_lng');
  const date = typeof body.local_date === 'string' ? DATE.exec(body.local_date) : null;
  if (
    date === null ||
    new Date(Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3])))
      .toISOString()
      .slice(0, 10) !== body.local_date
  )
    throw new InvalidInput('local_date', 'date');
  if (typeof body.local_time !== 'string' || !TIME.test(body.local_time))
    throw new InvalidInput('local_time', 'time');
  return {
    direction: body.direction,
    campusId: body.campus_id.toLowerCase(),
    lat: round5(lat),
    lng: round5(lng),
    localDate: body.local_date as string,
    localTime: body.local_time,
  };
}

/** The rows of search_trips: at most twenty objects with a distinct uuid trip id and the two numbers/times the ranking reads. */
function readRows(raw: unknown): SearchRow[] {
  if (!Array.isArray(raw) || raw.length > MAX_ROWS) throw new Fault('rows');
  const seen = new Set<string>();
  for (const r of raw as unknown[]) {
    const row = r as Record<string, unknown> | null;
    if (
      typeof row !== 'object' ||
      row === null ||
      typeof row.trip_id !== 'string' ||
      !UUID.test(row.trip_id) ||
      typeof row.departure_at !== 'string' ||
      !Number.isInteger(row.time_delta_s) ||
      seen.has(row.trip_id.toLowerCase())
    )
      throw new Fault('row');
    seen.add(row.trip_id.toLowerCase());
  }
  return raw as SearchRow[];
}

const uint = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

/** trip-quote's member answer, strictly; anything else is null (the search then keeps its estimates). */
function readRefine(raw: unknown, asked: string[]): RefineAnswer | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const a = raw as { mode?: unknown; results?: unknown };
  if (a.mode !== 'refined' && a.mode !== 'estimates_only') return null;
  if (!Array.isArray(a.results) || a.results.length > REFINE_TOP_N) return null;
  const askedSet = new Set(asked.map((x) => x.toLowerCase()));
  const results: RefinedRow[] = [];
  for (const r of a.results as unknown[]) {
    const x = r as Record<string, unknown> | null;
    if (
      typeof x !== 'object' ||
      x === null ||
      typeof x.trip_id !== 'string' ||
      !askedSet.has(x.trip_id.toLowerCase()) ||
      !uint(x.route_version) ||
      !uint(x.detour_s) ||
      !uint(x.detour_min_display) ||
      typeof x.breaks_promise !== 'boolean'
    )
      return null;
    results.push({
      trip_id: x.trip_id,
      route_version: x.route_version,
      detour_s: x.detour_s,
      detour_min_display: x.detour_min_display,
      breaks_promise: x.breaks_promise,
    });
  }
  return { mode: a.mode, results };
}

/** PostgREST's error body, its four fields only. */
async function errorBody(response: Response): Promise<Record<string, string | null>> {
  let body: Record<string, unknown> = {};
  try {
    const raw = (await response.json()) as unknown;
    if (typeof raw === 'object' && raw !== null) body = raw as Record<string, unknown>;
  } catch (error) {
    // The 2 s limit also covers reading an error body: a stall there is the same upstream_timeout.
    if (isTimeout(error)) throw error;
    // not JSON: the status alone
  }
  const pick = (k: string): string | null =>
    typeof body[k] === 'string' ? (body[k] as string) : null;
  return {
    code: pick('code'),
    message: pick('message'),
    details: pick('details'),
    hint: pick('hint'),
  };
}

async function readCapped(request: Request): Promise<string> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (!Number.isFinite(declared) || declared > MAX_BODY)
    throw new InvalidInput('body', 'max_length');
  if (request.body === null) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      throw new InvalidInput('body', 'max_length');
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let pos = 0;
  for (const chunk of chunks) {
    all.set(chunk, pos);
    pos += chunk.byteLength;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(all);
  } catch {
    throw new InvalidInput('body', 'json');
  }
}

export function searchTripsHandler(
  options: SearchTripsOptions,
): (request: Request) => Promise<Response> {
  const fetcher = projectFetch(options.config.supabaseUrl, options.fetch);
  const log = options.log ?? ((line: string) => console.log(line));
  const { supabaseUrl, publicKey, osrmUrl } = options.config;
  const done = (response: Response, outcome: string): Response => {
    log(`search-trips: ${outcome} ${String(response.status)}`);
    return response;
  };

  /** The refine as the member: null on any fault, a stall included. */
  async function refineCall(
    search: Search,
    asked: string[],
    auth: string,
  ): Promise<RefineAnswer | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const over = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), options.refineTimeoutMs ?? REFINE_TIMEOUT_MS);
    });
    const call = (async (): Promise<RefineAnswer | null> => {
      const response = await fetcher(
        `${supabaseUrl!.replace(/\/+$/, '')}/functions/v1/trip-quote`,
        {
          method: 'POST',
          headers: { apikey: publicKey!, authorization: auth, 'content-type': 'application/json' },
          body: JSON.stringify({
            mode: 'refine',
            campus_id: search.campusId,
            direction: search.direction,
            point: { lat: search.lat, lng: search.lng },
            trip_ids: asked,
          }),
          signal: AbortSignal.timeout(options.refineTimeoutMs ?? REFINE_TIMEOUT_MS),
        },
      );
      if (!response.ok) return null;
      return readRefine((await response.json()) as unknown, asked);
    })().catch(() => null);
    return await Promise.race([call, over]).finally(() => clearTimeout(timer));
  }

  return async (request) => {
    if (request.method !== 'POST')
      return done(json(405, new InvalidInput('method', 'post').body()), 'method');
    if (!present(supabaseUrl) || !present(publicKey))
      return done(json(500, { message: 'not_configured' }), 'not_configured');
    const auth = request.headers.get('authorization') ?? '';
    if (!/^Bearer [A-Za-z0-9._~+/=-]+$/.test(auth))
      return done(json(401, { message: 'unauthorized' }), 'unauthorized');
    try {
      let raw: unknown;
      const text = await readCapped(request);
      try {
        raw = JSON.parse(text);
      } catch {
        throw new InvalidInput('body', 'json');
      }
      const search = parse(raw);
      // 1. The member's own search: PostgREST checks the token, SQL everything else.
      const found = await fetcher(`${supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/search_trips`, {
        method: 'POST',
        headers: { apikey: publicKey, authorization: auth, 'content-type': 'application/json' },
        body: JSON.stringify({
          p_direction: search.direction,
          p_campus_id: search.campusId,
          p_pin_lat: search.lat,
          p_pin_lng: search.lng,
          p_local_date: search.localDate,
          p_local_time: search.localTime,
        }),
        signal: AbortSignal.timeout(options.searchTimeoutMs ?? SEARCH_TIMEOUT_MS),
      });
      if (!found.ok) return done(json(found.status, await errorBody(found)), 'refused');
      const rows = readRows((await found.json()) as unknown);
      // 2. One refine for the first ten, as the member; 3. the ranking.
      const asked = rows.slice(0, REFINE_TOP_N).map((r) => r.trip_id);
      // Routing off (no OSRM): the refine could only answer estimates_only, so it is not asked (04 §2.9).
      const answer =
        asked.length === 0 || !present(osrmUrl) ? null : await refineCall(search, asked, auth);
      const ranked = rankRows(rows, answer, asked);
      return done(json(200, ranked), ranked.mode === 'refined' ? 'ok' : 'ok_estimates_only');
    } catch (error) {
      if (error instanceof InvalidInput) return done(json(400, error.body()), 'invalid_input');
      // The search leg ran out of its SEARCH_TIMEOUT_MS (its call or the reading of its answer): 504, so the app
      // and the log can tell a slow database from a bug. The 24 Dec 2026 staging burst showed 3 of 20 searches
      // answering 500 internal after 2.3 s; this catch was the only place that could make them.
      if (isTimeout(error))
        return done(json(504, new UpstreamTimeout().body()), 'upstream_timeout');
      return done(json(500, { message: 'internal' }), `internal_${faultKind(error)}`);
    }
  };
}
