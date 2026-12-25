// The nightly's gate before `pr-suite` (design 09 §5.3; the lighter option, Wed 9 Dec 2026). `pr-suite` calls
// pr-checks.yml so `static`, `unit`, `db` and `integration` run on main (about 20 minutes); on the schedule it runs only when main
// moved since the last green run. The rule, over the earlier nightly runs on main, newest first (this run left out):
// - a run whose suite failed, was cancelled, is still going, or that ended red without a green suite, or whose
//   Android job did not end in success or skipped: run tonight;
// - a run whose `pr-suite / static`, `unit`, `db` and `integration` all succeeded: skip only if it tested main's
//   current commit;
// - a green run that skipped the suite (a quiet night) proves nothing: look at the one before it;
// - no earlier run: run.
// A manual dispatch always runs. Fail open: any error (the API, a malformed answer or input) runs the suite.
// Imports node: modules only: the gate job installs nothing (tools/ci/gate-wiring.test.ts).
// Usage (the gate job's env): EVENT HEAD_SHA RUN_ID GH_TOKEN GH_REPO GITHUB_OUTPUT  node tools/ci/nightly-gate.ts
import { appendFileSync } from 'node:fs';

export interface RunJob {
  name: string;
  status: string;
  conclusion: string | null;
}

export interface EarlierRun {
  id: number;
  headSha: string;
  headBranch: string;
  conclusion: string | null;
  jobs: RunJob[];
}

export interface Verdict {
  run: boolean;
  reason: string;
}

export type Fetcher = (path: string) => Promise<unknown>;

const BRANCH = 'main';
const REQUIRED = ['static', 'unit', 'db', 'integration'].map((name) => `pr-suite / ${name}`);
const MAX_RUNS = 30;

/** What one earlier run says about the suite: it passed, it did not (run tonight), or it did not run. */
function suiteOf(run: EarlierRun): 'green' | 'not-green' | 'not-run' {
  const of = (call: string): RunJob[] =>
    run.jobs.filter((job) => job.name === call || job.name.startsWith(`${call} / `));
  const suite = of('pr-suite');
  // A red Android run (B21) is tried again too; skipped is how it looks while it is switched off.
  const bad = [...suite, ...of('android-e2e')].some(
    (job) =>
      job.status !== 'completed' || (job.conclusion !== 'success' && job.conclusion !== 'skipped'),
  );
  if (bad) return 'not-green';
  const passed = (name: string): boolean =>
    suite.some((job) => job.name === name && job.conclusion === 'success');
  if (REQUIRED.every(passed)) return 'green';
  // Nothing of the suite ran, and the run itself ended green: a quiet night.
  if (!suite.some((job) => job.conclusion === 'success') && run.conclusion === 'success')
    return 'not-run';
  return 'not-green';
}

/** The first earlier run, newest first, that decides; nothing while every run so far was a quiet night. */
function firstDecision(sha: string, runId: string, runs: EarlierRun[]): Verdict | undefined {
  for (const run of runs) {
    if (String(run.id) === runId || run.headBranch !== BRANCH) continue;
    const suite = suiteOf(run);
    if (suite === 'not-run') continue;
    if (suite === 'not-green')
      return { run: true, reason: `run ${String(run.id)} on ${run.headSha} was not green` };
    if (run.headSha === sha)
      return { run: false, reason: `run ${String(run.id)} passed the suite on ${sha}` };
    return {
      run: true,
      reason: `main moved: the last green run ${String(run.id)} tested ${run.headSha}`,
    };
  }
  return undefined;
}

const NO_RUN: Verdict = { run: true, reason: 'no earlier run tested the suite on main' };

/** The decision over the earlier runs, newest first. */
export const decide = (input: { sha: string; runId: string; runs: EarlierRun[] }): Verdict =>
  firstDecision(input.sha, input.runId, input.runs) ?? NO_RUN;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

function runsOf(answer: unknown): Omit<EarlierRun, 'jobs'>[] {
  const list = isObject(answer) ? answer['workflow_runs'] : undefined;
  if (!Array.isArray(list)) throw new Error('the runs answer has no workflow_runs list');
  return list.map((item: unknown) => {
    if (
      !isObject(item) ||
      typeof item['id'] !== 'number' ||
      typeof item['head_sha'] !== 'string' ||
      !/^[0-9a-f]{40}$/.test(item['head_sha']) ||
      typeof item['head_branch'] !== 'string'
    )
      throw new Error('a run has no id, commit id or head_branch');
    const conclusion = item['conclusion'];
    return {
      id: item['id'],
      headSha: item['head_sha'],
      headBranch: item['head_branch'],
      conclusion: typeof conclusion === 'string' ? conclusion : null,
    };
  });
}

function jobsOf(answer: unknown): RunJob[] {
  const list = isObject(answer) ? answer['jobs'] : undefined;
  if (!Array.isArray(list)) throw new Error('the jobs answer has no jobs list');
  return list.map((item: unknown) => {
    if (!isObject(item) || typeof item['name'] !== 'string' || typeof item['status'] !== 'string')
      throw new Error('a job has no name or status');
    const conclusion = item['conclusion'];
    return {
      name: item['name'],
      status: item['status'],
      conclusion: typeof conclusion === 'string' ? conclusion : null,
    };
  });
}

/** Does pr-suite run tonight? Never throws: any error runs the suite (fail open). */
export async function gate(
  input: { event: string; sha: string; runId: string; repo: string },
  fetcher: Fetcher,
): Promise<Verdict> {
  if (input.event !== 'schedule')
    return { run: true, reason: `${input.event}: a manual run always runs the suite` };
  try {
    if (!/^[0-9a-f]{40}$/.test(input.sha)) throw new Error('HEAD_SHA is not a commit id');
    if (!/^[\w.-]+\/[\w.-]+$/.test(input.repo)) throw new Error('GH_REPO is not owner/name');
    if (!/^\d+$/.test(input.runId)) throw new Error('RUN_ID is not a number');
    const runs = runsOf(
      await fetcher(
        `/repos/${input.repo}/actions/workflows/nightly.yml/runs?branch=${BRANCH}&exclude_pull_requests=true&per_page=${String(MAX_RUNS)}`,
      ),
    );
    // Newest first, one run's jobs at a time, until one run decides.
    for (const run of runs) {
      if (String(run.id) === input.runId || run.headBranch !== BRANCH) continue;
      const jobs = jobsOf(
        await fetcher(`/repos/${input.repo}/actions/runs/${String(run.id)}/jobs?per_page=100`),
      );
      const verdict = firstDecision(input.sha, input.runId, [{ ...run, jobs }]);
      if (verdict !== undefined) return verdict;
    }
    return NO_RUN;
  } catch (error) {
    return { run: true, reason: `the API failed (${(error as Error).message}): fail open` };
  }
}

/** A fetcher on the GitHub REST API with this run's token. Each call gives up after timeoutMs (fail open). */
export const githubFetcher =
  (token: string, fetchImpl: typeof fetch = fetch, timeoutMs = 10_000): Fetcher =>
  async (path: string): Promise<unknown> => {
    const response = await fetchImpl(`https://api.github.com${path}`, {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok)
      throw new Error(`GitHub API ${path.split('?')[0] ?? ''}: ${String(response.status)}`);
    return (await response.json()) as unknown;
  };

/** The step output line. */
export const outputLine = (verdict: Verdict): string => `run=${String(verdict.run)}\n`;

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const env = (name: string): string => process.env[name] ?? '';
  const verdict = await gate(
    { event: env('EVENT'), sha: env('HEAD_SHA'), runId: env('RUN_ID'), repo: env('GH_REPO') },
    githubFetcher(env('GH_TOKEN')),
  );
  console.log(`nightly-gate: ${verdict.run ? 'run' : 'skip'} pr-suite: ${verdict.reason}`);
  if (verdict.reason.includes('fail open'))
    console.log(`::warning title=nightly-gate::${verdict.reason}`);
  appendFileSync(env('GITHUB_OUTPUT'), outputLine(verdict));
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
