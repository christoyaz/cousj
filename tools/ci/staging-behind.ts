// The nightly's "staging is behind main" check (design 09 §5.3 `changed`; B21): it asks staging's ops-health which
// commit it runs, and fails when main holds a change of something a deploy ships that staging lacks.
// Every landing deploys by itself (deploy-staging), so a red run means a deploy failed, rolled back or never ran.
// Node's own modules only: the job installs nothing.
import { execFileSync } from 'node:child_process';

/** What a deploy ships: design 09 §5.3's three folders, what deploy.sh builds them with, and the demo data scripts the host runs. */
export const PATHS = [
  'supabase',
  'apps/console',
  'infra',
  'packages',
  // demo-reset.sh runs these from the deployed release.
  'tools/seed',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
];
/** A commit younger than this may still be on its way: up to 45 minutes in the queue, then a 30 minute deploy. */
export const DEPLOY_GRACE_MINUTES = 90;
const TIMEOUT_MS = 10_000;
// A running deploy takes ops-health away twice, about 20 seconds each: ask for four minutes before giving up.
const RETRY_PAUSE_MS = 20_000;
const TRIES = 13;
const NAMED_FILES = 10;
const DOMAIN = /^(?!-)[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
const COMMIT = /^[0-9a-f]{40}$/;

export interface Git {
  (args: string[]): { ok: boolean; out: string };
}

export interface Deps {
  now: () => Date;
  git: Git;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  sleep: (ms: number) => Promise<void>;
}

export interface Result {
  failed: boolean;
  lines: string[];
}

export const gitIn = (cwd: string): Git => {
  // A hook's GIT_DIR and friends would point git at another repository.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  );
  return (args) => {
    try {
      const out = execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: 'pipe' });
      return { ok: true, out: out.trim() };
    } catch {
      return { ok: false, out: '' };
    }
  };
};

const fail = (line: string): Result => ({ failed: true, lines: [`FAIL ${line}`] });
const pass = (line: string): Result => ({ failed: false, lines: [`PASS ${line}`] });

/** The commit staging says it runs, or why it could not be read. The answer's own text is never repeated. */
async function deployed(
  url: string,
  token: string,
  deps: Deps,
): Promise<{ commit: string } | { why: string; final?: boolean }> {
  try {
    const response = await deps.fetch(url, {
      headers: { 'x-ops-token': token },
      redirect: 'manual',
      credentials: 'omit',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // 503 is ops-health saying a check does not hold; it still names its commit.
    if (response.status !== 200 && response.status !== 503) {
      await response.body?.cancel();
      return { why: `status ${String(response.status)}`, final: response.status === 401 };
    }
    const body = (await response.json()) as { version?: unknown } | null;
    const version = body?.version;
    return typeof version === 'string' && COMMIT.test(version)
      ? { commit: version }
      : { why: 'the answer names no commit' };
  } catch (error) {
    return { why: error instanceof Error ? error.name : 'error' };
  }
}

export async function stagingBehind(
  env: Record<string, string | undefined>,
  deps: Deps,
): Promise<Result> {
  const domain = (env['STAGING_PUBLIC_DOMAIN'] ?? '').trim();
  if (!DOMAIN.test(domain)) return fail('STAGING_PUBLIC_DOMAIN is missing or is not a host name');
  const token = env['OPS_HEALTH_TOKEN'] ?? '';
  if (token === '') return fail('the environment staging-e2e lacks OPS_HEALTH_TOKEN');
  const url = `https://api.${domain}/functions/v1/ops-health`;

  let answer = await deployed(url, token, deps);
  for (let tries = 1; tries < TRIES && 'why' in answer && answer.final !== true; tries += 1) {
    await deps.sleep(RETRY_PAUSE_MS);
    answer = await deployed(url, token, deps);
  }
  if ('why' in answer) return fail(`ops-health could not be read: ${answer.why}`);
  const { commit } = answer;
  const short = commit.slice(0, 12);

  if (!deps.git(['merge-base', '--is-ancestor', commit, 'HEAD']).ok)
    return fail(`staging runs ${short}, which is not a commit of main`);
  const before = Math.floor(deps.now().getTime() / 1000) - DEPLOY_GRACE_MINUTES * 60;
  const due = deps.git(['rev-list', '-1', '--first-parent', `--before=@${String(before)}`, 'HEAD']);
  if (!due.ok) return fail("main's history could not be read");
  if (due.out === '' || deps.git(['merge-base', '--is-ancestor', due.out, commit]).ok)
    return pass(`staging runs ${short}: nothing older than the grace is waiting`);

  const diff = deps.git(['diff', '--name-only', '--no-renames', commit, due.out, '--', ...PATHS]);
  if (!diff.ok) return fail('the changes since the staging commit could not be read');
  const files = diff.out.split('\n').filter((file) => file !== '');
  if (files.length === 0) return pass(`staging runs ${short}: what it lacks is not deployed`);
  return {
    failed: true,
    lines: [
      `FAIL staging is behind main: it runs ${short} and lacks ${String(files.length)} changed file(s); ` +
        'read the last deploy-staging run',
      ...files.slice(0, NAMED_FILES).map((file) => `  ${file}`),
    ],
  };
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const result = await stagingBehind(process.env, {
    now: () => new Date(),
    git: gitIn(process.cwd()),
    fetch: (url, init) => fetch(url, init),
    sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
  });
  for (const line of result.lines) console.log(line);
  if (result.failed) process.exitCode = 1;
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
