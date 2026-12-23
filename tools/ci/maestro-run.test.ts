// The Android lane's flow runner (design 09 §4.11, §5.6; B21): picks the flows of a suite, retries a failed one once,
// records each attempt, reports flaky flows, and lets a quarantined flow fail without failing the run.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';
import {
  parseArgs,
  parseQuarantine,
  readFlows,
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
    });
    expect(parseArgs(['--suite', 'smoke'])).toEqual({
      suite: 'smoke',
      retry: 0,
      record: false,
      out: 'out',
    });
  });

  it.each([
    [[]],
    [['--suite', 'core; id']],
    [['--suite', 'core', '--retry', '2']],
    [['--suite', 'core', '--shard', '2']],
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

  it('fails when no flow carries the suite tag, so an empty run is never green', () => {
    expect(() =>
      runSuite({ flows: SUITE, suite: 'nothing', retry: 0, quarantine: [], attempt: () => true }),
    ).toThrow(/no flow/);
  });
});
