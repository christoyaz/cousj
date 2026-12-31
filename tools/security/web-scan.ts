// The weekly web scan (design 08 §18.1; 09 §5.4 `zap`; B50; web-scan.yml). `local`: ZAP's baseline on the built console
// and ZAP's API scan (it sends attacks) on the local stack of this machine. `staging`: testssl on our staging host and
// ZAP's baseline (it only listens) on its console. The targets are constants: no argument, variable or file can point a
// scan elsewhere (design 08 §25). The repository is public, so only counts and grades are printed and nothing is kept:
// to read a finding, run the scan by hand with the report folder open.
// Usage: node tools/security/web-scan.ts local|staging   (local needs `pnpm dev:up`, the demo data and Docker)
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { repoRoot } from '../checks/lib/repo.ts';
import { caddyImage, caddyRunArgs, localStack } from '../e2e-console.ts';

export const LOCAL_CONSOLE = 'http://localhost:8088/';
export const STAGING_CONSOLE = 'https://console.cousj-staging.duckdns.org/';
export const STAGING_TLS_HOSTS: readonly string[] = [
  'console.cousj-staging.duckdns.org',
  'api.cousj-staging.duckdns.org',
  'idp.cousj-staging.duckdns.org',
  'tiles.cousj-staging.duckdns.org',
];
/** The local gateway, where the API description and the attacks go. */
const LOCAL_API = '127.0.0.1:54321';
const CADDY = 'cousj-console-e2e';
const SCANNER = 'cousj-web-scan';
/** What the console's index page holds. */
const CONSOLE_MARKER = 'id="root"';

export type Target = 'local' | 'staging';
export interface Counts {
  high: number;
  medium: number;
  low: number;
  info: number;
}
export interface Tls {
  grade: string;
  serious: number;
}
export interface Result {
  scan: string;
  counts?: Counts;
  tls?: Tls;
  error?: boolean;
}

const fail = (message: string): never => {
  throw new Error(`web-scan: ${message}`);
};

export function parseTarget(argv: string[]): Target {
  const [target, ...rest] = argv;
  if (rest.length === 0 && (target === 'local' || target === 'staging')) return target;
  return fail('say local or staging, and nothing else');
}

/** The line of images.lock for a scanner, pinned by digest. */
export function scanImage(lock: string, name: string): string {
  const line = lock
    .split('\n')
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith(`${name}:`) && /@sha256:[0-9a-f]{64}$/.test(entry));
  return line ?? fail(`images.lock does not pin ${name} by digest`);
}

export function zapBaselineArgs(options: { image: string; work: string; url: string }): string[] {
  // The local console is on the runner's own network; staging is reached over the internet.
  const network = options.url === LOCAL_CONSOLE ? ['--network', 'host'] : [];
  return [
    'run',
    '--rm',
    ...network,
    '--volume',
    `${options.work}:/zap/wrk:rw`,
    options.image,
    'zap-baseline.py',
    '-t',
    options.url,
    '-J',
    'report.json',
    '-I',
    '-m',
    '1',
    // Without it ZAP downloads today's add-ons and runs them, past the digest pin.
    '-z',
    '-silent',
  ];
}

export function zapApiArgs(options: {
  image: string;
  work: string;
  publishableKey: string;
  token: string;
}): string[] {
  // ZAP reads `-z` as a list of options split on spaces.
  for (const value of [options.publishableKey, options.token])
    if (!/^[\w.-]+$/.test(value)) fail('a local key has an unexpected shape');
  const header = (index: number, name: string, value: string): string[] =>
    [
      `description=${name}`,
      'enabled=true',
      'matchtype=REQ_HEADER',
      `matchstr=${name}`,
      `replacement=${value}`,
    ].map((entry) => `replacer.full_list(${String(index)}).${entry}`);
  // `Bearer` and the token are two words, so the value is quoted for ZAP's splitting of `-z`.
  const config = [
    ...header(0, 'apikey', options.publishableKey),
    ...header(1, 'Authorization', options.token),
  ];
  return [
    'run',
    '--rm',
    '--network',
    'host',
    '--volume',
    `${options.work}:/zap/wrk:rw`,
    options.image,
    'zap-api-scan.py',
    '-t',
    'openapi.json',
    '-f',
    'openapi',
    '-J',
    'report.json',
    '-I',
    '-z',
    [
      '-silent',
      ...config.map((entry) =>
        entry.endsWith(`replacement=${options.token}`)
          ? `-config "${entry.replace('replacement=', 'replacement=Bearer ')}"`
          : `-config ${entry}`,
      ),
    ].join(' '),
  ];
}

export function testsslArgs(options: { image: string; work: string; host: string }): string[] {
  return [
    'run',
    '--rm',
    '--volume',
    `${options.work}:/out:rw`,
    options.image,
    '--quiet',
    '--color',
    '0',
    '--jsonfile',
    '/out/report.json',
    `${options.host}:443`,
  ];
}

/**
 * A demo persona's token from the local stack, by the app's own sign-in (PKCE through Keycloak). The anonymous caller
 * may run one function only, so the API description and the attacks need a member.
 */
export async function signIn(
  get: typeof fetch,
  who: {
    apiUrl: string;
    publishableKey: string;
    scopes: string;
    username: string;
    password: string;
  },
): Promise<string> {
  const verifier = randomBytes(56).toString('hex');
  const query = new URLSearchParams({
    provider: 'keycloak',
    redirect_to: 'cousj-dev://auth/callback',
    scopes: who.scopes,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 's256',
  });
  const jar: string[] = [];
  const next = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const response = await get(url, { ...init, redirect: 'manual' });
    jar.push(...response.headers.getSetCookie().map((line) => line.split(';')[0] ?? ''));
    return response;
  };
  const location = (response: Response): string =>
    response.headers.get('location') ?? fail('the sign-in stopped');
  const start = await next(`${who.apiUrl}/auth/v1/authorize?${query.toString()}`);
  const page = await next(location(start));
  const action =
    /<form[^>]*id="kc-form-login"[^>]*action="([^"]+)"/.exec(await page.text())?.[1] ??
    fail('no login form');
  const login = await next(action.replaceAll('&amp;', '&'), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar.join('; ') },
    body: new URLSearchParams({
      username: who.username,
      password: who.password,
      credentialId: '',
    }).toString(),
  });
  const back = await next(location(login));
  const code = new URL(location(back)).searchParams.get('code') ?? fail('no code');
  const session = await get(`${who.apiUrl}/auth/v1/token?grant_type=pkce`, {
    method: 'POST',
    headers: { apikey: who.publishableKey, 'content-type': 'application/json' },
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
  });
  const { access_token: token } = (await session.json()) as { access_token?: string };
  return token ?? fail('no token');
}

/**
 * One more try when a request fails before any answer. A scanner runs for minutes with this process blocked, so a
 * kept connection is closed by the time it is used again, and only the next request opens a new one.
 */
async function reach(get: () => Promise<Response>): Promise<Response> {
  try {
    return await get();
  } catch {
    return get();
  }
}

/**
 * Whether the target is there before it is scanned. Over https the certificate must verify, so an IP address that has
 * passed to someone else is not probed; that does not cover the DNS name itself passing to another holder, who can get
 * a certificate for it. With a marker, the target must also serve our own page. No redirect is followed.
 */
export async function answers(get: typeof fetch, url: string, marker?: string): Promise<boolean> {
  try {
    const response = await reach(() =>
      get(url, { redirect: 'manual', signal: AbortSignal.timeout(30_000) }),
    );
    if (marker === undefined) return true;
    return response.status === 200 && (await response.text()).includes(marker);
  } catch {
    return false;
  }
}

/** PostgREST's own description, pointed at the local gateway whatever host it names. */
export function localSpec(text: string): string {
  const spec = JSON.parse(text) as { paths?: Record<string, unknown> };
  const paths = Object.keys(spec.paths ?? {});
  if (paths.length < 10 || !paths.includes('/rpc/get_public_config'))
    fail('the API description lists too little to scan');
  // Left out: this call schedules the caller's own deletion, and the rest of the scan would meet a closed door.
  const kept = Object.fromEntries(
    Object.entries(spec.paths ?? {}).filter(([path]) => path !== '/rpc/request_account_deletion'),
  );
  return JSON.stringify({
    ...spec,
    paths: kept,
    host: LOCAL_API,
    basePath: '/rest/v1',
    schemes: ['http'],
  });
}

/** After the scan: a function only an active member may call still answers, or the scan lost its persona. */
export async function stillMember(
  get: typeof fetch,
  who: { apiUrl: string; publishableKey: string; token: string },
): Promise<void> {
  const response = await reach(() =>
    get(`${who.apiUrl}/rest/v1/rpc/get_my_recent_campuses`, {
      method: 'POST',
      headers: { apikey: who.publishableKey, authorization: `Bearer ${who.token}` },
      signal: AbortSignal.timeout(30_000),
    }),
  );
  if (!response.ok) fail('the persona is no longer a member');
}

export function zapCounts(text: string, target: string): Counts {
  const { site = [] } = JSON.parse(text) as {
    site?: { '@name'?: string; alerts?: { riskcode?: string }[] }[];
  };
  const origin = new URL(target).origin;
  const reached = site.filter((entry) => entry['@name']?.replace(/:(80|443)$/, '') === origin);
  if (reached.length === 0) fail('the report does not cover the target');
  const counts: Counts = { high: 0, medium: 0, low: 0, info: 0 };
  const names = ['info', 'low', 'medium', 'high'] as const;
  for (const alert of reached.flatMap((entry) => entry.alerts ?? [])) {
    const name = names[Number(alert.riskcode)];
    if (name !== undefined) counts[name] += 1;
  }
  return counts;
}

export function tlsResult(text: string): Tls {
  const rows = JSON.parse(text) as { id?: string; severity?: string; finding?: string }[];
  // Best first; testssl gives one grade per address of the name, and M and T are failures of trust.
  const order = ['A+', 'A', 'A-', 'B', 'C', 'D', 'E', 'F', 'T', 'M'];
  const grades = rows.filter((row) => row.id === 'overall_grade').map((row) => row.finding ?? '');
  if (grades.length === 0 || grades.some((g) => !order.includes(g))) fail('testssl gave no grade');
  const grade = order[Math.max(...grades.map((g) => order.indexOf(g)))] ?? '';
  const serious = rows.filter((row) => ['HIGH', 'CRITICAL'].includes(row.severity ?? '')).length;
  return { grade, serious };
}

export function summaryLines(results: Result[]): string[] {
  return results.map(({ scan, counts, tls }) => {
    if (counts !== undefined)
      return `${scan}: ${String(counts.high)} high, ${String(counts.medium)} medium, ${String(counts.low)} low, ${String(counts.info)} info`;
    if (tls !== undefined)
      return `${scan}: grade ${tls.grade}, ${String(tls.serious)} serious findings`;
    return `${scan}: DID NOT RUN`;
  });
}

/** The scans that turn the run red: a high alert (08 §18.1), a grade under A, or no result at all. */
export function failures(results: Result[]): string[] {
  return results
    .filter(({ counts, tls }) => {
      if (counts !== undefined) return counts.high > 0;
      if (tls !== undefined) return tls.grade !== 'A' && tls.grade !== 'A+';
      return true;
    })
    .map(({ scan }) => scan);
}

/* v8 ignore next -- @preserve */
async function main(argv: string[]): Promise<void> {
  const target = parseTarget(argv);
  const lock = readFileSync(join(repoRoot, 'infra/compose/images.lock'), 'utf8');
  const zap = scanImage(lock, 'zaproxy/zap-stable');
  const results: Result[] = [];
  const folders: string[] = [];
  // The scanners' containers run under their own users and write their reports here.
  const folder = (): string => {
    const made = mkdtempSync(join(tmpdir(), 'cousj-scan-'));
    chmodSync(made, 0o777);
    folders.push(made);
    return made;
  };
  // Their output names addresses and findings, so none of it reaches the log. ZAP's exit codes 0 to 2 mean it ran.
  // A container can ignore SIGTERM, so a late scan is killed, removed by name and counted as not run.
  const docker = (args: string[]): number => {
    const named = args[0] === 'run' && !args.includes('--name');
    const result = spawnSync(
      'docker',
      named ? ['run', '--name', SCANNER, ...args.slice(1)] : args,
      { stdio: 'ignore', timeout: 20 * 60_000, killSignal: 'SIGKILL' },
    );
    if (named) spawnSync('docker', ['rm', '--force', SCANNER], { stdio: 'ignore' });
    return result.error === undefined ? (result.status ?? 3) : 3;
  };
  const report = (work: string): string => readFileSync(join(work, 'report.json'), 'utf8');
  const scan = async (name: string, run: () => Promise<Partial<Result>>): Promise<void> => {
    try {
      results.push({ scan: name, ...(await run()) });
    } catch (error) {
      console.error(`${name}: ${error instanceof Error ? error.name : 'error'}`);
      results.push({ scan: name, error: true });
    }
  };
  const baseline = (url: string): Promise<void> =>
    scan('console baseline', async () => {
      if (!(await answers(fetch, url, CONSOLE_MARKER))) fail('the console does not answer');
      const work = folder();
      if (docker(zapBaselineArgs({ image: zap, work, url })) > 2) fail('ZAP stopped');
      return { counts: zapCounts(report(work), url) };
    });

  try {
    if (target === 'staging') {
      const testssl = scanImage(lock, 'ghcr.io/testssl/testssl.sh');
      for (const host of STAGING_TLS_HOSTS)
        await scan(`tls ${host.split('.')[0] ?? ''}`, async () => {
          if (!(await answers(fetch, `https://${host}/`))) fail('no verified answer');
          const work = folder();
          docker(testsslArgs({ image: testssl, work, host }));
          return { tls: tlsResult(report(work)) };
        });
      await baseline(STAGING_CONSOLE);
    } else {
      const status = spawnSync('pnpm', ['exec', 'supabase', 'status', '-o', 'env'], {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      if (status.status !== 0) fail('start the local stack first (pnpm dev:up)');
      const stack = localStack(status.stdout);
      const built = spawnSync('pnpm', ['console:build'], {
        cwd: repoRoot,
        stdio: 'inherit',
        env: {
          ...process.env,
          VITE_API_URL: stack.apiUrl,
          VITE_SUPABASE_PUBLISHABLE_KEY: stack.publishableKey,
          VITE_APP_ENV: 'local',
          VITE_IDP_END_SESSION_URLS: '',
        },
      });
      if (built.status !== 0) fail('the console did not build');
      spawnSync('docker', ['rm', '--force', CADDY], { stdio: 'ignore' });
      const served = docker(
        caddyRunArgs({
          image: caddyImage(lock),
          dist: join(repoRoot, 'apps/console/dist'),
          caddyDir: join(repoRoot, 'infra/caddy'),
          apiOrigin: stack.apiUrl,
        }),
      );
      if (served !== 0) fail('Caddy did not start');
      for (let second = 0; second < 30 && !(await answers(fetch, LOCAL_CONSOLE)); second += 1)
        await new Promise((resolve) => setTimeout(resolve, 1000));
      await baseline(LOCAL_CONSOLE);
      await scan('api scan', async () => {
        const realm = await import('../keycloak/realm.ts');
        const source = readFileSync(
          join(repoRoot, 'apps/mobile/src/features/auth/sign-in.ts'),
          'utf8',
        );
        const token = await signIn(fetch, {
          apiUrl: stack.apiUrl,
          publishableKey: stack.publishableKey,
          scopes:
            /export const SIGN_IN_SCOPES = '([^']+)'/.exec(source)?.[1] ??
            fail('the app names no scopes'),
          username: 'karim.haddad',
          password: realm.PERSONA_PASSWORD,
        });
        const response = await fetch(`${stack.apiUrl}/rest/v1/`, {
          headers: { apikey: stack.publishableKey, authorization: `Bearer ${token}` },
        });
        if (!response.ok) fail('no API description');
        const work = folder();
        writeFileSync(join(work, 'openapi.json'), localSpec(await response.text()));
        const args = zapApiArgs({ image: zap, work, publishableKey: stack.publishableKey, token });
        if (docker(args) > 2) fail('ZAP stopped');
        const counts = zapCounts(report(work), `http://${LOCAL_API}/`);
        await stillMember(fetch, {
          apiUrl: stack.apiUrl,
          publishableKey: stack.publishableKey,
          token,
        });
        return { counts };
      });
    }
  } finally {
    if (target === 'local') spawnSync('docker', ['rm', '--force', CADDY], { stdio: 'ignore' });
    for (const made of folders) rmSync(made, { recursive: true, force: true });
  }
  for (const line of summaryLines(results)) console.log(line);
  const red = failures(results);
  if (red.length > 0) {
    console.log(`web-scan: failed: ${red.join(', ')}`);
    process.exitCode = 1;
  }
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main(process.argv.slice(2));
