// A test's git may only touch its own scratch folder. Git hands a hook GIT_DIR when the push comes from a linked
// worktree (and not from the main checkout); the variable wins over `-C` and the working folder, so a test's
// `git init` and `git commit` landed in the real repository: core.bare set, local main moved, a junk branch.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { read } from './lib/repo.ts';

const TOOLS = fileURLToPath(new URL('../', import.meta.url));
const VITEST = join(
  dirname(createRequire(import.meta.url).resolve('vitest/package.json')),
  'vitest.mjs',
);
const CONFIGS = ['vitest.config.ts', 'vitest.int.config.ts', 'vitest.idp.config.ts'];

describe('the tests and the git variables of a hook', () => {
  it('clears them before every test file, in every test configuration of tools/', () => {
    for (const config of CONFIGS) {
      expect(read(`tools/${config}`), config).toContain("'./vitest.git-env.setup.ts'");
    }
  });

  it('sees none of them inside a test', () => {
    expect(Object.keys(process.env).filter((name) => /^GIT_/i.test(name))).toEqual([]);
  });

  // The real case: the host-script test that runs `git init`, `commit` and `checkout -b side` in a scratch folder.
  it(
    'leaves the repository that GIT_DIR names untouched while a test makes commits of its own',
    { timeout: 180_000 },
    () => {
      const decoy = mkdtempSync(join(tmpdir(), 'cousj-decoy-'));
      try {
        // Built without any GIT_* name of its own, so that even with the setup file broken the decoy's
        // `init` and `commit` below cannot reach another repository.
        const env: NodeJS.ProcessEnv = {
          ...Object.fromEntries(
            Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)),
          ),
          GIT_CONFIG_GLOBAL: join(decoy, 'none'),
          GIT_CONFIG_NOSYSTEM: '1',
        };
        const git = (...args: string[]): string =>
          execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], {
            cwd: decoy,
            env,
            encoding: 'utf8',
          }).trim();
        git('init', '-q', '--initial-branch=main');
        git('commit', '-q', '--allow-empty', '-m', 'decoy');
        const state = (): string[] => [
          git('for-each-ref'),
          git('symbolic-ref', 'HEAD'),
          readFileSync(join(decoy, '.git', 'config'), 'utf8'),
        ];
        const before = state();
        const child = spawnSync(
          process.execPath,
          [
            VITEST,
            'run',
            'checks/host-scripts.test.ts',
            '-t',
            'refuses a commit that is not on main',
          ],
          {
            cwd: TOOLS,
            // No GitHub reporter: the child must not overwrite the run's JUnit report.
            env: { ...env, GIT_DIR: join(decoy, '.git'), GITHUB_ACTIONS: '', NO_COLOR: '1' },
            encoding: 'utf8',
          },
        );
        expect(state()).toEqual(before);
        expect(child.stdout, child.stderr).toContain('1 passed');
        expect(child.status).toBe(0);
      } finally {
        rmSync(decoy, { recursive: true, force: true });
      }
    },
  );
});
