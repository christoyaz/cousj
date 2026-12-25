// notify-dispatch (design 03 §3.20, 01 §10.1; B13b): woken by the outbox trigger and the one-minute sweep
// through pg_net with the signed x-internal-auth header; claims, sends and marks (./dispatch.ts).
import { readConfig } from '../_shared/config.ts';
import { internalHandler } from '../_shared/internal-handler.ts';
import { dispatch } from './dispatch.ts';
import { withRequestId } from '../_shared/request-id.ts';

Deno.serve(
  withRequestId(
    'notify-dispatch',
    internalHandler('notify-dispatch', ({ svc, provider }) => dispatch(svc, provider), {
      config: readConfig(),
    }),
  ),
);
