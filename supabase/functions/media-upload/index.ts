// media-upload (design 02 §7.3, 08 §6.9; B58): a member's own profile photo. SUPABASE_URL, the publishable key and
// the server's secret key come from the runtime (as in export-my-data).
import { firstSecretKey } from '../_shared/config.ts';
import { uploadHandler } from './upload.ts';
import { withRequestId } from '../_shared/request-id.ts';

function key(direct: string, keys: string): string | undefined {
  const value = Deno.env.get(direct);
  return value !== undefined && value !== '' ? value : firstSecretKey(Deno.env.get(keys));
}

Deno.serve(
  withRequestId(
    'media-upload',
    uploadHandler({
      config: {
        supabaseUrl: Deno.env.get('SUPABASE_URL'),
        publicKey: key('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_PUBLISHABLE_KEYS'),
        serverKey: key('SUPABASE_SECRET_KEY', 'SUPABASE_SECRET_KEYS'),
      },
    }),
  ),
);
