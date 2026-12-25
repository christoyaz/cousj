// The nightly's gate before `pr-suite` (the lighter option, Wed 9 Dec 2026): the pull request suite runs on the
// schedule only when main moved since the last green run, always on a manual dispatch, and whenever the API fails.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decide, gate, githubFetcher, outputLine, type EarlierRun } from './nightly-gate.ts';

const SHA = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const REPO = 'owner/repo';
const RUN_ID = '900';

type Job = { name: string; status: string; conclusion: string | null };
const done = (name: string, conclusion: string): Job => ({
  name,
  status: 'completed',
  conclusion,
});
const suite = (conclusion: string): Job[] => [
  done('gate', 'success'),
  done('security-deep', 'success'),
  done('pr-suite / static', conclusion),
  done('pr-suite / unit', 'success'),
  done('pr-suite / db', 'success'),
  done('pr-suite / integration', 'success'),
  done('pr-suite / ci-ok', 'skipped'),
];
const skippedNight: Job[] = [
  done('gate', 'success'),
  done('security-deep', 'success'),
  done('pr-suite', 'skipped'),
];

const run = (
  id: number,
  headSha: string,
  jobs: Job[],
  conclusion: string | null = 'success',
  headBranch = 'main',
): EarlierRun => ({ id, headSha, headBranch, conclusion, jobs });

/** A fake GitHub API: the runs list, newest first, and each run's jobs. Records every path it is asked. */
function fakeApi(runs: EarlierRun[]): {
  fetcher: (path: string) => Promise<unknown>;
  paths: string[];
} {
  const paths: string[] = [];
  const fetcher = (path: string): Promise<unknown> => {
    paths.push(path);
    if (path.startsWith(`/repos/${REPO}/actions/workflows/nightly.yml/runs?`)) {
      return Promise.resolve({
        workflow_runs: runs.map((r, index) => ({
          id: r.id,
          head_sha: r.headSha,
          head_branch: r.headBranch,
          conclusion: r.conclusion,
          created_at: `2026-12-0${String(9 - index)}T00:00:00Z`,
        })),
      });
    }
    const match = /^\/repos\/owner\/repo\/actions\/runs\/(\d+)\/jobs\?per_page=100$/.exec(path);
    const found = runs.find((r) => String(r.id) === match?.[1]);
    if (found === undefined) return Promise.reject(new Error(`unexpected path ${path}`));
    return Promise.resolve({ jobs: found.jobs });
  };
  return { fetcher, paths };
}

const scheduled = { event: 'schedule', sha: SHA, runId: RUN_ID, repo: REPO };

describe('the nightly gate: does pr-suite run tonight?', () => {
  it('runs when there is no earlier run', async () => {
    const result = await gate(scheduled, fakeApi([]).fetcher);
    expect(result.run).toBe(true);
    expect(result.reason).toMatch(/no earlier run/);
  });

  it('skips when the last green run tested this same commit of main', async () => {
    const result = await gate(scheduled, fakeApi([run(800, SHA, suite('success'))]).fetcher);
    expect(result).toEqual({ run: false, reason: `run 800 passed the suite on ${SHA}` });
  });

  it('runs when the last green run tested another commit: main moved', async () => {
    const result = await gate(scheduled, fakeApi([run(800, OTHER, suite('success'))]).fetcher);
    expect(result.run).toBe(true);
    expect(result.reason).toMatch(/main moved/);
  });

  it('runs when the last run failed on this same commit, even with an older green run on it', async () => {
    const api = fakeApi([
      run(810, SHA, suite('failure'), 'failure'),
      run(800, SHA, suite('success')),
    ]);
    const result = await gate(scheduled, api.fetcher);
    expect(result.run).toBe(true);
    expect(result.reason).toMatch(/run 810 .*not green/);
  });

  it('runs when the last run was cancelled on this same commit', async () => {
    const api = fakeApi([
      run(810, SHA, suite('cancelled'), 'cancelled'),
      run(800, SHA, suite('success')),
    ]);
    expect((await gate(scheduled, api.fetcher)).run).toBe(true);
  });

  it('runs when an earlier run was cancelled before the suite started', async () => {
    const api = fakeApi([
      run(810, SHA, [done('gate', 'cancelled')], 'cancelled'),
      run(800, SHA, suite('success')),
    ]);
    expect((await gate(scheduled, api.fetcher)).run).toBe(true);
  });

  it('runs when an earlier run is still going', async () => {
    const going: Job[] = [
      done('gate', 'success'),
      { name: 'pr-suite / static', status: 'in_progress', conclusion: null },
    ];
    const api = fakeApi([run(810, SHA, going, null), run(800, SHA, suite('success'))]);
    expect((await gate(scheduled, api.fetcher)).run).toBe(true);
  });

  it('passes over the green nights that skipped the suite, back to the run that tested it', async () => {
    const api = fakeApi([
      run(820, SHA, skippedNight),
      run(810, SHA, skippedNight),
      run(800, SHA, suite('success')),
    ]);
    expect(await gate(scheduled, api.fetcher)).toEqual({
      run: false,
      reason: `run 800 passed the suite on ${SHA}`,
    });
  });

  it('counts a skipped night that was red elsewhere as not green: the next night runs', async () => {
    const api = fakeApi([run(810, SHA, skippedNight, 'failure'), run(800, SHA, suite('success'))]);
    expect((await gate(scheduled, api.fetcher)).run).toBe(true);
  });

  it('counts the suite green even when another nightly job was red', async () => {
    const jobs = suite('success').map((job) =>
      job.name === 'security-deep' ? done('security-deep', 'failure') : job,
    );
    const api = fakeApi([run(800, SHA, jobs, 'failure')]);
    expect((await gate(scheduled, api.fetcher)).run).toBe(false);
  });

  it.each(['failure', 'cancelled', 'timed_out'])(
    'runs again on the same commit when the Android run ended in %s (B21)',
    async (conclusion) => {
      const red = run(
        1,
        SHA,
        [
          ...suite('success'),
          done('android-e2e / run (1)', 'success'),
          done('android-e2e / run (2)', conclusion),
        ],
        'failure',
      );
      const result = await gate(scheduled, fakeApi([red]).fetcher);
      expect(result.run).toBe(true);
    },
  );

  it('skips as before when the Android run passed or was switched off (B21)', async () => {
    const passed = [1, 2].map((part) => done(`android-e2e / run (${String(part)})`, 'success'));
    for (const jobs of [passed, [done('android-e2e', 'skipped')]]) {
      const earlier = run(1, SHA, [...suite('success'), ...jobs]);
      expect((await gate(scheduled, fakeApi([earlier]).fetcher)).run).toBe(false);
    }
  });

  it.each(['db', 'integration'])(
    'needs %s green too: a missing, skipped or failed one is not a pass',
    (half) => {
      const name = `pr-suite / ${half}`;
      const missing = suite('success').filter((job) => job.name !== name);
      expect(decide({ sha: SHA, runId: RUN_ID, runs: [run(800, SHA, missing)] }).run).toBe(true);
      for (const conclusion of ['skipped', 'failure', 'cancelled']) {
        const jobs = suite('success').map((job) =>
          job.name === name ? done(name, conclusion) : job,
        );
        expect(decide({ sha: SHA, runId: RUN_ID, runs: [run(800, SHA, jobs)] }).run).toBe(true);
      }
    },
  );

  it('needs static, unit and db each green: a missing or skipped one is not a pass', () => {
    const noDb = suite('success').filter((job) => job.name !== 'pr-suite / db');
    expect(decide({ sha: SHA, runId: RUN_ID, runs: [run(800, SHA, noDb)] }).run).toBe(true);
    const dbSkipped = suite('success').map((job) =>
      job.name === 'pr-suite / db' ? done('pr-suite / db', 'skipped') : job,
    );
    expect(decide({ sha: SHA, runId: RUN_ID, runs: [run(800, SHA, dbSkipped)] }).run).toBe(true);
  });

  it('ignores this run itself and any run that is not on main', () => {
    const runs = [
      run(900, SHA, skippedNight, null),
      run(850, SHA, suite('success'), 'success', 'feature'),
    ];
    expect(decide({ sha: SHA, runId: RUN_ID, runs }).run).toBe(true);
    expect(
      decide({ sha: SHA, runId: RUN_ID, runs: [...runs, run(800, SHA, suite('success'))] }).run,
    ).toBe(false);
  });

  it('asks for the nightly runs on main, then the jobs of each run, newest first, until one decides', async () => {
    const api = fakeApi([run(820, SHA, skippedNight), run(800, SHA, suite('success'))]);
    await gate(scheduled, api.fetcher);
    expect(api.paths).toEqual([
      `/repos/${REPO}/actions/workflows/nightly.yml/runs?branch=main&exclude_pull_requests=true&per_page=30`,
      `/repos/${REPO}/actions/runs/820/jobs?per_page=100`,
      `/repos/${REPO}/actions/runs/800/jobs?per_page=100`,
    ]);
  });

  it('always runs on a manual dispatch, without asking the API', async () => {
    const api = fakeApi([run(800, SHA, suite('success'))]);
    const result = await gate({ ...scheduled, event: 'workflow_dispatch' }, api.fetcher);
    expect(result).toEqual({
      run: true,
      reason: 'workflow_dispatch: a manual run always runs the suite',
    });
    expect(api.paths).toEqual([]);
  });

  describe('fails open: any error runs the suite', () => {
    it('runs when the API call throws', async () => {
      const result = await gate(scheduled, () => Promise.reject(new Error('GitHub API /x: 502')));
      expect(result).toEqual({
        run: true,
        reason: 'the API failed (GitHub API /x: 502): fail open',
      });
    });

    it('runs when the API answers an unexpected shape', async () => {
      expect((await gate(scheduled, () => Promise.resolve({}))).run).toBe(true);
      const badJobs = (path: string): Promise<unknown> =>
        path.includes('/jobs')
          ? Promise.resolve({ jobs: 'none' })
          : fakeApi([run(800, SHA, suite('success'))]).fetcher(path);
      expect((await gate(scheduled, badJobs)).run).toBe(true);
    });

    it('runs, without a call, when the commit, the repository or the run id is malformed', async () => {
      for (const input of [
        { ...scheduled, sha: 'main; rm -rf /' },
        { ...scheduled, repo: 'owner/repo?x=1' },
        { ...scheduled, runId: '9 0' },
      ]) {
        const api = fakeApi([run(800, SHA, suite('success'))]);
        expect((await gate(input, api.fetcher)).run).toBe(true);
        expect(api.paths).toEqual([]);
      }
    });

    it('the GitHub fetcher throws on an HTTP error, with the path but no query', async () => {
      const fake = (): Promise<Response> => Promise.resolve(new Response('no', { status: 503 }));
      await expect(githubFetcher('t', fake)('/repos/o/r/actions/runs?x=1')).rejects.toThrow(
        'GitHub API /repos/o/r/actions/runs: 503',
      );
    });

    it('the GitHub fetcher sends the token as a bearer and returns the JSON', async () => {
      const seen: { url: string; auth: string | null }[] = [];
      const fake = (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
        seen.push({
          url: url instanceof Request ? url.url : url.toString(),
          auth: new Headers(init?.headers).get('authorization'),
        });
        return Promise.resolve(Response.json({ ok: 1 }));
      };
      expect(await githubFetcher('t0k', fake)('/repos/o/r')).toEqual({ ok: 1 });
      expect(seen).toEqual([{ url: 'https://api.github.com/repos/o/r', auth: 'Bearer t0k' }]);
    });
  });

  // Review round 1 (L2): a call that hangs must not hold the gate until its job times out (that skips pr-suite).
  it('the GitHub fetcher gives up on a call after 10 seconds, so a hang fails open', async () => {
    let signal: AbortSignal | null | undefined;
    const fake = (_url: string | URL | Request, init?: RequestInit): Promise<Response> => {
      signal = init?.signal;
      return Promise.resolve(Response.json({}));
    };
    await githubFetcher('t', fake)('/repos/o/r');
    expect(signal).toBeInstanceOf(AbortSignal);
    const hang = (_url: string | URL | Request, init?: RequestInit): Promise<Response> =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new Error('aborted'));
        });
      });
    const verdict = await gate(scheduled, githubFetcher('t', hang, 20));
    expect(verdict).toEqual({ run: true, reason: 'the API failed (aborted): fail open' });
  });

  // Review round 1 (L1): the launcher itself writes the output that pr-suite's condition reads.
  it('the script writes run=true to GITHUB_OUTPUT on a manual dispatch', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nightly-gate-'));
    try {
      const output = join(dir, 'output');
      execFileSync(
        process.execPath,
        [fileURLToPath(new URL('./nightly-gate.ts', import.meta.url))],
        {
          env: { ...process.env, EVENT: 'workflow_dispatch', GITHUB_OUTPUT: output },
          stdio: 'pipe',
        },
      );
      expect(readFileSync(output, 'utf8')).toBe('run=true\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('writes the step output as run=true or run=false', () => {
    expect(outputLine({ run: true, reason: 'x' })).toBe('run=true\n');
    expect(outputLine({ run: false, reason: 'x' })).toBe('run=false\n');
  });
});
