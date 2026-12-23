import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { IOS_DATA_TYPES, NOT_A_DATA_TYPE } from './ios-data-types.ts';

const root = join(import.meta.dirname, '..', '..');
const { entries } = parse(readFileSync(join(root, 'docs/data-inventory.yaml'), 'utf8')) as {
  entries: { table?: string; column?: string; source?: string }[];
};
const column = (entry: { table?: string; column?: string }) =>
  `${entry.table ?? ''}.${entry.column ?? ''}`;
const inventory = new Set(entries.map(column));
const declared = [...Object.values(IOS_DATA_TYPES).flat(), ...Object.keys(NOT_A_DATA_TYPE)];

// That the generated manifest declares exactly these types is native-guard.test.ts's assertion.
describe('the iOS privacy manifest and the data inventory (ADR 0006)', () => {
  it('names only columns the inventory has, each once', () => {
    expect(declared.filter((name) => !inventory.has(name))).toEqual([]);
    expect(declared.filter((name, i) => declared.indexOf(name) !== i)).toEqual([]);
  });

  it('places every column a member or the identity provider gives', () => {
    const given = entries.filter((e) => e.source === 'member' || e.source === 'idp').map(column);
    expect(given.filter((name) => !declared.includes(name))).toEqual([]);
  });
});
