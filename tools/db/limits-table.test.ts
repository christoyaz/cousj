// B47: every row of design 08 §14.2 is walked by the pgTAP file 80-limits, so a new setting key in the design with no
// limit built turns this red. It compares keys only: the defaults are asserted by 80-limits itself. Rows whose features are not built (X1, X6) and the sign-in row
// (GoTrue and the edge, not a setting) are named here.
import { describe, expect, it } from 'vitest';
import { read } from '../checks/lib/repo.ts';

const NOT_BUILT = ['limits.uploads_per_day', 'limits.topups_per_day', 'limits.withdrawals_per_day'];

/** The settings keys of the §14.2 table. `request.*` stands for the two request keys of 03 §1.6. */
function designKeys(): string[] {
  const doc = read('docs/design/08-security-privacy.md');
  const table = doc.slice(doc.indexOf('### 14.2 Limits'), doc.indexOf('### 14.3 Tests'));
  const cells = table
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .map((line) => line.split('|').at(-2) ?? '');
  const keys = cells.flatMap((cell) =>
    [...cell.matchAll(/`([a-z]+\.[a-z0-9_*]+)`/g)].map((match) => match[1] ?? ''),
  );
  return keys.flatMap((key) =>
    key === 'request.*'
      ? ['request.max_pending_per_passenger', 'request.max_created_per_day']
      : [key],
  );
}

describe('design 08 §14.2 and 80-limits.test.sql', () => {
  it('walks every row of the table: the same settings keys', () => {
    const sql = read('supabase/tests/database/80-limits.test.sql');
    const walked = [...sql.matchAll(/^ {2}\('([a-z]+\.[a-z0-9_]+)', '/gm)].map((m) => m[1] ?? '');
    expect([...walked, ...NOT_BUILT].sort()).toEqual(designKeys().sort());
  });
});
