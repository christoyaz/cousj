// trip-quote (design 03 §4.3, 04 §3.3; B15 part 3d): route quotes for the app, mode `publish` for now. SUPABASE_URL,
// the publishable key and the server's secret key come from the runtime (01's SUPABASE_PUBLISHABLE_KEY and
// SUPABASE_SECRET_KEY on the self-hosted stack, or the first of SUPABASE_PUBLISHABLE_KEYS / SUPABASE_SECRET_KEYS,
// which the Supabase CLI's edge runtime provides); OSRM_URL is ours (supabase/functions/.env.example). Unset, OSRM
// counts as down and every quote is the straight-line estimate of 04 §3.7.
import { firstSecretKey } from '../_shared/config.ts';
import { tripQuoteHandler } from './handler.ts';
import { withRequestId } from '../_shared/request-id.ts';

function key(direct: string, keys: string): string | undefined {
  const value = Deno.env.get(direct);
  return value !== undefined && value !== '' ? value : firstSecretKey(Deno.env.get(keys));
}

Deno.serve(
  withRequestId(
    'trip-quote',
    tripQuoteHandler({
      config: {
        supabaseUrl: Deno.env.get('SUPABASE_URL'),
        publicKey: key('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_PUBLISHABLE_KEYS'),
        serverKey: key('SUPABASE_SECRET_KEY', 'SUPABASE_SECRET_KEYS'),
        osrmUrl: Deno.env.get('OSRM_URL'),
        internalSecret: Deno.env.get('INTERNAL_FUNCTIONS_SECRET'),
      },
    }),
  ),
);
