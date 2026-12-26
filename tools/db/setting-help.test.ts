// Every setting a migration seeds with a help key has that sentence on the console's App settings page: a key
// missing from en.json or from setting-help.ts shows the bare key name instead (found in B47's review).
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { read, repoRoot } from '../checks/lib/repo.ts';

const MIGRATIONS = 'supabase/migrations';

describe('the settings help sentences', () => {
  it("cover every limit setting the migrations seed, in en.json and on the console's page", () => {
    const sql = readdirSync(join(repoRoot, MIGRATIONS))
      .map((name) => read(`${MIGRATIONS}/${name}`))
      .join('\n');
    const keys = [...new Set([...sql.matchAll(/'(limits\.[a-z0-9_]+)'/g)].map((m) => m[1] ?? ''))];
    expect(keys.length).toBeGreaterThan(10);
    const english = JSON.parse(read('packages/i18n/en.json')) as Record<string, string>;
    const page = read('apps/console/src/components/setting-help.ts');
    const missing = keys.filter((key) => {
      const help = `settings.${key}.help`;
      return english[help] === undefined || !page.includes(`tk('${help}')`);
    });
    expect(missing).toEqual([]);
  });
});
