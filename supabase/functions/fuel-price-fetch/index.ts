// fuel-price-fetch (design 04 §7.7.1; B69): woken every hour of the day in Beirut by private.job_fuel_price_fetch, while
// features.pricing is on, through pg_net with the signed x-internal-auth header; reads IPT's fuel price page (./handler.ts).
import { firstSecretKey } from '../_shared/config.ts';
import { withRequestId } from '../_shared/request-id.ts';
import { fuelPriceHandler } from './handler.ts';

const direct = Deno.env.get('SUPABASE_SECRET_KEY');

Deno.serve(
  withRequestId(
    'fuel-price-fetch',
    fuelPriceHandler({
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
