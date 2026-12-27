// trip-quote's HTTP shell (B15 parts 3d and 5b, pin mode, B32 part 4; 03 §4.3): POST with the member's token. Modes
// `publish`, `insert`, `invite` (invite.ts: a pin's quote, narrowed), `edit` (edit.ts: a trip's new departure) and
// `pin` (the pin picker's check, pin.ts: svc.pin_context, nothing stored) and `refine` (refine.ts: the search's
// refined detour, svc.refine_context and one OSRM matrix, nothing stored); the recompute sweep runs on the signed
// internal wake alone (x-internal-auth, no member token; recompute.ts). Order:
// the body's shape; the member's own call with the member's token, public.begin_trip_quote,
// public.begin_insert_quote, public.begin_invite_quote or public.begin_edit_quote (PostgREST checks the token; the
// caller, the campus, the request, the pin or the trip, the pin's area and the limit are checked in SQL);
// svc.quote_context, svc.insert_quote_context, svc.invite_quote_context or svc.edit_quote_context and, after the
// computation, svc.store_route_quote (svc.store_edit_quote for an edit) with the server's key; the answer. An error
// is 03 §1.3's body {code, message, details, hint}, so the app reads it as an RPC's. The one log line holds the
// outcome only, never a coordinate, a token or a body (04 §3.1 PV-2, CLAUDE.md).
import { projectFetch } from '../_shared/project-fetch.ts';
import { verifyInternal } from '../_shared/internal-auth.ts';
import { OsrmError, osrmClient, type Osrm, type OsrmMatrix } from '../_shared/osrm.ts';
import { round5 } from '../_shared/geo.ts';
import { publishQuote, QuoteError, type Direction, type QuoteContext } from './quote.ts';
import { insertQuote, readInsertContext } from './insert.ts';
import { editQuote, readEditContext } from './edit.ts';
import { inviteQuote, readInviteContext } from './invite.ts';
import {
  readPinsContext,
  readRefineContext,
  refine,
  refinePins,
  toMemberView,
  toPinView,
  type RefineResult,
} from './refine.ts';
import {
  parseRefine,
  parseRefinePins,
  type ParsedRefine,
  type ParsedRefinePins,
} from './refine-parse.ts';
import { readRecomputeContext, recomputeQuote } from './recompute.ts';
import { parsePin, pinCheck, type ParsedPin, type PinContext, type PinRouter } from './pin.ts';

/** 04 §2.3: the refine mode's OSRM budget; past it the search keeps its own estimates. */
export const REFINE_BUDGET_MS = 4_000;

export interface TripQuoteConfig {
  supabaseUrl: string | undefined;
  /** The publishable (anon) key PostgREST asks of a member's call. */
  publicKey: string | undefined;
  serverKey: string | undefined;
  osrmUrl: string | undefined;
  /** INTERNAL_FUNCTIONS_SECRET (01 §6): checks the signed wake that runs the recompute sweep. */
  internalSecret?: string | undefined;
}

export interface TripQuoteOptions {
  config: TripQuoteConfig;
  fetch?: typeof fetch;
  osrm?: Osrm;
  /** The pin check's OSRM calls; by default the config's client (`publish`'s too, unless `osrm` is given). */
  pinRouter?: PinRouter;
  /** The refine mode's one `/table` call; by default the config's client. */
  matrix?: OsrmMatrix;
  /** The refine mode's OSRM budget (04 §2.3: 4 s); a test shortens it. */
  refineBudgetMs?: number;
  now?: () => number;
  log?: (line: string) => void;
}

const MAX_BODY = 4_096;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INSTANT =
  /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2})(?::([0-9]{2})(?:\.[0-9]{1,6})?)?(?:Z|[+-]([0-9]{2}):([0-9]{2}))$/;

/** A full instant with its offset whose every field is in range: the web Date turns 30 February into 2 March. */
function instant(text: string): Date | null {
  const m = INSTANT.exec(text);
  if (!m) return null;
  const [y, mo, d, h, mi, s = '0', oh = '0', om = '0'] = m
    .slice(1)
    .map((v) => v ?? undefined) as string[];
  const days = new Date(Date.UTC(Number(y), Number(mo), 0)).getUTCDate();
  if (Number(mo) < 1 || Number(mo) > 12 || Number(d) < 1 || Number(d) > days) return null;
  if (Number(h) > 23 || Number(mi) > 59 || Number(s) > 59 || Number(oh) > 14 || Number(om) > 59)
    return null;
  const at = new Date(text);
  return Number.isNaN(at.getTime()) ? null : at;
}
const KEYS = new Set(['mode', 'campus_id', 'direction', 'point', 'departure_at']);
const INSERT_KEYS = new Set(['mode', 'request_id']);
const INVITE_KEYS = new Set(['mode', 'trip_id', 'passenger_request_id']);
const INVITE_REQUEST_KEYS = new Set(['mode', 'request_id']);
const EDIT_KEYS = new Set(['mode', 'trip_id', 'departure_at', 'pin']);
const DAY_MS = 86_400_000;
/** The sweep's candidates per wake (svc.recompute_candidates caps them too) and its time budget (the rest wait). */
const SWEEP_LIMIT = 20;
const SWEEP_BUDGET_MS = 40_000;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const invalid = (field: string, rule: string): QuoteError =>
  new QuoteError(400, 'invalid_input', { field, rule });
const present = (v: string | undefined): v is string => v !== undefined && v !== '';

interface Parsed {
  mode: 'publish';
  campusId: string;
  direction: Direction;
  lat: number;
  lng: number;
  departureAt: Date;
}

interface ParsedInsert {
  mode: 'insert';
  requestId: string;
}

/** By a trip and a pin (the inviting driver), or by the invite's request id (its passenger: the app has no pin id). */
type ParsedInvite = { mode: 'invite' } & (
  | { tripId: string; pinId: string; requestId?: undefined }
  | { requestId: string; tripId?: undefined; pinId?: undefined }
);

/** The driver's trip and the departure it would move to (the only thing an edit quote prices). */
interface ParsedEdit {
  mode: 'edit';
  tripId: string;
  departureAt: Date;
  /** The driver's new pin, [lng, lat] at five decimals, when the edit moves it (B36 pin edit). */
  pin?: [number, number];
}

/** `{lat, lng}` and nothing else, in range; kept as [lng, lat] at five decimals like every pin the model reads. */
function pinIn(value: unknown): [number, number] {
  const point = value as Record<string, unknown> | null | undefined;
  if (
    typeof point !== 'object' ||
    point === null ||
    Object.keys(point).some((k) => k !== 'lat' && k !== 'lng') ||
    typeof point.lat !== 'number' ||
    typeof point.lng !== 'number' ||
    !(Math.abs(point.lat) <= 90) ||
    !(Math.abs(point.lng) <= 180)
  )
    throw invalid('pin', 'lat_lng');
  return [round5(point.lng), round5(point.lat)];
}

/** A departure in a sane window for the model; update_trip checks the real lead and horizon (DL-16). */
function departureIn(value: unknown, now: number): Date {
  const departureAt = typeof value === 'string' ? instant(value) : null;
  if (departureAt === null) throw invalid('departure_at', 'timestamp');
  if (departureAt.getTime() < now - DAY_MS || departureAt.getTime() > now + 31 * DAY_MS)
    throw invalid('departure_at', 'range');
  return departureAt;
}

function parse(
  raw: unknown,
  now: number,
): Parsed | ParsedInsert | ParsedInvite | ParsedEdit | ParsedPin | ParsedRefine | ParsedRefinePins {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    throw invalid('body', 'object');
  const body = raw as Record<string, unknown>;
  // The mode picks the keys: pin.ts checks only a body whose mode is exactly `pin`.
  if (body.mode === 'pin') return parsePin(body);
  // `refine` has two forms: the search's (a point and trips) and a driver's (its trip and passenger pin ids)
  if (body.mode === 'refine') return 'trip_id' in body ? parseRefinePins(body) : parseRefine(body);
  const keys =
    body.mode === 'insert'
      ? INSERT_KEYS
      : body.mode === 'invite'
        ? 'request_id' in body
          ? INVITE_REQUEST_KEYS
          : INVITE_KEYS
        : body.mode === 'edit'
          ? EDIT_KEYS
          : KEYS;
  const unknown = Object.keys(body)
    .filter((k) => !keys.has(k))
    .sort()[0];
  if (unknown !== undefined) throw invalid(unknown, 'unknown_key');
  if (body.mode === 'insert') {
    if (typeof body.request_id !== 'string' || !UUID.test(body.request_id))
      throw invalid('request_id', 'uuid');
    return { mode: 'insert', requestId: body.request_id.toLowerCase() };
  }
  if (body.mode === 'edit') {
    if (typeof body.trip_id !== 'string' || !UUID.test(body.trip_id))
      throw invalid('trip_id', 'uuid');
    const departureAt = departureIn(body.departure_at, now);
    return {
      mode: 'edit',
      tripId: body.trip_id.toLowerCase(),
      departureAt,
      ...('pin' in body ? { pin: pinIn(body.pin) } : {}),
    };
  }
  if (body.mode === 'invite') {
    if ('request_id' in body) {
      if (typeof body.request_id !== 'string' || !UUID.test(body.request_id))
        throw invalid('request_id', 'uuid');
      return { mode: 'invite', requestId: body.request_id.toLowerCase() };
    }
    if (typeof body.trip_id !== 'string' || !UUID.test(body.trip_id))
      throw invalid('trip_id', 'uuid');
    if (typeof body.passenger_request_id !== 'string' || !UUID.test(body.passenger_request_id))
      throw invalid('passenger_request_id', 'uuid');
    return {
      mode: 'invite',
      tripId: body.trip_id.toLowerCase(),
      pinId: body.passenger_request_id.toLowerCase(),
    };
  }
  if (body.mode !== 'publish') throw invalid('mode', 'one_of');
  if (typeof body.campus_id !== 'string' || !UUID.test(body.campus_id))
    throw invalid('campus_id', 'uuid');
  if (body.direction !== 'to_campus' && body.direction !== 'from_campus')
    throw invalid('direction', 'one_of');
  const point = body.point as Record<string, unknown> | null | undefined;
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
  ) {
    throw invalid('pin', 'lat_lng');
  }
  const departureAt = departureIn(body.departure_at, now);
  return {
    mode: 'publish',
    campusId: body.campus_id.toLowerCase(),
    direction: body.direction,
    lat,
    lng,
    departureAt,
  };
}

interface ErrorBody {
  code: string | null;
  message: string | null;
  details: string | null;
  hint: string | null;
}

/** A PostgREST error body, its four fields only (never anything else it might carry). */
async function errorBody(response: Response): Promise<ErrorBody> {
  let body: Record<string, unknown> = {};
  try {
    const raw = (await response.json()) as unknown;
    if (typeof raw === 'object' && raw !== null) body = raw as Record<string, unknown>;
  } catch {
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

async function passThrough(response: Response): Promise<Response> {
  return json(response.status, await errorBody(response));
}

class Fault extends Error {}

/** A service call's refusal: a fault (500) unless the caller maps it (insert mode, below). */
class SvcRefusal extends Fault {
  readonly status: number;
  readonly body: ErrorBody;
  constructor(name: string, status: number, body: ErrorBody) {
    super(`svc.${name}: HTTP ${String(status)}`);
    this.status = status;
    this.body = body;
  }
  /** The `{field, rule}` of an invalid_input refusal, if it is one. */
  rule(): { field?: unknown; rule?: unknown } {
    if (this.status !== 400 || this.body.message !== 'invalid_input') return {};
    try {
      const d = JSON.parse(this.body.details ?? '') as unknown;
      return typeof d === 'object' && d !== null ? (d as { field?: unknown; rule?: unknown }) : {};
    } catch {
      return {};
    }
  }
}

export function tripQuoteHandler(
  options: TripQuoteOptions,
): (request: Request) => Promise<Response> {
  const fetcher = projectFetch(options.config.supabaseUrl, options.fetch);
  const now = options.now ?? Date.now;
  const log = options.log ?? ((line: string) => console.log(line));
  const { supabaseUrl, publicKey, serverKey, osrmUrl, internalSecret } = options.config;
  const client = osrmClient({ url: osrmUrl, ...(options.fetch ? { fetch: options.fetch } : {}) });
  const osrm = options.osrm ?? client;
  const pinRouter = options.pinRouter ?? client;
  const matrix = options.matrix ?? client;

  async function svc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const response = await fetcher(`${supabaseUrl!.replace(/\/+$/, '')}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: serverKey!,
        'content-type': 'application/json',
        'content-profile': 'svc',
        'accept-profile': 'svc',
        ...(serverKey!.split('.').length === 3 ? { authorization: `Bearer ${serverKey!}` } : {}),
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new SvcRefusal(name, response.status, await errorBody(response));
    return (await response.json()) as T;
  }

  const done = (response: Response, outcome: string): Response => {
    log(`trip-quote: ${outcome} ${String(response.status)}`);
    return response;
  };

  /**
   * Mode `insert` (B15 part 5b; 03 §3.7, §4.3): the trip's driver quotes one pending request. begin_insert_quote with
   * the member's token checks the caller, the request, the seat and the limit; the context and the store use the ids
   * it answered. A context refusal (the request or the trip changed in between) goes back as the member call's would;
   * a store that finds the route moved is route_changed, so the app quotes again, and one that finds the request no
   * longer pending is invalid_state; any other refusal is a fault.
   */
  async function insert(requestId: string, auth: string): Promise<Response> {
    const begun = await fetcher(
      `${supabaseUrl!.replace(/\/+$/, '')}/rest/v1/rpc/begin_insert_quote`,
      {
        method: 'POST',
        headers: { apikey: publicKey!, authorization: auth, 'content-type': 'application/json' },
        body: JSON.stringify({ p_request_id: requestId }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!begun.ok) return done(await passThrough(begun), 'refused');
    const ids = (await begun.json()) as { requested_by?: unknown; trip_id?: unknown };
    if (
      typeof ids.requested_by !== 'string' ||
      !UUID.test(ids.requested_by) ||
      typeof ids.trip_id !== 'string' ||
      !UUID.test(ids.trip_id)
    )
      throw new Fault('begin');

    let raw: unknown;
    try {
      raw = await svc<unknown>('insert_quote_context', { p_request_id: requestId });
    } catch (error) {
      // Only the function's own refusals (PT404, PT409), never PostgREST's (PGRST202 "no such function" is a 404).
      if (
        error instanceof SvcRefusal &&
        (error.status === 404 || error.status === 409) &&
        error.body.code === `PT${String(error.status)}`
      )
        return done(json(error.status, error.body), 'refused');
      throw error;
    }
    const ctx = readInsertContext(raw);
    if (
      ctx.trip_id.toLowerCase() !== ids.trip_id.toLowerCase() ||
      ctx.request.id.toLowerCase() !== requestId
    )
      throw new Fault('context');
    const quote = await insertQuote(ctx, osrm, ids.requested_by);
    let stored: { quote_id: string; expires_at: string };
    try {
      stored = await svc<{ quote_id: string; expires_at: string }>('store_route_quote', {
        p_quote: quote.stored,
      });
    } catch (error) {
      const r = error instanceof SvcRefusal ? error.rule() : {};
      if (r.field === 'route_version' && r.rule === 'stale')
        throw new QuoteError(409, 'route_changed', { field: 'request_id' });
      if (r.field === 'subject_request_id' && r.rule === 'pending_request_on_trip')
        throw new QuoteError(409, 'invalid_state', { field: 'request_id' });
      throw error;
    }
    return done(
      json(200, { quote_id: stored.quote_id, expires_at: stored.expires_at, ...quote.view }),
      quote.view.estimated ? 'ok_estimated' : 'ok',
    );
  }

  /**
   * Mode `invite` (B32 part 4; 03 §4.3): begin_invite_quote (or _for_request) with the member's token checks the
   * caller, the pin, the trip, the match and the limit; the context and the store use the ids it answered. A store
   * that finds the route moved is route_changed, a pin no longer open not_found; any other refusal is a fault. The
   * answer is invite.ts's narrowed view: never the route or the pin's point.
   */
  async function invite(input: ParsedInvite, auth: string): Promise<Response> {
    const byRequest = input.requestId !== undefined;
    const begun = await fetcher(
      `${supabaseUrl!.replace(/\/+$/, '')}/rest/v1/rpc/${byRequest ? 'begin_invite_quote_for_request' : 'begin_invite_quote'}`,
      {
        method: 'POST',
        headers: { apikey: publicKey!, authorization: auth, 'content-type': 'application/json' },
        body: JSON.stringify(
          byRequest
            ? { p_request_id: input.requestId }
            : { p_trip_id: input.tripId, p_passenger_request_id: input.pinId },
        ),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!begun.ok) return done(await passThrough(begun), 'refused');
    const ids = (await begun.json()) as {
      requested_by?: unknown;
      trip_id?: unknown;
      pin_id?: unknown;
    };
    if (
      typeof ids.requested_by !== 'string' ||
      !UUID.test(ids.requested_by) ||
      typeof ids.trip_id !== 'string' ||
      !UUID.test(ids.trip_id) ||
      typeof ids.pin_id !== 'string' ||
      !UUID.test(ids.pin_id)
    )
      throw new Fault('begin');

    const tripId = ids.trip_id.toLowerCase();
    const pinId = ids.pin_id.toLowerCase();
    if (!byRequest && (tripId !== input.tripId || pinId !== input.pinId)) throw new Fault('begin');
    let raw: unknown;
    try {
      raw = await svc<unknown>('invite_quote_context', {
        p_trip_id: tripId,
        p_passenger_request_id: pinId,
      });
    } catch (error) {
      // Only the function's own refusals (PT404, PT409), never PostgREST's (PGRST202 "no such function" is a 404).
      if (
        error instanceof SvcRefusal &&
        (error.status === 404 || error.status === 409) &&
        error.body.code === `PT${String(error.status)}`
      )
        return done(json(error.status, error.body), 'refused');
      throw error;
    }
    const ctx = readInviteContext(raw);
    if (ctx.trip_id.toLowerCase() !== tripId || ctx.request.id.toLowerCase() !== pinId)
      throw new Fault('context');
    const quote = await inviteQuote(ctx, osrm, ids.requested_by);
    let stored: { quote_id: string; expires_at: string };
    try {
      stored = await svc<{ quote_id: string; expires_at: string }>('store_route_quote', {
        p_quote: quote.stored,
      });
    } catch (error) {
      const r = error instanceof SvcRefusal ? error.rule() : {};
      if (r.field === 'route_version' && r.rule === 'stale')
        throw new QuoteError(409, 'route_changed', { field: 'trip_id' });
      if (r.field === 'subject_passenger_request_id' && r.rule === 'open_pin_on_trip')
        throw new QuoteError(404, 'not_found', { field: 'passenger_request_id' });
      throw error;
    }
    return done(
      json(200, { quote_id: stored.quote_id, expires_at: stored.expires_at, ...quote.view }),
      quote.view.estimated ? 'ok_estimated' : 'ok',
    );
  }

  /**
   * Mode `edit` (B36 part 3c; 03 §3.8, §4.3): begin_edit_quote with the member's token checks the caller (the trip's
   * driver), the trip (scheduled) and the limit; the context and the store use the ids it answered, and the body's
   * trip must be the one it named. A context refusal (the trip changed in between) goes back as the member call's
   * would; a store that finds the route moved is route_changed, so the app quotes again, and one that finds the trip
   * no longer scheduled is invalid_state; any other refusal is a fault.
   */
  async function edit(input: ParsedEdit, auth: string): Promise<Response> {
    const begun = await fetcher(
      `${supabaseUrl!.replace(/\/+$/, '')}/rest/v1/rpc/begin_edit_quote`,
      {
        method: 'POST',
        headers: { apikey: publicKey!, authorization: auth, 'content-type': 'application/json' },
        body: JSON.stringify({ p_trip_id: input.tripId }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!begun.ok) return done(await passThrough(begun), 'refused');
    const ids = (await begun.json()) as { requested_by?: unknown; trip_id?: unknown };
    if (
      typeof ids.requested_by !== 'string' ||
      !UUID.test(ids.requested_by) ||
      typeof ids.trip_id !== 'string' ||
      ids.trip_id.toLowerCase() !== input.tripId
    )
      throw new Fault('begin');

    let raw: unknown;
    try {
      raw = await svc<unknown>('edit_quote_context', {
        p_trip_id: input.tripId,
        p_departure_at: input.departureAt.toISOString(),
      });
    } catch (error) {
      if (
        error instanceof SvcRefusal &&
        (error.status === 404 || error.status === 409) &&
        error.body.code === `PT${String(error.status)}`
      )
        return done(json(error.status, error.body), 'refused');
      throw error;
    }
    const ctx = readEditContext(raw);
    if (ctx.trip_id.toLowerCase() !== input.tripId) throw new Fault('context');
    const quote = await editQuote(
      ctx,
      input.departureAt,
      osrm,
      ids.requested_by,
      'edit',
      input.pin,
    );
    let stored: { quote_id: string; expires_at: string };
    try {
      stored = await svc<{ quote_id: string; expires_at: string }>('store_edit_quote', {
        p_quote: quote.stored,
      });
    } catch (error) {
      if (error instanceof SvcRefusal) {
        const r = error.rule();
        if (r.field === 'route_version' && r.rule === 'stale')
          throw new QuoteError(409, 'route_changed', { field: 'trip_id' });
        if (error.status === 409 && error.body.code === 'PT409')
          return done(json(409, error.body), 'refused');
      }
      throw error;
    }
    return done(
      json(200, { quote_id: stored.quote_id, expires_at: stored.expires_at, ...quote.view }),
      quote.view.estimated ? 'ok_estimated' : 'ok',
    );
  }

  /**
   * Mode `refine` (B30 part 1b-ii; 04 §2.3): the search's refined detour for up to ten trips the member's own
   * search_trips just showed. The member's own call is begin_trip_quote in its `pin` mode, whose checks are the
   * ones a search pin needs (an active member, the campus, the direction, E11's pin area, the shared limit); then
   * svc.refine_context with the service key and the caller it named, which leaves out every trip search_trips would
   * not show that member, and sends only public points (a rider's stop as its 08 V-9 area centre, the trip's two ends
   * exact); then ONE OSRM `/table` over the pin and those points. Nothing is stored. OSRM down or over its 4 s budget
   * (counted from the start of the OSRM call, after the two reads) is an answer, not a fault: `estimates_only` with
   * no result, and the search keeps its own order. The answer holds the bucketed detour per trip and never a
   * stop's point, label or id, nor an exact number; no stored promise is used (a promise is the ETA at the exact stop). Residual, in the note: the flag and the ranking are less exact than with true stops, and bucket edges can be searched with many pins.
   */
  async function refineMode(input: ParsedRefine, auth: string): Promise<Response> {
    const lat = round5(input.lat);
    const lng = round5(input.lng);
    const begun = await fetcher(
      `${supabaseUrl!.replace(/\/+$/, '')}/rest/v1/rpc/begin_trip_quote`,
      {
        method: 'POST',
        headers: { apikey: publicKey!, authorization: auth, 'content-type': 'application/json' },
        body: JSON.stringify({
          p_mode: 'pin',
          p_campus_id: input.campusId,
          p_direction: input.direction,
          p_pin_lat: lat,
          p_pin_lng: lng,
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!begun.ok) return done(await passThrough(begun), 'refused');
    const requestedBy = ((await begun.json()) as { requested_by?: unknown }).requested_by;
    if (typeof requestedBy !== 'string' || !UUID.test(requestedBy)) throw new Fault('begin');
    const ctx = readRefineContext(
      await svc<unknown>('refine_context', {
        p_caller: requestedBy,
        p_campus_id: input.campusId,
        p_direction: input.direction,
        p_pin_lat: lat,
        p_pin_lng: lng,
        p_trip_ids: input.tripIds,
      }),
    );
    // The read answers only ids it was asked about, once each.
    if (ctx.trips.some((t) => !input.tripIds.includes(t.trip_id))) throw new Fault('refine ids');
    // and only trips of the asked direction (the read filters on it; a mismatch is a fault, not an answer)
    if (ctx.trips.some((t) => t.direction !== input.direction)) throw new Fault('refine direction');
    // 04 §2.3: over its budget the search keeps its own estimates, as if OSRM were down.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const over = new Promise<RefineResult>((resolve) => {
      timer = setTimeout(
        () => resolve({ mode: 'estimates_only', results: [] }),
        options.refineBudgetMs ?? REFINE_BUDGET_MS,
      );
    });
    const answer = await Promise.race([refine(ctx, [lng, lat], matrix), over]).finally(() =>
      clearTimeout(timer),
    );
    // What a member reads is bucketed (08 V-9): the exact numbers would place another rider's stop.
    const results = toMemberView(answer.results, ctx.settings.detour_bucket_s);
    return done(
      json(200, { mode: answer.mode, results }),
      answer.mode === 'refined' ? 'ok' : 'ok_estimates_only',
    );
  }

  /**
   * Mode `refine`, second form (B32 part 5b; 04 §2.6): a driver's own scheduled trip and up to ten passenger pins it
   * can invite, named by id. begin_pin_refine with the member's token checks the driver, the trip and the limit and
   * names the caller; svc.refine_pins_context with the service key returns the trip's live stops (the driver's own,
   * exact) and each asked pin that search_passenger_requests would list, as the CENTRE of its 08 V-9 area, never its
   * true point (a driver with several trips cannot narrow a pin: student decision 17 Dec 2026). The handler holds no
   * coordinate of a pin: the body, the member's call and the service call carry ids only. ONE OSRM `/table` over the
   * pins and the stops; OSRM down or over its budget is `estimates_only`; a pin over `match.max_detour_s` or with no
   * route is left out. The answer holds, per pin, the whole-bucket detour, the minutes, the campus time to the whole
   * minute (to a campus) and the flag; nothing is stored.
   */
  async function refinePinsMode(input: ParsedRefinePins, auth: string): Promise<Response> {
    const begun = await fetcher(
      `${supabaseUrl!.replace(/\/+$/, '')}/rest/v1/rpc/begin_pin_refine`,
      {
        method: 'POST',
        headers: { apikey: publicKey!, authorization: auth, 'content-type': 'application/json' },
        body: JSON.stringify({
          p_trip_id: input.tripId,
          p_passenger_request_ids: input.passengerRequestIds,
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!begun.ok) return done(await passThrough(begun), 'refused');
    const named = (await begun.json()) as { requested_by?: unknown; trip_id?: unknown };
    if (typeof named.requested_by !== 'string' || !UUID.test(named.requested_by))
      throw new Fault('begin');
    // the trip the member's own call checked is the trip that is read
    if (named.trip_id !== input.tripId) throw new Fault('begin trip');
    let raw: unknown;
    try {
      raw = await svc<unknown>('refine_pins_context', {
        p_caller: named.requested_by,
        p_trip_id: input.tripId,
        p_passenger_request_ids: input.passengerRequestIds,
      });
    } catch (error) {
      // The read checks the driver and the trip again, in a later transaction: its own refusals (PT403, PT404,
      // PT409) are the driver's answer, never PostgREST's (PGRST202 is a 404 too).
      if (
        error instanceof SvcRefusal &&
        [403, 404, 409].includes(error.status) &&
        error.body.code === `PT${String(error.status)}`
      )
        return done(json(error.status, error.body), 'refused');
      throw error;
    }
    const ctx = readPinsContext(raw, input.passengerRequestIds);
    if (ctx.trips.some((t) => t.trip_id !== input.tripId)) throw new Fault('refine trip');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const over = new Promise<{ mode: 'estimates_only'; results: [] }>((resolve) => {
      timer = setTimeout(
        () => resolve({ mode: 'estimates_only', results: [] }),
        options.refineBudgetMs ?? REFINE_BUDGET_MS,
      );
    });
    const answer = await Promise.race([refinePins(ctx, matrix), over]).finally(() =>
      clearTimeout(timer),
    );
    // in the order asked, whatever order the read answered in
    const rank = (id: string): number => input.passengerRequestIds.indexOf(id);
    const results = toPinView(
      [...answer.results].sort(
        (a, b) => rank(a.passenger_request_id) - rank(b.passenger_request_id),
      ),
      ctx.settings.detour_bucket_s,
    );
    return done(
      json(200, { mode: answer.mode, results }),
      answer.mode === 'refined' ? 'ok' : 'ok_estimates_only',
    );
  }

  /**
   * The recompute sweep (B36 part 5b; 03 §3.7, 04 §3.3.4), run by the signed internal wake and by nothing else: the
   * trips svc.recompute_candidates names, soonest first, each one's context, the quote (every pickup kept at its
   * promise, DL-2) and, when the route is not an estimate that is already stored, the store and the apply. One
   * trip's failure never stops the others, and the wake carries no data. Only counts are answered and logged.
   */
  async function sweep(): Promise<Response> {
    const started = now();
    const listed = await svc<unknown>('recompute_candidates', { p_limit: SWEEP_LIMIT });
    if (!Array.isArray(listed) || !listed.every((id) => typeof id === 'string' && UUID.test(id)))
      throw new Fault('candidates');
    const ids = (listed as string[]).slice(0, SWEEP_LIMIT).map((id) => id.toLowerCase());
    const counts = { candidates: ids.length, applied: 0, dropped: 0, skipped: 0, failed: 0 };
    let osrmDown = false;
    for (const tripId of ids) {
      if (now() - started >= SWEEP_BUDGET_MS) break;
      try {
        const ctx = readRecomputeContext(
          await svc<unknown>('recompute_context', { p_trip_id: tripId }),
        );
        if (ctx.trip_id.toLowerCase() !== tripId) throw new Fault('context');
        // OSRM was found down in this wake: only a stale route can use an estimate, so the others do not ask again.
        if (osrmDown && ctx.route_status !== 'stale') {
          counts.skipped += 1;
          continue;
        }
        // Only an OSRM that did not answer usefully (`unavailable`) means it is down: `no_route` is an answer about
        // this trip's stops, and the other trips still ask.
        let unavailable = false;
        const quote = await recomputeQuote(ctx, {
          nearest: (point) => osrm.nearest(point),
          route: async (points) => {
            try {
              return await osrm.route(points);
            } catch (error) {
              if (error instanceof OsrmError && error.kind === 'unavailable') unavailable = true;
              throw error;
            }
          },
        });
        // An estimate only replaces a stale route (which has no better one): over an estimated route it changes
        // nothing but the version, and over a ready one (a dataset refresh) it would be a downgrade. Wait for OSRM.
        if (quote.view.estimated && ctx.route_status !== 'stale') {
          counts.skipped += 1;
          if (unavailable) osrmDown = true;
          continue;
        }
        if (unavailable) osrmDown = true;
        const stored = await svc<{ quote_id?: unknown }>('store_recompute_quote', {
          p_quote: quote.stored,
        });
        if (typeof stored.quote_id !== 'string' || !UUID.test(stored.quote_id))
          throw new Fault('store');
        const applied = await svc<{ applied?: unknown }>('apply_route_recompute', {
          p_trip_id: tripId,
          p_quote_id: stored.quote_id,
        });
        if (applied.applied === true) counts.applied += 1;
        else counts.dropped += 1;
      } catch (error) {
        // The trip moved on in between (the function's own PT404 or PT409): nothing to do, not a fault.
        const moved = error instanceof SvcRefusal && error.rule();
        const gone =
          error instanceof SvcRefusal &&
          (((error.status === 404 || error.status === 409) &&
            error.body.code === `PT${String(error.status)}`) ||
            // Another wake took the trip first: its route version moved under this quote (T-ST-6).
            (moved && moved.field === 'route_version' && moved.rule === 'stale'));
        if (gone) counts.skipped += 1;
        else counts.failed += 1;
      }
    }
    log(
      `trip-quote: recompute 200 candidates=${String(counts.candidates)} applied=${String(counts.applied)} dropped=${String(counts.dropped)} skipped=${String(counts.skipped)} failed=${String(counts.failed)}`,
    );
    return json(200, counts);
  }

  return async (request) => {
    if (request.method !== 'POST') {
      return done(
        json(405, new QuoteError(405, 'invalid_input', { field: 'method', rule: 'post' }).body()),
        'method',
      );
    }
    // The internal wake (private.call_function) carries no member token: a request with the header is the wake or
    // nothing, and a header that does not verify never falls through to the member modes.
    const wakeHeader = request.headers.get('x-internal-auth');
    if (wakeHeader !== null) {
      await request.body?.cancel();
      const verdict = await verifyInternal(wakeHeader, 'trip-quote', internalSecret, now());
      if (verdict === 'no_secret' || !present(supabaseUrl) || !present(serverKey))
        return done(json(500, { message: 'not_configured' }), 'not_configured');
      if (verdict !== 'ok') return done(json(403, { code: 'forbidden' }), `wake_${verdict}`);
      try {
        return await sweep();
      } catch {
        return done(json(500, { message: 'internal' }), 'internal');
      }
    }
    if (!present(supabaseUrl) || !present(publicKey) || !present(serverKey)) {
      return done(json(500, { message: 'not_configured' }), 'not_configured');
    }
    const auth = request.headers.get('authorization') ?? '';
    if (!/^Bearer [A-Za-z0-9._~+/=-]+$/.test(auth)) {
      return done(json(401, { message: 'unauthorized' }), 'unauthorized');
    }
    try {
      const text = await readCapped(request);
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        throw invalid('body', 'json');
      }
      const parsed = parse(raw, now());
      if (parsed.mode === 'insert') return await insert(parsed.requestId, auth);
      if (parsed.mode === 'invite') return await invite(parsed, auth);
      if (parsed.mode === 'edit') return await edit(parsed, auth);
      if (parsed.mode === 'refine')
        return 'tripId' in parsed
          ? await refinePinsMode(parsed, auth)
          : await refineMode(parsed, auth);
      const input = parsed;
      const lat = round5(input.lat);
      const lng = round5(input.lng);

      // 1. The member's own call: PostgREST checks the token; SQL checks the rest.
      const begun = await fetcher(
        `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/begin_trip_quote`,
        {
          method: 'POST',
          headers: { apikey: publicKey, authorization: auth, 'content-type': 'application/json' },
          body: JSON.stringify({
            p_mode: input.mode,
            p_campus_id: input.campusId,
            p_direction: input.direction,
            p_pin_lat: lat,
            p_pin_lng: lng,
          }),
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!begun.ok) return done(await passThrough(begun), 'refused');
      const requestedBy = ((await begun.json()) as { requested_by?: unknown }).requested_by;
      if (typeof requestedBy !== 'string' || !UUID.test(requestedBy)) throw new Fault('begin');

      // 2p. The pin check (05 M17): its context with the server's key, then OSRM with the pin rounded above; nothing
      // stored. Only the places' times share pin.ts's 3 s budget: a slow OSRM can make the snap and the pin's own
      // drive take longer, each within the client's own timeout, as in `publish` (04 §3.3.6).
      if (input.mode === 'pin') {
        const pinCtx = await svc<PinContext>('pin_context', {
          p_campus_id: input.campusId,
          p_pin_lat: lat,
          p_pin_lng: lng,
        });
        const view = await pinCheck(
          { direction: input.direction, point: [lng, lat] },
          pinCtx,
          pinRouter,
        );
        return done(json(200, view), view.estimated ? 'pin_ok_estimated' : 'pin_ok');
      }

      // 2. The context, the computation and the store, with the server's key.
      const ctx = await svc<QuoteContext>('quote_context', {
        p_campus_id: input.campusId,
        p_pin_lat: lat,
        p_pin_lng: lng,
        p_departure_at: input.departureAt.toISOString(),
      });
      const quote = await publishQuote(
        {
          campusId: input.campusId,
          direction: input.direction,
          point: [lng, lat],
          departureAt: input.departureAt,
        },
        ctx,
        osrm,
        requestedBy,
        (key) => svc<unknown>('read_route', { p_key: key }),
      );
      const stored = await svc<{ quote_id: string; expires_at: string }>('store_route_quote', {
        p_quote: quote.stored,
      });
      return done(
        json(200, { quote_id: stored.quote_id, expires_at: stored.expires_at, ...quote.view }),
        quote.view.estimated ? 'ok_estimated' : 'ok',
      );
    } catch (error) {
      if (error instanceof QuoteError) return done(json(error.status, error.body()), error.code);
      return done(json(500, { message: 'internal' }), 'internal');
    }
  };
}

/**
 * The body as text, at most MAX_BODY bytes: a larger declared length is refused unread, and a stream is read only
 * up to the cap (review round 1: verify_jwt is off, so the body is read before PostgREST sees the token).
 */
async function readCapped(request: Request): Promise<string> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (!Number.isFinite(declared) || declared > MAX_BODY) throw invalid('body', 'max_length');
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
      throw invalid('body', 'max_length');
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(all);
  } catch {
    throw invalid('body', 'json');
  }
}
