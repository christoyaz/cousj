// media-upload (02 §7.3, 08 §6.9, review-log X1-8; B58): one `multipart/form-data` file part, a JPEG of at most
// 2 MB. The member's own token goes to public.begin_photo_upload first (PostgREST checks it, the flag, the account
// and the day's limit), then the picture is cleaned (./jpeg.ts), stored in the member's own folder of the avatars
// bucket with the server key, and named by svc.set_avatar. The replaced object is queued by the database. No name,
// id or byte of the picture is logged.
import { projectFetch } from '../_shared/project-fetch.ts';
import { svcRpc } from '../_shared/svc.ts';
import { clean } from './jpeg.ts';

export const MAX_BYTES = 2 * 1024 * 1024;

export interface UploadConfig {
  supabaseUrl: string | undefined;
  publicKey: string | undefined;
  serverKey: string | undefined;
}

export interface UploadOptions {
  config: UploadConfig;
  fetch?: typeof fetch;
  log?: (line: string) => void;
  newId?: () => string;
}

const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

const invalid = (field: string, rule: string) =>
  ({ status: 400, body: { code: 'invalid_input', detail: { field, rule } } }) as const;

/** The body, read no further than the limit whatever Content-Length said; null when it is longer. */
async function bounded(request: Request): Promise<Uint8Array | null> {
  const reader = request.body?.getReader();
  if (reader === undefined) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return all;
}

/** A PostgREST refusal as the app reads it: the code and the detail, nothing else of the body. */
async function refusal(response: Response): Promise<{ status: number; body: unknown }> {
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

export function uploadHandler(options: UploadOptions): (request: Request) => Promise<Response> {
  // 08 §15.5: the project's own API only, and no redirect is followed with the server key.
  const doFetch = projectFetch(options.config.supabaseUrl, options.fetch);
  const log = options.log ?? ((line: string) => console.log(line));
  const newId = options.newId ?? (() => crypto.randomUUID());

  async function handle(request: Request): Promise<{ status: number; body: unknown }> {
    const { supabaseUrl, publicKey, serverKey } = options.config;
    if (request.method !== 'POST') return { status: 405, body: { code: 'method_not_allowed' } };
    const authorization = request.headers.get('authorization') ?? '';
    if (!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization)) {
      return { status: 401, body: { code: 'unauthenticated' } };
    }
    if (!supabaseUrl || !publicKey || !serverKey)
      return { status: 500, body: { code: 'internal' } };
    const type = request.headers.get('content-type') ?? '';
    if (!type.toLowerCase().startsWith('multipart/form-data;')) return invalid('body', 'multipart');
    const declared = Number(request.headers.get('content-length') ?? Number.NaN);
    if (!(declared <= MAX_BYTES)) return invalid('photo', 'size');
    const base = supabaseUrl.replace(/\/+$/, '');

    const begin = await doFetch(`${base}/rest/v1/rpc/begin_photo_upload`, {
      method: 'POST',
      headers: { apikey: publicKey, authorization, 'content-type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(15_000),
    });
    if (!begin.ok) return await refusal(begin);
    const uid = (await begin.json()) as string;

    const raw = await bounded(request);
    if (raw === null) return invalid('photo', 'size');
    let parts: [string, FormDataEntryValue][];
    try {
      const form = await new Response(raw.slice().buffer, {
        headers: { 'content-type': type },
      }).formData();
      parts = [...form.entries()];
    } catch {
      return invalid('body', 'multipart');
    }
    const file = parts.length === 1 ? parts[0]?.[1] : undefined;
    if (!(file instanceof File) || file.name === '') return invalid('photo', 'one_file');
    const cleaned = clean(new Uint8Array(await file.arrayBuffer()));
    if (!cleaned.ok) return invalid('photo', cleaned.rule);

    const path = `${uid}/${newId()}.jpg`;
    const server: Record<string, string> = {
      apikey: serverKey,
      ...(serverKey.split('.').length === 3 ? { authorization: `Bearer ${serverKey}` } : {}),
    };
    const stored = await doFetch(`${base}/storage/v1/object/avatars/${path}`, {
      method: 'POST',
      headers: { ...server, 'content-type': 'image/jpeg' },
      body: cleaned.jpeg.slice().buffer,
      signal: AbortSignal.timeout(60_000),
    });
    await stored.body?.cancel();
    if (!stored.ok) return { status: 502, body: { code: 'upstream_error' } };
    // A refusal here leaves an object no profile holds: media-sweep removes it after an hour.
    await svcRpc({ url: base, key: serverKey, fetch: doFetch })('set_avatar', {
      p_uid: uid,
      p_path: path,
    });
    return { status: 200, body: { has_photo: true } };
  }

  return async (request) => {
    let answer: { status: number; body: unknown };
    try {
      answer = await handle(request);
    } catch {
      // never the error's text, which can name the address and so the member's id
      answer = { status: 502, body: { code: 'upstream_error' } };
    }
    if (request.body !== null && !request.bodyUsed) await request.body.cancel().catch(() => {});
    log(`media-upload: ${String(answer.status)}`);
    return reply(answer.status, answer.body);
  };
}
