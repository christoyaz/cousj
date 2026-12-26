// demo-reset (design 09 §5.7; B23): every night the demo data on staging is reloaded, through a second SSH key that the
// host lets run `demo-reset.sh reset` and nothing else. The student pauses it on the nights before a session, with the
// repository variable STAGING_DEMO_RESET. The log of a public repository is public, so only the script's own lines of
// the host's answer are printed.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const FILE = fileURLToPath(new URL('../../.github/workflows/demo-reset.yml', import.meta.url));
const SCRIPT = fileURLToPath(new URL('../../infra/scripts/demo-reset.sh', import.meta.url));

interface Step {
  id?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
}
interface Workflow {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  concurrency: { group: string; 'cancel-in-progress': boolean };
  jobs: Record<
    string,
    { if?: string; environment?: string; 'timeout-minutes'?: number; steps: Step[] }
  >;
}

const workflow = (): Workflow => parse(readFileSync(FILE, 'utf8')) as Workflow;
const job = (): Workflow['jobs'][string] => {
  const jobs = Object.values(workflow().jobs);
  expect(jobs).toHaveLength(1);
  return jobs[0] as Workflow['jobs'][string];
};
const step = (): Step => {
  expect(job().steps).toHaveLength(1);
  return job().steps[0] as Step;
};

describe('when it runs and what it may reach', () => {
  it('runs at night and by hand only', () => {
    const on = workflow().on;
    expect(Object.keys(on).sort()).toEqual(['schedule', 'workflow_dispatch']);
    expect(on['schedule']).toEqual([{ cron: '17 22 * * *' }]);
  });

  it('is off until the student turns it on, and only from main of this repository', () => {
    const condition = job().if?.replace(/\s+/g, ' ') ?? '';
    expect(condition).toBe(
      "vars.STAGING_DEMO_RESET == 'on' && github.repository == 'christoyaz/cousj' && github.ref == 'refs/heads/main'",
    );
  });

  it('holds no token, runs no repository code and keeps its key in the staging-e2e environment', () => {
    expect(workflow().permissions).toEqual({});
    expect(job().environment).toBe('staging-e2e');
    expect(step().uses).toBeUndefined();
    expect(step().env).toEqual({
      STAGING_RESET_SSH_KEY: '${{ secrets.STAGING_RESET_SSH_KEY }}',
      STAGING_HOST: '${{ secrets.STAGING_HOST }}',
      STAGING_KNOWN_HOSTS: '${{ secrets.STAGING_KNOWN_HOSTS }}',
    });
    expect(step().run).toContain('-o StrictHostKeyChecking=yes');
    expect(step().run).toContain('-o BatchMode=yes');
    expect(step().run).toContain('umask 077');
    expect(step().run).toMatch(/trap 'rm -rf "\$dir"' EXIT/);
  });

  it('never cancels a reset half way, and does not share the deploy queue (a waiting deploy would be dropped)', () => {
    expect(workflow().concurrency).toEqual({ group: 'demo-reset', 'cancel-in-progress': false });
    expect(job()['timeout-minutes']).toBe(30);
  });
});

describe('the step, run for real with a stub ssh', () => {
  const BUSY = '2026-12-24T22:17:00Z error: a deploy is running: nothing was changed';

  function run(
    replies: [number, string][],
    env: Record<string, string> = {},
  ): { status: number | null; out: string; calls: number; args: string; waits: string[] } {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-reset-wf-'));
    const cases = replies
      .map(([code, says], i) => {
        const file = join(dir, `reply-${String(i + 1)}`);
        writeFileSync(file, `${says}\n`);
        return `${String(i + 1)}) cat "${file}" >&2; exit ${String(code)} ;;`;
      })
      .join('\n');
    const last = replies.length;
    writeFileSync(
      join(dir, 'ssh'),
      `#!/usr/bin/env bash\necho x >> "${dir}/calls"\necho "$*" >> "${dir}/args"\nn="$(wc -l < "${dir}/calls")"\nif ((n > ${String(last)})); then n=${String(last)}; fi\ncase "$n" in\n${cases}\nesac\n`,
    );
    writeFileSync(join(dir, 'sleep'), `#!/usr/bin/env bash\necho "$*" >> "${dir}/waits"\n`);
    for (const f of ['ssh', 'sleep']) chmodSync(join(dir, f), 0o755);
    const result = spawnSync('bash', ['-c', step().run ?? ''], {
      encoding: 'utf8',
      env: {
        PATH: `${dir}:${process.env['PATH'] ?? ''}`,
        STAGING_RESET_SSH_KEY: 'fictitious-key',
        STAGING_HOST: 'host.example.test',
        STAGING_KNOWN_HOSTS: 'host.example.test ssh-ed25519 AAAA',
        ...env,
      },
    });
    const read = (name: string): string =>
      existsSync(join(dir, name)) ? readFileSync(join(dir, name), 'utf8') : '';
    return {
      status: result.status,
      out: `${result.stdout}${result.stderr}`,
      calls: read('calls').split('\n').filter(Boolean).length,
      args: read('args'),
      waits: read('waits').split('\n').filter(Boolean),
    };
  }

  it('asks the host as deploy and prints only the lines the script itself writes', () => {
    const answer = [
      '2026-12-24T22:17:00Z demo-reset (reset): building the demo SQL',
      'ERROR:  duplicate key value violates unique constraint "x"',
      'DETAIL:  Key (email)=(maya.k@usj.test) already exists.',
      ' Container supabase-auth  Stopped',
      '2026-12-24T22:17:30Z demo-reset: the demo data is loaded',
      'exports bucket emptied (0 files)',
    ].join('\n');
    const reset = run([[0, answer]]);
    expect(reset.status, reset.out).toBe(0);
    expect(reset.calls).toBe(1);
    expect(reset.args).toContain('deploy@host.example.test reset');
    expect(reset.out).toContain('building the demo SQL');
    expect(reset.out).toContain('the demo data is loaded');
    expect(reset.out).toContain('exports bucket emptied (0 files)');
    expect(reset.out).not.toMatch(/DETAIL|duplicate key|maya|Container/);
  });

  it('waits while a deploy holds the host, then resets', () => {
    const reset = run([
      [1, BUSY],
      [1, BUSY],
      [0, '2026-12-24T22:20:00Z demo-reset: the demo data is loaded'],
    ]);
    expect(reset.status, reset.out).toBe(0);
    expect(reset.calls).toBe(3);
  });

  it('gives up after ten busy answers, a minute apart', () => {
    const busy = run([[1, BUSY]]);
    expect(busy.status).not.toBe(0);
    expect(busy.calls).toBe(10);
    expect(busy.waits).toEqual(Array<string>(9).fill('60'));
  });

  it('never runs a failed reset twice, and prints nothing of it that could quote a row', () => {
    const answer = [
      'DETAIL:  Failing row contains (maya.k@usj.test, 2026-12-24T22:17:00Z private text).',
      '2026-12-24T22:17:05Z error: the wipe or the load failed',
    ].join('\n');
    const failed = run([[1, answer]]);
    expect(failed.status).toBe(1);
    expect(failed.calls).toBe(1);
    expect(failed.out).toContain('the wipe or the load failed');
    expect(failed.out).toContain('do what the line above says');
    expect(failed.out).toContain('demo-reset.sh check');
    expect(failed.out).not.toMatch(/DETAIL|maya|private text/);
  });

  it('says where to look when the host never ran the script', () => {
    const lost = run([[255, 'Host key verification failed.']]);
    expect(lost.status).toBe(255);
    expect(lost.calls).toBe(1);
    expect(lost.out).toContain('could not sign in to the host, or the connection dropped');
    // A connection that drops in the middle can hand back part of a run, with the database's lines in it.
    const half = run([
      [
        255,
        'DETAIL:  Key (email)=(maya.k@usj.test) exists.\n2026-12-24T22:17:05Z demo-reset: part',
      ],
    ]);
    expect(half.out).toContain('demo-reset: part');
    expect(half.out).not.toMatch(/DETAIL|maya/);
    const refused = run([[1, 'sudo: a password is required']]);
    expect(refused.status).toBe(1);
    expect(refused.out).toContain('the host did not run the reset script');
    expect(refused.out).toContain('allow-key');
    expect(refused.out).not.toContain('password is required');
  });

  it('says which values are missing, and reaches no host then', () => {
    const missing = run([[0, '']], { STAGING_RESET_SSH_KEY: '' });
    expect(missing.status).not.toBe(0);
    expect(missing.out).toContain('STAGING_RESET_SSH_KEY');
    expect(missing.calls).toBe(0);
  });

  it('retries on the words the host script really says', () => {
    expect(readFileSync(SCRIPT, 'utf8')).toContain(
      "die 'a deploy is running: nothing was changed'",
    );
    expect(step().run).toContain('a deploy is running');
  });
});
