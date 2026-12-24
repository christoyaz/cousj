// Runs one `maestro test` for maestro-run.ts and watches the device's crash log meanwhile (B21): a flow whose app
// has crashed would otherwise wait out its own limits and fail on a missing button. On a crash of the app the flow is
// stopped, the crash is printed and written to <file>, and the exit code is CRASHED.
// Usage: node tools/ci/maestro-crash.ts <file> <maestro> <args…>
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

export const CRASHED = 70;
const APP_ID = 'app.cousj.dev';
const REPORT_LINES = 40;
const KILL_AFTER_MS = 5000;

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

/** What `log` holds beyond `old`, the log read before the flow; all of it when its start has gone since. */
export const since = (old: string, log: string): string =>
  log.startsWith(old) ? log.slice(old.length) : log;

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
    const kill = (signal: NodeJS.Signals): void => {
      try {
        if (child.pid !== undefined) process.kill(-child.pid, signal);
      } catch {
        // the group has already ended
      }
    };
    // Asked to end first, so Maestro can write its report; ended for good a few seconds later.
    let hard: NodeJS.Timeout | undefined;
    const stop = (): void => {
      if (hard !== undefined) return;
      kill('SIGTERM');
      hard = setTimeout(() => {
        kill('SIGKILL');
      }, KILL_AFTER_MS);
    };
    let first: string | null = null;
    const found = (): string | null => (first ??= crashOf(watch.read(), watch.appId));
    const look = (): void => {
      if (found() !== null) stop();
    };
    const timer = setInterval(look, watch.everyMs);
    // maestro-run's time limit for a flow ends this process: the flow ends with it.
    const ended = (): void => {
      kill('SIGKILL');
      // A crash in the last seconds still counts as one, or the flow would be run again.
      process.exit(found() === null ? 1 : CRASHED);
    };
    process.once('SIGTERM', ended);
    process.once('SIGINT', ended);
    const finish = (code: number | null): void => {
      clearInterval(timer);
      clearTimeout(hard);
      // Whatever the command left behind.
      if (hard !== undefined) kill('SIGKILL');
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
  // No adb, or a hung one, reads as an empty log, said once: the flow then ends on its own limits.
  let warned = false;
  const run = (rest: string[]): string => {
    const { status, stdout } = spawnSync('adb', rest, { encoding: 'utf8', timeout: 5000 });
    if (status !== 0 && !warned) {
      warned = true;
      console.error(`maestro-crash: adb ${rest.join(' ')} failed, a crash may go unseen`);
    }
    return typeof stdout === 'string' ? stdout : '';
  };
  const logcat = (...rest: string[]): string => run(['logcat', '-b', 'crash', ...rest]);
  // Only this flow's crashes: the last flow's app is stopped, the buffer emptied, and what is left in it set aside.
  run(['shell', 'am', 'force-stop', APP_ID]);
  logcat('-c');
  const old = logcat('-d', '-v', 'raw');
  const { status, crash } = await watched(command, args, {
    appId: APP_ID,
    read: () => since(old, logcat('-d', '-v', 'raw')),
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
