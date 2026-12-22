// export-my-data (design 03 §4.10, 08 §20.10, 01 §11; B43 part 3b): the member's own call, no other.
// POST asks for the export and builds it: public.request_data_export as the member (the member's token goes to
// PostgREST with the public key, so the export is the caller's by construction), then svc.export_account with the
// server key, the zip stored at {user_id}/{export_id}.zip in the private `exports` bucket, svc.export_mark_ready, and a
// signed link of 15 minutes. GET signs a ready export again, for what is left of its day. Any failure closes the
// export as failed with a code (build_failed, upload_failed, too_large); a file whose export could not be marked ready
// is deleted. The caller's id is read from the token only to compare it with what the build returns and to name the
// file: PostgREST is the check of the token (like trip-quote, 01 §4 row 3). The answers and the log line hold no id,
// token, link or name.
import { svcRpc } from '../_shared/svc.ts';
import { summaryHtml } from './summary.ts';
import { zip } from './zip.ts';

export interface ExportConfig {
  /** The internal address of the API gateway (SUPABASE_URL). */
  supabaseUrl: string | undefined;
  /** The server's secret key (service role). */
  serverKey: string | undefined;
  /** The publishable key, which goes with the member's token. */
  publicKey: string | undefined;
  /** The public https address of the API (SUPABASE_PUBLIC_URL): the link the member opens starts with it. */
  publicApiUrl: string | undefined;
}

export interface ExportOptions {
  config: ExportConfig;
  fetch?: typeof fetch;
  now?: () => Date;
  log?: (line: string) => void;
  /** The most the stored zip may weigh (01 §11: 20 MB). */
  maxBytes?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LINK_SECONDS = 900;
const MAX_BYTES = 20 * 1024 * 1024;
/** The member's data is JSON, the zip deflates it; a raw document this much over the limit is refused at once. */
const RAW_FACTOR = 10;

const README = [
  'Your CoUSJ data',
  '',
  'cousj-export.json holds all of it, in a form a program can read.',
  'summary.html is the same data as one page for a browser; it runs no script and loads nothing.',
  'Keep this file private: it holds your personal data.',
  '',
].join('\n');

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

/** The member's id from the token's payload (not verified here: PostgREST verifies it on every call). */
function subject(request: Request): { token: string; sub: string } | null {
  const header = request.headers.get('authorization') ?? '';
  const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(header);
  const token = match?.[1];
  if (token === undefined) return null;
  try {
    const payload = token.split('.')[1] ?? '';
    const text = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const sub = (JSON.parse(text) as { sub?: unknown }).sub;
    return typeof sub === 'string' && UUID.test(sub) ? { token, sub: sub.toLowerCase() } : null;
  } catch {
    return null;
  }
}

/** A PostgREST refusal as the app reads it: the code (its message) and the detail, nothing else of the body. */
async function refusal(response: Response): Promise<Response> {
  let code: string | null = null;
  let detail: unknown = {};
  try {
    const body = (await response.json()) as { message?: unknown; details?: unknown };
    if (typeof body.message === 'string' && /^[a-z][a-z_]{0,39}$/.test(body.message))
      code = body.message;
    if (typeof body.details === 'string') detail = JSON.parse(body.details) as unknown;
  } catch {
    // not the body of one of our errors: the status alone
  }
  if (code === null) return json(502, { code: 'upstream_error' });
  return json(response.status, { code, detail });
}

export function exportHandler(options: ExportOptions): (request: Request) => Promise<Response> {
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? (() => new Date());
  const log = options.log ?? ((line: string) => console.log(line));
  const maxBytes = options.maxBytes ?? MAX_BYTES;

  return async (request) => {
    const respond = (status: number, outcome: string, body: unknown): Response => {
      log(`export-my-data: ${request.method} ${String(status)} ${outcome}`);
      return json(status, body);
    };
    const { supabaseUrl, serverKey, publicKey, publicApiUrl } = options.config;
    if (request.method !== 'POST' && request.method !== 'GET')
      return respond(405, 'method', { code: 'method_not_allowed' });
    const member = subject(request);
    if (member === null) return respond(401, 'no_token', { code: 'unauthenticated' });
    if (
      !supabaseUrl ||
      !serverKey ||
      !publicKey ||
      !publicApiUrl ||
      !publicApiUrl.startsWith('https://')
    )
      return respond(500, 'config', { code: 'internal' });
    const base = supabaseUrl.replace(/\/+$/, '');
    const publicBase = publicApiUrl.replace(/\/+$/, '');
    const serverBearer: Record<string, string> =
      serverKey.split('.').length === 3 ? { authorization: `Bearer ${serverKey}` } : {};
    const svc = svcRpc({ url: base, key: serverKey, fetch: doFetch });

    /** One call to the member's RPC: the member's token with the public key, never the server key. */
    const asMember = (name: string, args: Record<string, unknown>): Promise<Response> =>
      doFetch(`${base}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: {
          apikey: publicKey,
          authorization: `Bearer ${member.token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(15_000),
      });

    const storage = (method: string, path: string, init: RequestInit = {}): Promise<Response> =>
      doFetch(`${base}/storage/v1/${path}`, {
        method,
        ...init,
        headers: {
          apikey: serverKey,
          ...serverBearer,
          ...(init.headers as Record<string, string> | undefined),
        },
        signal: AbortSignal.timeout(60_000),
      });

    /** A link of at most `seconds`, on the public address; null if the storage will not sign it. */
    async function sign(path: string, seconds: number): Promise<{ url: string; at: Date } | null> {
      const response = await storage('POST', `object/sign/exports/${path}`, {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expiresIn: seconds }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return null;
      }
      const signed = ((await response.json()) as { signedURL?: unknown }).signedURL;
      const prefix = `/object/sign/exports/${path}?token=`;
      if (typeof signed !== 'string' || !signed.startsWith(prefix)) return null;
      return {
        url: `${publicBase}/storage/v1${signed}`,
        at: new Date(now().getTime() + seconds * 1000),
      };
    }

    async function fail(exportId: string, code: string): Promise<void> {
      try {
        await svc('export_mark_failed', { p_export_id: exportId, p_error_code: code });
      } catch {
        // already closed (or the database is down): the 15-minute window shows it as failed all the same
      }
    }

    if (request.method === 'GET') {
      const id = new URL(request.url).searchParams.get('export_id') ?? '';
      if (!UUID.test(id))
        return respond(400, 'bad_id', { code: 'invalid_input', detail: { field: 'export_id' } });
      const read = await asMember('get_data_export', { p_export_id: id });
      if (!read.ok) return respond(read.status, 'refused', await (await refusal(read)).json());
      const row = ((await read.json()) as { export?: { status?: unknown; expires_at?: unknown } })
        .export;
      if (row?.status !== 'ready')
        return respond(409, 'not_ready', {
          code: 'invalid_state',
          detail: { state: typeof row?.status === 'string' ? row.status : 'unknown' },
        });
      const expires = typeof row.expires_at === 'string' ? new Date(row.expires_at) : null;
      const left = expires === null ? 0 : Math.floor((expires.getTime() - now().getTime()) / 1000);
      if (expires === null || left <= 0)
        return respond(409, 'expired', { code: 'invalid_state', detail: { state: 'expired' } });
      const link = await sign(
        `${member.sub}/${id.toLowerCase()}.zip`,
        Math.min(LINK_SECONDS, left),
      );
      if (link === null) return respond(502, 'sign_failed', { code: 'upstream_error' });
      return respond(200, 'signed', {
        export_id: id.toLowerCase(),
        status: 'ready',
        url: link.url,
        url_expires_at: link.at.toISOString(),
        expires_at: row.expires_at,
      });
    }

    // POST: the member's own request first; a refusal (rate limit, deleted account) ends it here.
    const asked = await asMember('request_data_export', {});
    if (!asked.ok) return respond(asked.status, 'refused', await (await refusal(asked)).json());
    const exportId = ((await asked.json()) as { export_id?: unknown }).export_id;
    if (typeof exportId !== 'string' || !UUID.test(exportId))
      return respond(502, 'bad_request_answer', { code: 'upstream_error' });
    const id = exportId.toLowerCase();
    const path = `${member.sub}/${id}.zip`;
    const failed = (outcome: string): Response =>
      respond(200, outcome, { export_id: id, status: 'failed' });

    let archive: Uint8Array;
    try {
      const built = await svc<{ export_id?: unknown; user_id?: unknown; data?: unknown }>(
        'export_account',
        { p_export_id: id },
      );
      // The service key can build any live request: the export must be the caller's, or nothing leaves.
      if (
        typeof built.user_id !== 'string' ||
        built.user_id.toLowerCase() !== member.sub ||
        typeof built.export_id !== 'string' ||
        built.export_id.toLowerCase() !== id ||
        typeof built.data !== 'object' ||
        built.data === null
      ) {
        await fail(id, 'build_failed');
        return failed('owner_mismatch');
      }
      const data = built.data as Record<string, unknown>;
      const text = JSON.stringify(data, null, 2);
      const raw = new TextEncoder().encode(text);
      if (raw.byteLength > maxBytes * RAW_FACTOR) {
        await fail(id, 'too_large');
        return failed('too_large');
      }
      archive = await zip(
        [
          { name: 'cousj-export.json', data: raw },
          { name: 'summary.html', data: new TextEncoder().encode(summaryHtml(data)) },
          { name: 'README.txt', data: new TextEncoder().encode(README) },
        ],
        now(),
      );
    } catch {
      await fail(id, 'build_failed');
      return failed('build_failed');
    }
    if (archive.byteLength > maxBytes) {
      await fail(id, 'too_large');
      return failed('too_large');
    }

    let stored = false;
    try {
      const upload = await storage('POST', `object/exports/${path}`, {
        headers: { 'content-type': 'application/zip', 'x-upsert': 'false' },
        body: archive,
      });
      await upload.body?.cancel();
      stored = upload.ok;
    } catch {
      stored = false;
    }
    if (!stored) {
      await fail(id, 'upload_failed');
      return failed('upload_failed');
    }

    let expiresAt: unknown;
    try {
      const ready = await svc<{ expires_at?: unknown }>('export_mark_ready', {
        p_export_id: id,
        p_object_path: path,
      });
      expiresAt = ready.expires_at;
    } catch {
      // The export is no longer open to be ready (failed meanwhile): no file may outlive its state.
      try {
        const removed = await storage('DELETE', `object/exports/${path}`);
        await removed.body?.cancel();
      } catch {
        // the retention job sweeps what is left
      }
      await fail(id, 'ready_refused');
      return failed('ready_refused');
    }
    let link: { url: string; at: Date } | null = null;
    try {
      link = await sign(path, LINK_SECONDS);
    } catch {
      link = null;
    }
    // Ready but not signed: the app asks again with GET (the export stays ready for its day).
    if (link === null) return respond(502, 'sign_failed', { code: 'upstream_error' });
    return respond(200, 'ready', {
      export_id: id,
      status: 'ready',
      url: link.url,
      url_expires_at: link.at.toISOString(),
      expires_at: expiresAt,
    });
  };
}
