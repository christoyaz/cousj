// The reference rows every environment needs (campuses, holidays; design 02 §14.1) live in ONE migration, so that a
// deployed host gets them too: `supabase db reset` loads supabase/seed.sql only on the local stack, and nothing in
// deploy.sh ever did. The tests that read those rows read them from here.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { read, repoRoot } from './repo.ts';

/** The repo-relative path of the migration that holds the reference rows; throws when there is none. */
export function referenceRowsPath(): string {
  const names = readdirSync(join(repoRoot, 'supabase/migrations')).filter((name) =>
    /^\d{14}_b23_reference_rows\.sql$/.test(name),
  );
  if (names.length !== 1) {
    throw new Error(
      `expected one *_b23_reference_rows.sql migration, found ${String(names.length)}`,
    );
  }
  return `supabase/migrations/${names[0] ?? ''}`;
}

/** The text of the reference-rows migration. */
export function referenceRowsSql(): string {
  return read(referenceRowsPath());
}
