// The test-only objects never reach a deployed database (design 09 §4.3, 08 §7.3; B10). The pgTAP helpers
// (schema `tests`, supabase/tests/fixtures/helpers.sql) and pgTAP exist only inside a test transaction, so:
// statically, no migration and no seed creates or uses schema `tests` or installs a test extension (what a
// staging or production database is built from); with --db, the local database, read right after
// `supabase db reset` (a staging-style database) and again after a pgTAP run, has neither.
// The 08 §5.3 Supabase Auth rules join this check with the staging profile (B16).
// The launcher is security/config-check.ts, where the design names it.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from '../checks/lib/repo.ts';

export interface SqlFile {
  path: string;
  text: string;
}

const TEST_EXTENSIONS = [
  'pgtap',
  'basejump-supabase_test_helpers',
  'supabase_test_helpers',
  'dbdev',
];
const SEED = 'supabase/seed.sql';
const TRANSACTION_ONLY = '(test helpers are installed only inside a test transaction)';

/** Every SQL file a deployed database is built from: the migrations and the seed. */
export function deployedSqlFiles(root: string = repoRoot): SqlFile[] {
  const paths = readdirSync(join(root, 'supabase/migrations'))
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => `supabase/migrations/${name}`);
  if (existsSync(join(root, SEED))) paths.push(SEED);
  return paths.map((path) => ({ path, text: readFileSync(join(root, path), 'utf8') }));
}

export function staticFindings(files: SqlFile[]): string[] {
  const findings: string[] = [];
  for (const { path, text } of files) {
    const code = text.replace(/--[^\n]*/g, '').replace(/\/\*[^]*?\*\//g, '');
    if (/\bcreate\s+schema\s+(?:if\s+not\s+exists\s+)?"?tests"?(?![\w$])/i.test(code)) {
      findings.push(`${path}: creates schema tests ${TRANSACTION_ONLY}`);
    } else if (/(?<![\w$.])"?tests"?\s*\.\s*\w/i.test(code)) {
      findings.push(`${path}: uses schema tests ${TRANSACTION_ONLY}`);
    }
    for (const extension of TEST_EXTENSIONS) {
      const pattern = new RegExp(
        `\\bcreate\\s+extension\\s+(?:if\\s+not\\s+exists\\s+)?"?${extension}"?(?![\\w-])`,
        'i',
      );
      if (pattern.test(code)) findings.push(`${path}: installs ${extension} (a test extension)`);
    }
  }
  return findings;
}

export function databaseFindings(state: { schemas: string[]; extensions: string[] }): string[] {
  const findings: string[] = [];
  if (state.schemas.includes('tests')) {
    findings.push('schema tests exists in the database (test helpers must never persist)');
  }
  for (const extension of state.extensions) {
    if (TEST_EXTENSIONS.includes(extension)) {
      findings.push(`extension ${extension} is installed in the database (a test extension)`);
    }
  }
  return findings;
}

export const STATE_SQL = `select pg_catalog.json_build_object(
  'schemas', (select pg_catalog.json_agg(nspname order by 1) from pg_catalog.pg_namespace),
  'extensions', coalesce((select pg_catalog.json_agg(extname order by 1) from pg_catalog.pg_extension), '[]'))`;
