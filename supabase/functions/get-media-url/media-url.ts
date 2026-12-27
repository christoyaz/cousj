// get-media-url (02 §7.3, review-log X1-9; B58): a 10-minute link to a member's photo. The caller's own token goes to
// public.get_photo_path, which PostgREST verifies and which decides who may see it; only then does the server key
// sign that one object. No name, id or link is logged.
import { projectFetch } from '../_shared/project-fetch.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/;
export const LINK_SECONDS = 600;
const MAX_BODY = 1024;
const KEYS = new Set(['kind', 'member_id', 'trip_id']);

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

const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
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

    let input: { kind?: unknown; member_id?: unknown; trip_id?: unknown };
    try {
      const text = await request.text();
      if (text.length > MAX_BODY) return badRequest('body');
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed !== 'object' || parsed === null) return badRequest('body');
      input = parsed;
    } catch {
      return badRequest('body');
    }
    const unknown = Object.keys(input)
      .filter((key) => !KEYS.has(key))
      .sort()[0];
    if (unknown !== undefined) return badRequest(unknown, 'unknown_key');
    const { kind, member_id: member, trip_id: trip = null } = input;
    if (kind !== 'avatar') return badRequest('kind');
    if (typeof member !== 'string' || !UUID.test(member)) return badRequest('member_id');
    if (trip !== null && (typeof trip !== 'string' || !UUID.test(trip)))
      return badRequest('trip_id');

    const base = supabaseUrl.replace(/\/+$/, '');
    const found = await doFetch(`${base}/rest/v1/rpc/get_photo_path`, {
      method: 'POST',
      headers: { apikey: publicKey, authorization, 'content-type': 'application/json' },
      body: JSON.stringify({ p_member_id: member, p_trip_id: trip }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!found.ok) return await refusal(found);
    const path: unknown = await found.json();
    if (path === null) {
      return { status: 404, body: { code: 'not_found', detail: { field: 'member_id' } } };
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
