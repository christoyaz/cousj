// The app crashing under a flow: Android run 51509266795 waited five minutes for a button of an app that had died
// seconds after Start trip. The runner reads the device's crash log while a flow runs, stops the flow and says why.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { crashOf, since, watched } from './maestro-crash.ts';
import { runSuite } from './maestro-run.ts';

// `adb logcat -b crash -v raw`, as the run's logcat had it.
const JAVA = [
  '--------- beginning of crash',
  'FATAL EXCEPTION: main',
  'Process: app.cousj.dev, PID: 4211',
  'java.lang.RuntimeException: Unable to start receiver expo.modules.taskManager.TaskBroadcastReceiver: java.lang.IllegalArgumentException: Requested job cannot be persisted without holding android.permission.RECEIVE_BOOT_COMPLETED permission.',
  '\tat android.app.ActivityThread.handleReceiver(ActivityThread.java:4866)',
].join('\n');
const NATIVE = [
  'Fatal signal 11 (SIGSEGV), code 1',
  'pid: 4211, tid: 4230, name: mqt_js  >>> app.cousj.dev <<<',
].join('\n');

describe('the crash log', () => {
  it("gives the app's Java crash from its first line", () => {
    expect(crashOf(JAVA, 'app.cousj.dev')).toContain('FATAL EXCEPTION: main\n');
    expect(crashOf(JAVA, 'app.cousj.dev')).toContain('RECEIVE_BOOT_COMPLETED');
  });

  it("gives the app's native crash", () => {
    expect(crashOf(NATIVE, 'app.cousj.dev')).toContain('>>> app.cousj.dev <<<');
  });

  it('leaves out an empty log and other apps, one with a longer name included', () => {
    expect(crashOf('', 'app.cousj.dev')).toBeNull();
    expect(
      crashOf(JAVA.replace('app.cousj.dev,', 'com.android.chrome,'), 'app.cousj.dev'),
    ).toBeNull();
    expect(
      crashOf(JAVA.replace('app.cousj.dev,', 'app.cousj.developer,'), 'app.cousj.dev'),
    ).toBeNull();
    expect(
      crashOf(NATIVE.replace('app.cousj.dev <', 'com.android.chrome <'), 'app.cousj.dev'),
    ).toBeNull();
  });

  it('keeps the report short', () => {
    const long = `${JAVA}\n${'\tat x.Y.z(Y.java:1)\n'.repeat(500)}`;
    expect(crashOf(long, 'app.cousj.dev')?.split('\n').length).toBeLessThanOrEqual(40);
  });
});

const node = (script: string) => ({ command: process.execPath, args: ['-e', script] });
const options = (read: () => string) => ({ appId: 'app.cousj.dev', read, everyMs: 20 });

describe('a watched flow', () => {
  it('passes with the flow when nothing crashed', async () => {
    const { command, args } = node('setTimeout(() => {}, 100)');
    await expect(
      watched(
        command,
        args,
        options(() => ''),
      ),
    ).resolves.toEqual({ status: 0, crash: null });
  });

  it("keeps the flow's own failure", async () => {
    const { command, args } = node('process.exit(3)');
    await expect(
      watched(
        command,
        args,
        options(() => ''),
      ),
    ).resolves.toEqual({ status: 3, crash: null });
  });

  it('stops a flow that is still waiting as soon as the app has crashed', async () => {
    const { command, args } = node('setTimeout(() => {}, 60000)');
    let reads = 0;
    const started = Date.now();
    const result = await watched(
      command,
      args,
      options(() => (++reads > 2 ? JAVA : '')),
    );
    expect(result.crash).toContain('TaskBroadcastReceiver');
    expect(result.status).not.toBe(0);
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it('fails a flow that ended green over a crash', async () => {
    const { command, args } = node('');
    const result = await watched(command, args, { ...options(() => JAVA), everyMs: 60_000 });
    expect(result.status).not.toBe(0);
    expect(result.crash).toContain('TaskBroadcastReceiver');
  });
});

describe('the processes of a stopped flow', () => {
  const alive = (pid: number): boolean => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };

  it('are all gone, a child the command started included', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cousj-crash-')), 'pid');
    const args = ['-c', 'sleep 60 & echo $! > "$0"; wait', file];
    let reads = 0;
    await watched(
      'sh',
      args,
      options(() => (++reads > 10 ? JAVA : '')),
    );
    const child = Number(readFileSync(file, 'utf8'));
    await vi.waitFor(
      () => {
        expect(alive(child)).toBe(false);
      },
      { timeout: 5000 },
    );
  });
});

describe('a crash log that was not emptied', () => {
  it('counts only what is new', () => {
    const old = `${JAVA}\n`;
    expect(since(old, old)).toBe('');
    expect(crashOf(since(old, `${old}${NATIVE}`), 'app.cousj.dev')).toContain('>>> app.cousj.dev');
    // the ring buffer dropped its start: the whole log is read
    expect(since(old, NATIVE)).toBe(NATIVE);
  });
});

describe('a crash in a suite', () => {
  it('is not run again, so a second try cannot turn it into a pass', () => {
    const tries: number[] = [];
    const outcome = runSuite({
      flows: [{ file: 'a.yaml', tags: ['core'] }],
      suite: 'core',
      retry: 1,
      quarantine: [],
      attempt: (_file, number) => {
        tries.push(number);
        return number === 1 ? 'crashed' : true;
      },
    });
    expect(tries).toEqual([1]);
    expect(outcome).toMatchObject({ exitCode: 1, failed: ['a.yaml'], flaky: [] });
  });
});
