// eta-live's HTTP shell (B38b; 04 §5.6 steps 1, 2 and 4): POST with the driver's token, `{session_id, pos,
// remaining_seqs}`, answered with `{legs_s, seqs, kinds, tod_factor, dwell_s}`. Order: the body's shape; the member's own read of the session
// (PostgREST checks the token; RLS shows the driver and the booked passengers); the session's driver and its state;
// the throttle; the member's own get_navigation_stops (the trip's driver only; the stops still pending, with their
// coordinates); OSRM `route` with no geometry from the position through the stops. Nothing is stored, no service key
// is held, and the traffic hint of step 3 stays off until B64 (`traffic.provider = 'none'`). The one log line holds
// the outcome only, never a coordinate, a token, an id or a body (04 §5.6, PV-1, CLAUDE.md).
import { projectFetch } from '../_shared/project-fetch.ts';
import { OsrmError, osrmClient, type OsrmLegs } from '../_shared/osrm.ts';
import {
  EtaLiveError,
  legsAnswer,
  parseRequest,
  planRoute,
  readNavStops,
  readNavTiming,
  readSession,
  sessionGate,
  tokenSubject,
} from './plan.ts';

export interface EtaLiveConfig {
  supabaseUrl: string | undefined;
  /** The publishable (anon) key PostgREST asks of a member's call. */
  publicKey: string | undefined;
  osrmUrl: string | undefined;
}

export interface EtaLiveOptions {
  config: EtaLiveConfig;
  fetch?: typeof fetch;
  osrm?: OsrmLegs;
  now?: () => number;
  log?: (line: string) => void;
  /** The least time between two routed calls of one session; the device asks every 60 s (04 §5.6). */
  minIntervalMs?: number;
}

const MAX_BODY = 1_024;
const MIN_INTERVAL_MS = 5_000;
const MAX_TRACKED = 1_000;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const present = (v: string | undefined): v is string => v !== undefined && v !== '';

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

/** A member-call refusal of PostgREST, passed on as it is, but only the four fields. */
class Refused extends Error {
  readonly response: Response;
  constructor(response: Response) {
    super('refused');
    this.response = response;
  }
}

export function etaLiveHandler(options: EtaLiveOptions): (request: Request) => Promise<Response> {
  const fetcher = projectFetch(options.config.supabaseUrl, options.fetch);
  const now = options.now ?? Date.now;
  const log = options.log ?? ((line: string) => console.log(line));
  const minInterval = options.minIntervalMs ?? MIN_INTERVAL_MS;
  const { supabaseUrl, publicKey, osrmUrl } = options.config;
  const osrm =
    options.osrm ??
    osrmClient({ url: osrmUrl, ...(options.fetch ? { fetch: options.fetch } : {}) });
  // Best effort, per runtime instance: it keeps a runaway device from driving OSRM, it is no quota.
  const lastRouted = new Map<string, number>();

  const done = (response: Response, outcome: string): Response => {
    log(`eta-live: ${outcome} ${String(response.status)}`);
    return response;
  };

  /** The member's own call with the member's token: PostgREST is the check of the token. */
  async function member(path: string, auth: string, init: RequestInit = {}): Promise<unknown> {
    const response = await fetcher(`${supabaseUrl!.replace(/\/+$/, '')}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: publicKey!,
        authorization: auth,
        ...(init.method === 'POST' ? { 'content-type': 'application/json' } : {}),
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Refused(json(response.status, await errorBody(response)));
    }
    return (await response.json()) as unknown;
  }

  /** The throttle of one session: a call inside the interval is refused, any other starts the interval, even if routing then fails. */
  function throttle(sessionId: string, nowMs: number): void {
    const last = lastRouted.get(sessionId);
    if (last !== undefined && nowMs - last < minInterval) {
      throw new EtaLiveError(429, 'rate_limited', {
        limit: 'eta_live',
        retry_after_s: Math.ceil((minInterval - (nowMs - last)) / 1_000),
      });
    }
    if (lastRouted.size >= MAX_TRACKED) {
      for (const [id, at] of lastRouted) if (nowMs - at >= minInterval) lastRouted.delete(id);
    }
    lastRouted.set(sessionId, nowMs);
  }

  return async (request) => {
    if (request.method !== 'POST') {
      return done(
        json(405, new EtaLiveError(405, 'invalid_input', { field: 'method', rule: 'post' }).body()),
        'method',
      );
    }
    if (!present(supabaseUrl) || !present(publicKey)) {
      return done(json(500, { message: 'not_configured' }), 'not_configured');
    }
    const auth = request.headers.get('authorization') ?? '';
    if (!/^Bearer [A-Za-z0-9._~+/=-]+$/.test(auth)) {
      return done(json(401, { message: 'unauthorized' }), 'unauthorized');
    }
    try {
      let raw: unknown;
      try {
        raw = JSON.parse(await readCapped(request));
      } catch (error) {
        if (error instanceof EtaLiveError) throw error;
        throw new EtaLiveError(400, 'invalid_input', { field: 'body', rule: 'json' });
      }
      const input = parseRequest(raw);

      // 1. The session, read as the member: PostgREST checks the token, RLS shows only the driver and the booked.
      const session = readSession(
        await member(
          `live_sessions?id=eq.${input.sessionId}&select=trip_id%2Cdriver_id%2Cexpires_at%2Cended_at`,
          auth,
        ),
      );
      if (session === null) throw new EtaLiveError(404, 'not_found', { field: 'session_id' });
      sessionGate(session, tokenSubject(auth), now());
      throttle(input.sessionId, now());

      // 2. The stops still to reach, as the trip's driver, then the legs from the position through them.
      const navigation = await member('rpc/get_navigation_stops', auth, {
        method: 'POST',
        body: JSON.stringify({ p_trip_id: session.tripId }),
      });
      const timing = readNavTiming(navigation);
      const plan = planRoute(readNavStops(navigation), input.remainingSeqs);
      if (plan.points.length === 0) return done(json(200, legsAnswer([], plan, timing)), 'ok');
      const legs = await osrm.legs([input.pos, ...plan.points]);
      return done(
        json(
          200,
          legsAnswer(
            legs.map((leg) => leg.durationS),
            plan,
            timing,
          ),
        ),
        'ok',
      );
    } catch (error) {
      if (error instanceof Refused) return done(error.response, 'refused');
      if (error instanceof EtaLiveError) return done(json(error.status, error.body()), error.code);
      if (error instanceof OsrmError) {
        return done(
          json(503, new EtaLiveError(503, 'route_unavailable', {}).body()),
          'route_unavailable',
        );
      }
      return done(json(500, { message: 'internal' }), 'internal');
    }
  };
}

/** The body as text, at most MAX_BODY bytes: a larger declared length is refused unread, and a stream is read only up to the cap (verify_jwt is off, so the body is read before PostgREST sees the token). */
async function readCapped(request: Request): Promise<string> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (!Number.isFinite(declared) || declared > MAX_BODY)
    throw new EtaLiveError(400, 'invalid_input', { field: 'body', rule: 'max_length' });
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
      throw new EtaLiveError(400, 'invalid_input', { field: 'body', rule: 'max_length' });
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(all);
}
