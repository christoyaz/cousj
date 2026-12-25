// deploy-staging (design 01 §5.4.5, 09 §5.7; B16b; ADR 0020): main's head goes to the staging host after every
// change to main, until the rc.1 tag (the student's choice of Tue 15 Dec 2026). The workflow holds the only
// key that reaches the host, so it must run no repository code and deploy only a commit of main. A landing is a
// push to main (the merge queue's merge, or a merge clicked on GitHub) and starts it by itself; land.yml sends
// nothing (ADR 0020). The `staging` environment's branch rule, not this file, is the real control.
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const FILE = fileURLToPath(new URL('../../.github/workflows/deploy-staging.yml', import.meta.url));
const LAND = fileURLToPath(new URL('../../.github/workflows/land.yml', import.meta.url));
const DEPLOY_SH = fileURLToPath(new URL('../../infra/scripts/deploy.sh', import.meta.url));

interface Step {
  name?: string;
  id?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
}
interface Workflow {
  on: Record<string, Record<string, unknown> | null>;
  permissions: Record<string, string>;
  concurrency: { group: string; 'cancel-in-progress': boolean };
  jobs: Record<
    string,
    {
      if?: string;
      environment?: string;
      permissions?: Record<string, string>;
      'timeout-minutes'?: number;
      steps: Step[];
    }
  >;
}

const text = (): string => readFileSync(FILE, 'utf8');
const workflow = (): Workflow => parse(text()) as Workflow;
const job = (): Workflow['jobs'][string] => {
  const jobs = Object.values(workflow().jobs);
  expect(jobs).toHaveLength(1);
  return jobs[0] as Workflow['jobs'][string];
};
const step = (id: string): Step => {
  const found = job().steps.find((s) => s.id === id);
  expect(found).toBeDefined();
  return found as Step;
};

describe('when it runs', () => {
  it('follows a push to main (a landing is one) and a manual dispatch, nothing else', () => {
    const on = workflow().on;
    expect(Object.keys(on).sort()).toEqual(['push', 'workflow_dispatch']);
    expect(on['push']).toEqual({ branches: ['main'] });
  });

  // ADR 0020: land.yml only enqueues (gh pr merge with the App's token); a dispatch sent then would deploy main
  // before the queue had merged the pull request, and the queue's own push would start a second run.
  it('does not depend on land.yml: the workflow has no repository_dispatch trigger and land sends none', () => {
    expect(text()).not.toContain('repository_dispatch');
    expect(readFileSync(LAND, 'utf8')).not.toMatch(/dispatches|deploy-staging/);
  });

  // The repository moved to christoyaz/cousj on 16 Dec 2026; a stale name here skips every run silently.
  it('names this repository in its guard, and the host fetches main from the same one', () => {
    expect(job().if?.replace(/\s+/g, ' ')).toContain("github.repository == 'christoyaz/cousj'");
    expect(readFileSync(DEPLOY_SH, 'utf8')).toContain('https://github.com/christoyaz/cousj.git');
  });

  it("shows the smoke test's PASS lines in the job log (names only): nothing silences ssh or the script", () => {
    const smoke = readFileSync(DEPLOY_SH, 'utf8')
      .split('\n')
      .filter((line) => line.includes('infra/scripts/smoke.sh"') && !line.startsWith('#'));
    expect(smoke.length).toBeGreaterThan(0);
    for (const line of smoke) expect(line).not.toMatch(/>|\/dev\/null/);
    expect(step('deploy').run).not.toMatch(/ -q\b|LogLevel=(QUIET|FATAL)|>\s*\/dev\/null/);
  });

  it('needs no zizmor suppression: no workflow_run or pull_request_target trigger', () => {
    expect(text()).not.toMatch(/workflow_run|pull_request_target|zizmor: ignore/);
  });

  // Review round 1: the real control is the staging environment's branch rule (runbook step 13); this keeps
  // main's copy of the workflow from deploying when someone dispatches it on another branch.
  it('deploys only from main: a dispatch on another branch is skipped', () => {
    expect(job().if?.replace(/\s+/g, ' ')).toContain("github.ref == 'refs/heads/main'");
  });

  it('stays off until the student turns it on for the ready host (no approval prompt per merge before B16c)', () => {
    expect(job().if?.replace(/\s+/g, ' ')).toMatch(/^vars\.STAGING_DEPLOY == 'on' && /);
  });

  it('runs one deploy at a time and never cancels one halfway', () => {
    expect(workflow().concurrency).toEqual({
      group: 'deploy-staging',
      'cancel-in-progress': false,
    });
  });
});

describe('what it may touch', () => {
  it('holds its secrets in the staging environment and reads nothing but main', () => {
    expect(workflow().permissions).toEqual({});
    expect(job().environment).toBe('staging');
    expect(job().permissions).toEqual({ contents: 'read' });
    expect(job()['timeout-minutes']).toBeLessThanOrEqual(30);
  });

  it('runs no repository code and no third-party action', () => {
    for (const s of job().steps) expect(s.uses).toBeUndefined();
    expect(text()).not.toMatch(/actions\/checkout/);
  });

  it('never takes a commit from an event payload: only the pushed commit or a typed one', () => {
    expect(text()).not.toContain('client_payload');
  });

  it('passes secrets and inputs through the environment, never into the script text', () => {
    for (const s of job().steps) expect(s.run ?? '').not.toMatch(/\$\{\{/);
  });

  it('checks the host key it was given and removes the key file whatever happens', () => {
    const run = step('deploy').run ?? '';
    expect(run).toContain('-o StrictHostKeyChecking=yes');
    expect(run).toContain('-o UserKnownHostsFile="$dir/known_hosts"');
    expect(run).toContain('-o BatchMode=yes');
    expect(run).toMatch(/trap 'rm -rf "\$dir"' EXIT/);
    expect(run).toContain('umask 077');
    expect(run).toMatch(/"deploy@\$STAGING_HOST" "deploy \$SHA"$/m);
    expect(step('deploy').env).toEqual({
      SHA: '${{ steps.commit.outputs.sha }}',
      STAGING_SSH_KEY: '${{ secrets.STAGING_SSH_KEY }}',
      STAGING_HOST: '${{ secrets.STAGING_HOST }}',
      STAGING_KNOWN_HOSTS: '${{ secrets.STAGING_KNOWN_HOSTS }}',
    });
  });
});

describe('the commit it deploys (the step run for real, with a stub gh)', () => {
  const MAIN = 'c'.repeat(40);
  const PUSHED = 'd'.repeat(40);

  function resolve(env: Record<string, string>): {
    status: number | null;
    out: string;
    sha: string;
  } {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-deploy-wf-'));
    const output = join(dir, 'output');
    writeFileSync(output, '');
    writeFileSync(
      join(dir, 'gh'),
      `#!/usr/bin/env bash\necho "gh $*" >> "${join(dir, 'gh.log')}"\necho ${MAIN}\n`,
    );
    chmodSync(join(dir, 'gh'), 0o755);
    const result = spawnSync('bash', ['-c', step('commit').run ?? ''], {
      encoding: 'utf8',
      env: {
        PATH: `${dir}:${process.env['PATH'] ?? ''}`,
        GITHUB_OUTPUT: output,
        GH_REPO: 'owner/repo',
        PUSHED_SHA: PUSHED,
        ASKED_SHA: '',
        ...env,
      },
    });
    const sha = /^sha=(.*)$/m.exec(readFileSync(output, 'utf8'))?.[1] ?? '';
    return { status: result.status, out: `${result.stdout}${result.stderr}`, sha };
  }

  it("deploys the pushed commit on a push, and main's head on a bare dispatch", () => {
    expect(resolve({ EVENT: 'push' }).sha).toBe(PUSHED);
    expect(resolve({ EVENT: 'workflow_dispatch' }).sha).toBe(MAIN);
  });

  it('takes a dispatched commit only as 40 hex characters', () => {
    expect(resolve({ EVENT: 'workflow_dispatch', ASKED_SHA: PUSHED }).sha).toBe(PUSHED);
    for (const asked of ['main', `${PUSHED}; rm -rf /`, PUSHED.toUpperCase(), PUSHED.slice(1)]) {
      const { status, sha, out } = resolve({ EVENT: 'workflow_dispatch', ASKED_SHA: asked });
      expect(status).toBe(1);
      expect(sha).toBe('');
      expect(out).toContain('not a 40-character commit: refusing');
    }
  });
});

describe('a deploy that meets the lock (the step run for real, with a stub ssh)', () => {
  function deploy(replies: [number, string][]): { status: number | null; out: string; n: number } {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-deploy-lock-'));
    const cases = replies
      .map(([code, says], i) => `${String(i + 1)}) echo "${says}" >&2; exit ${String(code)} ;;`)
      .join('\n');
    const [code, says] = replies[replies.length - 1] ?? [0, ''];
    writeFileSync(
      join(dir, 'ssh'),
      `#!/usr/bin/env bash\necho x >> "${dir}/calls"\ncase "$(wc -l < "${dir}/calls")" in\n${cases}\n*) echo "${says}" >&2; exit ${String(code)} ;;\nesac\n`,
    );
    writeFileSync(join(dir, 'sleep'), '#!/usr/bin/env bash\n');
    for (const f of ['ssh', 'sleep']) chmodSync(join(dir, f), 0o755);
    const result = spawnSync('bash', ['-c', step('deploy').run ?? ''], {
      encoding: 'utf8',
      env: {
        PATH: `${dir}:${process.env['PATH'] ?? ''}`,
        SHA: 'e'.repeat(40),
        STAGING_SSH_KEY: 'fictitious-key',
        STAGING_HOST: 'host.example.test',
        STAGING_KNOWN_HOSTS: 'host.example.test ssh-ed25519 AAAA',
      },
    });
    return {
      status: result.status,
      out: `${result.stdout}${result.stderr}`,
      n: readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n').length,
    };
  }
  const LOCKED: [number, string] = [1, 'error: another deploy is running'];

  it('tries again while the host is busy, then deploys, with the host log in the job log', () => {
    const { status, out, n } = deploy([LOCKED, LOCKED, [0, 'PASS smoke']]);
    expect([status, n]).toEqual([0, 3]);
    expect(out).toContain('PASS smoke');
  });

  it('gives up on a host that stays busy', () => {
    const { status, n } = deploy([LOCKED]);
    expect([status, n]).toEqual([1, 10]);
  });

  it('never runs a failed deploy a second time', () => {
    const { status, out, n } = deploy([[7, 'error: smoke failed']]);
    expect([status, n]).toEqual([7, 1]);
    expect(out).toContain('smoke failed');
  });
});
