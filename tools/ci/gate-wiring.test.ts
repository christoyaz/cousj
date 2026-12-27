// The merge gate's own wiring (B02a review): ci-ok cannot pass by being skipped, it needs every other
// job, and a change to any file of the gate is labelled security-critical.
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, matchesGlob, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { SPLINTER_CACHE, SPLINTER_SHA256, SPLINTER_URL } from '../checks/advisors.ts';
import { LOCAL_CLIENT_SECRET } from '../keycloak/realm.ts';
import { DEFAULT_LAN_IP, stackEnv } from '../dev/lan-env.ts';
import { decide, RUNNING_LIMIT_MS } from './ci-ok.ts';
import config from '../vitest.config.ts';

const repoFile = (path: string): string =>
  readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');

/** supabase/config.toml as section -> key -> raw value (B03a; B08a). */
function configSections(): Map<string, Map<string, string>> {
  const sections = new Map<string, Map<string, string>>();
  let current = '';
  for (const line of repoFile('supabase/config.toml').split(/\r?\n/)) {
    const header = /^\[([^\]]+)\]/.exec(line);
    if (header) current = header[1] ?? '';
    const pair = /^(\w+)\s*=\s*(.+?)\s*(?:#.*)?$/.exec(line);
    if (pair && !header) {
      const values = sections.get(current) ?? new Map<string, string>();
      values.set(pair[1] ?? '', pair[2] ?? '');
      sections.set(current, values);
    }
  }
  return sections;
}

interface Workflow {
  jobs: Record<string, { if?: string; needs?: string[] }>;
}

// B01b review: package.json is not labelled (every dependency PR would be), so the scripts that CI runs
// as a check are pinned here, under tools/ci/**: relaxing one turns this red, and the fix brings the label.
const PINNED: [path: string, name: string, body: string][] = [
  ['package.json', 'cleartext-guard', 'node tools/checks/cleartext-guard.ts'],
  ['package.json', 'native-guard', 'node tools/checks/native-guard.ts'],
  ['package.json', 'profile-guard', 'node tools/checks/profile-guard.ts'],
  ['package.json', 'compose-guard', 'node tools/checks/compose-guard.ts'],
  ['package.json', 'images-arch', 'node tools/checks/images-arch.ts'],
  [
    'package.json',
    'idp:test',
    'pnpm --filter @cousj/tools exec vitest run --config vitest.idp.config.ts',
  ],
  // B50a: waf-lane.yml runs the WAF lane's own cases every week.
  [
    'package.json',
    'waf:test',
    'pnpm --filter @cousj/tools exec vitest run --config vitest.waf.config.ts',
  ],
  // B01b flaky lane (#100): the worker count lives in apps/mobile/jest.config.js (50% of the cores in CI, 2 on a PC
  // plus a memory limit) and is pinned by tools/checks/jest-config.test.ts, so the script carries no --maxWorkers.
  ['apps/mobile/package.json', 'test', 'jest --ci --coverage'],
  // B110: release.yml runs the reviewer kit on the tagged commit.
  ['package.json', 'security:all', 'node tools/security/all.ts'],
  // B01b review round 2: every other script that a workflow runs, directly or through another script.
  // ESLint ran out of Node's default 4 GB heap on the runners (25 Dec), so the script raises the limit.
  [
    'package.json',
    'lint',
    'node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js . --max-warnings 0',
  ],
  ['package.json', 'format:check', 'prettier --check .'],
  [
    'package.json',
    'typecheck',
    'tsc -b && tsc -p apps/mobile/tsconfig.json --noEmit && tsc -p apps/console/tsconfig.json --noEmit',
  ],
  ['package.json', 'docs:check', 'node tools/docs/check.ts'],
  ['package.json', 'docs:pdf', 'node tools/docs/pdf.ts'],
  ['package.json', 'env:check', 'node tools/checks/env-check.ts'],
  ['package.json', 'i18n:check', 'node tools/checks/i18n.ts'],
  ['package.json', 'migrations-order', 'node tools/checks/migrations-order.ts'],
  ['package.json', 'tokens:check', 'node packages/design-tokens/scripts/build.ts --check'],
  ['package.json', 'test', 'pnpm -r --if-present test'],
  [
    'package.json',
    'mobile:bundle',
    'node tools/expo.ts staging export --platform android --output-dir ../../node_modules/.cache/mobile-export && node tools/checks/bundle-budget.ts mobile',
  ],
  [
    'package.json',
    'console:build',
    'pnpm --filter @cousj/console build && node tools/checks/bundle-budget.ts console',
  ],
  // B18b part 3c: the db job runs `pnpm e2e:console` (Playwright and axe behind Caddy, 09 §5.2).
  ['package.json', 'e2e:console', 'node tools/e2e-console.ts'],
  ['package.json', 'db:reset', 'supabase db reset'],
  // pgTAP with pg_cron launching nothing (db-test.test.ts holds that it runs `supabase test db`).
  ['package.json', 'db:test', 'node tools/ci/db-test.ts'],
  // B21: android-e2e.yml starts the local stack and loads the demo data with these two.
  [
    'package.json',
    'dev:up',
    'node tools/dev/lan-env.ts supabase start -x vector,logflare && node tools/dev/lan-env.ts --check && node tools/dev/lan-env.ts docker compose -f infra/compose/docker-compose.dev.yml up -d --wait && node tools/dev/lan-env.ts --check && node tools/keycloak/auth-gucs.ts && node tools/realtime/tenant.ts',
  ],
  ['package.json', 'demo:reset', 'node tools/seed/demo-reset.ts'],
  [
    'package.json',
    'db:lint',
    'supabase db lint --schema public,private,svc,wallet --level warning --fail-on error',
  ],
  ['package.json', 'db:advisors', 'node tools/checks/advisors.ts'],
  // B10: the db job and verify run `pnpm rls:gen --check`.
  ['package.json', 'rls:gen', 'node security/rls-gen.ts'],
  // B11c: the db job and verify run `pnpm db:types --check`.
  ['package.json', 'db:types', 'node tools/db/types.ts'],
  // B12: the integration job and verify run `pnpm int:test`; `pnpm test` reaches the api-client tests.
  [
    'package.json',
    'int:test',
    'pnpm --filter @cousj/tools exec vitest run --config vitest.int.config.ts',
  ],
  ['packages/api-client/package.json', 'test', 'vitest run'],
  // B13b: the db job and verify run `pnpm functions:test`; `pnpm test` reaches the push package's tests.
  ['package.json', 'functions:test', 'node tools/ci/functions-test.ts'],
  ['packages/push/package.json', 'test', 'vitest run'],
  // B15 part 3b: `pnpm test` reaches @cousj/net's tests, safeFetch (08 §15.5).
  ['packages/net/package.json', 'test', 'vitest run'],
  // B08b: `pnpm test` reaches the schemas package's tests, with its coverage floor (09 §4.12).
  ['packages/schemas/package.json', 'test', 'vitest run --coverage'],
  ['apps/console/package.json', 'test', 'vitest run --coverage'],
  [
    'apps/console/package.json',
    'build',
    'vite build && node scripts/inject-nonce.mjs && node scripts/check-dist.mjs',
  ],
  ['packages/design-tokens/package.json', 'test', 'vitest run'],
  ['packages/i18n/package.json', 'test', 'vitest run'],
  ['tools/package.json', 'test', 'vitest run --coverage'],
];

/** The package scripts that a shell line runs through pnpm; pnpm's own commands are left out. */
function pnpmScripts(
  run: string,
): { name: string; filter?: string; dir?: string; recursive?: true }[] {
  const own = new Set([
    'audit',
    'exec',
    'dlx',
    'install',
    'i',
    'store',
    'add',
    'update',
    'why',
    'sbom',
  ]);
  const found: { name: string; filter?: string; dir?: string; recursive?: true }[] = [];
  for (const segment of run.split(/&&|\|\||[;|\n]/)) {
    const words = segment.trim().split(/\s+/);
    if (words[0] !== 'pnpm') continue;
    let filter: string | undefined;
    let dir: string | undefined;
    let recursive = false;
    let index = 1;
    for (; index < words.length && (words[index] ?? '').startsWith('-'); index += 1) {
      const word = words[index] ?? '';
      const [flag, inline] =
        word.startsWith('--') && word.includes('=') ? word.split(/=(.*)/) : [word];
      const value = (): string | undefined => inline ?? words[(index += 1)];
      if (flag === '--filter' || flag === '-F') filter = value();
      if (flag === '--dir' || flag === '-C') dir = value();
      if (flag === '-r' || flag === '--recursive') recursive = true;
    }
    let name = words[index];
    if (name === 'run') name = words[index + 1];
    if (name === undefined || own.has(name)) continue;
    found.push({
      name,
      ...(filter === undefined ? {} : { filter }),
      ...(dir === undefined ? {} : { dir }),
      ...(recursive ? { recursive: true as const } : {}),
    });
  }
  return found;
}

/** Every workspace package.json, by package name (the globs of pnpm-workspace.yaml). */
function workspacePackages(): Map<string, string> {
  const packages = new Map<string, string>();
  const globs = (parse(repoFile('pnpm-workspace.yaml')) as { packages: string[] }).packages;
  for (const glob of globs) {
    const dirs = glob.endsWith('/*')
      ? (() => {
          const parent = glob.slice(0, -2);
          const path = fileURLToPath(new URL(`../../${parent}`, import.meta.url));
          return existsSync(path) ? readdirSync(path).map((dir) => `${parent}/${dir}`) : [];
        })()
      : [glob];
    for (const dir of dirs) {
      const path = `${dir}/package.json`;
      if (!existsSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)))) continue;
      packages.set((JSON.parse(repoFile(path)) as { name: string }).name, path);
    }
  }
  return packages;
}

/** Every `run:` script of the workflows and of the composite actions (`runs.steps[].run`). */
function ciRuns(): string[] {
  const runs: string[] = [];
  const github = fileURLToPath(new URL('../../.github', import.meta.url));
  for (const file of readdirSync(join(github, 'workflows')).filter((name) =>
    /\.ya?ml$/.test(name),
  )) {
    const workflow = parse(repoFile(`.github/workflows/${file}`)) as {
      jobs?: Record<string, { steps?: { run?: string }[] }>;
    };
    for (const job of Object.values(workflow.jobs ?? {})) {
      for (const step of job.steps ?? []) runs.push(step.run ?? '');
    }
  }
  const actions = join(github, 'actions');
  for (const name of existsSync(actions) ? readdirSync(actions) : []) {
    for (const file of ['action.yml', 'action.yaml']) {
      if (!existsSync(join(actions, name, file))) continue;
      const action = parse(repoFile(`.github/actions/${name}/${file}`)) as {
        runs?: { steps?: { run?: string }[] };
      };
      for (const step of action.runs?.steps ?? []) runs.push(step.run ?? '');
    }
  }
  return runs;
}

/** "<package.json path> <script>" for every script the workflows run, followed through other scripts. */
function ciScripts(runs: string[] = ciRuns()): Set<string> {
  const packages = workspacePackages();
  const exists = (path: string): boolean =>
    existsSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)));
  const scriptsOf = (path: string): Record<string, string> =>
    (JSON.parse(repoFile(path)) as { scripts?: Record<string, string> }).scripts ?? {};
  const found = new Set<string>();
  // A package name, or a path from the calling package's directory (`./x`, `../x`); a glob or a `...`
  // selector is not resolved here and comes back undefined, so it is reported instead of guessed.
  const resolve = (from: string, filter?: string, dir?: string): string | undefined => {
    const base = posix.dirname(from);
    const path = (value: string): string | undefined => {
      const file = posix.join(base, value, 'package.json');
      return exists(file) ? file : undefined;
    };
    if (dir !== undefined) return path(dir);
    if (filter === undefined) return from;
    return packages.get(filter) ?? (/^\.\.?\//.test(filter) ? path(filter) : undefined);
  };
  const visit = (run: string, from: string): void => {
    for (const { name, filter, dir, recursive } of pnpmScripts(run)) {
      const target = recursive ? undefined : resolve(from, filter, dir);
      if (!recursive && target === undefined) {
        found.add(
          dir === undefined
            ? `unresolved filter ${String(filter)} (script ${name})`
            : `unresolved dir ${dir} (script ${name})`,
        );
        continue;
      }
      const paths = recursive ? [...packages.values()] : [target ?? from];
      for (const path of paths) {
        const body = scriptsOf(path)[name];
        if (body === undefined && recursive) continue;
        const entry = `${path} ${name}`;
        if (found.has(entry)) continue;
        found.add(entry);
        if (body !== undefined) visit(body, path);
      }
    }
  };
  for (const run of runs) visit(run, 'package.json');
  return found;
}

describe('pr-checks.yml ci-ok', () => {
  const workflow = parse(repoFile('.github/workflows/pr-checks.yml')) as Workflow;
  const ciOk = workflow.jobs['ci-ok'];

  // Wed 9 Dec 2026: the nightly calls this workflow on main (workflow_call), where no pull request exists, so ci-ok
  // runs on every pull request event and on no other. Every event of a pull request is `pull_request`.
  // Wed 16 Dec 2026 (the merge queue): and on every merge group, whose required check is this same ci-ok.
  it('runs on every pull request event, drafts included, and on every merge group, so no skipped ci-ok can count as a pass', () => {
    expect(ciOk?.if).toBe(
      "always() && (github.event_name == 'pull_request' || github.event_name == 'merge_group')",
    );
  });

  it('needs every other job of the workflow', () => {
    const others = Object.keys(workflow.jobs).filter((job) => job !== 'ci-ok');
    expect([...(ciOk?.needs ?? [])].sort()).toEqual(others.sort());
  });
});

// C3 (Fri 27 Nov 2026): `labeled` left the list. No job of pr-checks.yml reads a label, so a label event only ran
// the whole suite again on an unchanged head. A job that reads a label (design 09 §5.1: `e2e-smoke`) brings the
// event back with it, and this list changes in that step.
describe('pr-checks.yml triggers', () => {
  const on = (
    parse(repoFile('.github/workflows/pr-checks.yml')) as {
      on: { pull_request?: { types?: string[] }; merge_group?: { types?: string[] } };
    }
  ).on;

  // Wed 16 Dec 2026: the merge queue asks for checks on its merge group commit; without this trigger ci-ok never
  // reports there and the queue waits until it times out.
  it('runs when the merge queue asks for checks on a merge group', () => {
    expect(on.merge_group?.types).toEqual(['checks_requested']);
  });

  it('has these triggers exactly: pull requests, merge groups and the nightly call', () => {
    expect(Object.keys(on).sort()).toEqual(['merge_group', 'pull_request', 'workflow_call']);
  });

  it('runs on these pull request events exactly: no label event', () => {
    expect(on.pull_request?.types).toEqual([
      'opened',
      'synchronize',
      'reopened',
      'ready_for_review',
      'edited',
    ]);
  });
});

// CI minutes (Wed 9 Dec 2026): an edit of the title or the description re-ran the whole suite (about 20 minutes)
// on an unchanged head. Such an edit now runs ci-ok alone: the title check, then tools/ci/ci-ok.ts, which passes
// only when the same head commit already passed every heavy job in an earlier run of this workflow.
describe('pr-checks.yml: an edit of the title or description runs ci-ok alone', () => {
  type Job = {
    if?: string;
    needs?: string[];
    permissions?: Record<string, string>;
    steps: {
      if?: string;
      run?: string;
      uses?: string;
      env?: Record<string, string>;
      with?: Record<string, unknown>;
    }[];
  };
  const workflow = parse(repoFile('.github/workflows/pr-checks.yml')) as {
    concurrency: { group: string; 'cancel-in-progress': boolean };
    jobs: Record<string, Job>;
  };
  const heavy = Object.keys(workflow.jobs).filter((name) => name !== 'ci-ok');
  const notEditOnly = "(github.event.action != 'edited' || github.event.changes.base != null)";

  it('skips every heavy job on a draft and on an edit that left the base branch as it was', () => {
    for (const name of heavy) {
      expect(workflow.jobs[name]?.if, name).toBe(
        `github.event_name != 'pull_request' || (github.event.pull_request.draft == false && ${notEditOnly})`,
      );
    }
  });

  // Wed 16 Dec 2026: a merge group has no pull request number, so every queue run once shared the group `pr--code`
  // and cancelled the one before it. A merge group's ref is its own (it names the PR and the commit), and a run
  // with neither (the nightly's call) has a group of its own.
  it('keeps edits in their own concurrency group, so an edit never cancels a run of the code', () => {
    expect(workflow.concurrency.group).toBe(
      "pr-${{ github.event.pull_request.number || github.event.merge_group.head_ref || github.run_id }}-${{ (github.event.action == 'edited' && github.event.changes.base == null) && 'edit' || 'code' }}",
    );
    expect(workflow.concurrency['cancel-in-progress']).toBe(true);
  });

  it('decides in tools/ci/ci-ok.ts, after the title, with the results, the event and the head', () => {
    const steps = workflow.jobs['ci-ok']?.steps ?? [];
    const title = steps.findIndex((step) => (step.run ?? '').includes('node tools/ci/pr-title.ts'));
    const gate = steps.findIndex((step) => step.run === 'node tools/ci/ci-ok.ts');
    expect(title).toBeGreaterThanOrEqual(0);
    expect(gate).toBeGreaterThan(title);
    expect(steps[gate]?.env).toEqual({
      RESULTS: '${{ toJSON(needs) }}',
      EVENT: '${{ github.event_name }}',
      ACTION: '${{ github.event.action }}',
      BASE_CHANGED: '${{ github.event.changes.base != null }}',
      DRAFT: '${{ github.event.pull_request.draft }}',
      HEAD_SHA: '${{ github.event.pull_request.head.sha || github.event.merge_group.head_sha }}',
      RUN_ID: '${{ github.run_id }}',
      GH_TOKEN: '${{ github.token }}',
      GH_REPO: '${{ github.repository }}',
    });
  });

  // A merge group has no pull request to read a title from: the title passed ci-ok on the pull request before it
  // could join the queue. The decision itself runs on every event.
  it('checks the title on pull request events only, and decides on every event', () => {
    const steps = workflow.jobs['ci-ok']?.steps ?? [];
    const title = steps.find((step) => (step.run ?? '').includes('node tools/ci/pr-title.ts'));
    const gate = steps.find((step) => step.run === 'node tools/ci/ci-ok.ts');
    expect(title?.if).toBe("github.event_name == 'pull_request'");
    expect(gate).not.toHaveProperty('if');
  });

  // Wed 16 Dec 2026 (#300): an edit made while the code run on its head is still going waits for that run in
  // tools/ci/ci-ok.ts, so the script, not the job's time limit, must decide: the job outlives the script's limit.
  it("gives ci-ok a time limit beyond the edit's wait, so ci-ok.ts decides before the job is cancelled", () => {
    const limit = (workflow.jobs['ci-ok'] as { 'timeout-minutes'?: number } | undefined)?.[
      'timeout-minutes'
    ];
    expect(limit).toBeGreaterThanOrEqual(RUNNING_LIMIT_MS / 60_000 + 5);
    expect(limit).toBeLessThanOrEqual(60);
  });

  it('gives ci-ok only the read permissions it uses', () => {
    expect(workflow.jobs['ci-ok']?.permissions).toEqual({
      contents: 'read',
      'pull-requests': 'read',
      actions: 'read',
    });
  });

  it('runs ci-ok on Node from .nvmrc with no install: its scripts import node: modules only', () => {
    const steps = workflow.jobs['ci-ok']?.steps ?? [];
    expect(steps.some((step) => (step.run ?? '').includes('pnpm'))).toBe(false);
    const node = steps.find((step) => (step.uses ?? '').startsWith('actions/setup-node@'));
    expect(node?.with).toEqual({ 'node-version-file': '.nvmrc' });
    const files = [
      'tools/ci/ci-ok.ts',
      'tools/ci/pr-title.ts',
      'tools/checks/commit-msg.ts',
      'tools/checks/lib/repo.ts',
    ];
    for (const file of files) {
      const imports = [...repoFile(file).matchAll(/^import .* from '([^']+)';$/gm)].map(
        (match) => match[1] ?? '',
      );
      expect(
        imports.filter((from) => !from.startsWith('node:') && !from.startsWith('.')),
        file,
      ).toEqual([]);
    }
  });

  // Jest's transform cache: the unit job compiled every file of the app again on each run.
  it("caches Jest's transforms in unit before the tests, keyed on the lockfile and the Jest config", () => {
    const steps = workflow.jobs['unit']?.steps ?? [];
    const cache = steps.findIndex(
      (step) =>
        (step.uses ?? '').startsWith('actions/cache/restore@') &&
        step.with?.['path'] === '/tmp/jest_*',
    );
    const tests = steps.findIndex((step) => step.run === 'pnpm test');
    expect(cache).toBeGreaterThanOrEqual(0);
    expect(cache).toBeLessThan(tests);
    expect(steps[cache]?.with?.['key']).toBe(
      "jest-${{ runner.os }}-${{ hashFiles('pnpm-lock.yaml', 'apps/mobile/jest.config.js') }}",
    );
  });

  // Round 2 of the review: babel-jest's cache key hashes no preset or plugin version, and the hoisted
  // node_modules paths carry none, so a prefix restore after a lockfile change would run the tests on code the
  // old Babel compiled. The key is exact: a changed lockfile starts cold.
  it("restores Jest's cache only on an exact key: no restore-keys", () => {
    const steps = workflow.jobs['unit']?.steps ?? [];
    const cache = steps.find(
      (step) =>
        (step.uses ?? '').startsWith('actions/cache/restore@') &&
        step.with?.['path'] === '/tmp/jest_*',
    );
    expect(cache?.with).not.toHaveProperty('restore-keys');
  });
});

// Tue 15 Dec 2026: the repository's Actions cache stood at 10.4 GB of its 10 GB, and the entries that each pull
// request run saved for itself (the pnpm store, Gradle's 1.3 GB, Jest's transforms) evicted main's. A pull request
// run now only restores (main's copy, which every branch may read); a run on main that is a schedule, a manual
// dispatch or a push saves, when its exact key was not hit. This replaces step/ci-gradle-cache-main-only.
describe('CI caches: a pull request run restores only, a run on main saves', () => {
  type Step = {
    name?: string;
    id?: string;
    uses?: string;
    if?: string;
    run?: string;
    with?: Record<string, unknown>;
  };
  type Owner = { file: string; job: string; steps: Step[] };

  const GUARD =
    "github.ref == 'refs/heads/main' && (github.event_name == 'schedule' || " +
    "github.event_name == 'workflow_dispatch' || github.event_name == 'push')";

  const owners: Owner[] = [];
  for (const name of readdirSync(
    fileURLToPath(new URL('../../.github/workflows', import.meta.url)),
  )) {
    if (!/\.ya?ml$/.test(name)) continue;
    const file = `.github/workflows/${name}`;
    const jobs =
      (parse(repoFile(file)) as { jobs?: Record<string, { steps?: Step[] }> }).jobs ?? {};
    for (const [job, body] of Object.entries(jobs))
      owners.push({ file, job, steps: body.steps ?? [] });
  }
  for (const name of readdirSync(
    fileURLToPath(new URL('../../.github/actions', import.meta.url)),
  )) {
    const file = `.github/actions/${name}/action.yml`;
    const runs = (parse(repoFile(file)) as { runs?: { steps?: Step[] } }).runs;
    owners.push({ file, job: '(composite)', steps: runs?.steps ?? [] });
  }
  const all = owners.flatMap((owner) =>
    owner.steps.map((step, at) => ({
      ...owner,
      step,
      at,
      where: `${owner.file} ${owner.job} #${String(at)}`,
    })),
  );
  const restores = all.filter(({ step }) => (step.uses ?? '').startsWith('actions/cache/restore@'));
  const saves = all.filter(({ step }) => (step.uses ?? '').startsWith('actions/cache/save@'));

  /** Evaluates the save guard's grammar only: `a == 'x' && (b == 'y' || c == 'z')`; anything else throws. */
  function guardHolds(expression: string, context: { ref: string; event: string }): boolean {
    const term = (text: string): boolean => {
      const inner = /^\((.*)\)$/.exec(text);
      if (inner) return (inner[1] ?? '').split(' || ').some(term);
      const equal = /^github\.(ref|event_name) == '([^']*)'$/.exec(text);
      if (!equal) throw new Error(`not in the guard's grammar: ${text}`);
      return (equal[1] === 'ref' ? context.ref : context.event) === equal[2];
    };
    return expression.split(' && ').every(term);
  }

  it('the guard is false on every pull request event, and on a branch other than main', () => {
    const refused: [ref: string, event: string][] = [
      ['refs/pull/7/merge', 'pull_request'],
      ['refs/heads/main', 'pull_request'],
      ['refs/heads/main', 'pull_request_target'],
      ['refs/heads/main', 'pull_request_review'],
      ['refs/heads/main', 'issue_comment'],
      ['refs/heads/main', 'merge_group'],
      ['refs/heads/main', 'workflow_run'],
      ['refs/heads/step/x', 'workflow_dispatch'],
      ['refs/heads/step/x', 'push'],
      ['refs/tags/v1.0.0', 'push'],
    ];
    for (const [ref, event] of refused)
      expect(guardHolds(GUARD, { ref, event }), `${event} ${ref}`).toBe(false);
    for (const event of ['schedule', 'workflow_dispatch', 'push']) {
      expect(guardHolds(GUARD, { ref: 'refs/heads/main', event }), event).toBe(true);
    }
  });

  it('no step uses the plain actions/cache: it saves after every miss, on any event', () => {
    const plain = all.filter(({ step }) => /^actions\/cache@/.test(step.uses ?? ''));
    expect(plain.map(({ where }) => where)).toEqual([]);
  });

  it('no setup action caches by itself (its cache input saves on any event too)', () => {
    const cached = all.filter(
      ({ step }) => /\/setup-[\w-]+@/.test(step.uses ?? '') && step.with?.['cache'] !== undefined,
    );
    expect(cached.map(({ where }) => where)).toEqual([]);
  });

  it('every save runs only under the guard, when its restore missed the exact key, with its path and key', () => {
    expect(saves.length).toBeGreaterThan(0);
    for (const save of saves) {
      const restore = restores.find(
        (candidate) =>
          candidate.file === save.file &&
          candidate.job === save.job &&
          candidate.at < save.at &&
          candidate.step.id !== undefined &&
          save.step.if === `${GUARD} && steps.${candidate.step.id}.outputs.cache-hit != 'true'`,
      );
      expect(
        restore,
        `${save.where}: if must be the guard and its restore's cache-hit`,
      ).toBeDefined();
      expect(save.step.with?.['path'], save.where).toBe(restore?.step.with?.['path']);
      expect(save.step.with?.['key'], save.where).toBe(
        `\${{ steps.${restore?.step.id ?? '?'}.outputs.cache-primary-key }}`,
      );
      expect(save.step.with, save.where).not.toHaveProperty('restore-keys');
    }
  });

  it('every restore has its save, so main keeps a copy for the pull requests to read', () => {
    for (const restore of restores) {
      const save = saves.find(
        (candidate) =>
          candidate.file === restore.file &&
          candidate.job === restore.job &&
          candidate.at > restore.at &&
          (candidate.step.if ?? '').includes(`steps.${restore.step.id ?? '?'}.outputs.cache-hit`),
      );
      expect(save, restore.where).toBeDefined();
    }
  });

  it('pins restore and save by the same commit SHA', () => {
    const pins = new Set(
      [...restores, ...saves].map(({ step }) => (step.uses ?? '').split('@')[1] ?? ''),
    );
    expect(pins.size).toBe(1);
    expect([...pins][0]).toMatch(/^[0-9a-f]{40}$/);
  });

  // Each save comes after the step whose output it keeps, so a failed install, Gradle merge or test run saves
  // nothing (a step's default `if` adds success()).
  // A job with several caches names the one a row is about by its path.
  it.each([
    ['.github/actions/setup-pnpm/action.yml', '(composite)', 'pnpm install --frozen-lockfile', ''],
    ['.github/workflows/pr-checks.yml', 'static', 'pnpm native-guard', ''],
    ['.github/workflows/pr-checks.yml', 'unit', 'pnpm test', ''],
    ['.github/workflows/pr-checks.yml', 'db', 'pnpm e2e:console', '~/.cache/ms-playwright'],
    ['.github/workflows/pr-checks.yml', 'db', 'pnpm db:advisors', 'node_modules/.cache/splinter'],
    ['.github/workflows/main-caches.yml', 'gradle', 'pnpm native-guard', ''],
  ])('%s %s: restores before `%s` and saves after it', (file, job, run, path) => {
    const steps = owners.find((owner) => owner.file === file && owner.job === job)?.steps ?? [];
    const runAt = steps.findIndex((step) => step.run === run);
    const of = (kind: string) =>
      steps.findIndex(
        (step) =>
          (step.uses ?? '').startsWith(`actions/cache/${kind}@`) &&
          (path === '' || step.with?.['path'] === path),
      );
    const restoreAt = of('restore');
    const saveAt = of('save');
    expect(restoreAt).toBeGreaterThanOrEqual(0);
    expect(runAt).toBeGreaterThan(restoreAt);
    expect(saveAt).toBeGreaterThan(runAt);
  });

  // The proof asked for this change: ci-ok's needs are unchanged, and a planted failure of any one of them, or a
  // cancel or a skip, still fails ci-ok on a code event.
  it('ci-ok still fails when any one job it needs fails, is cancelled or is skipped', () => {
    const workflow = parse(repoFile('.github/workflows/pr-checks.yml')) as Workflow;
    const needs = workflow.jobs['ci-ok']?.needs ?? [];
    expect([...needs].sort()).toEqual(['db', 'integration', 'static', 'unit']);
    const green = Object.fromEntries(needs.map((job) => [job, { result: 'success' }]));
    const code = {
      event: 'pull_request',
      draft: false,
      action: 'synchronize',
      baseChanged: false,
      prior: [],
    };
    const group = { ...code, event: 'merge_group', action: 'checks_requested' };
    for (const run of [code, group]) {
      expect(decide({ ...run, needs: green })).toEqual([]);
      for (const job of needs) {
        for (const result of ['failure', 'cancelled', 'skipped']) {
          expect(decide({ ...run, needs: { ...green, [job]: { result } } }), run.event).toEqual([
            `${job}: ${result} in this run`,
          ]);
        }
      }
    }
  });
});

// Sat 26 Dec 2026 (B03a): db:advisors failed three times in two days because splinter.sql answered HTTP 503, each
// time after every real check had passed. The db job keeps the pinned file between runs; advisors.ts still checks
// its SHA-256 on every use, so a restored file is trusted no further than a downloaded one.
describe('splinter.sql is kept between runs (design 09 §4.14)', () => {
  type Step = {
    id?: string;
    uses?: string;
    if?: string;
    run?: string;
    with?: Record<string, unknown>;
  };
  const db = (
    parse(repoFile('.github/workflows/pr-checks.yml')) as {
      jobs: Record<string, { env?: Record<string, string>; steps?: Step[] }>;
    }
  ).jobs['db'];
  const steps = db?.steps ?? [];
  const restoreAt = steps.findIndex((step) => step.id === 'splinter-cache');
  const restore = steps[restoreAt];
  const saveAt = steps.findIndex((step) =>
    (step.if ?? '').includes('steps.splinter-cache.outputs.cache-hit'),
  );
  const advisorsAt = steps.findIndex((step) => step.run === 'pnpm db:advisors');

  it('is restored after the checkout and the install, before db:advisors, and saved after it', () => {
    // A restore before the checkout would be wiped by it, with the save still skipped as a cache hit.
    const setupAt = steps.findIndex((step) =>
      (step.uses ?? '').endsWith('/.github/actions/setup-pnpm'),
    );
    expect(setupAt).toBeGreaterThanOrEqual(0);
    expect(restoreAt).toBeGreaterThan(setupAt);
    expect(restore?.uses).toMatch(/^actions\/cache\/restore@[0-9a-f]{40}$/);
    expect(advisorsAt).toBeGreaterThan(restoreAt);
    // Saved at once: a later step of the job that fails must not lose the file the check has just verified.
    expect(saveAt).toBe(advisorsAt + 1);
    expect(steps[saveAt]?.uses).toMatch(/^actions\/cache\/save@[0-9a-f]{40}$/);
  });

  it('is keyed on the pinned commit and checksum of advisors.ts, with no fallback key', () => {
    const commit = /\/splinter\/([0-9a-f]{40})\/splinter\.sql$/.exec(SPLINTER_URL)?.[1] ?? '';
    expect(commit).toHaveLength(40);
    // The key as the runner reads it: each `env.NAME` filled in from the job's env.
    const written = typeof restore?.with?.['key'] === 'string' ? restore.with['key'] : '';
    const key = written.replace(
      /\$\{\{ env\.(\w+) \}\}/g,
      (_, name: string) => db?.env?.[name] ?? '',
    );
    expect(key).toBe(`splinter-${commit}-${SPLINTER_SHA256}`);
    expect(restore?.with).not.toHaveProperty('restore-keys');
  });

  it('holds the folder advisors.ts reads', () => {
    expect(restore?.with?.['path']).toBe(dirname(SPLINTER_CACHE));
  });
});

// Wed 16 Dec 2026 (B02a): the merge queue's first run restored a Gradle cache from 10 Dec. Only a run on main
// saves (the guard above), and until now only the nightly's pr-suite ran native-guard on main: it skips the nights
// when main has not moved, so main kept no newer copy, and a pull request's or a merge group's own entries are not
// visible to the other runs. main-caches.yml saves main's copy after each change lands on main.
describe("main-caches.yml: main's Gradle cache after each change lands", () => {
  type Step = {
    name?: string;
    id?: string;
    uses?: string;
    if?: string;
    run?: string;
    with?: Record<string, unknown>;
  };
  type Job = { steps?: Step[]; permissions?: unknown; 'timeout-minutes'?: number };
  const file = '.github/workflows/main-caches.yml';
  const present = existsSync(fileURLToPath(new URL(`../../${file}`, import.meta.url)));
  const workflow = parse(present ? repoFile(file) : 'jobs: {}') as {
    on: unknown;
    permissions?: unknown;
    concurrency?: { group?: string; 'cancel-in-progress'?: boolean };
    jobs: Record<string, Job>;
  };
  const steps = workflow.jobs['gradle']?.steps ?? [];
  const restore = steps.find((step) => (step.uses ?? '').startsWith('actions/cache/restore@'));
  const guard = `steps.${restore?.id ?? '?'}.outputs.cache-hit != 'true'`;
  const prChecks = (
    parse(repoFile('.github/workflows/pr-checks.yml')) as { jobs: Record<string, Job> }
  ).jobs['static']?.steps?.find((step) => (step.uses ?? '').startsWith('actions/cache/restore@'));

  it('runs on a push to main only: no pull request, merge group, tag or other branch', () => {
    expect(workflow.on).toEqual({ push: { branches: ['main'] } });
  });

  it('has the gradle job alone, with read access to the code and nothing else', () => {
    expect(Object.keys(workflow.jobs)).toEqual(['gradle']);
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(workflow.jobs['gradle']?.permissions).toEqual({ contents: 'read' });
    expect(workflow.jobs['gradle']?.['timeout-minutes']).toBeLessThanOrEqual(20);
  });

  it('keeps one run at a time: a newer push cancels an older run', () => {
    expect(workflow.concurrency).toEqual({ group: 'main-caches', 'cancel-in-progress': true });
  });

  it("restores the same path under the same key as static's restore, so pull requests and merge groups read it", () => {
    expect(restore?.with?.['path']).toBe(prChecks?.with?.['path']);
    expect(restore?.with?.['key']).toBe(prChecks?.with?.['key']);
  });

  it('keys the cache on the init script too, in both workflows', () => {
    for (const key of [restore?.with?.['key'], prChecks?.with?.['key']]) {
      expect(key).toBe(
        "gradle-${{ runner.os }}-${{ hashFiles('tools/checks/native-guard.ts', 'tools/checks/gradle/**', 'pnpm-lock.yaml') }}",
      );
    }
  });

  it('only looks the key up: an exact hit downloads nothing, a miss builds a clean copy with no older entry under it', () => {
    expect(restore?.with?.['lookup-only']).toBe(true);
    expect(restore?.with).not.toHaveProperty('restore-keys');
  });

  it('installs and runs native-guard only when the exact key is missing', () => {
    const install = steps.find((step) => (step.uses ?? '').endsWith('/.github/actions/setup-pnpm'));
    const nativeGuard = steps.find((step) => step.run === 'pnpm native-guard');
    expect(install?.if).toBe(guard);
    expect(nativeGuard?.if).toBe(guard);
  });

  it('checks out without keeping the token, as every other job does', () => {
    const checkout = steps[0];
    expect(checkout?.uses ?? '').toMatch(/^actions\/checkout@[0-9a-f]{40}$/);
    expect(checkout?.with?.['persist-credentials']).toBe(false);
  });
});

describe('the security-critical label covers the merge gate', () => {
  const config = parse(repoFile('.github/labeler.yml')) as Record<
    string,
    { 'changed-files': { 'any-glob-to-any-file': string[] }[] }[]
  >;
  const globs = (config['security-critical'] ?? []).flatMap((rule) =>
    rule['changed-files'].flatMap((entry) => entry['any-glob-to-any-file']),
  );

  it.each([
    '.github/workflows/pr-checks.yml',
    '.github/labeler.yml',
    '.github/actionlint.yaml',
    '.github/actions/setup-pnpm/action.yml',
    'tools/ci/versions.json',
    'tools/checks/no-skipped-tests.ts',
    'tools/vitest.config.ts',
    'security/gitleaks.toml',
    '.gitleaksignore',
    'infra/scripts/deploy.sh',
  ])('labels %s', (path) => {
    expect(globs.some((glob) => matchesGlob(path, glob))).toBe(true);
  });

  // The audit of Thu 12 Nov 2026: a change to any of these can relax a scanner, a hook or a threshold.
  it.each([
    'osv-scanner.toml',
    'pnpm-workspace.yaml',
    'security/splinter-allow.yaml',
    '.githooks/pre-push',
    '.claude/settings.json',
    'apps/mobile/jest.config.js',
    // B01b review round 2: a .semgrepignore entry takes a file out of the Semgrep scan.
    '.semgrepignore',
    'apps/console/.semgrepignore',
    // B18b: our own Semgrep rules and their fixtures define what the scan blocks.
    'security/semgrep/rules/console-table-write.yaml',
    'security/semgrep/tests/console-table-write.tsx',
  ])('labels %s, since a change there can relax a check', (path) => {
    expect(globs.some((glob) => matchesGlob(path, glob))).toBe(true);
  });
});

describe('the B02b scanners in static', () => {
  const steps =
    (
      parse(repoFile('.github/workflows/pr-checks.yml')) as {
        jobs: Record<string, { steps: { run?: string }[] }>;
      }
    ).jobs['static']?.steps.map((step) => step.run ?? '') ?? [];

  it.each(['node tools/ci/semgrep.ts', 'node tools/ci/osv.ts', 'pnpm audit --audit-level high'])(
    'runs %s',
    (command) => {
      expect(steps.some((run) => run.includes(command))).toBe(true);
    },
  );
});

describe('dependabot.yml', () => {
  const config = (): {
    updates: {
      'package-ecosystem': string;
      cooldown?: Record<string, number>;
      'open-pull-requests-limit'?: number;
      'commit-message'?: { prefix?: string };
      ignore?: { 'dependency-name': string; 'update-types'?: string[] }[];
    }[];
  } =>
    parse(repoFile('.github/dependabot.yml')) as {
      updates: {
        'package-ecosystem': string;
        cooldown?: Record<string, number>;
        'open-pull-requests-limit'?: number;
        'commit-message'?: { prefix?: string };
        ignore?: { 'dependency-name': string; 'update-types'?: string[] }[];
      }[];
    };

  it('waits at least 7 days, as pnpm refuses versions younger than that (minimumReleaseAge)', () => {
    for (const update of config().updates) {
      for (const [key, days] of Object.entries(update.cooldown ?? {})) {
        expect(days, `${update['package-ecosystem']} ${key}`).toBeGreaterThanOrEqual(7);
      }
    }
  });

  it('opens no pull request for a routine version update, on any ecosystem (S0-163)', () => {
    // The limit counts version updates only: Dependabot's security updates still open their PRs.
    const updates = config().updates;
    expect(updates.length).toBeGreaterThan(0);
    expect(
      updates
        .filter((update) => update['open-pull-requests-limit'] !== 0)
        .map((update) => update['package-ecosystem']),
    ).toEqual([]);
  });

  it('writes PR titles the PR-title check accepts', () => {
    const prefixes = config().updates.map((update) => update['commit-message']?.prefix);
    // B03a added the docker-compose ecosystem (build(deps)), as the B02b decision planned.
    expect(prefixes).toEqual(['build(deps)', 'ci(deps)', 'build(deps)']);
  });

  it("keeps Expo SDK 57's set: an app package Expo pins is ignored for majors, and for minors when Expo pins the minor (#39 to #42)", () => {
    const pinned = JSON.parse(repoFile('node_modules/expo/bundledNativeModules.json')) as Record<
      string,
      string
    >;
    const app = JSON.parse(repoFile('apps/mobile/package.json')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const rules =
      config().updates.find((update) => update['package-ecosystem'] === 'npm')?.ignore ?? [];
    const ignored = (name: string): Set<string> =>
      new Set(
        rules
          .filter((rule) => matchesGlob(name, rule['dependency-name']))
          .flatMap((rule) => rule['update-types'] ?? []),
      );
    const wanted: [string, string][] = [];
    for (const name of Object.keys({ ...app.dependencies, ...app.devDependencies })) {
      const range = pinned[name];
      if (range === undefined) continue;
      wanted.push([name, 'version-update:semver-major']);
      if (!range.startsWith('^')) wanted.push([name, 'version-update:semver-minor']);
    }
    // jest-expo 57 is built on Jest 29; Jest 30 comes with the SDK upgrade
    wanted.push(
      ['jest', 'version-update:semver-major'],
      ['@types/jest', 'version-update:semver-major'],
    );
    expect(wanted.length).toBeGreaterThan(10);
    expect(
      wanted.filter(([name, type]) => !ignored(name).has(type)).map((pair) => pair.join(' ')),
    ).toEqual([]);
  });

  it('leaves expo and every package Expo pins to `expo install --fix`, patches included (#45)', () => {
    const pinned = JSON.parse(repoFile('node_modules/expo/bundledNativeModules.json')) as Record<
      string,
      string
    >;
    const app = JSON.parse(repoFile('apps/mobile/package.json')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const rules =
      config().updates.find((update) => update['package-ecosystem'] === 'npm')?.ignore ?? [];
    const levels = ['major', 'minor', 'patch'].map((level) => `version-update:semver-${level}`);
    const names = ['expo', ...Object.keys({ ...app.dependencies, ...app.devDependencies })].filter(
      (name) => name === 'expo' || pinned[name] !== undefined,
    );
    const open = names.flatMap((name) => {
      const ignored = new Set(
        rules
          .filter((rule) => matchesGlob(name, rule['dependency-name']))
          .flatMap((rule) => rule['update-types'] ?? []),
      );
      // update-types only: an ignore rule without them, or with versions, would also stop security updates
      return levels.filter((level) => !ignored.has(level)).map((level) => `${name} ${level}`);
    });
    expect(names.length).toBeGreaterThan(10);
    expect(open).toEqual([]);
    expect(rules.every((rule) => (rule['update-types'] ?? []).length > 0)).toBe(true);
  });
});

describe('the B02c licence check and coverage floor', () => {
  const steps =
    (
      parse(repoFile('.github/workflows/pr-checks.yml')) as {
        jobs: Record<string, { steps: { run?: string }[] }>;
      }
    ).jobs['static']?.steps.map((step) => step.run ?? '') ?? [];
  const scripts = (path: string): Record<string, string> =>
    (JSON.parse(repoFile(path)) as { scripts: Record<string, string> }).scripts;

  it('runs the licence check in static and in pnpm verify (design 09 A3)', () => {
    expect(steps.some((run) => run.includes('node tools/checks/licences.ts'))).toBe(true);
    expect(scripts('package.json')['verify']).toContain('node tools/checks/licences.ts');
  });

  it('enforces 90 % of lines and branches in tools/ on every pnpm test (design 09 §4.12)', () => {
    expect(scripts('tools/package.json')['test']).toBe('vitest run --coverage');
    const coverage = config.test?.coverage as {
      provider?: string;
      thresholds?: { lines?: number; branches?: number };
    };
    expect(coverage.provider).toBe('v8');
    expect(coverage.thresholds?.lines).toBeGreaterThanOrEqual(90);
    expect(coverage.thresholds?.branches).toBeGreaterThanOrEqual(90);
  });

  it.each(['security/licence-exceptions.yaml', 'security/osi-licences.json'])(
    'labels %s security-critical, since an entry relaxes the gate',
    (path) => {
      const labeler = parse(repoFile('.github/labeler.yml')) as Record<
        string,
        { 'changed-files': { 'any-glob-to-any-file': string[] }[] }[]
      >;
      const globs = (labeler['security-critical'] ?? []).flatMap((rule) =>
        rule['changed-files'].flatMap((entry) => entry['any-glob-to-any-file']),
      );
      expect(globs.some((glob) => matchesGlob(path, glob))).toBe(true);
    },
  );

  it.each(PINNED)('pins the %s script %s, since CI runs it as a check', (path, name, body) => {
    expect(scripts(path)[name]).toBe(body);
  });

  // B01b review round 2: the list above must cover every script a workflow runs, and every script those
  // scripts run in turn (`pnpm <name>`, `pnpm -r … <name>`, `pnpm --filter <package> … <name>`).
  it('pins every package script that a workflow runs, directly or through another script', () => {
    const pinned = new Set(PINNED.map(([path, name]) => `${path} ${name}`));
    const missing = [...ciScripts()].filter((entry) => !pinned.has(entry));
    expect(missing).toEqual([]);
  });

  it('reads the pnpm forms the workflows and the scripts use', () => {
    expect(pnpmScripts('pnpm env:check\npnpm profile-guard\n')).toEqual([
      { name: 'env:check' },
      { name: 'profile-guard' },
    ]);
    expect(pnpmScripts('pnpm -r --if-present test')).toEqual([{ name: 'test', recursive: true }]);
    expect(pnpmScripts('pnpm --filter @cousj/console build && pnpm run lint')).toEqual([
      { name: 'build', filter: '@cousj/console' },
      { name: 'lint' },
    ]);
    expect(
      pnpmScripts('pnpm audit --audit-level high; pnpm exec supabase start; pnpm --version'),
    ).toEqual([]);
  });

  // B01b /code-review high: a composite action's steps run scripts too (`runs.steps[].run`).
  it('reads the run scripts of the composite actions as well as those of the workflows', () => {
    expect(ciRuns().some((run) => run.includes('corepack enable pnpm'))).toBe(true);
  });

  // B01b /code-review high: `-C <dir>` and `--dir <dir>` take a value, and any flag can be `--flag=value`.
  it('reads -C, --dir and the --flag=value forms', () => {
    expect(pnpmScripts('pnpm -C apps/console build')).toEqual([
      { name: 'build', dir: 'apps/console' },
    ]);
    expect(pnpmScripts('pnpm --dir apps/console run test')).toEqual([
      { name: 'test', dir: 'apps/console' },
    ]);
    expect(pnpmScripts('pnpm --dir=apps/console test')).toEqual([
      { name: 'test', dir: 'apps/console' },
    ]);
    expect(pnpmScripts('pnpm --filter=@cousj/console --reporter=silent build')).toEqual([
      { name: 'build', filter: '@cousj/console' },
    ]);
  });

  // B01b /code-review high: a path filter names a directory; a glob or a `...` selector is reported, not thrown.
  it('follows -C, --dir and path filters to that package.json', () => {
    for (const run of [
      'pnpm -C apps/console build',
      'pnpm --dir=apps/console build',
      'pnpm --filter ./apps/console build',
    ]) {
      expect([...ciScripts([run])], run).toEqual(['apps/console/package.json build']);
    }
  });

  it('reports a filter or a dir it cannot resolve, instead of throwing', () => {
    expect([
      ...ciScripts([
        'pnpm --filter @cousj/* test',
        'pnpm --filter @cousj/console... build',
        'pnpm --filter ./nowhere build',
        'pnpm -C nowhere build',
      ]),
    ]).toEqual([
      'unresolved filter @cousj/* (script test)',
      'unresolved filter @cousj/console... (script build)',
      'unresolved filter ./nowhere (script build)',
      'unresolved dir nowhere (script build)',
    ]);
  });
});

describe('the B03a db job, its static checks and the local stack', () => {
  const workflow = parse(repoFile('.github/workflows/pr-checks.yml')) as {
    jobs: Record<string, { steps: { run?: string }[]; 'timeout-minutes'?: number }>;
  };
  const runs = (job: string): string[] =>
    workflow.jobs[job]?.steps.map((step) => step.run ?? '') ?? [];
  const scripts = (JSON.parse(repoFile('package.json')) as { scripts: Record<string, string> })
    .scripts;

  it('runs the stack, the migrations, pgTAP, the SQL lint and splinter in order (design 09 §5.2)', () => {
    const db = runs('db');
    const order = [
      'pnpm exec supabase start -x vector,logflare,studio',
      'pnpm db:reset',
      'pnpm db:test',
      'pnpm db:lint',
      'pnpm db:advisors',
    ].map((command) => db.findIndex((run) => run.includes(command)));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(workflow.jobs['db']?.['timeout-minutes']).toBeLessThanOrEqual(25);
  });

  it.each([
    'node tools/checks/sql-conventions.ts',
    'node tools/checks/stack-parity.ts',
    'pnpm compose-guard',
    'pnpm images-arch',
  ])('runs %s in static', (command) => {
    expect(runs('static').some((run) => run.includes(command))).toBe(true);
  });

  it('has the commands of design 01 §5.2.5', () => {
    expect(scripts['dev:up']).toContain('supabase start -x vector,logflare');
    expect(scripts['dev:up']).toContain(
      'docker compose -f infra/compose/docker-compose.dev.yml up',
    );
    expect(scripts['dev:down']).toContain('supabase stop');
    expect(scripts['db:reset']).toBe('supabase db reset');
    expect(scripts['db:test']).toBe('node tools/ci/db-test.ts');
    // Our schemas only: PostGIS's own functions in extensions are third-party code (B03a, recorded).
    expect(scripts['db:lint']).toBe(
      'supabase db lint --schema public,private,svc,wallet --level warning --fail-on error',
    );
    expect(scripts['db:advisors']).toBe('node tools/checks/advisors.ts');
  });

  // B08a: GoTrue's global sign-up switch (GOTRUE_DISABLE_SIGNUP) also refuses a member's first sign-in through
  // the identity provider (`signup_disabled`, proved on the local stack in the B08a record), so it is on and
  // every other way in stays off: e-mail, phone, anonymous and manual linking (01 §6.2; 08 §5.3). Who may
  // create an account is the Before User Created hook's call (B09).
  it('leaves SSO the only way in through supabase/config.toml (design 09 B03, B08a; 01 §6.2)', () => {
    const sections = configSections();
    expect(sections.get('')?.get('project_id')).toBe('"cousj"');
    expect(sections.get('auth')?.get('enable_signup')).toBe('true');
    expect(sections.get('auth')?.get('enable_anonymous_sign_ins')).toBe('false');
    expect(sections.get('auth')?.get('enable_manual_linking')).toBe('false');
    expect(sections.get('auth.email')?.get('enable_signup')).toBe('false');
    expect(sections.get('auth.sms')?.get('enable_signup')).toBe('false');
    const providers = [...sections]
      .filter(
        ([name, values]) => name.startsWith('auth.external.') && values.get('enabled') === 'true',
      )
      .map(([name]) => name);
    expect(providers).toEqual(['auth.external.keycloak']);
  });

  it("points GoTrue's keycloak provider at the local realm usj-dev (01 §6.2, §8.2; B08a)", () => {
    const keycloak = configSections().get('auth.external.keycloak');
    expect(keycloak?.get('client_id')).toBe('"cousj-supabase"');
    // The realm's dev value, the one infra/compose/docker-compose.dev.yml gives Keycloak (01 §6.3).
    expect(keycloak?.get('secret')).toBe(`"${LOCAL_CLIENT_SECRET}"`);
    // The sign-in host comes from the environment (tools/dev/lan-env.ts, so that a phone can use the PC's LAN
    // name); its default and the CI step's values are the local realm's, pinned in tools/dev/lan-env.test.ts.
    expect(keycloak?.get('url')).toBe('"env(KEYCLOAK_ISSUER_URL)"');
    expect(keycloak?.get('redirect_uri')).toBe('"env(GOTRUE_CALLBACK_URL)"');
    expect(stackEnv(DEFAULT_LAN_IP).KEYCLOAK_ISSUER_URL).toBe(
      'http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev',
    );
    expect(stackEnv(DEFAULT_LAN_IP).GOTRUE_CALLBACK_URL).toBe(
      'http://api.127.0.0.1.sslip.io:54321/auth/v1/callback',
    );
    expect(repoFile('infra/compose/docker-compose.dev.yml')).toContain(
      `KEYCLOAK_SECRET: ${LOCAL_CLIENT_SECRET}`,
    );
  });

  // B08a review round 2: with the global switch on, a Web3 wallet, a third-party JWT issuer, a passkey or
  // Supabase's own OAuth server would each be a way in that is not the identity provider.
  it('keeps every other sign-in method off: Web3, third-party JWTs, passkeys, the OAuth server (B08a)', () => {
    const methods = /^auth\.(external|web3|third_party)\.|^auth\.(passkey|oauth_server)$/;
    const sections = [...configSections()];
    expect(sections.some(([name]) => name === 'auth.web3.solana')).toBe(true);
    const enabled = sections
      .filter(([name, values]) => methods.test(name) && values.get('enabled') === 'true')
      .map(([name]) => name);
    expect(enabled).toEqual(['auth.external.keycloak']);
  });

  it("allows the development build's redirect, exactly (08 §5.3; 05 §6.1 step 2)", () => {
    const urls = configSections().get('auth')?.get('additional_redirect_urls') ?? '';
    expect(urls).toContain('"cousj-dev://auth/callback"');
    expect(urls).not.toContain('*');
  });

  // B19 (24 Dec 2026): the console's sign-in only comes back to the console on a plain local stack when its
  // callback is on the list (06 §4.1); the cloud hosts keep their own list (infra/compose), not this file.
  it("allows the console's two local callbacks and nothing else new, exactly (06 §4.1)", () => {
    const urls = configSections().get('auth')?.get('additional_redirect_urls') ?? '';
    const list = [...urls.matchAll(/"([^"]*)"/g)].map((match) => match[1]);
    // The whole list, so a new entry (a wildcard, another host) turns this red and is a decision.
    expect([...list].sort()).toEqual(
      [
        'https://127.0.0.1:3000',
        'cousj-dev://auth/callback',
        'http://localhost:5173/auth/callback',
        'http://localhost:8088/auth/callback',
      ].sort(),
    );
  });

  it("turns on the authenticator-app factor on the local stack, so the console's /mfa can enrol (06 §4.2)", () => {
    const totp = configSections().get('auth.mfa.totp');
    expect(totp?.get('enroll_enabled')).toBe('true');
    expect(totp?.get('verify_enabled')).toBe('true');
    // Phone factors stay off: SMS is not a sign-in method here.
    const phone = configSections().get('auth.mfa.phone');
    expect(phone?.get('enroll_enabled')).toBe('false');
    expect(phone?.get('verify_enabled')).toBe('false');
  });
});

// C3 (Fri 27 Nov 2026): the idp job was folded into db. Thu 24 Dec 2026 (landing speed): a second job,
// integration, runs int:test and the canary beside db, on a stack and a Keycloak of its own.
describe('pr-checks.yml idp tests in db (B07, B08a; C3)', () => {
  const workflow = parse(repoFile('.github/workflows/pr-checks.yml')) as {
    jobs: Record<string, { steps: { run?: string }[] }>;
  };
  const steps = workflow.jobs['db']?.steps ?? [];
  const runs = steps.map((step) => step.run ?? '');

  it("starts the Supabase CLI stack, then Keycloak, before the sign-in tests: GoTrue's keycloak provider needs both", () => {
    const supabase = runs.findIndex((run) => run.includes('supabase start'));
    const keycloak = runs.findIndex((run) => run.includes('docker-compose.dev.yml up'));
    const tests = runs.findIndex((run) => run.includes('pnpm idp:test'));
    expect(supabase).toBeGreaterThan(-1);
    expect(keycloak).toBeGreaterThan(supabase);
    expect(tests).toBeGreaterThan(keycloak);
    // The command alone is not enough: the step must be able to fail the job.
    expect(steps[tests]?.run).toBe('pnpm idp:test');
    expect(steps[tests]).not.toHaveProperty('if');
    expect(steps[tests]).not.toHaveProperty('continue-on-error');
  });

  // Each job is its own machine with its own stack: a third starter is another stack's minutes for nothing.
  it('db and integration are the only jobs that start the Supabase stack', () => {
    const starters = Object.entries(workflow.jobs)
      .filter(([, job]) => job.steps.some((step) => (step.run ?? '').includes('supabase start')))
      .map(([name]) => name);
    expect(starters).toEqual(['db', 'integration']);
  });
});

describe('the B05a token gates (design 07 §3.1; 09 §5.2)', () => {
  const whole =
    (
      parse(repoFile('.github/workflows/pr-checks.yml')) as {
        jobs: Record<string, { steps: { run?: string }[] }>;
      }
    ).jobs['static']?.steps ?? [];
  const steps = whole.map((step) => step.run ?? '');
  const scripts = (JSON.parse(repoFile('package.json')) as { scripts: Record<string, string> })
    .scripts;

  it('has the three commands of 07 §3.1: the build, the drift check and the contrast test', () => {
    expect(scripts['tokens:build']).toBe('node packages/design-tokens/scripts/build.ts');
    expect(scripts['tokens:check']).toBe('node packages/design-tokens/scripts/build.ts --check');
    expect(scripts['tokens:test']).toBe('pnpm --filter @cousj/design-tokens test');
  });

  it('reaches the package through pnpm test, which the unit job and both verify commands run', () => {
    const tokens = JSON.parse(repoFile('packages/design-tokens/package.json')) as {
      name: string;
      scripts: Record<string, string>;
    };
    expect(tokens.name).toBe('@cousj/design-tokens');
    expect(tokens.scripts['test']).toBe('vitest run');
    expect(scripts['test']).toBe('pnpm -r --if-present test');
  });

  it('runs pnpm tokens:check in static, after stack-parity (design 09 §5.2)', () => {
    const parity = steps.findIndex((run) => run.includes('node tools/checks/stack-parity.ts'));
    const check = steps.findIndex((run) => run.includes('pnpm tokens:check'));
    expect(parity).toBeGreaterThanOrEqual(0);
    expect(check).toBeGreaterThan(parity);
  });

  // A step that mentions the command can still be unable to fail the job (review round 1 of B05a).
  it('runs it as a step that can fail the job: the command alone, no `if`, no continue-on-error', () => {
    const check = whole.filter((step) => (step.run ?? '').includes('tokens:check'));
    expect(check).toHaveLength(1);
    expect(check[0]?.run).toBe('pnpm tokens:check');
    expect(check[0]).not.toHaveProperty('if');
    expect(check[0]).not.toHaveProperty('continue-on-error');
  });

  it.each(['verify', 'verify:fast'])('runs pnpm tokens:check in pnpm %s', (script) => {
    expect(scripts[script]?.split(' && ')).toContain('pnpm tokens:check');
  });
});

describe('the B18 console build (design 06 §7.2, §7.3; 09 §5.2)', () => {
  const unit =
    (
      parse(repoFile('.github/workflows/pr-checks.yml')) as {
        jobs: Record<string, { steps: { run?: string; if?: string }[] }>;
      }
    ).jobs['unit']?.steps ?? [];
  const scripts = (JSON.parse(repoFile('package.json')) as { scripts: Record<string, string> })
    .scripts;
  const consolePkg = JSON.parse(repoFile('apps/console/package.json')) as {
    name: string;
    scripts: Record<string, string>;
  };

  it('builds with vite, then the nonce pipeline, then the two dist assertions (06 §7.2)', () => {
    expect(consolePkg.name).toBe('@cousj/console');
    expect(consolePkg.scripts['build']).toBe(
      'vite build && node scripts/inject-nonce.mjs && node scripts/check-dist.mjs',
    );
  });

  it('has console:dev and console:build at the root (09 §2.2)', () => {
    expect(scripts['console:dev']).toBe('pnpm --filter @cousj/console dev');
    expect(scripts['console:build']).toBe(
      'pnpm --filter @cousj/console build && node tools/checks/bundle-budget.ts console',
    );
  });

  it('runs the console unit tests with their coverage floor through pnpm test', () => {
    expect(consolePkg.scripts['test']).toBe('vitest run --coverage');
    expect(scripts['test']).toBe('pnpm -r --if-present test');
  });

  it('runs the console build in pnpm verify, after the app bundle', () => {
    const steps = scripts['verify']?.split(' && ') ?? [];
    expect(steps.indexOf('pnpm console:build')).toBeGreaterThan(
      steps.indexOf('pnpm mobile:bundle'),
    );
  });

  it('runs it in the unit job as a step that can fail: the command alone, no `if`', () => {
    const build = unit.filter((step) => (step.run ?? '').includes('console:build'));
    expect(build).toHaveLength(1);
    expect(build[0]?.run).toBe('pnpm console:build');
    expect(build[0]).not.toHaveProperty('if');
    expect(build[0]).not.toHaveProperty('continue-on-error');
  });

  it('type-checks the console in pnpm typecheck', () => {
    expect(scripts['typecheck']).toContain('tsc -p apps/console/tsconfig.json --noEmit');
  });
});

describe('the B10 persona matrix harness in CI (design 09 §4.3, §5.2; 08 §7.5, §7.6)', () => {
  const workflow = parse(repoFile('.github/workflows/pr-checks.yml')) as {
    jobs: Record<
      string,
      { steps: { run?: string }[]; needs?: string[]; 'timeout-minutes'?: number }
    >;
  };
  const runs = (job: string): string[] =>
    workflow.jobs[job]?.steps.map((step) => step.run ?? '') ?? [];
  const scripts = (JSON.parse(repoFile('package.json')) as { scripts: Record<string, string> })
    .scripts;
  const order = (job: string, commands: string[]): number[] =>
    commands.map((command) => runs(job).findIndex((run) => run.includes(command)));

  it('db: the staging-style check after the reset, then the stale check, pgTAP and coverage, in order', () => {
    const at = order('db', [
      'pnpm db:reset',
      'node security/config-check.ts --db',
      'pnpm rls:gen --check',
      'pnpm db:test',
      'node security/config-check.ts --db',
      'node security/matrix-coverage.ts',
    ]);
    expect(at.every((index) => index >= 0)).toBe(true);
    expect(at.slice(0, 4)).toEqual([...at.slice(0, 4)].sort((a, b) => a - b));
    expect(at[5]).toBeGreaterThan(at[3] ?? Infinity);
    // config-check runs twice: before any test (a staging-style database) and after the run.
    expect(
      runs('db').filter((run) => run.includes('node security/config-check.ts --db')),
    ).toHaveLength(2);
  });

  // C3: the canary runs after the integration suite, on the database that suite wrote to, as pnpm verify runs it.
  // Thu 24 Dec 2026: both are in the integration job, so its pgTAP run still proves the files pass on such a database.
  it('canary: the stack, the migrations, the integration suite, then the canary script; ci-ok needs it', () => {
    const at = order('integration', [
      'pnpm exec supabase start -x vector,logflare,studio',
      'pnpm db:reset',
      'pnpm int:test',
      'node tools/security/canary.ts',
    ]);
    expect(at.every((index) => index >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const step = workflow.jobs['integration']?.steps[at[3] ?? -1];
    expect(step?.run).toBe('node tools/security/canary.ts');
    expect(step).not.toHaveProperty('if');
    expect(step).not.toHaveProperty('continue-on-error');
    expect(workflow.jobs['ci-ok']?.needs).toContain('integration');
    expect(workflow.jobs['integration']?.['timeout-minutes']).toBeLessThanOrEqual(25);
  });

  it('static: the RPC coverage check and the static config check, with no database', () => {
    expect(runs('static').some((run) => run.includes('node tools/checks/rpc-coverage.ts'))).toBe(
      true,
    );
    expect(runs('static').some((run) => run === 'node security/config-check.ts')).toBe(true);
  });

  it('has pnpm rls:gen, and pnpm verify runs the same checks as the db job', () => {
    expect(scripts['rls:gen']).toBe('node security/rls-gen.ts');
    const steps = scripts['verify']?.split(' && ') ?? [];
    for (const command of [
      'node tools/checks/rpc-coverage.ts',
      'node security/config-check.ts --db',
      'pnpm rls:gen --check',
      'node security/matrix-coverage.ts',
    ]) {
      expect(steps, command).toContain(command);
    }
    expect(steps.indexOf('node security/matrix-coverage.ts')).toBeGreaterThan(
      steps.indexOf('pnpm db:test'),
    );
  });

  // Pass 2, F6: ci-ok needs db, which runs the canary, so pnpm verify (the whole required suite, locally) runs it too.
  it('pnpm verify runs the canary after the main pgTAP run, as CI does', () => {
    const steps = scripts['verify']?.split(' && ') ?? [];
    expect(steps).toContain('node tools/security/canary.ts');
    expect(steps.indexOf('node tools/security/canary.ts')).toBeGreaterThan(
      steps.indexOf('pnpm db:test'),
    );
  });

  // Pass 2, F9: the harness's generator, coverage, config and canary code stays security-critical.
  it.each([
    'security/rls-gen.ts',
    'security/matrix-coverage.ts',
    'security/config-check.ts',
    'tools/security/rls-gen.ts',
    'tools/security/matrix.ts',
    'tools/security/canary.ts',
    'tools/security/db.ts',
    // B16b: units that run as root on the host.
    'infra/systemd/cousj-backup.service',
  ])('labels %s security-critical (.github/labeler.yml)', (path) => {
    const labeler = parse(repoFile('.github/labeler.yml')) as Record<
      string,
      { 'changed-files': { 'any-glob-to-any-file': string[] }[] }[]
    >;
    const globs = (labeler['security-critical'] ?? []).flatMap((rule) =>
      rule['changed-files'].flatMap((entry) => entry['any-glob-to-any-file']),
    );
    expect(globs.some((glob) => matchesGlob(path, glob))).toBe(true);
  });
});

describe('the B11c inventory, types and ERD checks in CI (design 09 §2.3, §5.2, §9.3; 02 §11)', () => {
  const workflow = parse(repoFile('.github/workflows/pr-checks.yml')) as {
    jobs: Record<string, { steps: Record<string, unknown>[] }>;
  };
  const runs = (job: string): string[] =>
    workflow.jobs[job]?.steps.map((step) => (typeof step['run'] === 'string' ? step['run'] : '')) ??
    [];
  const scripts = (JSON.parse(repoFile('package.json')) as { scripts: Record<string, string> })
    .scripts;
  const commands = [
    'node security/inventory-check.ts',
    'pnpm db:types --check',
    'node tools/docs/erd.ts --check',
  ];

  it('db: runs the inventory check, the types drift and the ERD drift after the migrations', () => {
    const reset = runs('db').findIndex((run) => run.includes('pnpm db:reset'));
    const coverage = runs('db').findIndex((run) =>
      run.includes('node security/matrix-coverage.ts'),
    );
    for (const command of commands) {
      const at = runs('db').findIndex((run) => run.includes(command));
      expect(at, command).toBeGreaterThan(reset);
      expect(at, command).toBeGreaterThan(coverage);
    }
  });

  it('pnpm verify runs the same three checks after pgTAP', () => {
    const steps = scripts['verify']?.split(' && ') ?? [];
    for (const command of commands) {
      expect(steps, command).toContain(command);
      expect(steps.indexOf(command), command).toBeGreaterThan(steps.indexOf('pnpm db:test'));
    }
  });

  it.each([
    'security/inventory-check.ts',
    'tools/security/inventory-check.ts',
    'tools/db/types.ts',
    // B22 (Wed 23 Dec 2026): the ERD check is a db job gate of the same step as the types check, and moving an
    // inventory entry from P to R drops its retention-job need, so a change to either takes the security review.
    'tools/docs/erd.ts',
    'docs/data-inventory.yaml',
  ])('labels %s security-critical (.github/labeler.yml)', (path) => {
    const labeler = parse(repoFile('.github/labeler.yml')) as Record<
      string,
      { 'changed-files': { 'any-glob-to-any-file': string[] }[] }[]
    >;
    const globs = (labeler['security-critical'] ?? []).flatMap((rule) =>
      rule['changed-files'].flatMap((entry) => entry['any-glob-to-any-file']),
    );
    expect(globs.some((glob) => matchesGlob(path, glob))).toBe(true);
  });
});

describe('the B12 integration suite in CI (design 09 §4.4, §5.2; 01 §12)', () => {
  const workflow = parse(repoFile('.github/workflows/pr-checks.yml')) as {
    jobs: Record<string, { steps: { run?: string }[] }>;
  };
  const runs = (job: string): string[] =>
    workflow.jobs[job]?.steps.map((step) => step.run ?? '') ?? [];
  const scripts = (JSON.parse(repoFile('package.json')) as { scripts: Record<string, string> })
    .scripts;
  const at = (command: string): number =>
    runs('integration').findIndex((run) => run.includes(command));

  it('integration: starts Keycloak after the migrations, then runs pnpm int:test as a step that can fail', () => {
    const keycloak = at(
      'docker compose -f infra/compose/docker-compose.dev.yml up -d --wait keycloak',
    );
    expect(keycloak).toBeGreaterThan(at('pnpm db:reset'));
    expect(at('pnpm int:test')).toBeGreaterThan(keycloak);
    expect(runs('integration')[at('pnpm int:test')]).toBe('pnpm int:test');
  });

  // Round 1 of the B12 review: the command alone is not enough, the step must be able to fail the job.
  it('integration: the int:test step has no `if` and no continue-on-error', () => {
    const step = workflow.jobs['integration']?.steps[at('pnpm int:test')];
    expect(step?.['run']).toBe('pnpm int:test');
    expect(step).not.toHaveProperty('if');
    expect(step).not.toHaveProperty('continue-on-error');
  });

  it('pnpm verify runs pnpm int:test after pgTAP', () => {
    const steps = scripts['verify']?.split(' && ') ?? [];
    expect(steps).toContain('pnpm int:test');
    expect(steps.indexOf('pnpm int:test')).toBeGreaterThan(steps.indexOf('pnpm db:test'));
  });

  it('sets the Realtime tenant in pnpm dev:up and in the suite setup (01 §12: private channels only)', () => {
    expect(scripts['dev:up']?.split(' && ')).toContain('node tools/realtime/tenant.ts');
    expect(repoFile('tools/vitest.int.setup.ts')).toContain("'realtime/tenant.ts'");
    expect(repoFile('tools/vitest.int.config.ts')).toContain(
      "globalSetup: ['vitest.int.setup.ts']",
    );
  });

  it.each([
    'tools/realtime/tenant.ts',
    'tools/realtime/user-topic.int.test.ts',
    'tools/push/push-token.int.test.ts',
    'tools/vitest.int.setup.ts',
    'tools/vitest.int.config.ts',
    'infra/realtime/tenant.json',
    'packages/api-client/src/realtime.test.ts',
    'packages/api-client/index.ts',
  ])('labels %s security-critical (.github/labeler.yml)', (path) => {
    const labeler = parse(repoFile('.github/labeler.yml')) as Record<
      string,
      { 'changed-files': { 'any-glob-to-any-file': string[] }[] }[]
    >;
    const globs = (labeler['security-critical'] ?? []).flatMap((rule) =>
      rule['changed-files'].flatMap((entry) => entry['any-glob-to-any-file']),
    );
    expect(globs.some((glob) => matchesGlob(path, glob))).toBe(true);
  });
});

// Issue #100: the CI Realtime flake left no Realtime log to read, since the stack runs without vector and
// logflare. A stack job that fails prints the Realtime container's log, and only then: the step can neither mask a
// failure nor run on a green job.
describe("a job with the stack prints Realtime's log when it fails (issue #100)", () => {
  const workflow = parse(repoFile('.github/workflows/pr-checks.yml')) as {
    jobs: Record<string, { steps: Record<string, unknown>[] }>;
  };
  const stepsOf = (job: string): Record<string, unknown>[] => workflow.jobs[job]?.steps ?? [];
  // By name (C3): the Keycloak and GoTrue log step, folded in from the idp job, also runs `docker logs`.
  const named = (job: string, name: string): number =>
    stepsOf(job).findIndex((step) => step['name'] === name);
  const projectId = configSections().get('')?.get('project_id');
  const onlyOnFailure = (step: Record<string, unknown> | undefined): void => {
    expect(step?.['if']).toBe('failure() || cancelled()');
    expect(step).not.toHaveProperty('continue-on-error');
    expect(step).not.toHaveProperty('env');
    expect(step).not.toHaveProperty('uses');
  };

  // Round 2 of the review: a job that reaches its timeout-minutes is cancelled, not failed, and some synchronous
  // calls of the suite (globalSetup's scripts, the CLI status read) have no bound of their own.
  it.each(['db', 'integration'])(
    "%s: names the CLI's Realtime container, last, and only when the job failed or was cancelled",
    (job) => {
      expect(projectId).toBe('"cousj"');
      const logs = named(job, 'Realtime logs');
      expect(logs).toBe(stepsOf(job).length - 1);
      expect(stepsOf(job)[logs]?.['run']).toBe('docker logs --timestamps supabase_realtime_cousj');
      onlyOnFailure(stepsOf(job)[logs]);
    },
  );

  // C3: the idp job's log step moved with its tests, under the same rules as the Realtime one. Both jobs run
  // Keycloak sign-ins.
  it.each([
    ['db', 'pnpm idp:test'],
    ['integration', 'pnpm int:test'],
  ])('%s: prints the Keycloak and GoTrue logs the same way, after %s', (job, command) => {
    const kcLogs = named(job, 'Keycloak and GoTrue logs');
    const suite = stepsOf(job).findIndex((step) => step['run'] === command);
    expect(suite).toBeGreaterThanOrEqual(0);
    expect(kcLogs).toBeGreaterThan(suite);
    expect(kcLogs).toBeLessThan(named(job, 'Realtime logs'));
    expect(stepsOf(job)[kcLogs]?.['run']).toBe(
      'docker compose -f infra/compose/docker-compose.dev.yml logs keycloak\ndocker logs supabase_auth_cousj\n',
    );
    onlyOnFailure(stepsOf(job)[kcLogs]);
  });
});

describe('the B13b Edge Functions in CI (design 09 §2, §5.2, §5.11; 01 §4 rows 16 and 18)', () => {
  const workflow = parse(repoFile('.github/workflows/pr-checks.yml')) as {
    jobs: Record<string, { steps: { run?: string }[] }>;
  };
  const steps = workflow.jobs['db']?.steps ?? [];
  const at = (command: string): number => steps.findIndex((step) => step.run === command);
  const scripts = (JSON.parse(repoFile('package.json')) as { scripts: Record<string, string> })
    .scripts;
  const sections = configSections();

  it('db: installs the pinned Deno first, then runs functions:test after the types', () => {
    expect(at('node tools/ci/fetch-tool.ts deno')).toBeGreaterThanOrEqual(0);
    expect(at('node tools/ci/fetch-tool.ts deno')).toBeLessThan(at('pnpm functions:test'));
    expect(at('pnpm functions:test')).toBeGreaterThan(at('pnpm db:types --check'));
    const step = steps[at('pnpm functions:test')];
    expect(step).not.toHaveProperty('if');
    expect(step).not.toHaveProperty('continue-on-error');
  });

  it('pnpm verify runs pnpm functions:test after the types drift and before int:test', () => {
    const verify = scripts['verify']?.split(' && ') ?? [];
    expect(verify.indexOf('pnpm functions:test')).toBeGreaterThan(
      verify.indexOf('pnpm db:types --check'),
    );
    expect(verify.indexOf('pnpm functions:test')).toBeLessThan(verify.indexOf('pnpm int:test'));
  });

  it('pins Deno 2.1.4, the edge runtime’s, for the Linux runner and the Windows PC', () => {
    const deno = (
      JSON.parse(repoFile('tools/ci/versions.json')) as {
        binaries: Record<
          string,
          { version: string; licence: string; assets: Record<string, { archive: string }> }
        >;
      }
    ).binaries['deno'];
    expect(deno?.version).toBe('2.1.4');
    expect(deno?.licence).toBe('MIT');
    expect(Object.keys(deno?.assets ?? {}).sort()).toEqual(['linux-x64', 'win32-x64']);
    expect(Object.values(deno?.assets ?? {}).map((asset) => asset.archive)).toEqual(['zip', 'zip']);
  });

  it('exposes svc to PostgREST, and the push functions take the signed header, not a user JWT', () => {
    expect(sections.get('api')?.get('schemas')).toBe('["public", "graphql_public", "svc"]');
    for (const name of [
      'notify-dispatch',
      'push-receipts',
      'export-sweep',
      'fuel-price-fetch',
      'media-sweep',
    ]) {
      expect(sections.get(`functions.${name}`)?.get('verify_jwt')).toBe('false');
    }
    const secrets = sections.get('edge_runtime.secrets');
    for (const name of ['INTERNAL_FUNCTIONS_SECRET', 'EXPO_PUSH_URL', 'EXPO_ACCESS_TOKEN']) {
      expect(secrets?.get(name)).toBe(`"env(${name})"`);
    }
  });

  it.each([
    'supabase/functions/notify-dispatch/index.ts',
    'supabase/functions/fuel-price-fetch/index.ts',
    'supabase/functions/_shared/internal-auth.ts',
    'packages/push/src/expo.ts',
    'packages/push/src/fake-expo-server.ts',
    'tools/push/dispatch.int.test.ts',
    'tools/ci/functions-test.ts',
  ])('labels %s security-critical (.github/labeler.yml)', (path) => {
    const labeler = parse(repoFile('.github/labeler.yml')) as Record<
      string,
      { 'changed-files': { 'any-glob-to-any-file': string[] }[] }[]
    >;
    const globs = (labeler['security-critical'] ?? []).flatMap((rule) =>
      rule['changed-files'].flatMap((entry) => entry['any-glob-to-any-file']),
    );
    expect(globs.some((glob) => matchesGlob(path, glob))).toBe(true);
  });
});

// B01b flaky lane (#100): on this PC, with other work running, the packages' test suites started together by
// `pnpm test` ran short of memory, and Vitest refused the console's workers after its fixed 60 s start limit.
// The hook runs the same checks with one package at a time. CI's unit job is unchanged: it runs `pnpm test` on a
// runner that does nothing else.
describe('the pre-push hook', () => {
  // A git hook runs these tests with GIT_DIR, GIT_INDEX_FILE and the like set for the real repo; the throwaway
  // repos below must not inherit them, or git acts on the real repo instead.
  const saved: Record<string, string | undefined> = {};
  beforeAll(() => {
    for (const key of Object.keys(process.env).filter((k) => k.startsWith('GIT_'))) {
      saved[key] = process.env[key];
      Reflect.deleteProperty(process.env, key);
    }
  });
  afterAll(() => {
    Object.assign(process.env, saved);
  });
  const lines = repoFile('.githooks/pre-push').trimEnd().split('\n');

  it('runs pnpm verify:fast, one workspace package at a time, when the scope is not narrower', () => {
    expect(lines).toContain('    pnpm_config_workspace_concurrency=1 pnpm verify:fast');
  });

  it('skips lint, typecheck and tests for a documentation-only push and says so in one line', () => {
    const hook = lines.join('\n');
    expect(hook).toContain('node tools/checks/push-scope.ts "$base"');
    expect(hook).toContain(
      'pre-push: documentation only, so lint, typecheck and the tests of the apps and other packages are skipped',
    );
  });

  it('runs the tests of the changed packages only, with lint and typecheck as ever', () => {
    const hook = lines.join('\n');
    expect(hook).toContain(
      "pnpm lint && pnpm typecheck && pnpm --filter '...[$base]' --filter '!cousj' --filter ./tools --filter @cousj/design-tokens --if-present test",
    );
  });

  it('leaves out the root package, whose test script runs every suite', () => {
    const root = JSON.parse(repoFile('package.json')) as { name: string };
    expect(root.name).toBe('cousj');
    expect(lines.join('\n')).toContain(`--filter '!${root.name}'`);
  });

  it('still runs the tools and design-tokens tests for a documentation-only push (they read live .md files)', () => {
    expect(lines.join('\n')).toContain(
      'pnpm --filter ./tools --filter @cousj/design-tokens --if-present test && $rest',
    );
    const named = (dir: string): string =>
      (JSON.parse(repoFile(`${dir}/package.json`)) as { name: string }).name;
    expect(named('tools')).toBe('@cousj/tools');
    expect(named('packages/design-tokens')).toBe('@cousj/design-tokens');
  });

  it('falls back to every check when one push updates refs with different bases', () => {
    const hook = lines.join('\n');
    expect(hook).toContain('mixed=1');
    expect(hook).toContain('if [ "$mixed" -eq 0 ] && [ -n "$base" ] &&');
  });

  // Runs the real hook in a throwaway repo with a stub `pnpm` that logs its arguments.
  const git = (cwd: string, ...args: string[]): string =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@example.com',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd, encoding: 'utf8' },
    ).trim();
  const zero = '0'.repeat(40);
  const runHook = (
    setup: (dir: string, commit: (file: string) => string, base: string) => string,
    // Git exports GIT_DIR to a hook when the push comes from a linked worktree.
    hookEnv: (dir: string) => Record<string, string> = () => ({}),
  ): { status: number; log: string[]; gitDirs: string[] } => {
    const dir = mkdtempSync(join(tmpdir(), 'pre-push-'));
    try {
      git(dir, 'init', '-q');
      mkdirSync(join(dir, 'tools/checks/lib'), { recursive: true });
      for (const f of ['push-scope.ts', 'lib/repo.ts']) {
        copyFileSync(
          fileURLToPath(new URL(`../checks/${f}`, import.meta.url)),
          join(dir, 'tools/checks', f),
        );
      }
      writeFileSync(join(dir, '.gitignore'), 'bin/\nlog.txt\nenv.txt\n');
      git(dir, 'add', '-A');
      git(dir, 'commit', '-q', '-m', 'base');
      const base = git(dir, 'rev-parse', 'HEAD');
      mkdirSync(join(dir, 'bin'));
      writeFileSync(
        join(dir, 'bin/pnpm'),
        '#!/bin/sh\necho "$*" >> "$STUB_LOG"\necho "${GIT_DIR-unset}" >> "$STUB_ENV"\n',
      );
      chmodSync(join(dir, 'bin/pnpm'), 0o755);
      const commit = (file: string): string => {
        mkdirSync(join(dir, file, '..'), { recursive: true });
        writeFileSync(join(dir, file), `${file}\n${String(Math.random())}\n`);
        git(dir, 'add', '-A');
        git(dir, 'commit', '-q', '-m', file);
        return git(dir, 'rev-parse', 'HEAD');
      };
      const input = setup(dir, commit, base);
      const hook = fileURLToPath(new URL('../../.githooks/pre-push', import.meta.url));
      const logFile = join(dir, 'log.txt');
      writeFileSync(logFile, '');
      const envFile = join(dir, 'env.txt');
      writeFileSync(envFile, '');
      let status = 0;
      try {
        execFileSync('sh', [hook, 'origin', 'url'], {
          cwd: dir,
          input,
          stdio: ['pipe', 'pipe', 'pipe'],
          env: {
            ...process.env,
            PATH: `${join(dir, 'bin')}${delimiter}${process.env['PATH'] ?? ''}`,
            STUB_LOG: logFile,
            STUB_ENV: envFile,
            ...hookEnv(dir),
          },
        });
      } catch (error) {
        status = (error as { status: number }).status;
      }
      const lines = (file: string): string[] =>
        readFileSync(file, 'utf8').split('\n').filter(Boolean);
      return { status, log: lines(logFile), gitDirs: lines(envFile) };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const withOrigin = (dir: string, base: string): void => {
    git(dir, 'update-ref', 'refs/remotes/origin/main', base);
  };

  it("runs the checks without the hook's GIT_DIR, so a test's git cannot reach the real repo", () => {
    const { status, gitDirs } = runHook(
      (dir, commit, base) => {
        withOrigin(dir, base);
        return `refs/heads/b ${commit('README.md')} refs/heads/b ${zero}\n`;
      },
      (dir) => ({ GIT_DIR: join(dir, '.git') }),
    );
    expect(status).toBe(0);
    expect(gitDirs.length).toBeGreaterThan(0);
    expect(new Set(gitDirs)).toEqual(new Set(['unset']));
  });

  it('runs, for a documentation-only push, the tools and design-tokens tests and no lint', () => {
    const { status, log } = runHook((dir, commit, base) => {
      withOrigin(dir, base);
      return `refs/heads/b ${commit('README.md')} refs/heads/b ${zero}\n`;
    });
    expect(status).toBe(0);
    expect(log).toEqual([
      '--filter ./tools --filter @cousj/design-tokens --if-present test',
      'docs:check',
      'env:check',
      'profile-guard',
      'tokens:check',
      'i18n:check',
      'migrations-order',
    ]);
  }, 30_000);

  it('runs lint, typecheck and the changed packages tests for a package-only push', () => {
    const { status, log } = runHook((dir, commit, base) => {
      withOrigin(dir, base);
      return `refs/heads/b ${commit('apps/mobile/src/a.ts')} refs/heads/b ${zero}\n`;
    });
    expect(status).toBe(0);
    expect(log).toEqual([
      'lint',
      'typecheck',
      expect.stringMatching(
        /^--filter \.\.\.\[[0-9a-f]{40}\] --filter !cousj --filter \.\/tools --filter @cousj\/design-tokens --if-present test$/,
      ),
      'docs:check',
      'env:check',
      'profile-guard',
      'tokens:check',
      'i18n:check',
      'migrations-order',
    ]);
  }, 30_000);

  it('runs verify:fast when a gate file changed, even if the pushed push-scope.ts says docs', () => {
    const { status, log } = runHook((dir, commit, base) => {
      withOrigin(dir, base);
      // The pushed copy is rigged to answer docs: the hook itself must not trust it for gate files.
      writeFileSync(join(dir, 'tools/checks/push-scope.ts'), "console.log('docs');\n");
      return `refs/heads/b ${commit('README.md')} refs/heads/b ${zero}\n`;
    });
    expect(status).toBe(0);
    expect(log).toEqual(['verify:fast']);
  }, 30_000);

  it('runs verify:fast when one push updates refs with different bases', () => {
    const { status, log } = runHook((dir, commit, base) => {
      withOrigin(dir, base);
      const first = commit('README.md');
      const head = commit('docs/a.md');
      return `refs/heads/a ${head} refs/heads/a ${zero}\nrefs/heads/b ${head} refs/heads/b ${first}\n`;
    });
    expect(status).toBe(0);
    expect(log).toEqual(['verify:fast']);
  }, 30_000);

  it('runs verify:fast when origin/main is missing', () => {
    const { status, log } = runHook(
      (_dir, commit) => `refs/heads/b ${commit('README.md')} refs/heads/b ${zero}\n`,
    );
    expect(status).toBe(0);
    expect(log).toEqual(['verify:fast']);
  }, 30_000);

  it('refuses a push to main and a tag push', () => {
    for (const ref of ['refs/heads/main', 'refs/tags/x']) {
      const { status, log } = runHook(
        (_dir, commit) => `refs/heads/b ${commit('README.md')} ${ref} ${zero}\n`,
      );
      expect(status).toBe(1);
      expect(log).toEqual([]);
    }
  }, 30_000);

  it('keeps every guard: the main and tag block, the secrets scan and the profile, tokens and i18n checks', () => {
    const hook = lines.join('\n');
    expect(hook).toContain('refs/heads/main)');
    expect(hook).toContain('refs/tags/*)');
    expect(hook).toContain(
      'pnpm profile-guard && pnpm tokens:check && pnpm i18n:check && pnpm migrations-order',
    );
    expect(
      (JSON.parse(repoFile('package.json')) as { scripts: Record<string, string> }).scripts[
        'verify:fast'
      ],
    ).toContain('pnpm profile-guard');
  });
});

// B02a local-ci: Semgrep (#76, #80), osv-scanner (#69) and the PR title (#94) turned pull requests red after
// they were opened, because only the static job ran them. pnpm verify now runs them in the static job's order.
describe('pnpm verify runs the checks that were CI only (B02a local-ci)', () => {
  const steps =
    (
      parse(repoFile('.github/workflows/pr-checks.yml')) as {
        jobs: Record<string, { steps: { run?: string }[] }>;
      }
    ).jobs['static']?.steps.map((step) => step.run ?? '') ?? [];
  const verify =
    (JSON.parse(repoFile('package.json')) as { scripts: Record<string, string> }).scripts[
      'verify'
    ]?.split(' && ') ?? [];
  const at = (command: string): number => verify.indexOf(command);

  it('checks the would-be PR title and the branch commits after typecheck, before docs:check', () => {
    expect(at('node tools/ci/pr-title.ts --local')).toBeGreaterThan(at('pnpm typecheck'));
    expect(at('node tools/ci/pr-title.ts --local')).toBeLessThan(at('pnpm docs:check'));
    expect(at('pnpm typecheck')).toBeGreaterThanOrEqual(0);
  });

  it('runs Semgrep, then osv-scanner, after gitleaks and before pnpm audit, as static does', () => {
    expect(at('node tools/ci/semgrep.ts')).toBeGreaterThan(
      at('node tools/checks/gitleaks-branch.ts'),
    );
    expect(at('node tools/ci/osv.ts')).toBeGreaterThan(at('node tools/ci/semgrep.ts'));
    expect(at('pnpm audit --audit-level high')).toBeGreaterThan(at('node tools/ci/osv.ts'));
    expect(at('node tools/checks/gitleaks-branch.ts')).toBeGreaterThanOrEqual(0);
  });

  it('leaves the static job its scanners, by the same scripts', () => {
    expect(steps).toContain('node tools/ci/semgrep.ts');
    expect(steps).toContain('node tools/ci/osv.ts');
  });

  // CI minutes (Wed 9 Dec 2026): the title check moved from static to ci-ok, which runs on every event, so an
  // edit of the title is checked without the heavy jobs.
  it('checks the live title and number in ci-ok, never with --local, and no more in static', () => {
    const ciOk =
      (
        parse(repoFile('.github/workflows/pr-checks.yml')) as {
          jobs: Record<string, { steps: { run?: string }[] }>;
        }
      ).jobs['ci-ok']?.steps.map((step) => step.run ?? '') ?? [];
    const title = ciOk.find((run) => run.includes('node tools/ci/pr-title.ts')) ?? '';
    expect(title).toContain('PR_TITLE="$(gh pr view');
    expect(title).not.toContain('--local');
    expect(steps.some((run) => run.includes('node tools/ci/pr-title.ts'))).toBe(false);
  });
});

// Wed 16 Dec 2026 (the merge queue): on a merge group, github.event.pull_request is empty and github.sha is the
// merge group's head, so gitleaks' fallback range was empty and scanned nothing. It reads the merge group's parent
// and head: the PR's own change on top of everything ahead of it in the queue.
describe("gitleaks in static scans a merge group's own commits", () => {
  const steps =
    (
      parse(repoFile('.github/workflows/pr-checks.yml')) as {
        jobs: Record<string, { steps: { run?: string; env?: Record<string, string> }[] }>;
      }
    ).jobs['static']?.steps ?? [];

  it('passes the PR range, else the merge group range, else the run commit (the nightly: empty)', () => {
    const step = steps.filter((s) =>
      (s.run ?? '').includes('node tools/checks/gitleaks-branch.ts'),
    );
    expect(step).toHaveLength(1);
    expect(step[0]?.run).toBe('node tools/checks/gitleaks-branch.ts "$BASE_SHA" "$HEAD_SHA"');
    expect(step[0]?.env).toEqual({
      BASE_SHA:
        '${{ github.event.pull_request.base.sha || github.event.merge_group.base_sha || github.sha }}',
      HEAD_SHA:
        '${{ github.event.pull_request.head.sha || github.event.merge_group.head_sha || github.sha }}',
    });
  });
});

// The audit of Mon 23 Nov 2026 (M8, INFRA-7): design 09 §5.2 names tools/checks/migrations-immutable.ts in static,
// after no-skipped-tests and before the licence check, and 09 §6.2 says a merged migration file never changes.
describe('the migrations-immutable check in static and pnpm verify (design 09 §5.2, §6.2)', () => {
  const whole =
    (
      parse(repoFile('.github/workflows/pr-checks.yml')) as {
        jobs: Record<string, { steps: Record<string, unknown>[] }>;
      }
    ).jobs['static']?.steps ?? [];
  const runs = whole.map((step) => (typeof step['run'] === 'string' ? step['run'] : ''));
  const at = (command: string): number => runs.findIndex((run) => run.includes(command));
  const verify =
    (JSON.parse(repoFile('package.json')) as { scripts: Record<string, string> }).scripts[
      'verify'
    ]?.split(' && ') ?? [];

  it.each([
    ['after', 'node tools/checks/no-skipped-tests.ts'],
    ['before', 'node tools/checks/licences.ts'],
    ['before', 'node tools/checks/gitleaks-branch.ts'],
  ])('static: runs it %s %s', (side, command) => {
    const check = at('node tools/checks/migrations-immutable.ts');
    expect(check).toBeGreaterThanOrEqual(0);
    expect(at(command)).toBeGreaterThanOrEqual(0);
    if (side === 'after') expect(check).toBeGreaterThan(at(command));
    else expect(check).toBeLessThan(at(command));
  });

  // Round 1 review: the base is the base branch as the full-history checkout fetched it (refs/remotes/origin/*), not
  // the event's base.sha, a snapshot that can predate a migration the head already holds.
  // Wed 16 Dec 2026 (the merge queue): a merge group's base is its parent commit, merge_group.base_sha (main with
  // every PR ahead of it in the queue), never a snapshot; github.base_ref is empty there, and the run's own ref is
  // the merge group's branch, which would compare the head with itself.
  it('static: a step that can fail, with the base branch as fetched (a merge group: its parent) and the head SHA through env', () => {
    const steps = whole.filter((_step, index) =>
      (runs[index] ?? '').includes('migrations-immutable'),
    );
    expect(steps).toHaveLength(1);
    expect(steps[0]?.['run']).toBe('node tools/checks/migrations-immutable.ts "$BASE" "$HEAD_SHA"');
    // Wed 9 Dec 2026: on the nightly's call (no pull request), the run's branch (main on the schedule) against itself, an empty range.
    expect(steps[0]?.['env']).toEqual({
      BASE: "${{ github.event.merge_group.base_sha || format('refs/remotes/origin/{0}', github.base_ref || github.ref_name) }}",
      HEAD_SHA:
        '${{ github.event.pull_request.head.sha || github.event.merge_group.head_sha || github.sha }}',
    });
    expect(steps[0]).not.toHaveProperty('if');
    expect(steps[0]).not.toHaveProperty('continue-on-error');
  });

  // Round 2 review: git reads a short name as refs/tags/<name>, then refs/heads/<name>, before refs/remotes/<name>,
  // so a tag or a branch named origin/<base> (the full-history checkout fetches every tag) would shadow the base.
  it('static: names the base by its full refname, which no tag or branch can shadow', () => {
    const step = whole.find((_step, index) => (runs[index] ?? '').includes('migrations-immutable'));
    const base = (step?.['env'] as Record<string, string> | undefined)?.['BASE'] ?? '';
    expect(base).toContain("format('refs/remotes/origin/{0}', ");
    expect(base).not.toContain("'origin/");
  });

  it('pnpm verify: with no argument, the base is the full refname refs/remotes/origin/main', () => {
    const tool = repoFile('tools/checks/migrations-immutable.ts');
    expect(tool).toContain("export const DEFAULT_BASE = 'refs/remotes/origin/main';");
    expect(tool).toContain('checkMigrations(repoRoot, base ?? DEFAULT_BASE, head)');
    expect(tool).not.toContain("'origin/main'");
  });

  it("static: never takes the base from the event's base.sha", () => {
    const step = whole.find((_step, index) => (runs[index] ?? '').includes('migrations-immutable'));
    expect(step).toBeDefined();
    expect(JSON.stringify(step)).not.toContain('pull_request.base.sha');
  });

  it('static: checks out the full history, which the merge base needs', () => {
    const checkout = whole.find(
      (step) => typeof step['uses'] === 'string' && step['uses'].startsWith('actions/checkout@'),
    );
    expect((checkout?.['with'] as Record<string, unknown> | undefined)?.['fetch-depth']).toBe(0);
  });

  // With no argument: the merge base with origin/main, and the index and the working tree.
  it.each([
    ['after', 'node tools/checks/no-skipped-tests.ts'],
    ['before', 'node tools/checks/gitleaks-branch.ts'],
  ])('pnpm verify: runs it with no argument, %s %s', (side, command) => {
    const check = verify.indexOf('node tools/checks/migrations-immutable.ts');
    expect(check).toBeGreaterThanOrEqual(0);
    expect(verify.indexOf(command)).toBeGreaterThanOrEqual(0);
    if (side === 'after') expect(check).toBeGreaterThan(verify.indexOf(command));
    else expect(check).toBeLessThan(verify.indexOf(command));
  });

  it.each(['tools/checks/migrations-immutable.ts', 'tools/checks/migrations-immutable.test.ts'])(
    'labels %s security-critical (.github/labeler.yml)',
    (path) => {
      const labeler = parse(repoFile('.github/labeler.yml')) as Record<
        string,
        { 'changed-files': { 'any-glob-to-any-file': string[] }[] }[]
      >;
      const globs = (labeler['security-critical'] ?? []).flatMap((rule) =>
        rule['changed-files'].flatMap((entry) => entry['any-glob-to-any-file']),
      );
      expect(globs.some((glob) => matchesGlob(path, glob))).toBe(true);
    },
  );
});

// Tue 15 Dec 2026 (the migration-order check): two files with one migration version, or a new file older than a merged
// one, are skipped or refused by `supabase db push`. The check runs in static, pnpm verify, pnpm verify:fast and the
// pre-push hook, and a change to it is security-critical like migrations-immutable.
describe('the migrations-order check in static, pnpm verify and pnpm verify:fast', () => {
  const whole =
    (
      parse(repoFile('.github/workflows/pr-checks.yml')) as {
        jobs: Record<string, { steps: Record<string, unknown>[] }>;
      }
    ).jobs['static']?.steps ?? [];
  const runs = whole.map((step) => (typeof step['run'] === 'string' ? step['run'] : ''));
  const scripts = (JSON.parse(repoFile('package.json')) as { scripts: Record<string, string> })
    .scripts;
  const verify = scripts['verify']?.split(' && ') ?? [];

  // Wed 16 Dec 2026 (the merge queue): a merge group's base is its parent, so a version that a PR ahead of it in
  // the queue already took (or passed) fails here, before either lands.
  it('static: one step that can fail, with the base branch as fetched (a merge group: its parent) and the head SHA through env', () => {
    const steps = whole.filter((_step, index) => (runs[index] ?? '').includes('migrations-order'));
    expect(steps).toHaveLength(1);
    expect(steps[0]?.['run']).toBe('node tools/checks/migrations-order.ts "$BASE" "$HEAD_SHA"');
    expect(steps[0]?.['env']).toEqual({
      BASE: "${{ github.event.merge_group.base_sha || format('refs/remotes/origin/{0}', github.base_ref || github.ref_name) }}",
      HEAD_SHA:
        '${{ github.event.pull_request.head.sha || github.event.merge_group.head_sha || github.sha }}',
    });
    expect(steps[0]).not.toHaveProperty('if');
    expect(steps[0]).not.toHaveProperty('continue-on-error');
  });

  it('static: runs right after migrations-immutable', () => {
    const immutable = runs.findIndex((run) => run.includes('migrations-immutable'));
    const order = runs.findIndex((run) => run.includes('migrations-order'));
    expect(immutable).toBeGreaterThanOrEqual(0);
    expect(order).toBe(immutable + 1);
  });

  it('pnpm verify and pnpm verify:fast run it with no argument', () => {
    expect(verify).toContain('node tools/checks/migrations-order.ts');
    expect(verify.indexOf('node tools/checks/migrations-order.ts')).toBe(
      verify.indexOf('node tools/checks/migrations-immutable.ts') + 1,
    );
    expect(scripts['verify:fast']?.split(' && ')).toContain('pnpm migrations-order');
  });

  it('names the base by its full refname by default, which no tag or branch can shadow', () => {
    const tool = repoFile('tools/checks/migrations-order.ts');
    expect(tool).toContain('checkOrder(repoRoot, base ?? DEFAULT_BASE, head)');
    expect(tool).not.toContain("'origin/main'");
  });

  it.each(['tools/checks/migrations-order.ts', 'tools/checks/migrations-order.test.ts'])(
    'labels %s security-critical (.github/labeler.yml)',
    (path) => {
      const labeler = parse(repoFile('.github/labeler.yml')) as Record<
        string,
        { 'changed-files': { 'any-glob-to-any-file': string[] }[] }[]
      >;
      const globs = (labeler['security-critical'] ?? []).flatMap((rule) =>
        rule['changed-files'].flatMap((entry) => entry['any-glob-to-any-file']),
      );
      expect(globs.some((glob) => matchesGlob(path, glob))).toBe(true);
    },
  );
});

// B08b: @cousj/schemas parses what the server sends back (the public config, an RPC's error, the sign-in
// callback URL), so a change to it is security-critical, and its 90 % floor runs on every `pnpm test`.
describe('the B08b schemas package', () => {
  it.each([
    'packages/schemas/index.ts',
    'packages/schemas/package.json',
    'packages/schemas/src/auth-callback.ts',
    'packages/schemas/src/rpc-error.ts',
    'packages/schemas/src/public-config.test.ts',
  ])('labels %s security-critical (.github/labeler.yml)', (path) => {
    const labeler = parse(repoFile('.github/labeler.yml')) as Record<
      string,
      { 'changed-files': { 'any-glob-to-any-file': string[] }[] }[]
    >;
    const globs = (labeler['security-critical'] ?? []).flatMap((rule) =>
      rule['changed-files'].flatMap((entry) => entry['any-glob-to-any-file']),
    );
    expect(globs.some((glob) => matchesGlob(path, glob))).toBe(true);
  });

  it('enforces 90 % of lines and branches in packages/schemas on every pnpm test (design 09 §4.12)', () => {
    const scripts = (
      JSON.parse(repoFile('packages/schemas/package.json')) as {
        scripts: Record<string, string>;
      }
    ).scripts;
    expect(scripts['test']).toBe('vitest run --coverage');
    const vitest = repoFile('packages/schemas/vitest.config.ts');
    expect(vitest).toContain("provider: 'v8'");
    expect(vitest).toContain('thresholds: { lines: 90, branches: 90 }');
  });
});

// Wed 9 Dec 2026: the student turned off "require branches to be up to date" on main's ruleset, so a BEHIND pull
// request with ci-ok green merges without a new run. Two pull requests can each be green on an older main and break
// main together. The compensating guard: the nightly calls pr-checks.yml itself, so static, unit and db run on main
// from the one definition (each night that main moved since the last green run: the gate, tools/ci/nightly-gate.ts),
// and a red nightly on main stops the line like a P0 (CLAUDE.md, "Stop when").
describe('the nightly runs the pull request suite on main (branches need not be up to date)', () => {
  type Job = {
    uses?: string;
    if?: string;
    needs?: string | string[];
    with?: unknown;
    secrets?: unknown;
    outputs?: Record<string, string>;
    permissions?: Record<string, string>;
    steps?: {
      id?: string;
      uses?: string;
      run?: string;
      with?: Record<string, unknown>;
      env?: Record<string, string>;
    }[];
  };
  const nightly = parse(repoFile('.github/workflows/nightly.yml')) as {
    on: { schedule?: { cron: string }[]; workflow_dispatch?: unknown };
    jobs: Record<string, Job>;
  };
  const prChecks = parse(repoFile('.github/workflows/pr-checks.yml')) as {
    on: Record<string, unknown>;
    jobs: Record<string, Job>;
  };
  const callers = (file: string): string[] =>
    Object.entries(
      (parse(repoFile(`.github/workflows/${file}`)) as { jobs: Record<string, Job> }).jobs,
    )
      .filter(([, job]) => (job.uses ?? '').includes('pr-checks.yml'))
      .map(([name]) => `${file}:${name}`);

  it('runs every night at 00:00 UTC on main, and on a manual dispatch', () => {
    expect(nightly.on.schedule).toEqual([{ cron: '0 0 * * *' }]);
    expect(nightly.on).toHaveProperty('workflow_dispatch');
  });

  // The lighter option (Wed 9 Dec 2026): the call runs unless the gate says no (tools/ci/nightly-gate.ts). Under
  // `!cancelled()` a crash of the gate still runs the suite (fail open); only an explicit run=false skips it.
  it('calls pr-checks.yml from this repository, with no input and no secret, after the gate and on its word', () => {
    const suite = nightly.jobs['pr-suite'];
    expect(suite?.uses).toBe('./.github/workflows/pr-checks.yml');
    expect(suite).not.toHaveProperty('with');
    expect(suite).not.toHaveProperty('secrets');
    expect(suite?.needs).toBe('gate');
    expect(suite?.if).toBe("${{ !cancelled() && needs.gate.outputs.run != 'false' }}");
  });

  // The gate: main moved since the last green pr-suite run, or a manual dispatch, or an API error (fail open).
  it('the gate decides in tools/ci/nightly-gate.ts, on the event, the commit of main and this run', () => {
    const gate = nightly.jobs['gate'];
    expect(gate?.needs).toBeUndefined();
    expect(gate?.if).toBeUndefined();
    expect(gate?.outputs).toEqual({
      run: '${{ steps.decide.outputs.run }}',
      api: '${{ steps.api.outputs.level }}',
    });
    const steps = gate?.steps ?? [];
    const decide = steps.find((step) => step.id === 'decide');
    expect(decide?.run).toBe('node tools/ci/nightly-gate.ts');
    expect(decide?.env).toEqual({
      EVENT: '${{ github.event_name }}',
      HEAD_SHA: '${{ github.sha }}',
      RUN_ID: '${{ github.run_id }}',
      GH_TOKEN: '${{ github.token }}',
      GH_REPO: '${{ github.repository }}',
    });
    // No continue-on-error: a crash of the gate turns the nightly red rather than passing quietly.
    expect(decide).not.toHaveProperty('continue-on-error');
  });

  it('gives the gate only reads: the checkout of its script and the runs of this repository', () => {
    expect(nightly.jobs['gate']?.permissions).toEqual({ contents: 'read', actions: 'read' });
  });

  it('runs the gate on Node from .nvmrc with no install: its script imports node: modules only', () => {
    const steps = nightly.jobs['gate']?.steps ?? [];
    expect(steps.some((step) => (step.run ?? '').includes('pnpm'))).toBe(false);
    const checkout = steps.find((step) => (step.uses ?? '').startsWith('actions/checkout@'));
    expect(checkout?.with).toEqual({ 'persist-credentials': false });
    const node = steps.find((step) => (step.uses ?? '').startsWith('actions/setup-node@'));
    expect(node?.with).toEqual({ 'node-version-file': '.nvmrc' });
    const imports = [
      ...repoFile('tools/ci/nightly-gate.ts').matchAll(/^import .* from '([^']+)';$/gm),
    ].map((match) => match[1] ?? '');
    expect(imports.filter((from) => !from.startsWith('node:'))).toEqual([]);
  });

  // A called workflow's jobs get no more than the caller grants: ci-ok asks for these two reads, and GitHub refuses
  // to start the call when they are missing, even though ci-ok is skipped there.
  it('grants the call only the read permissions that pr-checks.yml asks for', () => {
    expect(nightly.jobs['pr-suite']?.permissions).toEqual({
      contents: 'read',
      'pull-requests': 'read',
      actions: 'read',
    });
  });

  // Wed 16 Dec 2026: and merge groups (the merge queue), which pass no input or secret either.
  it('pr-checks.yml can be called: pull requests, merge groups and workflow_call, nothing else, with no input or secret', () => {
    expect(Object.keys(prChecks.on).sort()).toEqual([
      'merge_group',
      'pull_request',
      'workflow_call',
    ]);
    expect(prChecks.on['workflow_call'] ?? null).toBeNull();
  });

  // B21: the Android flows each night (design 09 §5.3, §5.6). Off until the student sets the variable
  // ANDROID_NIGHTLY, once runs by hand have passed on API 34 and 36: a red scheduled run on main stops the line.
  it('runs the Android flows only when the variable is on and the gate says to run', () => {
    const android = nightly.jobs['android-e2e'];
    expect(android?.uses).toBe('./.github/workflows/android-e2e.yml');
    expect(android?.needs).toBe('gate');
    expect(android?.if).toBe(
      "${{ !cancelled() && vars.ANDROID_NIGHTLY == 'on' && needs.gate.outputs.run != 'false' }}",
    );
    expect(android?.with).toEqual({
      suite: 'core',
      'api-level': "${{ needs.gate.outputs.api || '34' }}",
    });
    expect(android?.permissions).toEqual({ contents: 'read' });
    expect(android).not.toHaveProperty('secrets');
  });

  it('runs them on API 34 on odd days of the month and API 36 on even ones', () => {
    const api = nightly.jobs['gate']?.steps?.find((step) => step.id === 'api');
    expect(api?.run?.trim()).toBe(
      [
        'case "$(date -u +%d)" in',
        '  *[13579]) echo "level=34" >> "$GITHUB_OUTPUT" ;;',
        '  *) echo "level=36" >> "$GITHUB_OUTPUT" ;;',
        'esac',
      ].join('\n'),
    );
  });

  // actionlint 1.7.12 refuses zizmor's `$/` form in a reusable workflow call, so the calls keep `./` with one
  // inline ignore of self-repository each, on those lines only (nightly's two and weekly's): no other zizmor finding may
  // be silenced in .github.
  it('silences zizmor only as self-repository on the three call lines (nightly, weekly), and nowhere else in .github', () => {
    const found: string[] = [];
    const visit = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) visit(path);
        else
          for (const line of readFileSync(path, 'utf8').split(/\r?\n/))
            if (line.includes('zizmor: ignore')) found.push(`${entry.name}: ${line.trim()}`);
      }
    };
    visit(fileURLToPath(new URL('../../.github/', import.meta.url)));
    // Review round 1: a zizmor config file could ignore audits without any inline comment.
    for (const config of ['zizmor.yml', 'zizmor.yaml', '.github/zizmor.yml', '.github/zizmor.yaml'])
      expect(existsSync(fileURLToPath(new URL(`../../${config}`, import.meta.url))), config).toBe(
        false,
      );
    // B06 adds the weekly run's call of ios-sim.yml: the same line, the same reason, one more place.
    expect(found).toEqual([
      'nightly.yml: uses: ./.github/workflows/pr-checks.yml # zizmor: ignore[self-repository]',
      'nightly.yml: uses: ./.github/workflows/android-e2e.yml # zizmor: ignore[self-repository]',
      'weekly.yml: uses: ./.github/workflows/ios-sim.yml # zizmor: ignore[self-repository]',
      // B21 adds the weekly run's call of android-e2e.yml: the same line, the same reason.
      'weekly.yml: uses: ./.github/workflows/android-e2e.yml # zizmor: ignore[self-repository]',
    ]);
  });

  it('the nightly is the only caller of pr-checks.yml', () => {
    const dir = fileURLToPath(new URL('../../.github/workflows/', import.meta.url));
    const files = readdirSync(dir).filter((file) => /\.ya?ml$/.test(file));
    expect(files.flatMap(callers)).toEqual(['nightly.yml:pr-suite']);
  });

  it('static, unit and db run on the call: their condition is true for any event but a pull request', () => {
    for (const name of ['static', 'unit', 'db']) {
      expect(prChecks.jobs[name]?.if ?? '', name).toMatch(
        /^github\.event_name != 'pull_request' \|\| \(/,
      );
    }
  });

  it('the PR-range gitleaks scans an empty range on the call; the nightly scans the whole history', () => {
    const step = (prChecks.jobs['static']?.steps ?? []).find((s) =>
      (s.run ?? '').startsWith('node tools/checks/gitleaks-branch.ts'),
    );
    expect(step?.env).toEqual({
      BASE_SHA:
        '${{ github.event.pull_request.base.sha || github.event.merge_group.base_sha || github.sha }}',
      HEAD_SHA:
        '${{ github.event.pull_request.head.sha || github.event.merge_group.head_sha || github.sha }}',
    });
    const deep = (nightly.jobs['security-deep']?.steps ?? []).map((s) => s.run ?? '');
    expect(deep.some((run) => run.startsWith('gitleaks git ') && run.includes('--all'))).toBe(true);
  });
});

// Thu 17 Dec 2026 (B18b part 3c): the console's Playwright run (`pnpm e2e:console`, part 3b) runs in CI as the last
// steps of `db`, which already holds the one local stack (09 §5.2): Chromium on a pull request or a merge group, all
// three browsers on the nightly's call. The browsers are cached like Gradle's and Jest's: every run restores, only a
// run on main saves (the guard of 'CI caches' above).
describe('pr-checks.yml console-e2e in db (B18b part 3c; 09 §5.2)', () => {
  type Step = {
    name?: string;
    id?: string;
    uses?: string;
    if?: string;
    run?: string;
    env?: Record<string, string>;
    'continue-on-error'?: boolean;
    with?: Record<string, unknown>;
  };
  const steps =
    (
      parse(repoFile('.github/workflows/pr-checks.yml')) as {
        jobs: Record<string, { steps: Step[] }>;
      }
    ).jobs['db']?.steps ?? [];
  const at = (match: (step: Step) => boolean): number => steps.findIndex(match);
  const run = at((step) => step.run === 'pnpm e2e:console');
  const install = at((step) => (step.run ?? '').includes('playwright install'));
  // The browsers' cache by its path: db holds another cache besides (splinter.sql, B03a, Sat 26 Dec 2026).
  const BROWSER_CACHE = '~/.cache/ms-playwright';
  const restore = at(
    (step) => step.with?.['path'] === BROWSER_CACHE && /restore@/.test(step.uses ?? ''),
  );
  const save = at((step) => step.with?.['path'] === BROWSER_CACHE && /save@/.test(step.uses ?? ''));
  const BROWSERS =
    "${{ (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && " +
    "'chromium,firefox,webkit' || 'chromium' }}";

  it('runs `pnpm e2e:console` after the sign-in tests, as a step that can fail the job', () => {
    expect(run).toBeGreaterThan(at((step) => step.run === 'pnpm idp:test'));
    expect(steps[run]).not.toHaveProperty('if');
    expect(steps[run]).not.toHaveProperty('continue-on-error');
  });

  // B46: the seeded sign-in specs (apps/console/e2e-stack).
  it('loads the demo seed and runs the seeded specs after it, as a step that can fail the job', () => {
    const seeded = at((step) => (step.run ?? '').includes('playwright.stack.config.ts'));
    expect(seeded).toBeGreaterThan(run);
    expect(steps[seeded]?.run).toBe(
      'pnpm demo:reset --target local\npnpm e2e:console -- --config playwright.stack.config.ts\n',
    );
    // Pinned whole: a stray variable (BASH_ENV, CONSOLE_E2E_URL) can silence the step.
    expect(steps[seeded]?.env).toEqual({
      KEYCLOAK_ISSUER_URL: 'http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev',
      GOTRUE_CALLBACK_URL: 'http://api.127.0.0.1.sslip.io:54321/auth/v1/callback',
    });
    expect(steps[seeded]).not.toHaveProperty('if');
    expect(steps[seeded]).not.toHaveProperty('shell');
    expect(steps[seeded]).not.toHaveProperty('continue-on-error');
  });

  it('runs Chromium on a pull request and a merge group, and all three browsers on the nightly', () => {
    expect(steps[run]?.env).toEqual({ CONSOLE_E2E_BROWSERS: BROWSERS });
    expect(steps[install]?.env).toEqual({ CONSOLE_E2E_BROWSERS: BROWSERS });
  });

  it("installs the console's pinned Playwright browsers with their system packages, before the run", () => {
    expect(install).toBeGreaterThan(-1);
    expect(install).toBeLessThan(run);
    expect(steps[install]?.run).toContain(
      'pnpm --filter @cousj/console exec playwright install --with-deps',
    );
    expect(steps[install]).not.toHaveProperty('continue-on-error');
  });

  it("restores the browsers' cache before the install on one exact key that every event reads", () => {
    expect(restore).toBeGreaterThan(-1);
    expect(restore).toBeLessThan(install);
    const cache = steps[restore];
    expect(cache?.with?.['path']).toBe('~/.cache/ms-playwright');
    expect(cache?.with?.['key']).toBe(
      "playwright-${{ runner.os }}-${{ hashFiles('pnpm-lock.yaml') }}",
    );
    expect(cache?.with).not.toHaveProperty('restore-keys');
  });

  it('saves the browsers only after the run passed, on main (the generic guard test checks the guard)', () => {
    expect(save).toBeGreaterThan(run);
    expect(steps[save]?.with?.['path']).toBe('~/.cache/ms-playwright');
  });

  // Thu 24 Dec 2026: a slow package mirror took 13 of the job's 25 minutes downloading Playwright's font packages,
  // so the .deb files are cached too. apt downloads none that it finds in its archives folder.
  const APT = '~/.cache/playwright-apt';
  const aptRestore = at((step) => step.with?.['path'] === APT && /restore@/.test(step.uses ?? ''));
  const aptSave = at((step) => step.with?.['path'] === APT && /save@/.test(step.uses ?? ''));

  it("restores the system packages' cache before the install, on an exact key", () => {
    expect(aptRestore).toBeGreaterThan(-1);
    expect(aptRestore).toBeLessThan(install);
    expect(steps[aptRestore]?.with?.['key']).toBe(
      "playwright-apt-${{ runner.os }}-${{ hashFiles('pnpm-lock.yaml') }}",
    );
    expect(steps[aptRestore]?.with).not.toHaveProperty('restore-keys');
  });

  it("offers apt the cached packages before the install and keeps what it used, so apt's own folder is cached", () => {
    const lines = (steps[install]?.run ?? '').split('\n').map((line) => line.trim());
    const where = (text: string): number => lines.findIndex((line) => line.startsWith(text));
    const clean = where('sudo apt-get clean');
    const offer = where('sudo cp ~/.cache/playwright-apt/*.deb /var/cache/apt/archives/');
    const installs = where('pnpm --filter @cousj/console exec playwright install --with-deps');
    const keep = where("find /var/cache/apt/archives -maxdepth 1 -name '*.deb'");
    expect(clean).toBeGreaterThan(-1);
    expect(offer).toBeGreaterThan(clean);
    expect(installs).toBeGreaterThan(offer);
    expect(keep).toBeGreaterThan(installs);
    // The cache is a help: an empty one must not fail the step. The install itself must still be able to.
    expect(lines[offer]).toContain('|| true');
    expect(lines[installs]).not.toContain('||');
  });

  it('saves the system packages after the run passed, on main', () => {
    expect(aptSave).toBeGreaterThan(run);
  });

  it('has no other cache step in db than these three pairs, and the jobs are these', () => {
    const cached = (kind: string) =>
      steps
        .filter((step) => (step.uses ?? '').startsWith(`actions/cache/${kind}@`))
        .map((step) => step.with?.['path']);
    expect(steps.filter((step) => (step.uses ?? '').startsWith('actions/cache')).length).toBe(6);
    expect(cached('restore')).toEqual([
      'node_modules/.cache/splinter',
      '~/.cache/ms-playwright',
      '~/.cache/playwright-apt',
    ]);
    expect(cached('save')).toEqual([
      'node_modules/.cache/splinter',
      '~/.cache/ms-playwright',
      '~/.cache/playwright-apt',
    ]);
    const jobs = (
      parse(repoFile('.github/workflows/pr-checks.yml')) as {
        jobs: Record<string, { needs?: string[] }>;
      }
    ).jobs;
    expect(Object.keys(jobs).sort()).toEqual(['ci-ok', 'db', 'integration', 'static', 'unit']);
  });
});

describe('every workflow keeps the hardening of 08 §18.2 and 09 §5.1 (B06)', () => {
  const dir = fileURLToPath(new URL('../../.github/workflows/', import.meta.url));
  const files = readdirSync(dir).filter((file) => /\.ya?ml$/.test(file));

  it('reads the B06 lane among them', () => {
    expect(files).toContain('ios-sim.yml');
  });

  it.each(files)('%s: contents read at the top, pinned actions, no stored credentials', (file) => {
    const text = repoFile(`.github/workflows/${file}`);
    const workflow = parse(text) as {
      on?: Record<string, unknown>;
      permissions?: Record<string, string>;
      jobs: Record<string, { steps?: { uses?: string; with?: Record<string, unknown> }[] }>;
    };
    // `{}` (no permission at all, land.yml) is stricter than contents: read, so it passes too.
    expect([{ contents: 'read' }, {}]).toContainEqual(workflow.permissions);
    expect(Object.keys(workflow.on ?? {})).not.toContain('pull_request_target');
    for (const line of text.split(/\r?\n/)) {
      const uses = /^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/.exec(line);
      if (!uses || /^(?:\$|\.)\//.test(uses[1] ?? '')) continue;
      expect(uses[1], line).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
      expect(uses[2], line).toMatch(/^\s+# v\d/);
    }
    for (const job of Object.values(workflow.jobs)) {
      for (const step of job.steps ?? []) {
        if (step.uses?.startsWith('actions/checkout@')) {
          expect(step.with?.['persist-credentials']).toBe(false);
        }
      }
    }
  });
});

describe('the B06 iOS simulator lane (design 09 §5.1, §5.5; ADR 0003)', () => {
  interface Step {
    uses?: string;
    run?: string;
    env?: Record<string, string>;
    with?: Record<string, unknown>;
  }
  interface Job {
    if?: string;
    environment?: string;
    permissions?: Record<string, string>;
    steps?: Step[];
    uses?: string;
    with?: Record<string, string>;
    secrets?: Record<string, string>;
  }
  interface Lane {
    on: Record<string, { inputs?: Record<string, { default?: string }>; types?: string[] } | null>;
    jobs: Record<string, Job>;
  }
  const lane = (): Lane => parse(repoFile('.github/workflows/ios-sim.yml')) as Lane;

  it('starts by hand (branch, suite), from another workflow, and on the ios-lane label', () => {
    const { on, jobs } = lane();
    expect(Object.keys(on).sort()).toEqual(['pull_request', 'workflow_call', 'workflow_dispatch']);
    for (const event of ['workflow_dispatch', 'workflow_call']) {
      expect(Object.keys(on[event]?.inputs ?? {}).sort()).toEqual(['branch', 'suite']);
      expect(on[event]?.inputs?.['suite']?.default).toBe('ios-evidence');
    }
    expect(on['pull_request']?.types).toEqual(['labeled', 'synchronize', 'reopened']);
    expect(jobs['trigger']?.if).toContain("github.event.label.name == 'ios-lane'");
    expect(jobs['trigger']?.if).toContain(
      "contains(github.event.pull_request.labels.*.name, 'ios-lane')",
    );
  });

  it('has one job, trigger, with read-only contents, in the ios-lane environment (08 P1.8)', () => {
    const { jobs } = lane();
    expect(Object.keys(jobs)).toEqual(['trigger']);
    expect(jobs['trigger']?.permissions).toEqual({ contents: 'read' });
    expect(jobs['trigger']?.environment).toBe('ios-lane');
  });

  it('calls the Codemagic API through the tested script, the token only in its env', () => {
    const steps = lane().jobs['trigger']?.steps ?? [];
    const call = steps.filter((step) => step.run?.includes('node tools/ci/codemagic-trigger.ts'));
    expect(call).toHaveLength(1);
    expect(call[0]?.env?.['CODEMAGIC_API_TOKEN']).toBe('${{ secrets.CODEMAGIC_API_TOKEN }}');
    expect(call[0]?.env?.['CODEMAGIC_APP_ID']).toBe('${{ vars.CODEMAGIC_APP_ID }}');
    for (const step of steps) {
      // No expression inside a script (template injection), and nothing that echoes or traces a value.
      expect(step.run ?? '').not.toContain('${{');
      expect(step.run ?? '').not.toMatch(/echo|printenv|set -x|\benv\b/);
    }
    const secretSteps = steps.filter((step) =>
      Object.values(step.env ?? {}).some((value) => value.includes('secrets.')),
    );
    expect(secretSteps).toEqual(call);
  });

  it('gates on exactly the ios-lane label and always runs by hand or weekly (B06 review R1-1)', () => {
    // Pinned whole: `||` for the label's `&&` would start Codemagic on any label (the 250 free minutes),
    // and `==` for `!=` on the event name would skip the weekly and manual runs.
    expect(lane().jobs['trigger']?.if).toBe(
      "github.event_name != 'pull_request' || " +
        "(github.event.action == 'labeled' && github.event.label.name == 'ios-lane') || " +
        "(github.event.action != 'labeled' && contains(github.event.pull_request.labels.*.name, 'ios-lane'))",
    );
  });

  it("sends the PR's head branch (never <n>/merge) or the input branch and suite (B06 review R1-1)", () => {
    const steps = lane().jobs['trigger']?.steps ?? [];
    const call = steps.find((step) => step.run?.includes('node tools/ci/codemagic-trigger.ts'));
    expect(call?.env?.['BRANCH']).toBe(
      "${{ github.event_name == 'pull_request' && github.head_ref || inputs.branch }}",
    );
    expect(call?.env?.['SUITE']).toBe(
      "${{ github.event_name == 'pull_request' && 'ios-evidence' || inputs.suite }}",
    );
  });

  it('is called by the weekly run for main with the ios-evidence suite (09 §5.4)', () => {
    const weekly = parse(repoFile('.github/workflows/weekly.yml')) as { jobs: Record<string, Job> };
    const job = weekly.jobs['ios-sim'];
    expect(job?.uses).toBe('./.github/workflows/ios-sim.yml');
    expect(job?.with).toEqual({ branch: 'main', suite: 'ios-evidence' });
    expect(job?.permissions).toEqual({ contents: 'read' });
    expect(job?.secrets).toEqual({ CODEMAGIC_API_TOKEN: '${{ secrets.CODEMAGIC_API_TOKEN }}' });
  });

  it('labels codemagic.yaml security-critical: it runs CI code on a Codemagic machine', () => {
    const labeler = parse(repoFile('.github/labeler.yml')) as Record<
      string,
      { 'changed-files': { 'any-glob-to-any-file': string[] }[] }[]
    >;
    const globs = (labeler['security-critical'] ?? []).flatMap((rule) =>
      rule['changed-files'].flatMap((entry) => entry['any-glob-to-any-file']),
    );
    expect(globs.some((glob) => matchesGlob('codemagic.yaml', glob))).toBe(true);
  });
});

describe('codemagic.yaml, the workflow ios-sim-lane (design 09 §5.5; ADR 0003)', () => {
  interface Codemagic {
    workflows: Record<
      string,
      {
        instance_type?: string;
        max_build_duration?: number;
        environment?: {
          xcode?: unknown;
          node?: unknown;
          groups?: string[];
          vars?: Record<string, string>;
        };
        triggering?: { events?: unknown[] };
        scripts?: { name: string; script: string }[];
        artifacts?: string[];
      }
    >;
  }
  const codemagic = (): Codemagic => parse(repoFile('codemagic.yaml')) as Codemagic;
  const workflow = () => codemagic().workflows['ios-sim-lane'];

  // Two workflows since the signed-in suite (B06): each is held to the same machine, cap and no-push rule.
  it('has two workflows, each on the M2 Mac mini, within 60 minutes, never started by a push', () => {
    expect(Object.keys(codemagic().workflows)).toEqual(['ios-sim-lane', 'ios-sim-signed-in']);
    for (const each of Object.values(codemagic().workflows)) {
      expect(each.instance_type).toBe('mac_mini_m2');
      expect(each.max_build_duration).toBeLessThanOrEqual(60);
      expect(each.triggering?.events).toEqual([]);
      expect(String(each.environment?.xcode)).toBe('26.6');
      expect(String(each.environment?.node)).toBe('24');
    }
    expect(workflow()?.environment?.vars).toMatchObject({ APP_ENV: 'e2e', SUITE: 'ios-evidence' });
    // The signed-in run is the staging app: staging allows its sign-in callback.
    expect(codemagic().workflows['ios-sim-signed-in']?.environment?.vars).toMatchObject({
      APP_ENV: 'staging',
      SUITE: 'ios-signed-in',
    });
  });

  // 09 §5.5: the staging values come from the student's Codemagic group. None is written here: a value in
  // `vars` could override the group's (Codemagic documents no order between the two).
  it('reads the app values from the ios_lane group, and writes none of them', () => {
    expect(workflow()?.environment?.groups).toEqual(['ios_lane']);
    const names = Object.keys(workflow()?.environment?.vars ?? {});
    expect(names.filter((name) => name.startsWith('EXPO_PUBLIC_'))).toEqual([]);
  });

  it('stops before the install when a value the app needs is missing: free minutes are few', () => {
    const scripts = (workflow()?.scripts ?? []).map((script) => script.script);
    const check = scripts.findIndex((script) =>
      ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'].every((name) =>
        script.includes(`: "\${${name}:?`),
      ),
    );
    const install = scripts.findIndex((script) => script.includes('pnpm install'));
    expect(check).toBeGreaterThanOrEqual(0);
    expect(check).toBeLessThan(install);
  });

  it('selects Xcode 26.6 and asserts it before anything else (BUILD-STEPS B06)', () => {
    expect(String(workflow()?.environment?.xcode)).toBe('26.6');
    expect(String(workflow()?.environment?.node)).toBe('24');
    expect(workflow()?.scripts?.[0]?.script.trim()).toBe(
      'node tools/ci/ios-sim-run.ts --check-xcode 26.6',
    );
  });

  it('prebuilds the e2e profile, builds for the simulator unsigned, then boots, tests and records', () => {
    const scripts = (workflow()?.scripts ?? []).map((script) => script.script);
    const prebuild = scripts.findIndex((script) =>
      script.includes('node tools/expo.ts e2e prebuild -p ios --clean'),
    );
    const build = scripts.findIndex((script) => script.includes('-sdk iphonesimulator'));
    const run = scripts.findIndex((script) =>
      script.includes('node tools/ci/ios-sim-run.ts --app'),
    );
    expect(prebuild).toBeGreaterThan(0);
    expect(build).toBeGreaterThan(prebuild);
    expect(run).toBeGreaterThan(build);
    expect(scripts[build]).toContain('CODE_SIGNING_ALLOWED=NO');
    expect(scripts[run]).toContain('--suite "$SUITE"');
    expect(scripts[run]).toContain('--record');
    expect(scripts[run]).toContain('--devices "iPhone 17,small"');
  });

  it('sets GIT_COMMIT for xcodebuild, where expo-constants embeds the config (B06 review R1-2)', () => {
    // EXConstants' script phase reads app.config.ts again during xcodebuild; without GIT_COMMIT there,
    // `commit()` falls back to `git rev-parse --short=7`, which can return more than the 7 characters
    // ios-sim-run.ts passes to the flow as COMMIT.
    const scripts = (workflow()?.scripts ?? []).map((script) => script.script);
    const build = scripts.find((script) => script.includes('-sdk iphonesimulator')) ?? '';
    expect(build).toMatch(/(?:^|\n)\s*GIT_COMMIT="\$CM_COMMIT" xcodebuild /);
  });

  it('keeps the videos, the screenshots, the summary, the JUnit reports and the .app', () => {
    expect(workflow()?.artifacts).toEqual([
      'out/ios/*.mp4',
      'out/ios/*.png',
      'out/ios/*.json',
      'out/junit-*.xml',
      'out/ios/*.ips',
      'out/ios/*.crash',
      'out/ios/*.log',
      'out/ios/debug/**/maestro.log',
      'apps/mobile/ios/build/Build/Products/Release-iphonesimulator/*.app',
    ]);
  });

  it('leaves UIKit scene support off (ADR 0003)', () => {
    expect(repoFile('apps/mobile/app.config.ts')).not.toContain('enableSceneSupport');
  });
});

// Thu 24 Dec 2026 (landing speed): the database job ran 10 to 14 minutes and the merge queue gives up at 20, so it
// is two jobs that run side by side. Together they run exactly the checks the one job ran; this list is that job's,
// taken from main before the split. A check that leaves both jobs, runs twice, or can no longer fail turns it red.
describe('the database jobs: db and integration run every check the one db job ran', () => {
  type Step = {
    name?: string;
    run?: string;
    uses?: string;
    if?: string;
    env?: Record<string, string>;
    'continue-on-error'?: boolean;
  };
  type Job = { if?: string; needs?: string[]; 'timeout-minutes'?: number; steps: Step[] };
  const workflow = parse(repoFile('.github/workflows/pr-checks.yml')) as {
    jobs: Record<string, Job>;
  };
  const jobs = ['db', 'integration'];
  const stepsOf = (job: string): Step[] => workflow.jobs[job]?.steps ?? [];
  const start = 'pnpm exec supabase start -x vector,logflare,studio';
  const keycloak = 'docker compose -f infra/compose/docker-compose.dev.yml up -d --wait keycloak';

  // What each job needs to have a stack of its own: allowed once per job, not counted as a check.
  const setup = [start, 'pnpm db:reset'];

  const CHECKS: Record<string, string[]> = {
    db: [
      'node security/config-check.ts --db',
      'pnpm rls:gen --check',
      'pnpm db:test',
      'node security/config-check.ts --db',
      'node security/matrix-coverage.ts',
      'node security/inventory-check.ts',
      'pnpm db:types --check',
      'node tools/docs/erd.ts --check',
      'pnpm functions:test',
      'pnpm db:lint',
      'pnpm db:advisors',
      'pnpm idp:test',
      'pnpm e2e:console',
    ],
    integration: ['pnpm int:test', 'node tools/security/canary.ts'],
  };

  const checksOf = (job: string): Step[] =>
    stepsOf(job).filter((step) =>
      Object.values(CHECKS)
        .flat()
        .includes(step.run ?? ''),
    );

  it.each(jobs)('%s runs its share of the checks, in order, and no other', (job) => {
    expect(checksOf(job).map((step) => step.run)).toEqual(CHECKS[job]);
  });

  it.each(jobs)('%s: every check can fail the job: no `if`, no continue-on-error', (job) => {
    expect(checksOf(job).length).toBeGreaterThan(0);
    for (const step of checksOf(job)) {
      expect(step, step.run).not.toHaveProperty('if');
      expect(step, step.run).not.toHaveProperty('continue-on-error');
    }
    expect(workflow.jobs[job]).not.toHaveProperty('continue-on-error');
  });

  // A step that is neither a check, the setup, a cache, the browsers nor a log is a new one: it says which it is here.
  it.each(jobs)('%s has no step this list does not know', (job) => {
    const known = new Set([
      ...Object.values(CHECKS).flat(),
      ...setup,
      keycloak,
      'node tools/ci/fetch-tool.ts deno',
    ]);
    const unknown = stepsOf(job)
      .filter((step) => step.run !== undefined && !known.has(step.run))
      .map((step) => step.name);
    expect(unknown).toEqual([
      "Keep the stack's ports free",
      ...(job === 'db'
        ? [
            "Playwright's browsers and their system packages (design 06 §13.3)",
            // Pinned whole by the console-e2e block above (B46).
            'Console sign-in and the demo seed (e2e-stack)',
          ]
        : []),
      'Keycloak and GoTrue logs',
      'Realtime logs',
    ]);
  });

  // Round 1 of the review: a second reset between two checks changes the database the next one sees, and a setup
  // step that cannot fail lets the checks run on whatever is there.
  it.each(jobs)('%s runs each setup step once, in time, and it can fail', (job) => {
    const steps = stepsOf(job);
    const where = (wanted: (run: string) => boolean): number =>
      steps.findIndex((step) => wanted(step.run ?? ''));
    // The stack and its reset before any check; Keycloak before the first suite that signs in through it.
    const firstCheck = where((run) => CHECKS[job]?.includes(run) ?? false);
    const firstSignIn = where((run) => run === 'pnpm int:test' || run === 'pnpm idp:test');
    for (const [command, before] of [
      ...setup.map((run) => [run, firstCheck] as const),
      [keycloak, firstSignIn] as const,
    ]) {
      const at = steps.flatMap((step, index) => (step.run === command ? [index] : []));
      expect(at, command).toHaveLength(1);
      expect(at[0], command).toBeLessThan(before);
      expect(steps[at[0] ?? -1], command).not.toHaveProperty('if');
      expect(steps[at[0] ?? -1], command).not.toHaveProperty('continue-on-error');
    }
  });

  // A shell of one's own (`bash -c '... || true'`) turns any command green.
  it.each(jobs)('%s sets no shell of its own, on the job or a step', (job) => {
    expect(workflow.jobs[job]).not.toHaveProperty('defaults');
    for (const step of stepsOf(job)) expect(step, step.name).not.toHaveProperty('shell');
    expect(workflow).not.toHaveProperty('defaults');
  });

  // PR 804: the stack's ports lie in Linux's range for outgoing connections; every machine that starts it reserves them.
  it.each(jobs)('%s reserves the ports, then starts the stack, then resets the database', (job) => {
    const steps = stepsOf(job);
    const reserve = steps.findIndex((step) =>
      (step.run ?? '').includes('ip_local_reserved_ports=54320-54329'),
    );
    const started = steps.findIndex((step) => step.run === start);
    expect(reserve).toBeGreaterThanOrEqual(0);
    expect(started).toBeGreaterThan(reserve);
    expect(steps.findIndex((step) => step.run === 'pnpm db:reset')).toBeGreaterThan(started);
    for (const at of [reserve, started]) {
      expect(steps[at]).not.toHaveProperty('if');
      expect(steps[at]).not.toHaveProperty('continue-on-error');
    }
  });

  it('gives both jobs the same stack: the same start step and the same port step', () => {
    for (const name of ["Keep the stack's ports free", 'Supabase local stack (design 01 §5.2.2)']) {
      const [one, two] = jobs.map((job) => stepsOf(job).find((step) => step.name === name));
      expect(one, name).toBeDefined();
      expect(two, name).toEqual(one);
    }
  });

  // Side by side: neither waits for the other, or the job's time would add up again.
  it.each(jobs)('%s needs no other job and keeps the 25 minute limit', (job) => {
    expect(workflow.jobs[job]).not.toHaveProperty('needs');
    expect(workflow.jobs[job]?.['timeout-minutes']).toBe(25);
  });

  // ci-ok is the one required check: each half must have succeeded, on a code run and on a merge group.
  it.each(['pull_request', 'merge_group'])(
    'ci-ok refuses a %s run where either half failed, was cancelled or was skipped',
    (event) => {
      const needs = workflow.jobs['ci-ok']?.needs ?? [];
      const green = Object.fromEntries(needs.map((job) => [job, { result: 'success' }]));
      const run = { event, draft: false, action: 'synchronize', baseChanged: false, prior: [] };
      expect(decide({ ...run, needs: green })).toEqual([]);
      for (const job of jobs) {
        expect(needs).toContain(job);
        for (const result of ['failure', 'cancelled', 'skipped']) {
          expect(decide({ ...run, needs: { ...green, [job]: { result } } })).toEqual([
            `${job}: ${result} in this run`,
          ]);
        }
      }
    },
  );
});
