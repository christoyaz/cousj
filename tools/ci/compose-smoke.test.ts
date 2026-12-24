// compose-smoke (design 01 §5.3, 09 §5.4; part of AC-ARCH-12 and AC-ARCH-17): the production compose, installed on
// an empty runner by the host's own deploy.sh, then deployed again by the script the first run installed, then the
// edge's per-client limits behind a trusted proxy (the bucket half of PT-RATE-06). What the workflow says and the
// script's pure parts are pinned here; the run itself is the workflow's.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  DOMAIN,
  ciSettings,
  deployScripts,
  moveDomain,
  patchEnv,
  rateFindings,
  refusal,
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
