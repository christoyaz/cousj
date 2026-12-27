// compose-smoke (design 01 §5.3, 09 §5.4; part of AC-ARCH-12 and AC-ARCH-17): the production compose, installed on
// the runner's empty disk by the host's own deploy.sh (which builds the console, applies every migration and runs
// smoke.sh), deployed again by the script that first run installed, and then asked whether two clients behind a
// trusted proxy get their own rate-limit buckets (the bucket half of PT-RATE-06). Then the stack is removed and
// installed once more in production mode, after preflight has refused the forbidden profiles (B100). The systemd units are installed,
// but none of their services is exercised. It runs as root and changes the machine (certificates, /etc/hosts, /opt-like
// folders, systemd timers), so it refuses to run anywhere but in GitHub Actions, whose runner is thrown away.
// Everything is fictitious: a .test domain, a certificate made here, secrets made by env-assemble.sh for this run.
// Imports node: modules only: the job installs nothing.
// Usage: sudo node tools/ci/compose-smoke.ts
import { type SpawnSyncReturns, spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DOMAIN = 'cousj.ci.test';
const HOSTS = ['api', 'console', 'tiles', 'www', 'idp'].map((name) => `${name}.${DOMAIN}`);
const REPO = fileURLToPath(new URL('../..', import.meta.url));

export const refusal = (env: Record<string, string | undefined>): string | undefined =>
  env['GITHUB_ACTIONS'] === 'true'
    ? undefined
    : 'compose-smoke runs only in GitHub Actions: it changes the certificates, /etc/hosts and the timers';

/** The environment file with these settings: a line already there is replaced, any other is added. */
export function patchEnv(text: string, settings: Record<string, string>): string {
  let out = text.endsWith('\n') ? text : `${text}\n`;
  for (const [name, value] of Object.entries(settings)) {
    const line = new RegExp(`^${name}=.*$`, 'm');
    out = line.test(out) ? out.replace(line, () => `${name}=${value}`) : `${out}${name}=${value}\n`;
  }
  return out;
}

/** The environment file with every address under its domain moved to the test domain. */
export function moveDomain(text: string): string {
  const from = /^PUBLIC_BASE_DOMAIN=(.+)$/m.exec(text)?.[1];
  if (from === undefined) throw new Error('the environment file has no PUBLIC_BASE_DOMAIN');
  return text.replaceAll(from, DOMAIN);
}

/**
 * What this run changes in the file env-assemble.sh made. APP_ENV stays `staging`: preflight accepts only staging
 * and production. The trusted proxy is Docker's own range: the edge sees this machine's requests come from there,
 * so a test client can name its own address, as USJ's proxy would (01 §7.2).
 */
export const ciSettings = (root: string): Record<string, string> => ({
  COUSJ_DATA_DIR: join(root, 'data'),
  EDGE_TLS_MODE: 'files',
  ACME_EMAIL: 'ci@cousj.test',
  TRUSTED_PROXY_CIDRS: '172.16.0.0/12',
});

/** USJ's tenant, which preflight requires of a production host (08 §5.1). Nothing here contacts it. */
const USJ_TENANT = '2ad96934-43e5-41c2-9761-f335fe214cc3';
export const FORBIDDEN_IN_PRODUCTION = ['idp-dev', 'mockwallet', 'waf'] as const;

/** The same host as a production one (B100). The Azure client is made up: no sign-in is ever started. */
export const productionSettings = (root: string): Record<string, string> => ({
  ...ciSettings(root),
  APP_ENV: 'production',
  COMPOSE_PROFILES: 'core,pooler,edge',
  CADDY_IDP_SITE: 'off',
  AUTH_PROVIDER: 'azure',
  AUTH_ALLOWED_PROVIDERS: 'azure',
  AUTH_ALLOWED_TIDS: USJ_TENANT,
  AUTH_ALLOWED_EMAIL_DOMAINS: 'usj.edu.lb,net.usj.edu.lb',
  ADDITIONAL_REDIRECT_URLS: `cousj://auth/callback,https://console.${DOMAIN}/auth/callback`,
  KEYCLOAK_ENABLED: 'false',
  AZURE_ENABLED: 'true',
  AZURE_CLIENT_ID: '00000000-0000-4000-8000-000000000000',
  AZURE_SECRET: 'fictitious-azure-secret-never-used',
  AZURE_TENANT_URL: `https://login.microsoftonline.com/${USJ_TENANT}`,
});

/** What is wrong with preflight's answer to a production file that turns every forbidden profile on. */
export function refusedProfiles(status: number | null, output: string): string[] {
  if (status === 0) return ['preflight passed with the forbidden profiles'];
  return FORBIDDEN_IN_PRODUCTION.filter(
    (profile) => !output.includes(`production must not run the ${profile} profile`),
  ).map((profile) => `preflight did not refuse the ${profile} profile in production`);
}

/**
 * The Docker daemon's settings with the open files a host's Docker lets a container have. The pooler's start script
 * raises its own to 100000 and stops when it may not, which is what a hosted runner's Docker answers.
 */
export function hostLimits(daemonJson: string): string {
  const settings = JSON.parse(daemonJson || '{}') as {
    'default-ulimits'?: Record<string, unknown>;
  };
  const nofile = { Name: 'nofile', Soft: 1024, Hard: 524_288 };
  return JSON.stringify({
    ...settings,
    'default-ulimits': { ...settings['default-ulimits'], nofile },
  });
}

/** The first install runs the checkout's deploy.sh; later deploys run the copy it installed, as on a host. */
export const deployScripts = (root: string): { first: string; second: string } => ({
  first: join(REPO, 'infra/scripts/deploy.sh'),
  second: join(root, 'bin/deploy.sh'),
});

/**
 * PT-RATE-06: `first` are the statuses of cap + 1 calls from one client address, `second` the status of one call
 * from another address right after. The first client must be let through `cap` times and then stopped, and the
 * second must not be.
 */
export function rateFindings(first: number[], second: number, cap: number): string[] {
  const stopped = first.indexOf(429);
  const failed = first.slice(0, cap).find((status) => status !== 200 && status !== 429);
  return [
    ...(failed === undefined ? [] : [`the first client got ${String(failed)} before the cap`]),
    ...(stopped === -1 ? [`the first client never got 429 in ${String(first.length)} calls`] : []),
    ...(stopped !== -1 && stopped < cap
      ? [`the first client got 429 before the cap, on call ${String(stopped + 1)}`]
      : []),
    ...(second === 429 ? ['the two clients share one bucket: the second got 429 too'] : []),
    ...(second !== 429 && second !== 200 ? [`the second client got ${String(second)}`] : []),
  ];
}

export function run(command: string, args: string[], env?: Record<string, string>): string {
  const done: SpawnSyncReturns<string> = spawnSync(command, args, {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  if (done.status !== 0) throw new Error(`${command} ${args[0] ?? ''} failed`);
  return done.stdout.trim();
}

/** A certificate authority of this run, trusted by this machine, and the edge's certificate from it. */
function certificates(root: string): string {
  const certs = join(root, 'data', 'certs');
  mkdirSync(certs, { recursive: true });
  const ca = join(root, 'ca.pem');
  const caKey = join(root, 'ca.key');
  const csr = join(root, 'edge.csr');
  const ext = join(root, 'edge.ext');
  const key = join(certs, 'privkey.pem');
  run('openssl', [
    ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=cousj-ci'],
    ...['-addext', 'basicConstraints=critical,CA:TRUE', '-keyout', caKey, '-out', ca],
  ]);
  run('openssl', [
    ...['req', '-newkey', 'rsa:2048', '-nodes', '-subj', `/CN=${DOMAIN}`],
    ...['-keyout', key, '-out', csr],
  ]);
  writeFileSync(
    ext,
    `subjectAltName=${HOSTS.map((host) => `DNS:${host}`).join(',')}\nextendedKeyUsage=serverAuth\n`,
  );
  const leaf = run('openssl', [
    ...['x509', '-req', '-in', csr, '-CA', ca, '-CAkey', caKey, '-CAcreateserial'],
    ...['-days', '2', '-extfile', ext],
  ]);
  writeFileSync(join(certs, 'fullchain.pem'), `${leaf}\n${readFileSync(ca, 'utf8')}`);
  writeFileSync('/usr/local/share/ca-certificates/cousj-ci.crt', readFileSync(ca));
  run('update-ca-certificates', []);
  return ca;
}

/** deploy.sh of `sha`, its output shown as it comes. A failed first deploy removes its containers, so their
 * logs are read while it runs and printed if it fails; a container made again (a rollback) keeps both. */
export async function deploy(
  script: string,
  sha: string,
  env: Record<string, string>,
): Promise<void> {
  const logs = new Map<string, string>();
  const collect = setInterval(() => {
    const list = spawnSync('docker', ['ps', '-a', '--format', '{{.ID}} {{.Names}} {{.Status}}'], {
      encoding: 'utf8',
    });
    for (const line of list.stdout.split('\n').filter(Boolean)) {
      const [id = '', name = '', ...status] = line.split(' ');
      const tail = spawnSync('docker', ['logs', '--tail', '30', id], { encoding: 'utf8' });
      if (tail.status === 0) {
        logs.set(`${name} ${id}`, `(${status.join(' ')})\n${tail.stdout}${tail.stderr}`);
      }
    }
  }, 10_000);
  const status = await new Promise<number | null>((done) => {
    const child = spawn('bash', [script, sha], {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    child.on('close', done);
  });
  clearInterval(collect);
  if (status === 0) return;
  for (const [name, tail] of logs) console.log(`\n===== the last log lines of ${name} ${tail}`);
  machine();
  throw new Error(`deploy.sh ${sha} failed`);
}

/** The runner's free disk and memory, for the log: the stack's images and the console build are large. */
function machine(): void {
  console.log(run('df', ['-h', '/']));
  console.log(run('free', ['-m']));
}

/** One call of the edge's Auth zone as the client `address`: its status, 0 when nothing answered. */
export function call(ca: string, key: string, address: string): number {
  const host = `api.${DOMAIN}`;
  const done = spawnSync(
    'curl',
    [
      ...['--silent', '--output', '/dev/null', '--write-out', '%{http_code}', '--max-time', '10'],
      ...['--noproxy', '*', '--resolve', `${host}:443:127.0.0.1`, '--cacert', ca],
      ...['--header', `X-Forwarded-For: ${address}`, '--header', `apikey: ${key}`],
      `https://${host}/auth/v1/settings`,
    ],
    { encoding: 'utf8' },
  );
  return Number(done.stdout) || 0;
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const refused = refusal(process.env);
  if (refused !== undefined) throw new Error(refused);
  // Before any image is pulled: the runner's Docker restarts with a host's limit.
  const daemon = '/etc/docker/daemon.json';
  writeFileSync(daemon, hostLimits(existsSync(daemon) ? readFileSync(daemon, 'utf8') : ''));
  run('systemctl', ['restart', 'docker']);
  const root = mkdtempSync(join(process.env['RUNNER_TEMP'] ?? tmpdir(), 'cousj-'));
  run('bash', [join(REPO, 'infra/scripts/env-assemble.sh')], { COUSJ_ROOT: root });
  const envFile = join(root, '.env');
  writeFileSync(envFile, patchEnv(moveDomain(readFileSync(envFile, 'utf8')), ciSettings(root)));
  const value = (name: string): string =>
    new RegExp(`^${name}=(.*)$`, 'm').exec(readFileSync(envFile, 'utf8'))?.[1] ?? '';
  const ca = certificates(root);
  appendFileSync('/etc/hosts', `127.0.0.1 ${HOSTS.join(' ')}\n`);

  machine();
  // deploy.sh takes a commit of `main` from a repository: here, this checkout's commit as a bare copy's main.
  // The checkout belongs to the runner's user: git's upload-pack accepts it because sudo sets SUDO_UID.
  const origin = join(root, 'origin.git');
  const git = (...args: string[]): string => run('git', ['-c', 'safe.directory=*', ...args]);
  git('clone', '--quiet', '--bare', REPO, origin);
  const first = git('-C', REPO, 'rev-parse', 'HEAD');
  git('-C', origin, 'update-ref', 'refs/heads/main', first);
  const env = { COUSJ_ROOT: root, COUSJ_REPO_URL: origin };
  const scripts = deployScripts(root);
  console.log('compose-smoke: the first install, from nothing');
  await deploy(scripts.first, first, env);

  const second = git(
    ...['-C', origin, '-c', 'user.name=ci', '-c', 'user.email=ci@cousj.test'],
    ...['commit-tree', `${first}^{tree}`, '-p', first, '-m', 'compose-smoke: a second deploy'],
  );
  git('-C', origin, 'update-ref', 'refs/heads/main', second);
  console.log('compose-smoke: a second deploy, with the installed script');
  await deploy(scripts.second, second, env);

  const cap = Number(value('EDGE_RATE_AUTH_PER_MIN'));
  if (!(cap > 0)) throw new Error('EDGE_RATE_AUTH_PER_MIN is not set');
  const key = value('SUPABASE_PUBLISHABLE_KEY');
  const firstClient = Array.from({ length: cap + 1 }, () => call(ca, key, '203.0.113.1'));
  const findings = rateFindings(firstClient, call(ca, key, '203.0.113.2'), cap);
  if (findings.length > 0) throw new Error(`PT-RATE-06: ${findings.join('; ')}`);
  console.log(`compose-smoke: staging OK (two deploys; separate buckets at ${String(cap)}/min)`);
  await production(origin, second);
  console.log('compose-smoke: OK');
}

/**
 * B100: the production compose, again from an empty database and data folder (the images and timers stay). The staging stack goes first, containers and volumes: the
 * runner holds nothing else. preflight must refuse the forbidden profiles, then deploy.sh and smoke.sh must pass.
 */
async function production(origin: string, sha: string): Promise<void> {
  const ids = (args: string[]): string[] => run('docker', args).split('\n').filter(Boolean);
  const containers = ids(['ps', '-aq']);
  if (containers.length > 0) run('docker', ['rm', '-f', ...containers]);
  const volumes = ids(['volume', 'ls', '-q']);
  if (volumes.length > 0) run('docker', ['volume', 'rm', ...volumes]);

  const root = mkdtempSync(join(process.env['RUNNER_TEMP'] ?? tmpdir(), 'cousj-production-'));
  run('bash', [join(REPO, 'infra/scripts/env-assemble.sh')], { COUSJ_ROOT: root });
  const envFile = join(root, '.env');
  const file = patchEnv(moveDomain(readFileSync(envFile, 'utf8')), productionSettings(root));
  certificates(root);
  const env = { COUSJ_ROOT: root, COUSJ_REPO_URL: origin };

  writeFileSync(
    envFile,
    patchEnv(file, {
      COMPOSE_PROFILES: ['core,pooler,edge', ...FORBIDDEN_IN_PRODUCTION].join(','),
    }),
  );
  const refused = spawnSync('bash', [join(REPO, 'infra/scripts/preflight.sh')], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  const findings = refusedProfiles(refused.status, `${refused.stdout}${refused.stderr}`);
  if (findings.length > 0) throw new Error(`production: ${findings.join('; ')}`);

  writeFileSync(envFile, file);
  console.log('compose-smoke: a production install, on an empty database');
  await deploy(deployScripts(root).first, sha, env);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
