// node security/config-check.ts [--db] (design 08 §5.3, 09 §4.3; B10): fails when a migration or the seed
// creates or uses schema `tests` or installs a test extension; with --db, also when the local database has
// either (run right after `supabase db reset`, it is a staging-style database). The check and its tests are
// tools/security/config-check.ts and its test file. The 08 §5.3 Supabase Auth rules join it with B16.
import { psqlJson } from '../tools/security/db.ts';
import {
  STATE_SQL,
  databaseFindings,
  deployedSqlFiles,
  staticFindings,
} from '../tools/security/config-check.ts';

function main(argv: string[]): number {
  const files = deployedSqlFiles();
  const findings = staticFindings(files);
  let checked = `${String(files.length)} migration and seed files`;
  if (argv.includes('--db')) {
    const state = psqlJson(STATE_SQL) as { schemas: string[]; extensions: string[] };
    findings.push(...databaseFindings(state));
    checked += `; the local database: ${String(state.schemas.length)} schemas, extensions ${state.extensions.join(', ')}`;
  }
  if (findings.length > 0) {
    console.error(
      'config-check: refused (design 09 §4.3: test-only objects never reach a deployed database)',
    );
    for (const finding of findings) console.error(`  - ${finding}`);
    return 1;
  }
  console.log(`config-check: OK (${checked}; no schema tests, no test extension)`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
