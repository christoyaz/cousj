// eta-live (04 §5.6; B38b): the driver's task asks for the legs of the stops still ahead, every 60 s. SUPABASE_URL and
// the publishable key come from the runtime (01's SUPABASE_PUBLISHABLE_KEY on the self-hosted stack, or the first of
// SUPABASE_PUBLISHABLE_KEYS, which the Supabase CLI's edge runtime provides); OSRM_URL is ours
// (supabase/functions/.env.example). Unset, OSRM counts as down and the device counts its last legs down itself. No
// server key: every read is the member's own.
import { firstSecretKey } from '../_shared/config.ts';
import { etaLiveHandler } from './handler.ts';
import { withRequestId } from '../_shared/request-id.ts';

function key(direct: string, keys: string): string | undefined {
  const value = Deno.env.get(direct);
  return value !== undefined && value !== '' ? value : firstSecretKey(Deno.env.get(keys));
}

Deno.serve(
  withRequestId(
    'eta-live',
    etaLiveHandler({
      config: {
        supabaseUrl: Deno.env.get('SUPABASE_URL'),
        publicKey: key('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_PUBLISHABLE_KEYS'),
        osrmUrl: Deno.env.get('OSRM_URL'),
      },
    }),
  ),
);
