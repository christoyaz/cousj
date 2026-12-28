// The `look` suite (issue 1418): it opens the core screens on the demo data and takes pictures named by
// screen id, so each look fix can be compared with its board. It is run by hand after a list lands.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from './checks/lib/repo.ts';

const DIR = join(repoRoot, 'e2e/maestro/look');
const flows = () =>
  readdirSync(DIR)
    .filter((file) => file.endsWith('.yaml'))
    .map((file) => readFileSync(join(DIR, file), 'utf8'));
const pictures = () =>
  flows().flatMap((flow) =>
    [...flow.matchAll(/takeScreenshot: (\S+)/gu)].map((match) => match[1] ?? ''),
  );

const CORE = [
  ...[
    'M02',
    'M08',
    'M11',
    'M12',
    'M13',
    'M14',
    'M15',
    'M16',
    'M17',
    'M19',
    'M20',
    'M21',
    'M22',
    'M23',
  ],
  ...['M26', 'M27', 'M29', 'M42', 'M43', 'M44', 'M58', 'M59', 'M64', 'M66', 'M67'],
];

describe('the look suite', () => {
  it('tags every flow `look`, and nothing that belongs to another suite', () => {
    for (const flow of flows()) expect(flow).toMatch(/^tags:\n {2}- look\n---$/mu);
  });

  it('takes a picture of every core screen', () => {
    const taken = new Set(pictures().map((name) => name.split('-')[0]));
    expect(CORE.filter((screen) => !taken.has(screen))).toEqual([]);
  });

  it('names every picture by screen id, each name once', () => {
    const names = pictures();
    expect(names.filter((name) => !/^M\d\d[a-z]?-[a-z0-9-]+$/u.test(name))).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  });
});
