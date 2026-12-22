// export-my-data (design 03 §4.10, 08 §20.10; B43 part 3b): the member's data export. SUPABASE_URL, the publishable
// key and the server's secret key come from the runtime (as in trip-quote); SUPABASE_PUBLIC_URL is the public https
// address of the API (the self-hosted stack sets it for the functions; local runs put it in the env file).
import { firstSecretKey } from '../_shared/config.ts';
import { exportHandler } from './export.ts';

function key(direct: string, keys: string): string | undefined {
  const value = Deno.env.get(direct);
  return value !== undefined && value !== '' ? value : firstSecretKey(Deno.env.get(keys));
}

Deno.serve(
  exportHandler({
    config: {
      supabaseUrl: Deno.env.get('SUPABASE_URL'),
      publicKey: key('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_PUBLISHABLE_KEYS'),
      serverKey: key('SUPABASE_SECRET_KEY', 'SUPABASE_SECRET_KEYS'),
      publicApiUrl: Deno.env.get('SUPABASE_PUBLIC_URL'),
    },
  }),
);
