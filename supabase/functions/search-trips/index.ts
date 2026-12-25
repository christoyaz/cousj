// search-trips (design 03 §4.4, 04 §2.5; B30 part 2). SUPABASE_URL and the publishable key come from the runtime
// (01's SUPABASE_PUBLISHABLE_KEY on the self-hosted stack, or the first of SUPABASE_PUBLISHABLE_KEYS, which the
// Supabase CLI's edge runtime provides). No secret key: both reads are the member's own.
import { firstSecretKey } from '../_shared/config.ts';
import { withRequestId } from '../_shared/request-id.ts';
import { searchTripsHandler } from './handler.ts';

const direct = Deno.env.get('SUPABASE_PUBLISHABLE_KEY');

Deno.serve(
  withRequestId(
    'search-trips',
    searchTripsHandler({
      config: {
        supabaseUrl: Deno.env.get('SUPABASE_URL'),
        publicKey:
          direct !== undefined && direct !== ''
            ? direct
            : firstSecretKey(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')),
        osrmUrl: Deno.env.get('OSRM_URL'),
      },
    }),
  ),
);
