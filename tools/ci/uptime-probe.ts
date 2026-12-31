// The watchdog probe (B17; design 01 §14.4, §5.4.6): .github/workflows/uptime-probe.yml runs this every two
// hours from a GitHub runner, a second provider, and a failed run is the alert (GitHub e-mails the student).
// Always probed: the keyless health URL `https://api.<d>/healthz` (Caddy, Envoy and Auth answer) and the identity
// provider's discovery document. STAGING_PROBES names the others once they exist, so a service not built yet
// cannot turn the watchdog red: console, tiles, www, ops-health (REST and Realtime are owed, see the B17 note). Every probed host's certificate
// must have at least 14 days left. `ops-health` is read with the header `x-ops-token`. On option (a) the probe
// name `idle-margin` adds the idle watch of 01 §5.4.6: on the first run of the day and on a manual run,
// `checks.idle_margin.ok` must be true.
// It prints a name and a status or an error class, never a URL, a header or an error message. Imports node: modules only: the job installs nothing.
// Usage (the probe step's env): STAGING_PUBLIC_DOMAIN STAGING_PROBES OPS_HEALTH_TOKEN EVENT_NAME
//   node tools/ci/uptime-probe.ts
import { connect } from 'node:tls';

export const CERT_MIN_DAYS = 14;
const TIMEOUT_MS = 15_000;
const RETRY_PAUSE_MS = 10_000;
const DAY_MS = 86_400_000;
const FIRST_RUN_HOURS_UTC = 2;

const OPTIONAL = ['console', 'tiles', 'www', 'ops-health', 'idle-margin'] as const;
type Optional = (typeof OPTIONAL)[number];

/** A host name only: lowercase labels, no scheme, port, path or space; it is put into URLs. */
const DOMAIN = /^(?!-)[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;

export interface Config {
  domain: string;
  probes: Optional[];
  opsToken: string;
  /** A manual run (workflow_dispatch) reads idle_margin too. */
  manual?: boolean;
}

export interface Monitor {
  name: string;
  host: string;
  method: 'GET' | 'HEAD';
  url: string;
  headers?: Record<string, string>;
}

export interface Deps {
  now: () => Date;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  /** The certificate's `valid_to` of a host. */
  cert: (host: string) => Promise<string>;
  sleep: (ms: number) => Promise<void>;
}

export interface Result {
  failed: boolean;
  lines: string[];
}

/** The settings, checked: a typo must fail the run, not switch a monitor off. */
export function parseConfig(env: Record<string, string | undefined>): Config {
  const domain = (env['STAGING_PUBLIC_DOMAIN'] ?? '').trim();
  if (!DOMAIN.test(domain) || domain.includes('..') || domain.endsWith('-'))
    throw new Error('STAGING_PUBLIC_DOMAIN is missing or is not a bare host name');
  const named = (env['STAGING_PROBES'] ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');
  const unknown = named.filter((name) => !(OPTIONAL as readonly string[]).includes(name));
  if (unknown.length > 0)
    throw new Error(
      `STAGING_PROBES names ${String(unknown.length)} unknown probe(s); known: ${OPTIONAL.join(', ')}`,
    );
  const probes = OPTIONAL.filter((name) => named.includes(name));
  const opsToken = env['OPS_HEALTH_TOKEN'] ?? '';
  if ((probes.includes('ops-health') || probes.includes('idle-margin')) && opsToken === '')
    throw new Error('the ops-health probe needs OPS_HEALTH_TOKEN');
  return { domain, probes, opsToken };
}

/** The monitors of 01 §14.4, in the order they print. */
export function monitors(config: Config): Monitor[] {
  const { domain, opsToken } = config;
  const api = `api.${domain}`;
  const get = (
    name: string,
    host: string,
    path: string,
    extra: Partial<Monitor> = {},
  ): Monitor => ({
    name,
    host,
    method: 'GET',
    url: `https://${host}${path}`,
    ...extra,
  });
  const ops = get('ops-health', api, '/functions/v1/ops-health', {
    headers: { 'x-ops-token': opsToken },
  });
  const optional: Record<Optional, Monitor> = {
    console: get('console', `console.${domain}`, '/'),
    tiles: get('tiles', `tiles.${domain}`, '/style.json', { method: 'HEAD' }),
    www: get('www', `www.${domain}`, '/'),
    'ops-health': ops,
    'idle-margin': ops,
  };
  // `idle-margin` (option a, Oracle, only) reads the same answer as `ops-health`: one request serves both.
  const wanted = [...new Set(config.probes.map((name) => optional[name]))];
  return [
    get('api healthz', api, '/healthz'),
    get('idp discovery', `idp.${domain}`, '/realms/usj-dev/.well-known/openid-configuration'),
    ...wanted,
  ];
}

/** Whole days from `now` to a certificate's end date; an unreadable date counts as expired. */
export function certDaysLeft(validTo: string, now: Date): number {
  const end = Date.parse(validTo);
  return Number.isNaN(end) ? -Infinity : Math.floor((end - now.getTime()) / DAY_MS);
}

/** A check name is printed only if it looks like one: a server must not inject a log line. */
const SAFE_NAME = /^[a-z0-9_]{1,40}$/;
/** A job's pg_cron name, held to the same rule. */
const SAFE_JOB = /^[a-z0-9-]{1,40}$/;
/** ops-health's OUTBOX_LAG_MAX_S (the test compares the two). */
const OUTBOX_LAG_MAX_S = 300;

const over = (value: unknown, limit: number): boolean => typeof value === 'number' && value > limit;

/** The name a failed check is printed under, or nothing when it holds. Never its value. */
function failedCheck(name: string, value: unknown): string | null {
  const safe = SAFE_NAME.test(name) ? name : '?';
  if (name === 'idle_margin') return null;
  if (name === 'cron_stale' && Array.isArray(value)) {
    const jobs = value.map((job) => (typeof job === 'string' && SAFE_JOB.test(job) ? job : '?'));
    return jobs.length > 0 ? `${safe}: ${jobs.join(' ')}` : null;
  }
  const failed =
    value === false ||
    (isRecord(value) && value['ok'] === false) ||
    (name === 'cron_failed_24h' && over(value, 0)) ||
    (name === 'outbox_lag_s' && over(value, OUTBOX_LAG_MAX_S));
  return failed ? safe : null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** What is wrong in an `ops-health` answer. It names checks, never their content (no PII, 01 §14.5). */
export function evaluateOpsHealth(body: unknown, requireIdleMargin: boolean): string[] {
  if (!isRecord(body) || body['ok'] !== true) {
    const checks = isRecord(body) && isRecord(body['checks']) ? body['checks'] : {};
    const failed = Object.entries(checks)
      .map(([name, value]) => failedCheck(name, value))
      .filter((name) => name !== null);
    return [`ops-health ok is false${failed.length > 0 ? ` (${failed.join(', ')})` : ''}`];
  }
  const idle = isRecord(body['checks']) ? body['checks']['idle_margin'] : undefined;
  // Option (a) only: a margin that is gone, missing or malformed is a failure, never a pass (01 §14.4).
  if (requireIdleMargin && !(isRecord(idle) && idle['ok'] === true))
    return ['ops-health idle_margin: the host memory margin is gone or not reported'];
  return [];
}

const errorName = (error: unknown): string => (error instanceof Error ? error.name : 'error');

/** One monitor once: null when it is fine, else a short reason. */
async function check(monitor: Monitor, config: Config, deps: Deps): Promise<string | null> {
  const response = await deps.fetch(monitor.url, {
    method: monitor.method,
    headers: monitor.headers ?? {},
    redirect: 'manual',
    credentials: 'omit',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status !== 200) {
    const status = `status ${String(response.status)}`;
    // ops-health answers 503 with its checks when one does not hold: name them.
    if (monitor.name !== 'ops-health' || response.status !== 503) {
      await response.body?.cancel();
      return status;
    }
    const body = await response
      .text()
      .then(
        (text): unknown => JSON.parse(text),
        () => null,
      )
      .catch(() => null);
    if (!isRecord(body) || !isRecord(body['checks'])) return status;
    return [status, ...evaluateOpsHealth(body, false)].join(', ');
  }
  if (monitor.name !== 'ops-health') {
    await response.body?.cancel();
    return null;
  }
  let body: unknown;
  try {
    body = JSON.parse(await response.text());
  } catch {
    return 'not JSON';
  }
  const firstRun = config.manual === true || deps.now().getUTCHours() < FIRST_RUN_HOURS_UTC;
  return (
    evaluateOpsHealth(body, firstRun && config.probes.includes('idle-margin')).join('; ') || null
  );
}

async function certificate(host: string, deps: Deps): Promise<string | null> {
  const days = certDaysLeft(await deps.cert(host), deps.now());
  return days < CERT_MIN_DAYS ? `${String(days)} days left, under ${String(CERT_MIN_DAYS)}` : null;
}

/** A failure is tried once more after a pause, so one dropped packet is no alert. */
async function twice(run: () => Promise<string | null>, deps: Deps): Promise<string | null> {
  const once = async (): Promise<string | null> => {
    try {
      return await run();
    } catch (error) {
      return errorName(error);
    }
  };
  const first = await once();
  if (first === null) return null;
  await deps.sleep(RETRY_PAUSE_MS);
  return once();
}

/** Every monitor, then every probed host's certificate. */
export async function probe(config: Config, deps: Deps): Promise<Result> {
  const list = monitors(config);
  const checks: [label: string, run: () => Promise<string | null>][] = [
    ...list.map((monitor): [string, () => Promise<string | null>] => [
      monitor.name,
      () => check(monitor, config, deps),
    ]),
    ...[...new Set(list.map((monitor) => monitor.host))].map(
      (host): [string, () => Promise<string | null>] => [
        `cert ${host.split('.')[0] ?? host}`,
        () => certificate(host, deps),
      ],
    ),
  ];
  const lines: string[] = [];
  let failed = false;
  for (const [label, run] of checks) {
    const reason = await twice(run, deps);
    if (reason === null) lines.push(`PASS ${label}`);
    else {
      failed = true;
      lines.push(`FAIL ${label}: ${reason}`);
    }
  }
  return { failed, lines };
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const env = process.env;
  const config = { ...parseConfig(env), manual: env['EVENT_NAME'] === 'workflow_dispatch' };
  const deps: Deps = {
    now: () => new Date(),
    fetch: (url, init) => fetch(url, init),
    cert: (host) =>
      new Promise((resolve, reject) => {
        const socket = connect({ host, port: 443, servername: host, timeout: TIMEOUT_MS }, () => {
          const validTo = socket.getPeerCertificate().valid_to;
          socket.end();
          resolve(validTo);
        });
        socket.on('error', reject);
        socket.on('timeout', () => {
          socket.destroy();
          reject(new Error('timeout'));
        });
      }),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
  const result = await probe(config, deps);
  for (const line of result.lines) console.log(line);
  if (result.failed) {
    console.log('::error title=uptime-probe::a monitor failed; the lines above name it');
    process.exitCode = 1;
  }
}

/* v8 ignore next -- @preserve */
if (import.meta.main)
  await main().catch((error: unknown) => {
    console.log(
      `::error title=uptime-probe::${errorName(error)}: ${error instanceof Error ? error.message.replace(/\s+/g, ' ') : ''}`,
    );
    process.exitCode = 1;
  });
