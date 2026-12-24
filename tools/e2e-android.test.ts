import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from './checks/lib/repo.ts';
import { maestroCommand, maestroExit, sweepRuns } from './e2e-android.ts';

const FLOWS = join(repoRoot, 'e2e/maestro');

describe('maestroCommand: pnpm e2e:android -- --suite <name> (09 §4; B04d)', () => {
  it('runs the flows tagged with the suite, from e2e/maestro', () => {
    const run = maestroCommand(['--suite', 'launch'], 'linux', { MAESTRO_BIN: '/opt/maestro' });
    expect(run).toEqual({
      command: '/opt/maestro',
      args: ['test', FLOWS, '--include-tags', 'launch'],
    });
  });

  it('takes Maestro from MAESTRO_BIN, else the pinned install of B04d, else the PATH', () => {
    const local = 'C:/Users/x/AppData/Local';
    const pinned = join(local, 'cousj-tools', 'maestro-2.11.0', 'maestro', 'bin', 'maestro.bat');
    const args = ['--suite', 'smoke'];
    expect(maestroCommand(args, 'win32', { LOCALAPPDATA: local }, () => true).command).toBe(pinned);
    expect(maestroCommand(args, 'win32', { LOCALAPPDATA: local }, () => false).command).toBe(
      'maestro',
    );
  });

  it('refuses a missing suite name', () => {
    expect(() => maestroCommand([], 'linux', {})).toThrow(/--suite <name>/);
    expect(() => maestroCommand(['--suite'], 'linux', {})).toThrow(/--suite <name>/);
  });

  // B04d review: the suite reached the Windows shell unescaped, so 'launch&calc' ran a second command.
  it('takes a suite name of lower-case letters, digits and dashes only', () => {
    for (const suite of ['launch&calc', 'Launch', 'core flows', '"x"']) {
      expect(() => maestroCommand(['--suite', suite], 'win32', {}), suite).toThrow(
        /--suite <name>/,
      );
    }
    expect(maestroCommand(['--suite', 'e7-offline'], 'linux', {}).args).toContain('e7-offline');
  });
});

// B04d review round 2: when Maestro could not start, e2e:android exited 1 and said nothing.
describe('maestroExit: what pnpm e2e:android exits with and says', () => {
  it("keeps Maestro's own exit code", () => {
    expect(maestroExit({ status: 0 })).toEqual({ code: 0 });
    expect(maestroExit({ status: 3 })).toEqual({ code: 3 });
  });

  it('says why Maestro did not start, and fails', () => {
    expect(maestroExit({ status: null, error: new Error('spawnSync maestro ENOENT') })).toEqual({
      code: 1,
      message: 'e2e:android: Maestro did not start (spawnSync maestro ENOENT)',
    });
    expect(maestroExit({ status: null })).toEqual({
      code: 1,
      message: 'e2e:android: Maestro was stopped before it finished',
    });
  });
});

// B47's campus sweep (09 §4.5, §4.8): find-01 once per active campus. The codes are given, never written in a file.
describe('sweepRuns: pnpm e2e:android -- --sweep --campuses <codes>', () => {
  const flow = join(FLOWS, 'find/search-request.yaml');
  const env = { MAESTRO_BIN: '/opt/maestro' };

  it('runs find-01 once for each campus, passing the other -e values on', () => {
    const runs = sweepRuns(
      ['--sweep', '--campuses', 'CST,CSH', '-e', 'SEARCH_DAY=Mon 28 Dec'],
      'linux',
      env,
    );
    expect(runs).toEqual(
      ['CST', 'CSH'].map((code) => ({
        campus: code,
        command: '/opt/maestro',
        args: ['test', flow, '-e', `CAMPUS_CODE=${code}`, '-e', 'SEARCH_DAY=Mon 28 Dec'],
      })),
    );
  });

  it('refuses to run with no campus, or with a code that is not one', () => {
    for (const codes of [undefined, '', 'CST,', 'CST&calc', 'cst']) {
      const argv = codes === undefined ? ['--sweep'] : ['--sweep', '--campuses', codes];
      expect(() => sweepRuns(argv, 'linux', env), String(codes)).toThrow(/--campuses/);
    }
  });

  it('takes nothing but -e NAME=value after the codes', () => {
    const argv = ['--sweep', '--campuses', 'CST', '--include-tags', 'x'];
    expect(() => sweepRuns(argv, 'linux', env)).toThrow(/-e NAME=value/);
  });
});
