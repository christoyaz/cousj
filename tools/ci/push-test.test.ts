// push-test (B13c; design 01 §5.4.5): the student sends one test push from the staging host by running this
// workflow from GitHub, with no login to the server. Like deploy-staging it holds the staging key, so it must run
// no repository code, work only from main, and ask the host for one of a fixed list of fictitious personas: the
// host script (infra/scripts/deploy.sh `push-test`) takes no SQL. The environment's branch rule is the real control.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const FILE = fileURLToPath(new URL('../../.github/workflows/push-test.yml', import.meta.url));
const DEPLOY_SH = fileURLToPath(new URL('../../infra/scripts/deploy.sh', import.meta.url));

interface Step {
  name?: string;
  id?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
}
interface Workflow {
  on: Record<
    string,
    { inputs?: Record<string, { type?: string; options?: string[]; required?: boolean }> } | null
  >;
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
const flat = (s: string | undefined): string => (s ?? '').replace(/\s+/g, ' ');

describe('when it runs', () => {
  it('is a manual dispatch only, with one input: a persona from a fixed list', () => {
    const on = workflow().on;
    expect(Object.keys(on)).toEqual(['workflow_dispatch']);
    const inputs = on['workflow_dispatch']?.inputs ?? {};
    expect(Object.keys(inputs)).toEqual(['persona']);
    expect(inputs['persona']?.type).toBe('choice');
    expect(inputs['persona']?.required).toBe(true);
    expect(inputs['persona']?.options?.length).toBeGreaterThanOrEqual(2);
  });

  it("offers exactly the personas deploy.sh's fixed list holds", () => {
    const options = workflow().on['workflow_dispatch']?.inputs?.['persona']?.options ?? [];
    const listed = [
      ...readFileSync(DEPLOY_SH, 'utf8').matchAll(/^ {2}\[([a-z]+\.[a-z]+)\]='[0-9a-f-]{36}'$/gm),
    ].map((m) => m[1]);
    expect([...options].sort()).toEqual([...listed].sort());
  });

  it('runs on main only, in this repository, once the student has turned the staging host on', () => {
    expect(flat(job().if)).toContain("github.repository == 'christoyaz/cousj'");
    expect(flat(job().if)).toContain("github.ref == 'refs/heads/main'");
    expect(flat(job().if)).toMatch(/^vars\.STAGING_DEPLOY == 'on' && /);
  });

  it("has its own concurrency group: a queued test push must never cancel deploy-staging's pending run", () => {
    expect(workflow().concurrency).toEqual({ group: 'push-test', 'cancel-in-progress': false });
    expect(text()).not.toContain('group: deploy-staging');
  });

  it('needs no zizmor suppression: no workflow_run or pull_request_target trigger', () => {
    expect(text()).not.toMatch(
      /workflow_run|pull_request_target|repository_dispatch|zizmor: ignore/,
    );
  });
});

describe('what it may touch', () => {
  it('holds its secrets in the staging environment and reads nothing of the repository', () => {
    expect(workflow().permissions).toEqual({});
    expect(job().environment).toBe('staging');
    expect(job().permissions ?? {}).toEqual({});
    expect(job()['timeout-minutes']).toBeLessThanOrEqual(10);
  });

  it('runs no repository code and no third-party action', () => {
    for (const s of job().steps) expect(s.uses).toBeUndefined();
    expect(text()).not.toMatch(/actions\/checkout/);
  });

  it('passes secrets and inputs through the environment, never into the script text', () => {
    for (const s of job().steps) expect(s.run ?? '').not.toMatch(/\$\{\{/);
  });

  it('checks the host key it was given, removes the key file, and sends the one request', () => {
    const run = step('send').run ?? '';
    expect(run).toContain('-o StrictHostKeyChecking=yes');
    expect(run).toContain('-o UserKnownHostsFile="$dir/known_hosts"');
    expect(run).toContain('-o BatchMode=yes');
    expect(run).toMatch(/trap 'rm -rf "\$dir"' EXIT/);
    expect(run).toContain('umask 077');
    expect(run).toMatch(/"deploy@\$STAGING_HOST" "push-test \$PERSONA \$RUN"$/m);
    expect(step('send').env).toEqual({
      PERSONA: '${{ inputs.persona }}',
      RUN: '${{ github.run_id }}-${{ github.run_attempt }}',
      STAGING_SSH_KEY: '${{ secrets.STAGING_SSH_KEY }}',
      STAGING_HOST: '${{ secrets.STAGING_HOST }}',
      STAGING_KNOWN_HOSTS: '${{ secrets.STAGING_KNOWN_HOSTS }}',
    });
    expect(run).not.toMatch(/ -q\b|LogLevel=(QUIET|FATAL)|>\s*\/dev\/null/);
  });
});

describe('the persona it sends (the step run for real, with a stub ssh)', () => {
  function send(persona: string): { status: number | null; out: string } {
    const result = spawnSync(
      'bash',
      ['-c', `ssh() { echo "ssh $*" ; }; export -f ssh; ${step('send').run ?? ''}`],
      {
        encoding: 'utf8',
        env: {
          PATH: process.env['PATH'] ?? '',
          PERSONA: persona,
          RUN: '77-1',
          STAGING_SSH_KEY: 'fictitious-key',
          STAGING_HOST: 'host.example.test',
          STAGING_KNOWN_HOSTS: 'host.example.test ssh-ed25519 AAAA',
        },
      },
    );
    return { status: result.status, out: `${result.stdout}${result.stderr}` };
  }

  it('sends a persona of the list, and refuses anything else before any ssh', () => {
    const options = workflow().on['workflow_dispatch']?.inputs?.['persona']?.options ?? [];
    const first = options[0] ?? '';
    const ok = send(first);
    expect(ok.status).toBe(0);
    expect(ok.out).toContain(
      `"deploy@host.example.test" "push-test ${first} 77-1"`.replace(/"/g, ''),
    );
    for (const bad of ['', 'karim.haddad; id', 'a b', '$(id)', 'KARIM.HADDAD']) {
      const run = send(bad);
      expect(run.status).toBe(1);
      expect(run.out).toContain('not a persona name: refusing');
      expect(run.out).not.toContain('ssh ');
    }
  });
});
