// export-sweep (design 01 §11, 02 §10.1; B43 part 7): woken every hour by private.job_export_sweep through pg_net with
// the signed x-internal-auth header; removes the files of the exports bucket that belong to no ready export (./sweep.ts).
import { firstSecretKey } from '../_shared/config.ts';
import { sweepHandler } from './handler.ts';
import { withRequestId } from '../_shared/request-id.ts';

const direct = Deno.env.get('SUPABASE_SECRET_KEY');

Deno.serve(
  withRequestId(
    'export-sweep',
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
