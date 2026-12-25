// push-receipts (design 03 §3.20 step 5, 01 §10.1; B13b): woken every 15 minutes by the push-receipts job
// through pg_net with the signed x-internal-auth header; prunes dead tokens (./receipts.ts).
import { readConfig } from '../_shared/config.ts';
import { internalHandler } from '../_shared/internal-handler.ts';
import { checkReceipts } from './receipts.ts';
import { withRequestId } from '../_shared/request-id.ts';

Deno.serve(
  withRequestId(
    'push-receipts',
    internalHandler('push-receipts', ({ svc, provider }) => checkReceipts(svc, provider), {
      config: readConfig(),
    }),
  ),
);
