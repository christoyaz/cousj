// export-my-data (design 03 §4.10, 08 §20.10, 01 §11; B43 part 3b): the member's own call, no other.
// POST asks for the export and builds it: public.request_data_export as the member (the member's token goes to
// PostgREST with the public key, so the export is the caller's by construction), then svc.export_account with the
// server key, the zip stored at {user_id}/{export_id}.zip in the private `exports` bucket, svc.export_mark_ready, and a
// signed link of 15 minutes. GET signs a ready export again, for what is left of its day. Any failure closes the
// export as failed with a code (build_failed, upload_failed, too_large); a file whose export could not be marked ready
// is deleted, unless the state is unknown (the ready mark's answer was lost and nothing settles it): then it is kept. The caller's id is read from the token only to compare it with what the build returns and to name the
// file: PostgREST is the check of the token (like trip-quote, 01 §4 row 3), and it is called, as the member, before
// anything is built, stored or signed: POST by public.request_data_export, GET by public.get_data_export (another
// member's export is not_found there). The log line holds no id, token, link or name, and no answer holds a token or
// a name; anything unexpected is a 502 with no text.
import { projectFetch } from '../_shared/project-fetch.ts';
import { gone } from '../_shared/storage-gone.ts';
import { SvcError, svcRpc } from '../_shared/svc.ts';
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
  /** http is accepted for that address only on a local run (APP_ENV local), never on staging or production. */
  allowHttp?: boolean;
}

export interface ExportOptions {
  config: ExportConfig;
  fetch?: typeof fetch;
  now?: () => Date;
  log?: (line: string) => void;
  /** The most the stored zip may weigh (01 §11: 20 MB). */
  maxBytes?: number;
  /** The most the export's JSON may weigh before it is zipped: the worker holds it, its page and the zip in memory. */
  maxRawBytes?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LINK_SECONDS = 900;
const MAX_BYTES = 20 * 1024 * 1024;
/** About 100 MB of the worker's 256 MB goes to a 10 MB document (JSON, page and zip together): 12 MB is the ceiling. */
const MAX_RAW_BYTES = 12 * 1024 * 1024;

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
async function refusal(response: Response): Promise<{ status: number; body: unknown }> {
  if (response.status === 401) {
    await response.body?.cancel();
    return { status: 401, body: { code: 'unauthenticated' } };
  }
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
  if (code === null) return { status: 502, body: { code: 'upstream_error' } };
  return { status: response.status, body: { code, detail } };
}

export function exportHandler(options: ExportOptions): (request: Request) => Promise<Response> {
  const doFetch = projectFetch(options.config.supabaseUrl, options.fetch);
  const now = options.now ?? (() => new Date());
  const log = options.log ?? ((line: string) => console.log(line));
  const maxBytes = options.maxBytes ?? MAX_BYTES;
  const maxRawBytes = options.maxRawBytes ?? MAX_RAW_BYTES;

  return async (request) => {
    let reported = false;
    const respond = (status: number, outcome: string, body: unknown): Response => {
      reported = true;
      log(`export-my-data: ${request.method} ${String(status)} ${outcome}`);
      return json(status, body);
    };
    try {
      return await handle(request, respond);
    } catch {
      // A call that threw (timeout, connection lost, an answer that is not JSON): never its text, which names the
      // address it was calling, and so the member's id.
      if (reported) return json(502, { code: 'upstream_error' });
      return respond(502, 'upstream_error', { code: 'upstream_error' });
    }
  };

  async function handle(
    request: Request,
    respond: (status: number, outcome: string, body: unknown) => Response,
  ): Promise<Response> {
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
      !(
        publicApiUrl.startsWith('https://') ||
        (options.config.allowHttp === true && publicApiUrl.startsWith('http://'))
      )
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
      const signed = ((await response.json()) as { signedURL?: unknown } | null)?.signedURL;
      const prefix = `/object/sign/exports/${path}?token=`;
      if (typeof signed !== 'string' || !signed.startsWith(prefix)) return null;
      return {
        url: `${publicBase}/storage/v1${signed}`,
        at: new Date(now().getTime() + seconds * 1000),
      };
    }

    /** The export closed as failed; false if it would not close (already closed, or the database is down). */
    async function fail(exportId: string, code: string): Promise<boolean> {
      try {
        await svc('export_mark_failed', { p_export_id: exportId, p_error_code: code });
        return true;
      } catch {
        return false; // the 15-minute window shows it as failed all the same
      }
    }

    /** The stored file removed, asked twice (a missing file counts as removed); true if it is gone. */
    async function removeFile(path: string): Promise<boolean> {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const removed = await storage('DELETE', `object/exports/${path}`);
          // A missing file is already gone, which is what was asked.
          if (removed.status === 400 && (await gone(removed))) return true;
          await removed.body?.cancel().catch(() => undefined);
          if (removed.ok || removed.status === 404) return true;
        } catch {
          // asked again once
        }
      }
      return false;
    }

    if (request.method === 'GET') {
      const id = new URL(request.url).searchParams.get('export_id') ?? '';
      if (!UUID.test(id))
        return respond(400, 'bad_id', { code: 'invalid_input', detail: { field: 'export_id' } });
      const read = await asMember('get_data_export', { p_export_id: id });
      if (!read.ok) {
        const refused = await refusal(read);
        return respond(refused.status, 'refused', refused.body);
      }
      const row = (
        (await read.json()) as { export?: { status?: unknown; expires_at?: unknown } | null }
      ).export;
      if (row?.status !== 'ready')
        return respond(409, 'not_ready', {
          code: 'invalid_state',
          detail: { state: typeof row?.status === 'string' ? row.status : 'unknown' },
        });
      const expires = typeof row.expires_at === 'string' ? new Date(row.expires_at) : null;
      const left = expires === null ? 0 : Math.floor((expires.getTime() - now().getTime()) / 1000);
      if (expires === null || !(left > 0))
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
    if (!asked.ok) {
      const refused = await refusal(asked);
      return respond(refused.status, 'refused', refused.body);
    }
    const exportId = ((await asked.json()) as { export_id?: unknown } | null)?.export_id;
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
      const raw = new TextEncoder().encode(JSON.stringify(data, null, 2));
      if (raw.byteLength > maxRawBytes) {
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
      stored = false; // a lost answer: the file may be stored all the same
    }
    if (!stored) {
      const gone = await removeFile(path);
      await fail(id, 'upload_failed');
      return failed(gone ? 'upload_failed' : 'upload_failed_file_left');
    }

    let expiresAt: unknown;
    try {
      const ready = await svc<{ expires_at?: unknown }>('export_mark_ready', {
        p_export_id: id,
        p_object_path: path,
      });
      expiresAt = ready.expires_at;
    } catch (error) {
      // A refusal (4xx: the export failed meanwhile): no file may outlive its state. An answer that never came
      // (timeout, 5xx) may hide a committed mark: closing the export takes its row lock, so either it closes (the mark
      // did not commit and never will) or it is refused, and the member's own read then tells whether the export is
      // ready, which keeps its file.
      const refused = error instanceof SvcError && error.status >= 400 && error.status < 500;
      const closed = await fail(id, 'ready_refused');
      let state: 'ready' | 'over' | 'unknown' = 'unknown';
      if (!refused && !closed) {
        try {
          const read = await asMember('get_data_export', { p_export_id: id });
          const row = read.ok
            ? (
                (await read.json()) as {
                  export?: { status?: unknown; expires_at?: unknown } | null;
                }
              ).export
            : null;
          if (row?.status === 'ready' && typeof row.expires_at === 'string') {
            expiresAt = row.expires_at;
            state = 'ready';
          } else if (row?.status === 'failed' || row?.status === 'expired') {
            state = 'over';
          }
        } catch {
          state = 'unknown';
        }
        // Neither closed nor read: the mark may still commit, so the file stays (the retention job sweeps it if the
        // export never gets ready) and the app asks again.
        if (state === 'unknown') return respond(502, 'ready_unknown', { code: 'upstream_error' });
      }
      if (state !== 'ready') {
        const gone = await removeFile(path);
        return failed(gone ? 'ready_refused' : 'ready_refused_file_left');
      }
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
  }
}
