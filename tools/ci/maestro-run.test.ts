// The Android lane's flow runner (design 09 §4.11, §5.6; B21): picks the flows of a suite, retries a failed one once,
// records each attempt, reports flaky flows, and lets a quarantined flow fail without failing the run.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';
import {
  CLEAR_BROWSER,
  flowEnv,
  parseArgs,
  parseQuarantine,
  readFlows,
  recordScript,
  runSuite,
  type Flow,
  type Outcome,
} from './maestro-run.ts';

const flows = readFlows(join(repoRoot, 'e2e/maestro'));
const flow = (file: string, ...tags: string[]): Flow => ({ file, tags });
const SUITE = [flow('a/one.yaml', 'core'), flow('b/two.yaml', 'core', 'pin'), flow('c.yaml', 'x')];

/** Runs `SUITE` where each flow passes or fails its attempts as listed (default: passes). */
function run(
  attempts: Record<string, boolean[]> = {},
  options: { retry?: 0 | 1; quarantine?: string[] } = {},
): { outcome: Outcome; calls: string[] } {
  const calls: string[] = [];
  const left = structuredClone(attempts);
  const outcome = runSuite({
    flows: SUITE,
    suite: 'core',
    retry: options.retry ?? 1,
    quarantine: (options.quarantine ?? []).map((f) => ({
      flow: f,
      issue: 1,
      date: '2026-12-23',
    })),
    attempt: (f, n) => {
      calls.push(`${f}#${String(n)}`);
      return left[f]?.shift() ?? true;
    },
  });
  return { outcome, calls };
}

describe('the arguments', () => {
  it('names the suite, at most one retry, recording and the output folder', () => {
    expect(parseArgs(['--suite', 'core', '--retry', '1', '--record', '--out', 'out'])).toEqual({
      suite: 'core',
      retry: 1,
      record: true,
      out: 'out',
      reset: false,
      minutes: 60,
      fontScale: '1.0',
    });
    expect(parseArgs(['--suite', 'core', '--font-scale', '2.0']).fontScale).toBe('2.0');
    expect(parseArgs(['--suite', 'core', '--reset', '--minutes', '45'])).toMatchObject({
      reset: true,
      minutes: 45,
    });
    expect(parseArgs(['--suite', 'smoke'])).toEqual({
      suite: 'smoke',
      retry: 0,
      record: false,
      out: 'out',
      reset: false,
      minutes: 60,
      fontScale: '1.0',
    });
  });

  it.each([
    [[]],
    [['--suite', 'core; id']],
    [['--suite', 'core', '--retry', '2']],
    [['--suite', 'core', '--shard', '2']],
    [['--suite', 'core', '--minutes', '0']],
    [['--suite', 'core', '--font-scale', 'big']],
  ])('refuses %j', (argv) => {
    expect(() => parseArgs(argv)).toThrow(/maestro-run/);
  });
});

describe('the flows of e2e/maestro', () => {
  it('are read with their tags, without the sub-flows of common/ or the workspace file', () => {
    const files = flows.map((f) => f.file);
    expect(files).toContain('launch.yaml');
    expect(files).toContain('auth/sign-in.yaml');
    expect(files.filter((f) => f.startsWith('common/') || f === 'config.yaml')).toEqual([]);
    expect(flows.find((f) => f.file === 'launch.yaml')?.tags).toEqual(['launch', 'smoke']);
    expect(flows.filter((f) => f.tags.includes('core')).length).toBeGreaterThanOrEqual(9);
  });
});

describe('a flow header that cannot be read', () => {
  const folder = (name: string, text: string): string => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-flows-'));
    writeFileSync(join(dir, name), text);
    return dir;
  };

  it.each([
    ['bad.yaml', 'appId: a: b\n---\n- back\n'],
    ['tags.yaml', 'appId: a\ntags: core\n---\n- back\n'],
    ['other.yml', 'appId: a\ntags: [core]\n---\n- back\n'],
  ])('fails the run, so %s never drops out of a suite unnoticed', (name, text) => {
    expect(() => readFlows(folder(name, text))).toThrow(/maestro-run/);
  });
});

describe('what a flow is given', () => {
  // 21:30 UTC on Wed 23 Dec is already Thursday in Beirut.
  const now = new Date('2026-12-23T22:30:00Z');

  it('signs the passenger flows in as the passenger, with a search day in Beirut', () => {
    expect(flowEnv('chat/quick-reply.yaml', now)).toEqual({ PERSONA_USERNAME: 'maya.khoury' });
    expect(flowEnv('find/search-request.yaml', now)).toEqual({
      PERSONA_USERNAME: 'maya.khoury',
      SEARCH_DAY: 'Sat,? 26 Dec',
    });
    expect(flowEnv('publish/one-day-to-campus.yaml', now)).toEqual({});
    // The app names the first two days "Today" and "Tomorrow", and writes September as "Sept".
    expect(flowEnv('find/search-request.yaml', new Date('2026-08-31T09:00:00Z'))).toMatchObject({
      SEARCH_DAY: 'Wed,? 2 Sept',
    });
    // Android 14 writes "Sat, 26 Dec" and Node "Sat 26 Dec": Maestro matches the text as a regex.
    // Just after midnight in Beirut before the clocks go back, 48 hours is only one day on.
    expect(flowEnv('find/search-request.yaml', new Date('2026-10-23T21:30:00Z'))).toMatchObject({
      SEARCH_DAY: 'Mon,? 26 Oct',
    });
  });
});

describe('the browser between attempts', () => {
  it('is cleared, or Keycloak keeps the last persona and refuses the next', () => {
    expect(CLEAR_BROWSER).toEqual(['shell', 'pm', 'clear', 'com.android.chrome']);
  });
});

describe('recording', () => {
  it('films in consecutive three-minute parts until it is told to stop', () => {
    const script = recordScript('/sdcard/rec/a-1');
    expect(script).toContain('for part in 1 2 3 4');
    expect(script).toContain('[ -e /sdcard/rec/a-1/stop ] && break');
    expect(script).toContain('screenrecord --time-limit 180 /sdcard/rec/a-1/part-$part.mp4');
  });
});

describe('the quarantine list (09 §4.11)', () => {
  const entry = (name: string): string => `  - { flow: ${name}, issue: 12, date: '2026-12-23' }\n`;

  it('is empty on main', () => {
    const text = readFileSync(join(repoRoot, 'e2e/maestro/quarantine.yaml'), 'utf8');
    expect(parseQuarantine(text, flows)).toEqual([]);
  });

  it('takes at most two entries, each a flow that exists with its issue and date', () => {
    const two = `quarantine:\n${entry('launch.yaml')}${entry('auth/sign-in.yaml')}`;
    expect(parseQuarantine(two, flows)).toHaveLength(2);
    expect(() => parseQuarantine(`${two}${entry('arrival/arrived-wrap-up.yaml')}`, flows)).toThrow(
      /at most 2/,
    );
    expect(() => parseQuarantine(`quarantine:\n${entry('gone.yaml')}`, flows)).toThrow(/gone/);
    expect(() => parseQuarantine('quarantine:\n  - { flow: launch.yaml }\n', flows)).toThrow();
    expect(() => parseQuarantine('quarantined: []\n', flows)).toThrow();
  });
});

describe("Maestro's own workspace file", () => {
  it('lists the top folder flow by flow, so Maestro never reads quarantine.yaml as a flow', () => {
    const { flows: listed } = parse(
      readFileSync(join(repoRoot, 'e2e/maestro/config.yaml'), 'utf8'),
    ) as { flows: string[] };
    expect(listed).not.toContain('*');
    for (const { file } of flows)
      expect(
        listed.some((l) => l === file || l === `${file.split('/')[0] ?? ''}/*`),
        file,
      ).toBe(true);
  });
});

describe('a run', () => {
  it('runs the flows tagged with the suite, once each when they pass', () => {
    const { outcome, calls } = run();
    expect(calls).toEqual(['a/one.yaml#1', 'b/two.yaml#1']);
    expect(outcome).toMatchObject({ exitCode: 0, failed: [], flaky: [] });
  });

  it('retries a failed flow once: a pass then is flaky, not failed', () => {
    const { outcome, calls } = run({ 'a/one.yaml': [false, true] });
    expect(calls).toEqual(['a/one.yaml#1', 'a/one.yaml#2', 'b/two.yaml#1']);
    expect(outcome).toMatchObject({ exitCode: 0, failed: [], flaky: ['a/one.yaml'] });
  });

  it('fails the run for a flow that fails twice, and still runs the rest', () => {
    const { outcome, calls } = run({ 'a/one.yaml': [false, false] });
    expect(calls).toHaveLength(3);
    expect(outcome).toMatchObject({ exitCode: 1, failed: ['a/one.yaml'], flaky: [] });
  });

  it('runs and reports a quarantined flow without failing for it', () => {
    const { outcome } = run({ 'a/one.yaml': [false] }, { retry: 0, quarantine: ['a/one.yaml'] });
    expect(outcome).toMatchObject({
      exitCode: 0,
      failed: [],
      quarantined: ['a/one.yaml'],
    });
  });

  it('stops at its deadline and fails, naming what did not run', () => {
    let left = 1;
    const seen: string[] = [];
    const outcome = runSuite({
      flows: SUITE,
      suite: 'core',
      retry: 0,
      quarantine: [],
      attempt: () => true,
      timeIsUp: () => left-- === 0,
      report: (o) => seen.push(o.passed.join()),
    });
    expect(outcome).toMatchObject({ exitCode: 1, passed: ['a/one.yaml'], notRun: ['b/two.yaml'] });
    expect(seen[0]).toBe('a/one.yaml');
  });

  it('does not start a second run once the deadline has passed', () => {
    let asked = 0;
    const runs: number[] = [];
    const outcome = runSuite({
      flows: SUITE.slice(0, 1),
      suite: 'core',
      retry: 1,
      quarantine: [],
      attempt: (_file, number) => {
        runs.push(number);
        return false;
      },
      timeIsUp: () => asked++ > 0,
    });
    expect(runs).toEqual([1]);
    expect(outcome).toMatchObject({ exitCode: 1, failed: ['a/one.yaml'] });
  });

  it('fails when no flow carries the suite tag, so an empty run is never green', () => {
    expect(() =>
      runSuite({ flows: SUITE, suite: 'nothing', retry: 0, quarantine: [], attempt: () => true }),
    ).toThrow(/no flow/);
  });
});
