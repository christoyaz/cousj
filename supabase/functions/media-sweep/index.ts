// media-sweep (review-log X1-10; B58): woken by private.job_media_sweep through pg_net with
// the signed x-internal-auth header; deletes the profile photos nobody holds any more (./handler.ts).
import { firstSecretKey } from '../_shared/config.ts';
import { sweepHandler } from './handler.ts';
import { withRequestId } from '../_shared/request-id.ts';

const direct = Deno.env.get('SUPABASE_SECRET_KEY');

Deno.serve(
  withRequestId(
    'media-sweep',
    sweepHandler({
      config: {
        secret: Deno.env.get('INTERNAL_FUNCTIONS_SECRET'),
        supabaseUrl: Deno.env.get('SUPABASE_URL'),
        serverKey:
          direct !== undefined && direct !== ''
            ? direct
            : firstSecretKey(Deno.env.get('SUPABASE_SECRET_KEYS')),
      },
    }),
  ),
);
