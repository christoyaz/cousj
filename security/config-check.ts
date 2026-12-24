// node security/config-check.ts [--db] (design 08 §5.3, 09 §4.3; B10): fails when a migration or the seed
// creates or uses schema `tests` or installs a test extension; with --db, also when the local database has
// either (run right after `supabase db reset`, it is a staging-style database). The check and its tests are
// tools/security/config-check.ts and its test file. B16a part 5: it also fails on a Supabase Auth setting
// outside 08 §5.3 in supabase/config.toml (local and CI) or the compose auth service (staging and
// production); the host's .env is preflight.sh's and the live settings smoke.sh's.
import { OVERRIDE, UPSTREAM } from '../tools/checks/compose-guard.ts';
import { read } from '../tools/checks/lib/repo.ts';
import { psqlJson } from '../tools/security/db.ts';
import {
  STATE_SQL,
  composeAuthEnv,
  databaseFindings,
  deployedAuthFindings,
  deployedSqlFiles,
  localAuthFindings,
  shadowConfigFindings,
  stagingPlainFindings,
  staticFindings,
} from '../tools/security/config-check.ts';

function main(argv: string[]): number {
  const files = deployedSqlFiles();
  const findings = [
    ...staticFindings(files),
    ...shadowConfigFindings(),
    ...localAuthFindings(read('supabase/config.toml')),
    ...deployedAuthFindings(composeAuthEnv(read(UPSTREAM), read(OVERRIDE))),
    ...stagingPlainFindings(read('infra/compose/staging.plain.env')),
  ];
  let checked = `${String(files.length)} migration and seed files, the auth settings of config.toml, compose and staging.plain.env`;
  if (argv.includes('--db')) {
    const state = psqlJson(STATE_SQL) as { schemas: string[]; extensions: string[] };
    findings.push(...databaseFindings(state));
    checked += `; the local database: ${String(state.schemas.length)} schemas, extensions ${state.extensions.join(', ')}`;
  }
  if (findings.length > 0) {
    console.error(
      'config-check: refused (design 09 §4.3: no test-only object in a deployed database; 08 §5.3: SSO only)',
    );
    for (const finding of findings) console.error(`  - ${finding}`);
    return 1;
  }
  console.log(`config-check: OK (${checked}; no schema tests, no test extension; SSO only)`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
