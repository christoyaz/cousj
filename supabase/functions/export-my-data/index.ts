// export-my-data (design 03 §4.10, 08 §20.10; B43 part 3b): the member's data export. SUPABASE_URL, the publishable
// key and the server's secret key come from the runtime (as in trip-quote); the public address of the API, the origin
// of the links, is SUPABASE_PUBLIC_URL (https; the self-hosted stack sets it for the functions) or, for a local run,
// COUSJ_PUBLIC_API_URL (the CLI drops any function variable that starts with SUPABASE_), which may be http only when
// APP_ENV is local.
import { firstSecretKey } from '../_shared/config.ts';
import { exportHandler } from './export.ts';
import { withRequestId } from '../_shared/request-id.ts';

function key(direct: string, keys: string): string | undefined {
  const value = Deno.env.get(direct);
  return value !== undefined && value !== '' ? value : firstSecretKey(Deno.env.get(keys));
}

function nonEmpty(value: string | undefined): string | undefined {
  return value !== undefined && value !== '' ? value : undefined;
}

Deno.serve(
  withRequestId(
    'export-my-data',
    exportHandler({
      config: {
        supabaseUrl: Deno.env.get('SUPABASE_URL'),
        publicKey: key('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_PUBLISHABLE_KEYS'),
        serverKey: key('SUPABASE_SECRET_KEY', 'SUPABASE_SECRET_KEYS'),
        publicApiUrl:
          nonEmpty(Deno.env.get('COUSJ_PUBLIC_API_URL')) ?? Deno.env.get('SUPABASE_PUBLIC_URL'),
        allowHttp: Deno.env.get('APP_ENV') === 'local',
      },
    }),
  ),
);
