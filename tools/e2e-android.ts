// pnpm e2e:android -- --suite <name> (design 09 §4; B04d): runs the Maestro flows of e2e/maestro tagged with
// the suite on the running emulator or the connected phone. Maestro is MAESTRO_BIN, else the pinned 2.11.0
// install of B04d (%LOCALAPPDATA%\cousj-tools, docs/devices.md), else `maestro` on the PATH.
// Usage: pnpm e2e:android -- --suite launch
// The campus sweep of a gate (09 §4.8; B47): find-01 once per active campus, the codes read from the `campuses`
// table and given here, then the flow's own values (e2e/maestro/find/search-request.yaml). Each campus needs a trip
// the flow can find. pnpm e2e:android -- --sweep --campuses CST,CSH -e SEARCH_DAY="Mon 28 Dec"
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './checks/lib/repo.ts';
import { cmdArgs } from './checks/lib/windows.ts';

export interface MaestroRun {
  command: string;
  args: string[];
}

function maestroBin(
  platform: string,
  environment: Record<string, string | undefined>,
  exists: (path: string) => boolean,
): string {
  const pinned = join(
    environment['LOCALAPPDATA'] ?? '',
    'cousj-tools',
    'maestro-2.11.0',
    'maestro',
    'bin',
    platform === 'win32' ? 'maestro.bat' : 'maestro',
  );
  return environment['MAESTRO_BIN'] ?? (exists(pinned) ? pinned : 'maestro');
}

export function maestroCommand(
  argv: string[],
  platform: string,
  environment: Record<string, string | undefined>,
  exists: (path: string) => boolean = existsSync,
): MaestroRun {
  const suite = argv[argv.indexOf('--suite') + 1];
  if (!argv.includes('--suite') || suite === undefined || !/^[a-z0-9-]+$/.test(suite)) {
    throw new Error('e2e:android: name the suite, as in pnpm e2e:android -- --suite <name>');
  }
  return {
    command: maestroBin(platform, environment, exists),
    args: ['test', join(repoRoot, 'e2e/maestro'), '--include-tags', suite],
  };
}

export function sweepRuns(
  argv: string[],
  platform: string,
  environment: Record<string, string | undefined>,
  exists: (path: string) => boolean = existsSync,
): (MaestroRun & { campus: string })[] {
  const given = argv[0] === '--sweep' && argv[1] === '--campuses' ? (argv[2] ?? '') : '';
  const codes = given.split(',');
  // The server's own shape of a code (migration c07 admin_upsert_campus).
  if (!codes.every((code) => /^[A-Z]{2,6}(-[A-Z]{2,4})?$/.test(code))) {
    throw new Error('e2e:android: give the active campus codes, as in --sweep --campuses CST,CSH');
  }
  if (new Set(codes).size !== codes.length) {
    throw new Error('e2e:android: a campus is named twice');
  }
  const rest = argv.slice(3);
  const paired = rest.every((word, i) =>
    i % 2 === 0 ? word === '-e' : /^[A-Z_]+=[^"\r\n]*$/.test(word),
  );
  if (!paired || rest.length % 2 !== 0) {
    throw new Error('e2e:android: after the codes, only -e NAME=value');
  }
  if (rest.some((word) => word.startsWith('CAMPUS_CODE='))) {
    throw new Error('e2e:android: CAMPUS_CODE comes from --campuses, not from -e');
  }
  const flow = join(repoRoot, 'e2e/maestro/find/search-request.yaml');
  return codes.map((campus) => ({
    campus,
    command: maestroBin(platform, environment, exists),
    args: ['test', flow, '-e', `CAMPUS_CODE=${campus}`, ...rest],
  }));
}

/** The exit code, and what to say when Maestro did not run to the end (B04d review round 2). */
export function maestroExit(result: { status: number | null; error?: Error }): {
  code: number;
  message?: string;
} {
  if (result.status !== null) return { code: result.status };
  return {
    code: 1,
    message:
      result.error === undefined
        ? 'e2e:android: Maestro was stopped before it finished'
        : `e2e:android: Maestro did not start (${result.error.message})`,
  };
}

/* v8 ignore next -- @preserve */
function main(): void {
  function start(run: MaestroRun): number {
    // Maestro is a .bat on Windows: cmd.exe runs it, every word quoted (lib/windows.ts; B04d review).
    const windows = process.platform === 'win32';
    const result = spawnSync(
      windows ? 'cmd.exe' : run.command,
      windows ? cmdArgs(run.command, run.args) : run.args,
      {
        // No usage reports to Maestro's maker (ADR 0007).
        env: { ...process.env, MAESTRO_CLI_NO_ANALYTICS: '1' },
        stdio: 'inherit',
        windowsVerbatimArguments: windows,
      },
    );
    const exit = maestroExit(result);
    if (exit.message !== undefined) console.error(exit.message);
    return exit.code;
  }
  const argv = process.argv.slice(2).filter((word) => word !== '--');
  if (!argv.includes('--sweep')) {
    process.exitCode = start(maestroCommand(argv, process.platform, process.env));
    return;
  }
  // Every campus runs, so one failure does not hide the next.
  const failed = sweepRuns(argv, process.platform, process.env).filter((run) => start(run) !== 0);
  if (failed.length > 0) {
    console.error(
      `e2e:android: the sweep failed for ${failed.map((run) => run.campus).join(', ')}`,
    );
    process.exitCode = 1;
  }
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
