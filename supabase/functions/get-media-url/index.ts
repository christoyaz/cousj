// get-media-url (design 02 §7.3, 08 §6.9; B58): a short-lived link to a member's photo. The keys come from the
// runtime and the public address of the API as in export-my-data (COUSJ_PUBLIC_API_URL for a local run, which may be
// http only when APP_ENV is local).
import { firstSecretKey } from '../_shared/config.ts';
import { mediaUrlHandler } from './media-url.ts';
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
    'get-media-url',
    mediaUrlHandler({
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
