// get-media-url (02 §7.3, review-log X1-9; B58): a 10-minute link to a member's photo. The caller's own token goes to
// public.get_photo_path (or, for a report's photo, the staff read public.admin_get_report_photo), which PostgREST
// verifies and which decides who may see it; only then does the server key
// sign that one object. No name, id or link is logged.
import { projectFetch } from '../_shared/project-fetch.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/;
export const LINK_SECONDS = 600;
const MAX_BODY = 1024;
// What each kind takes. `report_photo` is the staff read of the photo a report kept (06 §9.3, B59).
const KEYS: Record<string, readonly string[]> = {
  avatar: ['kind', 'member_id', 'trip_id'],
  report_photo: ['kind', 'report_id'],
};

export interface MediaUrlConfig {
  supabaseUrl: string | undefined;
  publicKey: string | undefined;
  serverKey: string | undefined;
  /** The origin the link is for (SUPABASE_PUBLIC_URL): the app cannot reach the address inside the stack. */
  publicApiUrl: string | undefined;
  allowHttp?: boolean;
}

export interface MediaUrlOptions {
  config: MediaUrlConfig;
  fetch?: typeof fetch;
  log?: (line: string) => void;
  now?: () => Date;
}

// The console calls this from its own origin (B59), and the gateway leaves CORS to each function. Any origin may
// ask, as PostgREST allows: the right comes from the token in the header, never from a cookie a browser adds by itself.
const ORIGIN = { 'access-control-allow-origin': '*' };
const PREFLIGHT = {
  ...ORIGIN,
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
};

const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...ORIGIN, 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

interface Answer {
  status: number;
  body: unknown;
}

const badRequest = (field: string, rule = 'format'): Answer => ({
  status: 400,
  body: { code: 'invalid_input', detail: { field, rule } },
});

/** A PostgREST refusal as the app reads it: the code and the detail, nothing else of the body. */
async function refusal(response: Response): Promise<Answer> {
  if (response.status === 401) {
    await response.body?.cancel();
    return { status: 401, body: { code: 'unauthenticated' } };
  }
  try {
    const body = (await response.json()) as { message?: unknown; details?: unknown };
    if (typeof body.message === 'string' && /^[a-z][a-z_]{0,39}$/.test(body.message)) {
      const detail = typeof body.details === 'string' ? (JSON.parse(body.details) as unknown) : {};
      return { status: response.status, body: { code: body.message, detail } };
    }
  } catch {
    // not the body of one of our errors
  }
  return { status: 502, body: { code: 'upstream_error' } };
}

export function mediaUrlHandler(options: MediaUrlOptions): (request: Request) => Promise<Response> {
  // 08 §15.5: the project's own API only, and no redirect is followed with a key or a token.
  const doFetch = projectFetch(options.config.supabaseUrl, options.fetch);
  const log = options.log ?? ((line: string) => console.log(line));
  const now = options.now ?? (() => new Date());

  async function handle(request: Request): Promise<Answer> {
    const { supabaseUrl, publicKey, serverKey, publicApiUrl, allowHttp } = options.config;
    if (request.method !== 'POST') return { status: 405, body: { code: 'method_not_allowed' } };
    const authorization = request.headers.get('authorization') ?? '';
    if (!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization)) {
      return { status: 401, body: { code: 'unauthenticated' } };
    }
    if (!supabaseUrl || !publicKey || !serverKey)
      return { status: 500, body: { code: 'internal' } };

    let input: { kind?: unknown; member_id?: unknown; trip_id?: unknown; report_id?: unknown };
    try {
      const text = await request.text();
      if (text.length > MAX_BODY) return badRequest('body');
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed !== 'object' || parsed === null) return badRequest('body');
      input = parsed;
    } catch {
      return badRequest('body');
    }
    const { kind, member_id: member, trip_id: trip = null, report_id: report } = input;
    const keys = KEYS[typeof kind === 'string' && Object.hasOwn(KEYS, kind) ? kind : 'avatar'];
    const unknown = Object.keys(input)
      .filter((key) => !keys?.includes(key))
      .sort()[0];
    if (unknown !== undefined) return badRequest(unknown, 'unknown_key');
    let rpc: string;
    let args: Record<string, unknown>;
    let missing: string;
    if (kind === 'avatar') {
      // A search row has no driver id: the trip alone names its driver (X1-9).
      const byTrip = member === undefined && trip !== null;
      if (!byTrip && (typeof member !== 'string' || !UUID.test(member)))
        return badRequest('member_id');
      if (trip !== null && (typeof trip !== 'string' || !UUID.test(trip)))
        return badRequest('trip_id');
      [rpc, args, missing] = [
        'get_photo_path',
        { p_member_id: member ?? null, p_trip_id: trip },
        'member_id',
      ];
    } else if (kind === 'report_photo') {
      if (typeof report !== 'string' || !UUID.test(report)) return badRequest('report_id');
      [rpc, args, missing] = ['admin_get_report_photo', { p_report_id: report }, 'report_id'];
    } else {
      return badRequest('kind');
    }

    const base = supabaseUrl.replace(/\/+$/, '');
    const found = await doFetch(`${base}/rest/v1/rpc/${rpc}`, {
      method: 'POST',
      headers: { apikey: publicKey, authorization, 'content-type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(15_000),
    });
    if (!found.ok) return await refusal(found);
    const path: unknown = await found.json();
    if (path === null) {
      return { status: 404, body: { code: 'not_found', detail: { field: missing } } };
    }
    if (typeof path !== 'string' || !PATH.test(path)) {
      return { status: 502, body: { code: 'upstream_error' } };
    }

    // Checked here, after the database has judged the token: a host with no public address signs nothing.
    if (
      !publicApiUrl ||
      !(publicApiUrl.startsWith('https://') || (allowHttp && publicApiUrl.startsWith('http://')))
    )
      return { status: 500, body: { code: 'internal' } };

    const signed = await doFetch(`${base}/storage/v1/object/sign/avatars/${path}`, {
      method: 'POST',
      headers: {
        apikey: serverKey,
        ...(serverKey.split('.').length === 3 ? { authorization: `Bearer ${serverKey}` } : {}),
        'content-type': 'application/json',
      },
      body: JSON.stringify({ expiresIn: LINK_SECONDS }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!signed.ok) {
      await signed.body?.cancel();
      return { status: 502, body: { code: 'upstream_error' } };
    }
    const link = ((await signed.json()) as { signedURL?: unknown } | null)?.signedURL;
    if (typeof link !== 'string' || !link.startsWith(`/object/sign/avatars/${path}?token=`)) {
      return { status: 502, body: { code: 'upstream_error' } };
    }
    return {
      status: 200,
      body: {
        url: `${publicApiUrl.replace(/\/+$/, '')}/storage/v1${link}`,
        expires_at: new Date(now().getTime() + LINK_SECONDS * 1000).toISOString(),
        cache_key: path,
      },
    };
  }

  return async (request) => {
    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: PREFLIGHT });
    let answer: Answer;
    try {
      answer = await handle(request);
    } catch {
      // never the error's text, which can name the address and so the member's id
      answer = { status: 502, body: { code: 'upstream_error' } };
    }
    if (request.body !== null && !request.bodyUsed) await request.body.cancel().catch(() => {});
    log(`get-media-url: ${String(answer.status)}`);
    return reply(answer.status, answer.body);
  };
}
