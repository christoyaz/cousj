// The known-issues register (design 09 §3.5, 08 §25.5; B50 part 1): every row has every field the
// dossier needs, and the evidence it points at exists.
import { describe, expect, it } from 'vitest';
import { exists, read } from './lib/repo.ts';

const COLUMNS = [
  'Id',
  'Title',
  'Severity',
  'Component',
  'Evidence path',
  'Fix PR or reason',
  'Owner',
  'Date',
];

const cells = (row: string): string[] =>
  row
    .trim()
    .slice(1, -1)
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());

/** The rows of the table under "## Register", the header first and the ruler left out. */
function register(text: string): string[][] {
  const section = text.split(/^## Register$/m)[1]?.split(/^## /m)[0] ?? '';
  return section
    .split(/\r?\n/)
    .filter((row) => row.startsWith('|') && !/^\|[\s|:-]+$/.test(row))
    .map(cells);
}

function problems(rows: string[][], fileExists: (path: string) => boolean): string[] {
  const [header, ...body] = rows;
  if (header?.join() !== COLUMNS.join()) return [`the columns must be ${COLUMNS.join(', ')}`];
  const found: string[] = [];
  const seen = new Set<string>();
  body.forEach((row) => {
    const [id = '', , severity = '', , evidence = '', , owner = '', date = ''] = row;
    if (row.length !== COLUMNS.length || row.some((cell) => cell === '')) {
      found.push(`${id}: every column needs a value`);
    }
    if (!/^KI-\d{2}$/.test(id) || seen.has(id)) found.push(`${id}: the id must be a new KI-nn`);
    seen.add(id);
    // P0 and P1 are never parked here: they are fixed first (09 §3.5).
    if (!/^P[23] \((Low|Medium)\)$/.test(severity)) found.push(`${id}: severity "${severity}"`);
    const paths = [...evidence.matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? '');
    if (paths.length === 0) found.push(`${id}: no evidence path`);
    for (const path of paths) {
      if (!fileExists(path)) found.push(`${id}: ${path} does not exist`);
    }
    if (owner !== 'Claude' && owner !== 'Student') found.push(`${id}: owner "${owner}"`);
    if (!/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2} 20\d{2}$/.test(date)) {
      found.push(`${id}: date "${date}"`);
    }
  });
  return found;
}

const ROW = [
  'KI-01',
  'A title',
  'P3 (Low)',
  '`thing`',
  '`package.json`',
  'Fixed with B40',
  'Claude',
  'Wed 23 Dec 2026',
];

describe('the known-issues register', () => {
  it('accepts a full row and names what is wrong with a bad one', () => {
    expect(problems([COLUMNS, ROW], () => true)).toEqual([]);
    const bad = ['KI-1', '', 'P1 (High)', 'x', 'no path', '', 'Someone', 'today'];
    expect(problems([COLUMNS, bad], () => true)).toEqual([
      'KI-1: every column needs a value',
      'KI-1: the id must be a new KI-nn',
      'KI-1: severity "P1 (High)"',
      'KI-1: no evidence path',
      'KI-1: owner "Someone"',
      'KI-1: date "today"',
    ]);
    expect(problems([COLUMNS, ROW, ROW], () => false)).toContain(
      'KI-01: package.json does not exist',
    );
    expect(problems([['Id']], () => true)).toHaveLength(1);
  });

  it('holds complete rows that point at files of this repository', () => {
    const rows = register(read('docs/sd/known-issues.md'));
    expect(rows.length).toBeGreaterThan(1);
    expect(problems(rows, exists)).toEqual([]);
  });
});
