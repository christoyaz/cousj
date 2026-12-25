// ops-health (design 01 §14.4, §14.5; B16a part 4): the watchdog probe's GET, behind the x-ops-token header
// (./health.ts). OPS_HEALTH_TOKEN, APP_ENV and COUSJ_RELEASE (the commit deploy.sh runs) come from the
// functions container's environment; SUPABASE_URL and the server's secret key from the runtime.
// COUSJ_STATUS_DIR (the backup job's status folder, mounted read-only) and OSRM_URL are optional: unset, the
// backup, disk and routing checks are null (./host.ts).
import { readConfig } from '../_shared/config.ts';
import { osrmClient } from '../_shared/osrm.ts';
import { svcRpc } from '../_shared/svc.ts';
import { opsHealthHandler, type Snapshot } from './health.ts';
import { probeOsrm, readHostStatus } from './host.ts';
import { withRequestId } from '../_shared/request-id.ts';

const config = readConfig();
const osrmUrl = Deno.env.get('OSRM_URL');
const statusDir = Deno.env.get('COUSJ_STATUS_DIR');

Deno.serve(
  withRequestId(
    'ops-health',
    opsHealthHandler({
      config: {
        token: Deno.env.get('OPS_HEALTH_TOKEN'),
        env: Deno.env.get('APP_ENV') ?? 'local',
        version: Deno.env.get('COUSJ_RELEASE') ?? '',
      },
      host: () => readHostStatus(statusDir, (path) => Deno.readTextFile(path)),
      osrm: () => probeOsrm(osrmUrl ? osrmClient({ url: osrmUrl, timeoutMs: 1_500 }) : undefined),
      snapshot: (now) => {
        if (!config.supabaseUrl || !config.serverKey) {
          return Promise.reject(new Error('no server key'));
        }
        const rpc = svcRpc({ url: config.supabaseUrl, key: config.serverKey });
        return rpc<Snapshot>('ops_health', {
          p_now: new Date(now).toISOString(),
        });
      },
    }),
  ),
);
