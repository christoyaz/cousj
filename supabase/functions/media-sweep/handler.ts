// media-sweep's HTTP shell and work (review-log X1-10; B58): POST only, the signed wake header checked before anything
// else (as export-sweep's), then the object names that svc.photo_sweep_due says to delete (replaced, removed or
// orphaned photos), each removed through the Storage API (never SQL), and the removed ones told back to
// svc.photo_sweep_done. The names hold member ids: the answer and the one log line hold counts only.
import { verifyInternal } from '../_shared/internal-auth.ts';
import { svcRpc } from '../_shared/svc.ts';
import { restStorage } from '../export-sweep/storage.ts';

export const NAME = 'media-sweep';

export interface SweepConfig {
  secret: string | undefined;
  supabaseUrl: string | undefined;
  serverKey: string | undefined;
}

export interface SweepOptions {
  config: SweepConfig;
  now?: () => number;
  fetch?: typeof fetch;
  log?: (line: string) => void;
}

const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const present = (value: string | undefined): value is string => value !== undefined && value !== '';

export function sweepHandler(options: SweepOptions): (request: Request) => Promise<Response> {
  const now = options.now ?? Date.now;
  const log = options.log ?? ((line: string) => console.log(line));
  return async (request) => {
    await request.body?.cancel();
    if (request.method !== 'POST') return reply(405, { code: 'invalid_input' });
    const auth = await verifyInternal(
      request.headers.get('x-internal-auth'),
      NAME,
      options.config.secret,
      now(),
    );
    if (auth === 'no_secret') {
      log(JSON.stringify({ fn: NAME, error: 'not_configured' }));
      return reply(500, {});
    }
    if (auth !== 'ok') {
      log(JSON.stringify({ fn: NAME, refused: auth }));
      return reply(403, { code: 'forbidden' });
    }
    const { supabaseUrl, serverKey } = options.config;
    if (!present(supabaseUrl) || !present(serverKey)) {
      log(JSON.stringify({ fn: NAME, error: 'not_configured' }));
      return reply(500, {});
    }
    const fetcher = options.fetch === undefined ? {} : { fetch: options.fetch };
    try {
      const rpc = svcRpc({ url: supabaseUrl, key: serverKey, ...fetcher });
      const storage = restStorage({
        url: supabaseUrl,
        key: serverKey,
        bucket: 'avatars',
        ...fetcher,
      });
      const due = await rpc<string[]>('photo_sweep_due', {});
      const removed: string[] = [];
      for (const path of due) if (await storage.remove(path)) removed.push(path);
      if (removed.length > 0) await rpc<number>('photo_sweep_done', { p_paths: removed });
      const summary = {
        due: due.length,
        removed: removed.length,
        failed: due.length - removed.length,
      };
      log(JSON.stringify({ fn: NAME, ...summary }));
      return reply(200, summary);
    } catch {
      log(JSON.stringify({ fn: NAME, error: 'internal' }));
      return reply(502, {});
    }
  };
}
