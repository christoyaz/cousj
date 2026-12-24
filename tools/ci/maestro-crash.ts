// Runs one `maestro test` for maestro-run.ts and watches the device's crash log meanwhile (B21): a flow whose app
// has crashed would otherwise wait out its own limits and fail on a missing button. On a crash of the app the flow is
// stopped, the crash is printed and written to <file>, and the exit code is CRASHED.
// Usage: node tools/ci/maestro-crash.ts <file> <maestro> <args…>
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

export const CRASHED = 70;
const APP_ID = 'app.cousj.dev';
const REPORT_LINES = 40;

/** The app's crash in `adb logcat -b crash -v raw`, a Java exception or a native signal; null when it has none. */
export function crashOf(log: string, appId: string): string | null {
  const lines = log.split(/\r?\n/);
  const at = lines.findIndex(
    (line) => line.startsWith(`Process: ${appId},`) || line.includes(`>>> ${appId} <<<`),
  );
  if (at < 0) return null;
  // The line before the process names it: "FATAL EXCEPTION: main", or the signal.
  const from = Math.max(0, at - 1);
  return lines.slice(from, from + REPORT_LINES).join('\n');
}

export interface Watch {
  appId: string;
  /** The crash log so far. */
  read: () => string;
  everyMs: number;
}

export function watched(
  command: string,
  args: readonly string[],
  watch: Watch,
): Promise<{ status: number; crash: string | null }> {
  return new Promise((done) => {
    // Its own process group: Maestro is a shell script around a JVM, and both have to stop.
    const child = spawn(command, args, { stdio: 'inherit', detached: true });
    const stop = (): void => {
      try {
        if (child.pid !== undefined) process.kill(-child.pid, 'SIGKILL');
      } catch {
        // the group has already ended
      }
    };
    let first: string | null = null;
    const found = (): string | null => (first ??= crashOf(watch.read(), watch.appId));
    const look = (): void => {
      if (found() !== null) stop();
    };
    const timer = setInterval(look, watch.everyMs);
    // maestro-run's time limit for a flow ends this process: the flow ends with it.
    const ended = (): void => {
      stop();
      process.exit(1);
    };
    process.once('SIGTERM', ended);
    process.once('SIGINT', ended);
    const finish = (code: number | null): void => {
      clearInterval(timer);
      process.removeListener('SIGTERM', ended);
      process.removeListener('SIGINT', ended);
      // Once more: a crash in the last seconds, or one a green flow walked past.
      const crash = found();
      done({ status: crash === null ? (code ?? 1) : CRASHED, crash });
    };
    child.once('error', () => {
      finish(1);
    });
    child.once('exit', finish);
  });
}

// The adb wiring, which only a run on an emulator proves.
/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const [file, command, ...args] = process.argv.slice(2);
  if (file === undefined || command === undefined)
    throw new Error('maestro-crash: <file> <maestro> <args…>');
  // No adb, or a hung one, reads as an empty log: the flow then ends on its own limits.
  const adb = (rest: string[]): string => {
    const { stdout } = spawnSync('adb', ['logcat', '-b', 'crash', ...rest], {
      encoding: 'utf8',
      timeout: 20_000,
    });
    return typeof stdout === 'string' ? stdout : '';
  };
  // Only this flow's crashes: the buffer still holds the earlier ones.
  adb(['-c']);
  const { status, crash } = await watched(command, args, {
    appId: APP_ID,
    read: () => adb(['-d', '-v', 'raw']),
    everyMs: 3000,
  });
  if (crash !== null) {
    writeFileSync(file, `${crash}\n`);
    console.error(`\nTHE APP CRASHED, the flow was stopped:\n${crash}\n`);
  }
  process.exit(status);
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
