// compose-smoke (design 01 §5.3, 09 §5.4; part of AC-ARCH-12 and AC-ARCH-17): the production compose, installed on
// an empty runner by the host's own deploy.sh, then deployed again by the script the first run installed, then the
// edge's per-client limits behind a trusted proxy (the bucket half of PT-RATE-06). What the workflow says and the
// script's pure parts are pinned here; the run itself is the workflow's.
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import {
  DOMAIN,
  call,
  ciSettings,
  deploy,
  deployScripts,
  hostLimits,
  moveDomain,
  patchEnv,
  productionSettings,
  refusedProfiles,
  rateFindings,
  refusal,
  run,
} from './compose-smoke.ts';

const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');

interface Step {
  name?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
}
interface Workflow {
  on: Record<string, { cron?: string; paths?: string[] }[] | { paths?: string[] } | null>;
  permissions: Record<string, string>;
  jobs: Record<string, { 'timeout-minutes'?: number; 'runs-on': string; steps: Step[] }>;
}

const TEXT = read('.github/workflows/compose-smoke.yml');
const workflow = parse(TEXT) as Workflow;

describe('the compose-smoke workflow', () => {
  it('runs weekly, by hand, and on a pull request that changes it, and nothing else starts it', () => {
    expect(Object.keys(workflow.on).sort()).toEqual([
      'pull_request',
      'schedule',
      'workflow_dispatch',
    ]);
    expect(workflow.on['pull_request']).toEqual({
      paths: ['.github/workflows/compose-smoke.yml', 'tools/ci/compose-smoke.ts'],
    });
  });

  // Nightly 00:00 UTC, the host's backup 00:30, the monthly jobs 03:17 and 03:43, weekly.yml Sunday 04:00.
  it('has a schedule away from the nightly, the backups and 03:30 to 04:45 UTC', () => {
    expect(workflow.on['schedule']).toEqual([{ cron: '17 9 * * 6' }]);
  });

  it('reads the repository and holds no secret', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(TEXT).not.toContain('secrets.');
    expect(TEXT).not.toContain('vars.');
  });

  it('runs one bounded job: a full checkout, Node, then the script as root', () => {
    expect(Object.keys(workflow.jobs)).toEqual(['compose-smoke']);
    const job = workflow.jobs['compose-smoke'];
    expect(job?.['timeout-minutes']).toBe(45);
    expect(job?.['runs-on']).toBe('ubuntu-latest');
    const steps = job?.steps ?? [];
    for (const step of steps.filter((s) => s.uses !== undefined)) {
      expect(step.uses).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
    }
    expect(steps[0]?.with).toEqual({ 'persist-credentials': false, 'fetch-depth': 0 });
    expect(steps.map((s) => s.run).filter(Boolean)).toEqual([
      'sudo --preserve-env=GITHUB_ACTIONS,RUNNER_TEMP "$(command -v node)" tools/ci/compose-smoke.ts',
    ]);
  });
});

describe('the script', () => {
  // A real host's later deploys run bin/deploy.sh with only the libraries the first one installed.
  it('deploys a second time with the script the first deploy installed', () => {
    expect(deployScripts('/tmp/x')).toEqual({
      first: expect.stringMatching(/infra\/scripts\/deploy\.sh$/) as string,
      second: '/tmp/x/bin/deploy.sh',
    });
  });

  it('refuses to run anywhere but in GitHub Actions: it changes the machine it runs on', () => {
    expect(refusal({})).toContain('GitHub Actions');
    expect(refusal({ GITHUB_ACTIONS: 'false' })).toContain('GitHub Actions');
    expect(refusal({ GITHUB_ACTIONS: 'true' })).toBeUndefined();
  });

  it('replaces a setting of the environment file in place and adds a missing one', () => {
    expect(patchEnv('A=1\nB=2\nAB=3\n', { A: 'x', C: "'y z'" })).toBe("A=x\nB=2\nAB=3\nC='y z'\n");
  });

  // env-assemble.sh writes the staging domain into every public URL, and preflight refuses a mix.
  it('moves every address of the environment file to the test domain, not only the domain setting', () => {
    const text =
      'PUBLIC_BASE_DOMAIN=a.example.org\nAPI_EXTERNAL_URL=https://api.a.example.org/auth/v1\n';
    expect(moveDomain(text)).toBe(
      `PUBLIC_BASE_DOMAIN=${DOMAIN}\nAPI_EXTERNAL_URL=https://api.${DOMAIN}/auth/v1\n`,
    );
    expect(() => moveDomain('A=1\n')).toThrow('PUBLIC_BASE_DOMAIN');
  });

  it('installs a fictitious host: a .test domain, its own certificate, a trusted Docker proxy', () => {
    const settings = ciSettings('/tmp/x');
    expect(DOMAIN).toBe('cousj.ci.test');
    expect(settings).toMatchObject({
      COUSJ_DATA_DIR: '/tmp/x/data',
      EDGE_TLS_MODE: 'files',
      TRUSTED_PROXY_CIDRS: '172.16.0.0/12',
    });
    expect(settings['ACME_EMAIL']).toMatch(/\.test$/);
  });

  // B100: the same install in production mode (01 §5.4.4; 08 §5.1): Azure alone, USJ's tenant and domains, no idp.
  it('turns the host into a production one that preflight accepts, with nothing of the dev sign-in', () => {
    const settings = productionSettings('/tmp/x');
    expect(settings).toMatchObject({
      ...ciSettings('/tmp/x'),
      APP_ENV: 'production',
      COMPOSE_PROFILES: 'core,pooler,edge',
      CADDY_IDP_SITE: 'off',
      AUTH_PROVIDER: 'azure',
      AUTH_ALLOWED_PROVIDERS: 'azure',
      AZURE_ENABLED: 'true',
      KEYCLOAK_ENABLED: 'false',
      AUTH_ALLOWED_EMAIL_DOMAINS: 'usj.edu.lb,net.usj.edu.lb',
      ADDITIONAL_REDIRECT_URLS: `cousj://auth/callback,https://console.${DOMAIN}/auth/callback`,
    });
    expect(settings['AZURE_TENANT_URL']).toBe(
      `https://login.microsoftonline.com/${settings['AUTH_ALLOWED_TIDS'] ?? ''}`,
    );
    expect(settings['AZURE_SECRET']).toContain('fictitious');
  });

  it('passes only when preflight refuses each forbidden profile by name', () => {
    const line = (p: string): string => `  - production must not run the ${p} profile\n`;
    const all = ['idp-dev', 'mockwallet', 'waf'].map(line).join('');
    expect(refusedProfiles(1, all)).toEqual([]);
    expect(refusedProfiles(1, line('idp-dev') + line('waf'))).toEqual([
      'preflight did not refuse the mockwallet profile in production',
    ]);
    expect(refusedProfiles(0, all)).toEqual(['preflight passed with the forbidden profiles']);
  });

  // The pooler's start script raises its open files to 100000: a host's Docker allows it, a hosted runner's does not.
  it('lets a container open as many files as on a host, keeping the daemon’s other settings', () => {
    const nofile = { Name: 'nofile', Soft: 1024, Hard: 524_288 };
    const nproc = { Name: 'nproc', Soft: 1, Hard: 2 };
    const made = hostLimits(
      JSON.stringify({ 'exec-opts': ['a=b'], 'default-ulimits': { nproc, nofile: { Hard: 1 } } }),
    );
    expect(JSON.parse(made)).toEqual({
      'exec-opts': ['a=b'],
      'default-ulimits': { nproc, nofile },
    });
    expect(JSON.parse(hostLimits(''))).toEqual({ 'default-ulimits': { nofile } });
  });

  it('reads separate buckets: the first client stops at the cap and the second still passes', () => {
    const first = [...Array<number>(30).fill(200), 429];
    expect(rateFindings(first, 200, 30)).toEqual([]);
  });

  it.each([
    ['the first client is never stopped', Array<number>(31).fill(200), 200, 'never got 429'],
    ['the two clients share one bucket', [...Array<number>(30).fill(200), 429], 429, 'one bucket'],
    ['the first client is stopped early', [200, 429], 200, 'before the cap'],
    ['the edge does not answer', [...Array<number>(30).fill(200), 429], 0, 'second client got 0'],
    ['the first client was never let through', [...Array<number>(30).fill(502), 429], 200, '502'],
  ])('reports when %s', (_, first, second, message) => {
    expect(rateFindings(first, second, 30).join('\n')).toContain(message);
  });
});

describe('the commands of the run, against stand-ins', () => {
  let bin = '';
  const stub = (name: string, body: string): void => {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  beforeEach(() => {
    bin = mkdtempSync(join(tmpdir(), 'cousj-smoke-'));
    vi.stubEnv('PATH', `${bin}:${process.env['PATH'] ?? ''}`);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.useRealTimers();
    rmSync(bin, { recursive: true, force: true });
  });

  it('gives a command’s output, and names the one that failed', () => {
    stub('works', 'echo "  done  "');
    stub('breaks', 'exit 3');
    expect(run('works', [])).toBe('done');
    expect(() => run('breaks', ['first', 'second'])).toThrow('breaks first failed');
    expect(() => run('breaks', [])).toThrow('breaks  failed');
  });

  it('calls Auth through the edge as the client it is given', () => {
    stub('curl', `printf '%s\\n' "$@" > "${bin}/args"; printf 429`);
    expect(call('/ca.pem', 'public-key', '203.0.113.9')).toBe(429);
    const args = readFileSync(join(bin, 'args'), 'utf8');
    expect(args).toContain('X-Forwarded-For: 203.0.113.9');
    expect(args).toContain(`https://api.${DOMAIN}/auth/v1/settings`);
    expect(args).toContain('--cacert\n/ca.pem');
  });

  it('counts a call that nothing answered as 0', () => {
    stub('curl', 'exit 7');
    expect(call('/ca.pem', 'public-key', '203.0.113.9')).toBe(0);
  });

  it('passes a deploy that succeeds', async () => {
    const script = join(bin, 'deploy.sh');
    writeFileSync(script, '[ "$1" = abc ] && [ "$COUSJ_ROOT" = here ]\n');
    await expect(deploy(script, 'abc', { COUSJ_ROOT: 'here' })).resolves.toBeUndefined();
  });

  it('shows the last log lines of the containers when a deploy fails', async () => {
    stub(
      'docker',
      '[ "$1" = ps ] && echo "c1 auth-1 Exited (1)" && exit 0; echo "a log line of $4"',
    );
    stub('df', 'echo disk');
    stub('free', 'echo memory');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const script = join(bin, 'deploy.sh');
    // Waits until the test has let the collector run once.
    writeFileSync(script, `while [ ! -e "${bin}/go" ]; do sleep 0.05; done; exit 1\n`);
    const failed = expect(deploy(script, 'abc', {})).rejects.toThrow('deploy.sh abc failed');
    vi.advanceTimersByTime(10_000);
    writeFileSync(join(bin, 'go'), '');
    await failed;
    const shown = log.mock.calls.map((args) => String(args[0])).join('\n');
    expect(shown).toContain('auth-1 c1 (Exited (1))\na log line of c1');
    expect(shown).toContain('disk');
  });
});
