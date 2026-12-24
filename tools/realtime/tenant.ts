// The local Realtime tenant (design 01 §12; B12): private channels only and the limits of
// infra/realtime/tenant.json, on the CLI's tenant `realtime-dev`. The Supabase CLI has no config.toml key for
// them, and its Realtime container seeds the tenant again with upstream's defaults (private_only false) every
// time it starts, a `supabase db reset` included (proof in the B12 record). So this script sets the row of
// _realtime.tenants as supabase_admin inside the CLI's database container, then waits until Realtime, whose
// tenant cache lasts up to 30 s, refuses a public join; its last line says how many probes that took and how
// the first ended (issue #100). `pnpm dev:up` and the integration suite run it.
// Staging and production get theirs from deploy.sh (B16). Local stack only.
// Usage: node tools/realtime/tenant.ts
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { DB_CONTAINER } from '../checks/lib/containers.ts';
import { read, repoRoot } from '../checks/lib/repo.ts';

export const TENANT_PATH = 'infra/realtime/tenant.json';
export const LOCAL_TENANT = 'realtime-dev';

export interface TenantLimits {
  private_only: boolean;
  max_concurrent_users: number;
  max_events_per_second: number;
  max_joins_per_second: number;
  max_bytes_per_second: number;
  max_channels_per_client: number;
}

export interface EnvironmentSettings {
  tenant: TenantLimits;
  listener_max_connections: number | null;
}

export type Environment = 'local' | 'staging' | 'production-pilot' | 'production-campus-wide';

export interface TenantSettings {
  environments: Record<Environment, EnvironmentSettings>;
}

export function loadTenantSettings(): TenantSettings {
  return JSON.parse(read(TENANT_PATH)) as TenantSettings;
}

/** The columns of _realtime.tenants this script sets, in order. */
const COLUMNS = [
  'private_only',
  'max_concurrent_users',
  'max_events_per_second',
  'max_joins_per_second',
  'max_bytes_per_second',
  'max_channels_per_client',
] as const;

type DesignLimits = Record<
  | 'max_concurrent_users'
  | 'max_events_per_second'
  | 'max_joins_per_second'
  | 'max_bytes_per_second'
  | 'listener_max_connections',
  number
>;

/** 01 §12's limits table, one column per environment (the source of infra/realtime/tenant.json). */
export function parseDesignLimits(
  text: string,
): Record<Exclude<Environment, 'local'>, DesignLimits> {
  const start = text.indexOf('## 12. Realtime configuration');
  if (start < 0) throw new Error('design 01: no §12 Realtime configuration');
  const next = text.indexOf('\n## ', start + 1);
  const section = text.slice(start, next < 0 ? undefined : next);
  const rows = new Map<string, number[]>();
  for (const line of section.split(/\r?\n/)) {
    const cells = line.split('|').map((cell) => cell.trim());
    const name = /`([A-Za-z_]+)`/.exec(cells[1] ?? '')?.[1];
    if (name === undefined || cells.length < 6) continue;
    rows.set(
      name === 'MAX_CONNECTIONS' ? 'listener_max_connections' : name,
      cells.slice(2, 5).map((cell) => Number(cell.replaceAll(',', ''))),
    );
  }
  const keys = [
    'max_concurrent_users',
    'max_events_per_second',
    'max_joins_per_second',
    'max_bytes_per_second',
    'listener_max_connections',
  ] as const;
  const column = (index: number): DesignLimits => {
    const out = {} as DesignLimits;
    for (const key of keys) {
      const value = rows.get(key)?.[index];
      if (value === undefined) throw new Error(`design 01 §12: no ${key} row`);
      out[key] = value;
    }
    return out;
  };
  return { staging: column(0), 'production-pilot': column(1), 'production-campus-wide': column(2) };
}

/** The statement that sets the local tenant; every value is checked first, so none is quoted raw. */
export function tenantStatement(limits: TenantLimits): string {
  if (!limits.private_only) throw new Error('private_only: true only (01 §12)');
  const sets = COLUMNS.map((column) => {
    const value = limits[column];
    if (column !== 'private_only' && !(Number.isInteger(value) && Number(value) > 0))
      throw new Error(`${column}: a positive whole number`);
    return `${column} = ${String(value)}`;
  });
  return `update _realtime.tenants set ${sets.join(', ')} where external_id = '${LOCAL_TENANT}';`;
}

/** The query that reads the current values, `|`-separated in the order of COLUMNS. */
export function readQuery(): string {
  return `select concat_ws('|', ${COLUMNS.join(', ')}) from _realtime.tenants where external_id = '${LOCAL_TENANT}';`;
}

/** Whether the tenant already holds exactly these values. */
export function upToDate(limits: TenantLimits, current: string): boolean {
  const want = COLUMNS.map((column) =>
    column === 'private_only' ? (limits[column] ? 't' : 'f') : String(limits[column]),
  ).join('|');
  return current.trim() === want;
}

/** How one public probe ended: joined, refused as private only, or answered with another error. */
export type Probe = 'accepted' | 'refused' | 'failed';

const FIRST: Record<Probe, string> = {
  accepted: "accepted (it started the tenant's database connection)",
  refused: 'refused (it started nothing)',
  failed: 'failed with another error',
};

/**
 * The script's last line: how many probes it took and how the first ended (issue #100). An accepted probe
 * starts Realtime's database connection for the tenant; a refused one starts nothing. A refused first probe does
 * not make the tenant cold (round 1 of the review): the connection can still be up from an earlier run, and it
 * stops only after about ten idle minutes. The harness's `realtime ready:` line says which start a run met.
 */
export function tenantReport(changed: boolean, probes: readonly Probe[]): string {
  const head = changed
    ? 'realtime-tenant: set private channels only and the limits of infra/realtime/tenant.json'
    : 'realtime-tenant: the local tenant is set';
  const at = probes.indexOf('refused');
  const count = String(probes.length);
  const outcome =
    at < 0
      ? `no public join refused in ${count} probes`
      : `a public join refused at probe ${String(at + 1)} of ${count}`;
  return `${head}; ${outcome}, the first probe ${FIRST[probes[0] ?? 'failed']}`;
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const { createClient } = await import('@cousj/api-client');
  const limits = loadTenantSettings().environments.local.tenant;
  const psql = (sql: string): string =>
    execFileSync(
      'docker',
      [
        'exec',
        DB_CONTAINER,
        'psql',
        '-U',
        'supabase_admin',
        '-d',
        'postgres',
        '-v',
        'ON_ERROR_STOP=1',
        '-XAtqc',
        sql,
      ],
      { encoding: 'utf8' },
    );
  const changed = !upToDate(limits, psql(readQuery()));
  if (changed) psql(tenantStatement(limits));
  // The local publishable key, from the CLI (a local default, never printed).
  const status = execFileSync(
    process.execPath,
    [join(repoRoot, 'node_modules/supabase/dist/supabase.js'), 'status', '-o', 'json'],
    { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
  const key = (JSON.parse(status) as { PUBLISHABLE_KEY?: string }).PUBLISHABLE_KEY ?? '';
  const api = process.env['SUPABASE_API_URL'] ?? 'http://127.0.0.1:54321';
  const supabase = createClient(api, key, { auth: { persistSession: false } });
  const probes: Probe[] = [];
  try {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const probe = await new Promise<Probe>((resolve) => {
        const channel = supabase.channel('tenant-check:public', { config: { private: false } });
        channel.subscribe((state, error) => {
          const status: string = state;
          if (status === 'SUBSCRIBED') resolve('accepted');
          else if (status !== 'CLOSED')
            resolve(/PrivateOnly/.test(error?.message ?? '') ? 'refused' : 'failed');
        });
      });
      probes.push(probe);
      await supabase.removeAllChannels();
      if (probe === 'refused') {
        console.log(tenantReport(changed, probes));
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
    throw new Error(
      `realtime-tenant: Realtime still accepts a public join after 90 s (${String(probes.length)} probes: ${probes.join(', ')})`,
    );
  } finally {
    await supabase.realtime.disconnect();
  }
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
