// 03 T-CAMP-9 (extends T-OUT-2): a campus is a place, so no lock-screen text names one. Every lock-screen
// string is a `push.` key of the English catalogue (title, generic line and the line with the trip's time); the
// campuses are read from the migration that writes the table's first rows. A test here, not beside push-text.ts:
// the functions' tests may not read files.
import { describe, expect, it } from 'vitest';
import { read } from './lib/repo.ts';

describe('lock-screen texts (T-CAMP-9)', () => {
  it('name no campus, by code, name or short name', () => {
    const sql = read('supabase/migrations/20261222160000_b23_reference_rows.sql');
    const names = [
      ...sql.matchAll(/^ {2}\('([A-Z-]+)', '((?:[^']|'')+)', '((?:[^']|'')+)',/gm),
    ].flatMap(([, code = '', name = '', short = '']) => [code, name, short]);
    expect(names, 'nine campuses, each a code, a name and a short name').toHaveLength(27);
    const catalogue = JSON.parse(read('packages/i18n/en.json')) as Record<string, string>;
    const texts = Object.entries(catalogue).filter(([key]) => key.startsWith('push.'));
    expect(texts.length, 'a title and a line for each kind').toBeGreaterThanOrEqual(22);
    // Whole words; a name can hold brackets, so it is escaped and bounded by non-letters.
    const found = texts.filter(([, text]) =>
      names.some((name) =>
        new RegExp(
          `(?<!\\p{L})${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`,
          'iu',
        ).test(text),
      ),
    );
    expect(found).toEqual([]);
  });
});
