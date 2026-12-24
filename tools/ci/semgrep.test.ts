import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import {
  blocking,
  containerName,
  dockerRemoveArgs,
  dockerRunArgs,
  dockerTestRunArgs,
  ensureImage,
  PULL_DELAYS_MS,
  PULL_LIMIT_MS,
  pullRefs,
  RULE_PREFIX,
  RULES_DIR,
  rulesTestProblems,
  RULES_TEST_LIMIT_MS,
  SCAN_LIMIT_MS,
  semgrepArgs,
  semgrepTestArgs,
  TESTS_DIR,
  semgrepVersionArgs,
  semgrepVersionMatches,
  VERSION_LIMIT_MS,
  versionContainerName,
  versionProblem,
} from './semgrep.ts';

const result = (check_id: string, severity: string) => ({
  check_id,
  path: 'tools/x.ts',
  start: { line: 3 },
  extra: { severity, message: 'm' },
});

describe('blocking (design 08 §18.1: block on High or any custom-rule hit)', () => {
  it('blocks ERROR, HIGH and CRITICAL, and any hit of our own rules', () => {
    const report = {
      results: [
        result('javascript.lang.security.audit.code-string-concat', 'ERROR'),
        result('a.high', 'HIGH'),
        result('a.critical', 'CRITICAL'),
        result('a.warning', 'WARNING'),
        result('a.medium', 'MEDIUM'),
        result('security.semgrep.rules.no-phone', 'INFO'),
      ],
      errors: [],
    };
    expect(blocking(report)).toEqual([
      'tools/x.ts:3 ERROR javascript.lang.security.audit.code-string-concat',
      'tools/x.ts:3 HIGH a.high',
      'tools/x.ts:3 CRITICAL a.critical',
      'tools/x.ts:3 INFO security.semgrep.rules.no-phone',
    ]);
  });

  it('blocks a scan error, so a scan that could not run never passes', () => {
    expect(
      blocking({ results: [], errors: [{ level: 'error', message: 'parse failed' }] }),
    ).toEqual(['scan error: parse failed']);
  });

  // B02b review (Codex): a timeout or a parse failure is a warning and the file goes unscanned.
  it('blocks a scan warning too, so a file Semgrep skipped never passes unread', () => {
    expect(
      blocking({
        results: [],
        errors: [{ level: 'warn', message: 'rule timed out in apps/console/src/unsafe.ts' }],
      }),
    ).toEqual(['scan error: rule timed out in apps/console/src/unsafe.ts']);
  });

  it('refuses a report that is not a Semgrep report', () => {
    expect(blocking({})).toEqual(['scan error: no results in the Semgrep report']);
  });
});

describe('semgrepArgs', () => {
  it('runs the four registry packs with metrics off and skips the docs and the design record', () => {
    const args = semgrepArgs().join(' ');
    for (const pack of ['p/typescript', 'p/react', 'p/secrets', 'p/owasp-top-ten']) {
      expect(args).toContain(`--config ${pack}`);
    }
    expect(args).toContain('--metrics=off');
    expect(args).toContain('--exclude=/docs');
    expect(args).toContain('--exclude=/design');
  });

  // B01b review round 2: an inline nosemgrep comment would hide a finding in a file the label never sees.
  it('ignores inline nosemgrep comments, so no finding is hidden in the code', () => {
    expect(semgrepArgs()).toContain('--disable-nosem');
  });

  // B01b /code-review high: a .semgrepignore replaces Semgrep's built-in ignore list, so without these
  // lines the scan would read node_modules and the build outputs, time out, and block every pull request.
  it("keeps Semgrep's default ignores in a root .semgrepignore, when there is one", () => {
    const path = join(repoRoot, '.semgrepignore');
    if (!existsSync(path)) return;
    const lines = readFileSync(path, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim());
    expect(lines).toContain(':include .gitignore');
    expect(lines.some((line) => /^\/?(\*\*\/)?node_modules\/?$/.test(line))).toBe(true);
  });
});

// B02a local-ci: pnpm verify runs the same scan as the static job, on the same pinned image.
describe('the local Semgrep run (B02a local-ci)', () => {
  const image = `docker.io/semgrep/semgrep@sha256:${'a'.repeat(64)}`;

  it('mounts the repository read-only and the report folder apart, then runs the pinned image', () => {
    const args = dockerRunArgs('C:\\dev\\cousj\\', 'C:\\tmp\\semgrep-1', image);
    expect(args.slice(0, 2)).toEqual(['run', '--rm']);
    expect(args).toContain('--volume=C:\\dev\\cousj:/src:ro');
    expect(args).toContain('--volume=C:\\tmp\\semgrep-1:/out');
    expect(args).toContain('--env=SEMGREP_SEND_METRICS=off');
    expect(args).toContain('--env=SEMGREP_ENABLE_VERSION_CHECK=0');
    expect(args.slice(args.indexOf(image) + 1)).toEqual(semgrepArgs());
    expect(dockerRunArgs('/home/runner/work/cousj/', '/tmp/x', image)).toContain(
      '--volume=/home/runner/work/cousj:/src:ro',
    );
  });

  it('asks the pinned image for its version with no network and no version check', () => {
    expect(semgrepVersionArgs(image)).toEqual([
      'run',
      '--rm',
      '--network=none',
      '--pull=never',
      '--env=SEMGREP_SEND_METRICS=off',
      '--env=SEMGREP_ENABLE_VERSION_CHECK=0',
      image,
      'semgrep',
      '--version',
    ]);
  });

  it('accepts only the pinned version', () => {
    expect(semgrepVersionMatches('1.179.0\n', '1.179.0')).toBe(true);
    expect(semgrepVersionMatches('1.179.01\n', '1.179.0')).toBe(false);
    expect(semgrepVersionMatches('1.178.0\n', '1.179.0')).toBe(false);
    expect(semgrepVersionMatches('', '1.179.0')).toBe(false);
  });
});

// B02a local-ci, round 1 of the review: one message for each way the version check can fail.
describe('the Semgrep version check, round 1 review (B02a local-ci)', () => {
  const image = `docker.io/semgrep/semgrep@sha256:${'a'.repeat(64)}`;
  const ran = (status: number | null, stdout: string, stderr = '') => ({ status, stdout, stderr });

  it('passes when the image answers the pinned version', () => {
    expect(versionProblem(ran(0, '1.179.0\n'), '1.179.0', image)).toBeUndefined();
  });

  it('says Docker was not found only when docker could not be started', () => {
    const missing = { ...ran(null, ''), error: new Error('spawnSync docker ENOENT') };
    expect(versionProblem(missing, '1.179.0', image)).toBe(
      `semgrep: docker was not found (spawnSync docker ENOENT). Semgrep 1.179.0 (${image}) runs through Docker: install or start Docker Desktop (pnpm dev:doctor checks Docker)`,
    );
  });

  it('says docker could not run the image, with what docker said, when docker fails', () => {
    const failed = ran(125, '', 'Unable to find image locally\nerror pulling image');
    expect(versionProblem(failed, '1.179.0', image)).toBe(
      `semgrep: docker could not run ${image} (exit 125): Docker is not running, or the image could not be pulled (pnpm dev:doctor checks Docker)\nUnable to find image locally\nerror pulling image`,
    );
  });

  it('names both versions when the image answers another one, and does not blame Docker', () => {
    const problem = versionProblem(ran(0, '1.179.0\n'), '1.178.0', image);
    expect(problem).toBe(
      `semgrep: the image answered "1.179.0", but tools/ci/versions.json pins Semgrep 1.178.0 beside its digest: the version and the digest disagree (${image})`,
    );
    expect(problem).not.toContain('Docker Desktop');
  });
});

// B02a time limits (audit of 26 Nov 2026, T2): a hang ends in minutes, and a run stopped for time fails.
describe('the time limits of the Semgrep run (B02a time limits)', () => {
  const image = `docker.io/semgrep/semgrep@sha256:${'a'.repeat(64)}`;
  const without = (args: string[], name: string): string[] =>
    args.filter((arg) => arg !== `--name=${name}`);

  it('names the scan container, so the limit can remove the container and not only end docker', () => {
    const args = dockerRunArgs('/repo', '/tmp/x', image, 'cousj-semgrep-77');
    expect(args.slice(0, 3)).toEqual(['run', '--rm', '--name=cousj-semgrep-77']);
    expect(without(args, 'cousj-semgrep-77')).toEqual(dockerRunArgs('/repo', '/tmp/x', image));
    expect(dockerRunArgs('/repo', '/tmp/x', image).join(' ')).not.toContain('--name');
    expect(containerName(77)).toBe('cousj-semgrep-77');
  });

  // Review round 1: without a name, only docker.exe ended at the limit and the container ran on.
  it('names the version-check container too, and changes no other argument', () => {
    const args = semgrepVersionArgs(image, 'cousj-semgrep-version-77');
    expect(args.slice(0, 3)).toEqual(['run', '--rm', '--name=cousj-semgrep-version-77']);
    expect(without(args, 'cousj-semgrep-version-77')).toEqual(semgrepVersionArgs(image));
    expect(semgrepVersionArgs(image).join(' ')).not.toContain('--name');
    expect(versionContainerName(77)).toBe('cousj-semgrep-version-77');
    expect(versionContainerName(77)).not.toBe(containerName(77));
  });

  // Review round 1: `docker kill` refuses a container that was created but never started, and --rm never
  // removes that one, so its name would stay taken. `docker rm -f` ends and removes it in both states.
  it('removes a container by force at the limit, with fixed arguments', () => {
    expect(dockerRemoveArgs('cousj-semgrep-77')).toEqual(['rm', '-f', 'cousj-semgrep-77']);
  });

  // The static job of pr-checks.yml runs this script too, cold image pull included, and ends itself at its
  // own timeout-minutes: a limit below that would add a new way to fail there (review round 1).
  it('sets no limit below the timeout of the static job, so in CI only the job limit can fire', () => {
    const workflow = readFileSync(join(repoRoot, '.github/workflows/pr-checks.yml'), 'utf8');
    const job = /^ {2}static:\r?\n(?: {4}.*\r?\n|\r?\n)*? {4}timeout-minutes: (\d+)\r?$/m.exec(
      workflow,
    );
    const jobMs = Number(job?.[1]) * 60_000;
    expect(jobMs).toBeGreaterThan(0);
    expect(VERSION_LIMIT_MS).toBeGreaterThanOrEqual(jobMs);
    expect(SCAN_LIMIT_MS).toBeGreaterThanOrEqual(jobMs);
    expect(RULES_TEST_LIMIT_MS).toBeGreaterThanOrEqual(jobMs);
    expect(PULL_LIMIT_MS).toBeGreaterThanOrEqual(jobMs);
  });
});

// CI outages (Wed 16 Dec 2026): auth.docker.io answered 429 and every static job failed on the image pull. The
// same pinned digest is pulled through mirror.gcr.io first, Docker Hub after, with retries; content cannot change.
describe('the pinned image pull (CI outages, Wed 16 Dec 2026)', () => {
  const digest = `sha256:${'a'.repeat(64)}`;
  const hub = `docker.io/semgrep/semgrep@${digest}`;
  const mirror = `mirror.gcr.io/semgrep/semgrep@${digest}`;
  type Ran = {
    status: number | null;
    stdout: string;
    stderr: string;
    timedOut: boolean;
    error?: Error;
  };
  const ok: Ran = { status: 0, stdout: '', stderr: '', timedOut: false };
  const refused: Ran = {
    status: 1,
    stdout: '',
    stderr:
      'failed to fetch oauth token: unexpected status from POST request to https://auth.docker.io/token: 429 Too Many Requests',
    timedOut: false,
  };
  /** A planted docker: answers each call from `script` by its first two arguments, and records every call. */
  const fakeDocker = (script: (args: string[], call: number) => Ran) => {
    const calls: string[][] = [];
    const waits: number[] = [];
    const lines: string[] = [];
    return {
      calls,
      waits,
      lines,
      deps: {
        run: (args: string[], _label: string, limitMs: number) => {
          expect(limitMs).toBeGreaterThan(0);
          calls.push(args);
          return Promise.resolve(script(args, calls.length));
        },
        sleep: (ms: number) => {
          waits.push(ms);
          return Promise.resolve();
        },
        log: (line: string) => void lines.push(line),
      },
    };
  };
  const isInspect = (args: string[]): boolean => args[0] === 'image' && args[1] === 'inspect';

  it('pulls a Docker Hub image by the same digest through mirror.gcr.io first, then Docker Hub', () => {
    expect(pullRefs(hub)).toEqual([mirror, hub]);
    expect(pullRefs(`docker.io/postgres@${digest}`)).toEqual([
      `mirror.gcr.io/library/postgres@${digest}`,
      `docker.io/postgres@${digest}`,
    ]);
  });

  it('never mirrors a reference with no digest, or one from another registry', () => {
    expect(pullRefs('docker.io/semgrep/semgrep:1.179.0')).toEqual([
      'docker.io/semgrep/semgrep:1.179.0',
    ]);
    expect(pullRefs(`ghcr.io/owner/tool@${digest}`)).toEqual([`ghcr.io/owner/tool@${digest}`]);
    expect(pullRefs(`docker.io/semgrep/semgrep@sha256:${'a'.repeat(63)}`)).toEqual([
      `docker.io/semgrep/semgrep@sha256:${'a'.repeat(63)}`,
    ]);
  });

  it('uses an image already present, by either reference, and pulls nothing', async () => {
    const docker = fakeDocker((args) => (isInspect(args) && args.at(-1) === hub ? ok : refused));
    expect(await ensureImage(hub, docker.deps)).toEqual({ ref: hub });
    expect(docker.calls.every(isInspect)).toBe(true);
  });

  it('falls back to Docker Hub when the mirror refuses', async () => {
    const docker = fakeDocker((args) => (args[0] === 'pull' && args[1] === hub ? ok : refused));
    expect(await ensureImage(hub, docker.deps)).toEqual({ ref: hub });
    expect(docker.calls.filter((args) => args[0] === 'pull')).toEqual([
      ['pull', mirror],
      ['pull', hub],
    ]);
    expect(docker.waits).toEqual([]);
  });

  // The planted failure of #307: Docker Hub answers 429 every time, and the mirror only on its second round.
  it('retries both registries with a growing wait, and takes the first that answers', async () => {
    let mirrorPulls = 0;
    const docker = fakeDocker((args) => {
      if (args[0] !== 'pull') return refused;
      if (args[1] !== mirror) return refused;
      mirrorPulls += 1;
      return mirrorPulls === 2 ? ok : refused;
    });
    expect(await ensureImage(hub, docker.deps)).toEqual({ ref: mirror });
    expect(docker.calls.filter((args) => args[0] === 'pull')).toEqual([
      ['pull', mirror],
      ['pull', hub],
      ['pull', mirror],
    ]);
    expect(docker.waits).toEqual([PULL_DELAYS_MS[0]]);
    expect(docker.lines.join('\n')).toContain(`semgrep: docker pull ${hub} failed (exit 1)`);
  });

  it('gives up after 3 retries with the last pull, which then names the cause', async () => {
    const docker = fakeDocker(() => refused);
    const got = await ensureImage(hub, docker.deps);
    expect(got).toEqual({ failure: refused });
    expect(docker.calls.filter((args) => args[0] === 'pull')).toHaveLength(8);
    expect(docker.waits).toEqual([...PULL_DELAYS_MS]);
    expect(PULL_DELAYS_MS).toHaveLength(3);
    expect(PULL_DELAYS_MS[1]).toBeGreaterThan(PULL_DELAYS_MS[0] ?? 0);
    expect(PULL_DELAYS_MS[2]).toBeGreaterThan(PULL_DELAYS_MS[1] ?? 0);
  });

  it('stops at once when docker cannot start, or when a pull reaches its time limit', async () => {
    const missing: Ran = { ...refused, status: null, error: new Error('spawn docker ENOENT') };
    const noDocker = fakeDocker(() => missing);
    expect(await ensureImage(hub, noDocker.deps)).toEqual({ failure: missing });
    expect(noDocker.calls).toHaveLength(1);
    const stuck: Ran = { ...refused, status: null, timedOut: true };
    const slow = fakeDocker((args) => (args[0] === 'pull' ? stuck : refused));
    expect(await ensureImage(hub, slow.deps)).toEqual({ timedOut: true });
    expect(slow.calls.filter((args) => args[0] === 'pull')).toHaveLength(1);
  });

  // The pull is ours, bounded and retried: docker run must never pull on its own, from any registry.
  it('runs the version check and the scan with --pull=never', () => {
    expect(semgrepVersionArgs(mirror)).toContain('--pull=never');
    expect(dockerRunArgs('/repo', '/tmp/x', mirror)).toContain('--pull=never');
    const args = dockerRunArgs('/repo', '/tmp/x', mirror);
    expect(args.indexOf('--pull=never')).toBeLessThan(args.indexOf(mirror));
  });
});

// B18b carried line (scaffold gap 4): design 06 R-2 names a Semgrep rule on apps/console, the one check that
// follows a write split from its .from(...) chain. Our own rules sit in security/semgrep/rules, each with a
// fixture of planted cases in security/semgrep/tests that `semgrep --test` runs in the same gate.
describe('our own Semgrep rules (08 §15.3, 06 R-2)', () => {
  const image = `docker.io/semgrep/semgrep@sha256:${'a'.repeat(64)}`;
  const rulesDir = join(repoRoot, RULES_DIR);
  const testsDir = join(repoRoot, TESTS_DIR);
  const ruleFiles = (): string[] =>
    existsSync(rulesDir) ? readdirSync(rulesDir).filter((name) => /\.ya?ml$/.test(name)) : [];

  it('loads the rules folder in the scan, and keeps the fixtures of planted cases out of it', () => {
    const args = semgrepArgs();
    expect(args.join(' ')).toContain(`--config ${RULES_DIR}`);
    expect(args).toContain(`--exclude=/${TESTS_DIR}`);
  });

  it('names the rules by their folder, which is the prefix that blocking() refuses', () => {
    expect(RULE_PREFIX).toBe(`${RULES_DIR.replaceAll('/', '.')}.`);
    expect(blocking({ results: [result(`${RULE_PREFIX}console-table-write`, 'ERROR')] })).toEqual([
      `tools/x.ts:3 ERROR ${RULE_PREFIX}console-table-write`,
    ]);
  });

  it('runs the rules against their fixtures with no network, apart from the scan', () => {
    expect(semgrepTestArgs()).toEqual([
      'semgrep',
      'scan',
      '--test',
      '--config',
      RULES_DIR,
      TESTS_DIR,
      '--metrics=off',
      '--disable-version-check',
      '--json',
    ]);
    const args = dockerTestRunArgs('/home/runner/work/cousj/', image, 'cousj-semgrep-test-9');
    expect(args).toContain('--network=none');
    expect(args).toContain('--name=cousj-semgrep-test-9');
    expect(args).toContain('--volume=/home/runner/work/cousj:/src:ro');
    expect(args.slice(args.indexOf(image) + 1)).toEqual(semgrepTestArgs());
  });

  it('passes a report in which every rule found its planted cases and nothing else', () => {
    const report = {
      config_missing_tests: [],
      config_with_errors: [],
      results: {
        'security/semgrep/rules/a.yaml': { checks: { a: { passed: true, errors: [] } } },
      },
    };
    expect(rulesTestProblems(report)).toEqual([]);
  });

  it('refuses a report with a missed planted case, a rule with no fixture, an error, or no report', () => {
    const report = {
      config_missing_tests: ['security/semgrep/rules/b.yaml'],
      config_with_errors: ['security/semgrep/rules/c.yaml'],
      results: {
        'security/semgrep/rules/a.yaml': {
          checks: {
            a: { passed: false, errors: [] },
            a2: { passed: true, errors: [{ message: 'boom' }] },
          },
        },
      },
    };
    expect(rulesTestProblems(report)).toEqual([
      'rule test failed: a (a planted case was missed, or a clean case was reported)',
      'rule test error in a2: boom',
      'rule has no fixture: security/semgrep/rules/b.yaml',
      'rule has an error: security/semgrep/rules/c.yaml',
    ]);
    expect(rulesTestProblems({})).toEqual([
      'rule test error: no results in the Semgrep test report',
    ]);
    expect(rulesTestProblems({ results: {} })).toEqual(['rule test error: no rule was tested']);
  });

  it('keeps R-2 as a rule, and gives every rule a fixture with a planted and a clean case', () => {
    const files = ruleFiles();
    expect(files).toContain('console-table-write.yaml');
    for (const file of files) {
      const rules = readFileSync(join(rulesDir, file), 'utf8');
      const ids = [...rules.matchAll(/^ {2}- id: (\S+)$/gm)].map((match) => match[1] ?? '');
      expect(ids.length).toBeGreaterThan(0);
      const fixture = ['tsx', 'ts']
        .map((extension) => join(testsDir, file.replace(/\.yaml$/, `.${extension}`)))
        .find((path) => existsSync(path));
      expect(fixture, `${file} needs a fixture in ${TESTS_DIR}`).toBeDefined();
      const text = readFileSync(fixture ?? '', 'utf8');
      for (const id of ids) {
        expect(text, `${id} needs a planted case`).toContain(`// ruleid: ${id}`);
      }
      expect(text, `${file}'s fixture needs a clean case`).toMatch(/\/\/ ok: /);
    }
  });

  it('limits R-2 to the console source, so the seed and the tools may use .from()', () => {
    const rule = readFileSync(join(rulesDir, 'console-table-write.yaml'), 'utf8');
    expect(rule).toContain('/apps/console/src/');
    expect(rule).toContain('admin_* RPC');
  });

  it('keeps edge-fetch-safe: a raw fetch( in an Edge Function is a finding (08 §15.5)', () => {
    const rule = readFileSync(join(rulesDir, 'edge-fetch-safe.yaml'), 'utf8');
    expect(rule).toContain('- id: edge-fetch-safe');
    expect(rule).toContain('severity: ERROR');
    expect(rule).toContain('/supabase/functions/');
    expect(rule).toContain('safeFetch');
  });
});
