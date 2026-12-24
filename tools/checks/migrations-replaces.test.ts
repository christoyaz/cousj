// A later copy wins: a migration that re-creates a function from an older text silently drops what an earlier
// migration added (seen on 24 Dec 2026). So a migration after the exempt versions that creates or comments on a
// function an earlier one already touched says which version it copied: `-- replaces: <schema.name> <version>`.
// The check refuses a missing line and a line that does not name the newest earlier one.
import { describe, expect, it } from 'vitest';
import { REPLACES_AFTER, replacesViolations } from './migrations-replaces.ts';

const dir = 'supabase/migrations';
const at = (version: string, slug = 'x'): string => `${dir}/${version}_b02_${slug}.sql`;

const V1 = '20270101000000';
const V2 = '20270102000000';
const V3 = '20270103000000';

const create = (name: string, body = 'select 1', head = 'create or replace function'): string =>
  `${head} ${name}(p int) returns int\nlanguage sql as $$ ${body} $$;\n`;
const comment = (name: string): string => `comment on function ${name}(int) is 'text';\n`;
const line = (name: string, version: string): string => `-- replaces: ${name} ${version}\n`;

const check = (...migrations: [string, string][]): string[] =>
  replacesViolations(new Map(migrations.map(([version, sql]) => [at(version), sql])));

const missing = (version: string, name: string, newest: string): string =>
  `${at(version)}: ${name} already exists, so add the line "-- replaces: ${name} ${newest}" after copying its text from that migration (the live definition, if that one only patches, comments on, alters or drops it)`;
const stale = (version: string, name: string, named: string, newest: string): string =>
  `${at(version)}: ${name} is copied from ${named}, but the newest earlier definition is ${newest}: take its text (the live definition, if that one only patches, comments on, alters or drops it), re-apply your change, and write "-- replaces: ${name} ${newest}"`;

describe('replacesViolations: a re-created function names the newest text', () => {
  const first: [string, string] = [V1, create('private.f', 'select 1', 'create function')];
  const second: [string, string] = [V2, line('private.f', V1) + create('private.f', 'select 2')];

  it('accepts a new function, and a chain that names the newest version each time', () => {
    expect(check(first, second, [V3, line('private.f', V2) + create('private.f')])).toEqual([]);
  });

  it('refuses a planted old version', () => {
    expect(check(first, second, [V3, line('private.f', V1) + create('private.f')])).toEqual([
      stale(V3, 'private.f', V1, V2),
    ]);
  });

  it('refuses a missing line', () => {
    expect(check(first, [V2, create('private.f')])).toEqual([missing(V2, 'private.f', V1)]);
  });

  it('counts an earlier comment on the function as its newest text', () => {
    const commented: [string, string] = [V2, line('private.f', V1) + comment('private.f')];
    expect(check(first, commented, [V3, line('private.f', V1) + create('private.f')])).toEqual([
      stale(V3, 'private.f', V1, V2),
    ]);
  });

  it('asks a comment-only migration for the line too', () => {
    expect(check(first, [V2, comment('private.f')])).toEqual([missing(V2, 'private.f', V1)]);
  });

  it('asks for the line on drop-then-create, whatever the new arguments are', () => {
    const sql = `drop function private.f(int);\n${create('private.f', 'select 1', 'create function')}`;
    expect(check(first, [V2, sql])).toEqual([missing(V2, 'private.f', V1)]);
    expect(check(first, [V2, line('private.f', V1) + sql])).toEqual([]);
  });

  it('counts an earlier drop, also in a list of several, and an earlier alter', () => {
    const g: [string, string] = [V1, create('private.g') + create('private.f')];
    const dropped: [string, string] = [
      V2,
      'drop function if exists private.g(int), private.f(int);',
    ];
    expect(check(g, dropped, [V3, create('private.f')])).toEqual([missing(V3, 'private.f', V2)]);
    const altered: [string, string] = [V2, "alter function private.f(int) set search_path = '';"];
    expect(check(g, altered, [V3, create('private.f')])).toEqual([missing(V3, 'private.f', V2)]);
  });

  it('asks nothing of a migration that only drops', () => {
    expect(check(first, [V2, 'drop function private.f(int);'])).toEqual([]);
  });

  it('reads procedures, quoted names, any case and an unqualified name as public', () => {
    const old: [string, string] = [
      V1,
      create('public.F') + 'create procedure "private"."p"() language sql as \'\';',
    ];
    const sql =
      'CREATE OR REPLACE FUNCTION f(p int) RETURNS int LANGUAGE sql AS $f$ select 1 $f$;\n' +
      "comment on procedure private.p() is 'x';";
    expect(check(old, [V2, sql])).toEqual([
      missing(V2, 'private.p', V1),
      missing(V2, 'public.f', V1),
    ]);
  });

  it('reads no statement and no line out of comments, strings or routine bodies', () => {
    const quiet = [
      '-- create function private.f() would copy it',
      '/* outer /* create function private.f() */ comment on function private.f() */',
      "select 'create function private.f()', e'it\\'s create function private.f()';",
      create('private.h', 'select 1 -- create function private.f()'),
    ].join('\n');
    expect(check(first, [V2, quiet])).toEqual([]);
    const hidden = create('private.f', `select 1\n${line('private.f', V1)}`);
    expect(check(first, [V2, hidden])).toEqual([missing(V2, 'private.f', V1)]);
  });

  it('reads the statements inside a do block', () => {
    const sql = `do $do$ begin\n  create or replace function private.f(p int) returns int language sql as $$ select 3 $$;\nend $do$;`;
    expect(check(first, [V2, sql])).toEqual([missing(V2, 'private.f', V1)]);
  });

  // Five migrations on main append to private.audit_catalogue() like this: the newest text is then in no file as
  // written, so a later static copy must still name that migration.
  const patch = `do $m$ begin\n  execute format('create or replace function private.f(p int) returns int language sql as %L',\n    'select 1');\nend $m$;`;

  it('counts a function a do block builds with format() as touched, asking no line of the block', () => {
    expect(check(first, [V2, patch])).toEqual([]);
    expect(check(first, [V2, patch], [V3, line('private.f', V1) + create('private.f')])).toEqual([
      stale(V3, 'private.f', V1, V2),
    ]);
  });

  it('asks the line of a do block that executes a fixed text', () => {
    const fixed = `do $m$ begin\n  execute $q$ create or replace function private.f(p int) returns int language sql as 'select 1' $q$;\nend $m$;`;
    expect(check(first, [V2, fixed])).toEqual([missing(V2, 'private.f', V1)]);
    const quoted = `do $m$ begin execute 'comment on function private.f(int) is ''text'''; end $m$;`;
    expect(check(first, [V2, quoted])).toEqual([missing(V2, 'private.f', V1)]);
  });

  it('counts a fixed text of a do block that holds a percent sign, or does not start with the statement', () => {
    const run = (text: string): string => `do $m$ begin execute $q$ ${text} $q$; end $m$;`;
    const fn =
      "create or replace function private.f(p int) returns int language sql as $b$ select 1 where 'a' like 'a%' $b$";
    for (const text of [fn, `-- the copy\n${fn}`, `drop view if exists public.v; ${fn}`]) {
      expect(check(first, [V2, run(text)])).toEqual([missing(V2, 'private.f', V1)]);
    }
  });

  it('reads past a dollar tag with accented letters', () => {
    const sql = `select $é$ it's $é$;\n${create('private.f')}`;
    expect(check(first, [V2, sql])).toEqual([missing(V2, 'private.f', V1)]);
  });

  it('refuses a file it cannot read to the end, rather than miss the rest of it', () => {
    for (const open of ["select 'x", 'select $q$ x', 'select "x', '/* x']) {
      expect(check([V1, open])).toEqual([
        `${at(V1)}: a comment, a string, a quoted name or a dollar quote is not closed`,
      ]);
    }
  });

  it('asks nothing for a function of the session’s own schema', () => {
    const temp = create('pg_temp.h');
    expect(check([V1, temp], [V2, temp])).toEqual([]);
  });

  it('refuses a line it cannot read, and one for a function the migration does not copy', () => {
    expect(check([V1, '-- replaces: private.f\n'])).toEqual([
      `${at(V1)}: cannot read "-- replaces: private.f" (the format is "-- replaces: <schema.name> <14-digit version>")`,
    ]);
    expect(check(first, [V2, line('private.f', V1)])).toEqual([
      `${at(V2)}: "-- replaces: private.f ${V1}" names a function this migration neither re-creates nor comments on`,
    ]);
    expect(check([V1, line('private.f', V1) + create('private.f')])).toEqual([
      `${at(V1)}: "-- replaces: private.f ${V1}" names a function no earlier migration defines`,
    ]);
  });

  it('exempts the migrations merged before the rule by their version, but still reads them', () => {
    expect(REPLACES_AFTER).toBe('20261225302000');
    const merged: [string, string][] = [
      ['20261225301000', create('private.f')],
      [REPLACES_AFTER, create('private.f')],
    ];
    expect(check(...merged)).toEqual([]);
    expect(check(...merged, [V1, create('private.f')])).toEqual([
      missing(V1, 'private.f', REPLACES_AFTER),
    ]);
  });
});
