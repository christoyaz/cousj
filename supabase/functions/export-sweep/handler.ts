// export-sweep's HTTP shell (design 01 §4 row 16, §11; B43 part 7): POST only, the signed wake header checked before
// anything else (as notify-dispatch's), then the keep list through PostgREST's svc profile and the exports bucket
// through the Storage API, both with the server's secret key. The answer and the one log line hold counts only.
import { verifyInternal } from '../_shared/internal-auth.ts';
import { svcRpc } from '../_shared/svc.ts';
import { restStorage } from './storage.ts';
import { sweepExports } from './sweep.ts';

export const NAME = 'export-sweep';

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
      const summary = await sweepExports({
        keep: () => rpc<string[]>('export_sweep_keep', {}),
        storage: restStorage({ url: supabaseUrl, key: serverKey, ...fetcher }),
        now,
      });
      log(JSON.stringify({ fn: NAME, ...summary }));
      return reply(200, summary);
    } catch {
      log(JSON.stringify({ fn: NAME, error: 'internal' }));
      return reply(502, {});
    }
  };
}
