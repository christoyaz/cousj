// pnpm e2e:console [-- <playwright args>] (design 06 §7.1, §7.3, §13.3; 09 §5.2; B18b): builds the console
// against the running local Supabase stack, serves dist/ with Caddy as staging does
// (infra/caddy/console-local.Caddyfile on :8088), runs Playwright (apps/console/e2e) and stops Caddy.
// The stack must already run (`pnpm dev:up`, or the `db` job's, without Keycloak). Only the API URL and the publishable key are
// read from `supabase status`; no other value is read or printed. CONSOLE_E2E_BROWSERS picks the browsers.
import { spawnSync, type SpawnSyncOptions } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './checks/lib/repo.ts';

const CONTAINER = 'cousj-console-e2e';
const URL_8088 = 'http://localhost:8088/';

export interface LocalStack {
  apiUrl: string;
  publishableKey: string;
}

/** The two public values of `supabase status -o env`; refuses anything but a stack on this machine. */
export function localStack(statusEnv: string): LocalStack {
  const value = (name: string): string => {
    const line = statusEnv.split('\n').find((entry) => entry.startsWith(`${name}=`));
    if (line === undefined) throw new Error(`e2e:console: supabase status gave no ${name}`);
    return line.slice(name.length + 1).replace(/^"|"$/g, '');
  };
  const apiUrl = value('API_URL');
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(apiUrl)) {
    throw new Error('e2e:console: the API is not the local stack on this machine');
  }
  return { apiUrl, publishableKey: value('PUBLISHABLE_KEY') };
}

/** The digest-pinned caddy image of infra/compose/images.lock (09 §2.3). */
export function caddyImage(lock: string): string {
  const line = lock.split('\n').find((entry) => /^caddy:[^-\s@]+(?:@|$)/.test(entry.trim()));
  if (line === undefined || !/@sha256:[0-9a-f]+$/.test(line.trim())) {
    throw new Error('e2e:console: images.lock has no caddy image pinned by digest');
  }
  return line.trim();
}

export function caddyRunArgs(options: {
  image: string;
  dist: string;
  caddyDir: string;
  apiOrigin: string;
}): string[] {
  return [
    'run',
    '--rm',
    '--detach',
    '--name',
    CONTAINER,
    '--network',
    'host',
    '--volume',
    `${options.dist}:/srv/console:ro`,
    '--volume',
    `${options.caddyDir}:/etc/caddy:ro`,
    '--env',
    `API_ORIGIN=${options.apiOrigin}`,
    '--env',
    'CSP_UPGRADE=',
    options.image,
    'caddy',
    'run',
    '--config',
    '/etc/caddy/console-local.Caddyfile',
    '--adapter',
    'caddyfile',
  ];
}

function run(command: string, args: string[], options: SpawnSyncOptions = {}): number {
  const result = spawnSync(command, args, { stdio: 'inherit', cwd: repoRoot, ...options });
  return result.status ?? 1;
}

async function waitFor(url: string, seconds: number): Promise<void> {
  for (let attempt = 0; attempt < seconds; attempt += 1) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`e2e:console: Caddy did not answer on ${url}`);
}

async function main(argv: string[]): Promise<number> {
  const status = spawnSync('pnpm', ['exec', 'supabase', 'status', '-o', 'env'], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  if (status.status !== 0)
    throw new Error('e2e:console: start the local stack first (pnpm dev:up)');
  const stack = localStack(status.stdout);
  const env = {
    ...process.env,
    VITE_API_URL: stack.apiUrl,
    VITE_SUPABASE_PUBLISHABLE_KEY: stack.publishableKey,
    VITE_APP_ENV: 'local',
    VITE_IDP_END_SESSION_URLS: '',
  };
  if (run('pnpm', ['console:build'], { env }) !== 0) return 1;
  const image = caddyImage(readFileSync(join(repoRoot, 'infra/compose/images.lock'), 'utf8'));
  spawnSync('docker', ['rm', '--force', CONTAINER], { stdio: 'ignore' });
  const args = caddyRunArgs({
    image,
    dist: join(repoRoot, 'apps/console/dist'),
    caddyDir: join(repoRoot, 'infra/caddy'),
    apiOrigin: stack.apiUrl,
  });
  if (run('docker', args) !== 0) return 1;
  let code = 1;
  try {
    await waitFor(URL_8088, 30);
    code = run('pnpm', ['exec', 'playwright', 'test', ...argv], {
      cwd: join(repoRoot, 'apps/console'),
    });
    return code;
  } finally {
    if (code !== 0) spawnSync('docker', ['logs', CONTAINER], { stdio: 'inherit' });
    spawnSync('docker', ['rm', '--force', CONTAINER], { stdio: 'ignore' });
  }
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  main(process.argv.slice(2).filter((arg) => arg !== '--')).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    },
  );
}
