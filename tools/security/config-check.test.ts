// B10: the test-only objects never reach staging or production (design 09 §4.3, 08 §7.3). The pgTAP helpers
// (schema `tests`) and pgTAP itself live only inside a test transaction, so a database built from the
// migrations and the seed (a staging-style database) has neither. The check reads that SQL statically and,
// with --db, reads the database itself.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { databaseFindings, deployedSqlFiles, staticFindings } from './config-check.ts';

describe('staticFindings: the SQL that reaches a deployed database', () => {
  it('refuses a migration or seed that creates schema tests, uses it or installs a test extension', () => {
    expect(
      staticFindings([
        { path: 'a.sql', text: 'create schema tests;' },
        { path: 'b.sql', text: 'CREATE SCHEMA IF NOT EXISTS "tests";' },
        { path: 'c.sql', text: 'select tests.authenticate_as($$U-DRV$$);' },
        { path: 'd.sql', text: 'create extension if not exists pgtap with schema extensions;' },
        { path: 'e.sql', text: 'create extension "basejump-supabase_test_helpers";' },
      ]),
    ).toEqual([
      'a.sql: creates schema tests (test helpers are installed only inside a test transaction)',
      'b.sql: creates schema tests (test helpers are installed only inside a test transaction)',
      'c.sql: uses schema tests (test helpers are installed only inside a test transaction)',
      'd.sql: installs pgtap (a test extension)',
      'e.sql: installs basejump-supabase_test_helpers (a test extension)',
    ]);
  });

  it('ignores comments and other schemas whose name contains tests', () => {
    expect(
      staticFindings([
        {
          path: 'a.sql',
          text: '-- create schema tests is never done here\ncreate schema contests;',
        },
        { path: 'b.sql', text: 'select private.latests.x; select 1 from mytests.t;' },
      ]),
    ).toEqual([]);
  });

  it('passes on the committed migrations and seed', () => {
    const files = deployedSqlFiles();
    expect(files.some((file) => file.path.startsWith('supabase/migrations/'))).toBe(true);
    expect(staticFindings(files)).toEqual([]);
  });
});

describe('databaseFindings: a database after the migrations (and after a test run)', () => {
  it('passes without schema tests and without pgtap', () => {
    expect(databaseFindings({ schemas: ['public', 'private'], extensions: ['postgis'] })).toEqual(
      [],
    );
  });

  it('fails when schema tests or pgtap is present', () => {
    expect(databaseFindings({ schemas: ['public', 'tests'], extensions: ['pgtap'] })).toEqual([
      'schema tests exists in the database (test helpers must never persist)',
      'extension pgtap is installed in the database (a test extension)',
    ]);
  });
});

describe('deployedSqlFiles', () => {
  it('reads the migrations in order, then supabase/seed.sql when it exists', () => {
    const root = mkdtempSync(join(tmpdir(), 'b10-conf-'));
    mkdirSync(join(root, 'supabase/migrations'), { recursive: true });
    writeFileSync(join(root, 'supabase/migrations/2_b.sql'), 'select 2;');
    writeFileSync(join(root, 'supabase/migrations/1_a.sql'), 'select 1;');
    writeFileSync(join(root, 'supabase/migrations/README.md'), 'not sql');
    expect(deployedSqlFiles(root).map((file) => file.path)).toEqual([
      'supabase/migrations/1_a.sql',
      'supabase/migrations/2_b.sql',
    ]);
    writeFileSync(join(root, 'supabase/seed.sql'), 'create schema tests;');
    expect(staticFindings(deployedSqlFiles(root))).toEqual([
      'supabase/seed.sql: creates schema tests (test helpers are installed only inside a test transaction)',
    ]);
    rmSync(root, { recursive: true, force: true });
  });
});
