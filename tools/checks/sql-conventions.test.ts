import { describe, expect, it } from 'vitest';
import { checkSql } from './sql-conventions.ts';

const definer = (body = 'select 1;'): string => `
create or replace function public.get_thing()
returns int
language plpgsql
security definer
set search_path = ''
as $$
begin
  ${body}
  return 1;
end;
$$;
revoke all on function public.get_thing() from public, anon;
grant execute on function public.get_thing() to authenticated;
comment on function public.get_thing() is 'Returns a thing.';
`;

describe('checkSql (design 09 §2.4 SQL row; CLAUDE.md database rules)', () => {
  it('accepts a well-formed table and SECURITY DEFINER function', () => {
    const sql = `create table private.things (id uuid primary key);
alter table private.things enable row level security;
${definer()}`;
    expect(checkSql('m.sql', sql)).toEqual([]);
  });

  it('refuses a table in our schemas without RLS in the same migration', () => {
    expect(checkSql('m.sql', 'create table if not exists public.canary (id int);')).toEqual([
      'm.sql: table public.canary has no "alter table public.canary enable row level security" in this migration',
    ]);
    expect(checkSql('m.sql', 'create table svc.jobs (id int);')).toHaveLength(1);
    expect(checkSql('m.sql', 'create table things (id int);')).toEqual([
      'm.sql: table public.things has no "alter table public.things enable row level security" in this migration',
    ]);
  });

  it('leaves tables outside our schemas alone', () => {
    expect(checkSql('m.sql', 'create table auth.other (id int);')).toEqual([]);
  });

  it('refuses a SECURITY DEFINER function without the empty search_path or the revoke pair', () => {
    const noPath = definer().replace("set search_path = ''\n", '');
    expect(checkSql('m.sql', noPath)).toEqual([
      "m.sql: function public.get_thing is SECURITY DEFINER without set search_path = ''",
    ]);
    const noRevoke = definer().replace(
      'revoke all on function public.get_thing() from public, anon;\n',
      '',
    );
    expect(checkSql('m.sql', noRevoke)).toEqual([
      'm.sql: function public.get_thing is SECURITY DEFINER without "revoke … on function public.get_thing … from public, anon"',
    ]);
  });

  it('refuses dynamic SQL built with ||', () => {
    expect(checkSql('m.sql', definer("execute 'select ' || quote_ident(x);"))).toEqual([
      'm.sql: function public.get_thing builds dynamic SQL with || (use format() with %I and %L)',
    ]);
    expect(checkSql('m.sql', definer("execute format('select %I', x);"))).toEqual([]);
  });

  it('refuses a wallet table without row level security', () => {
    expect(checkSql('m.sql', 'create table wallet.things (id int);')).toHaveLength(1);
  });

  it('refuses a public or svc function without a comment', () => {
    const noComment = definer().replace(
      "comment on function public.get_thing() is 'Returns a thing.';\n",
      '',
    );
    expect(checkSql('m.sql', noComment)).toEqual([
      'm.sql: function public.get_thing has no "comment on function"',
    ]);
    const privateFunction = noComment.replaceAll('public.get_thing', 'private.get_thing');
    expect(checkSql('m.sql', privateFunction)).toEqual([]);
  });

  it('ignores SQL comments and text inside function bodies', () => {
    const sql = `-- create table public.commented (id int);
/* create table public.block (id int); */
${definer("raise notice 'create table public.in_body (id int)';")}`;
    expect(checkSql('m.sql', sql)).toEqual([]);
  });
});

describe('checkSql, the edges of a file (B03a coverage)', () => {
  it('reads to the end of a file inside a comment, a body or a statement', () => {
    expect(checkSql('m.sql', 'create table public.t (id int); -- no newline')).toHaveLength(1);
    expect(checkSql('m.sql', 'create table public.t (id int); /* never closed')).toHaveLength(1);
    expect(
      checkSql('m.sql', 'create function private.f() returns int language sql as $$ select 1'),
    ).toEqual([]);
    expect(
      checkSql('m.sql', 'create function public.f() returns int language sql as $$ select 1'),
    ).toEqual(['m.sql: function public.f has no "comment on function"']);
  });

  it('accepts quoted names, "set search_path to" and "revoke execute"', () => {
    const sql = `create table "private"."Things" (id int);
alter table only "private"."Things" enable row level security;
create function svc.run() returns int language plpgsql security definer set search_path to ''
as $fn$ begin return 1; end; $fn$;
revoke execute on function svc.run() from public, anon;
comment on function svc.run() is 'Runs.';`;
    expect(checkSql('m.sql', sql)).toEqual([]);
  });
});

describe('review round 1 (Codex): what quoted text, overloads, procedures and format() hid', () => {
  it('reads no rule out of a string literal', () => {
    const sql = `create table private.canary (id int);
comment on table private.canary is 'alter table private.canary enable row level security';`;
    expect(checkSql('p.sql', sql)).toEqual([
      'p.sql: table private.canary has no "alter table private.canary enable row level security" in this migration',
    ]);
  });

  it('finds the attributes after a quoted body that holds a semicolon', () => {
    const sql =
      "create function private.f() returns int language sql as 'select 1;' security definer;";
    expect(checkSql('p.sql', sql)).toEqual([
      "p.sql: function private.f is SECURITY DEFINER without set search_path = ''",
      'p.sql: function private.f is SECURITY DEFINER without "revoke … on function private.f … from public, anon"',
    ]);
  });

  it('keeps the case of a quoted name', () => {
    const sql = `create table private."Trips" (id int);
create table private.trips (id int);
alter table private.trips enable row level security;`;
    expect(checkSql('p.sql', sql)).toEqual([
      'p.sql: table private."Trips" has no "alter table private."Trips" enable row level security" in this migration',
    ]);
  });

  it('needs one revoke and one comment per definition of an overloaded name', () => {
    const one = (args: string): string => `create or replace function public.f(${args}) returns int
language sql security definer set search_path = '' as $$ select 1 $$;`;
    const sql = `${one('')}
revoke all on function public.f() from public, anon;
comment on function public.f() is 'Returns one.';
${one('text')}`;
    // Round 2 added the overload refusal (one name, one argument list), which comes first.
    expect(checkSql('p.sql', sql)).toEqual([
      'p.sql: function public.f is defined with two argument lists; give each routine its own name',
      'p.sql: function public.f is SECURITY DEFINER without "revoke … on function public.f … from public, anon"',
      'p.sql: function public.f has no "comment on function"',
    ]);
  });

  it('checks a procedure like a function', () => {
    const sql = `create or replace procedure private.p() language plpgsql security definer as $$ begin null; end; $$;
grant execute on procedure private.p() to authenticated;`;
    expect(checkSql('p.sql', sql)).toEqual([
      "p.sql: procedure private.p is SECURITY DEFINER without set search_path = ''",
      'p.sql: procedure private.p is SECURITY DEFINER without "revoke … on procedure private.p … from public, anon"',
    ]);
  });

  it.each([
    "execute format('select %s', fragment);",
    "execute concat('select ', fragment);",
    'execute fragment;',
  ])('refuses dynamic SQL built outside a safe format(): %s', (statement) => {
    expect(checkSql('p.sql', definer(statement))).toEqual([
      'p.sql: function public.get_thing builds dynamic SQL outside format() with %I and %L',
    ]);
  });

  it.each([
    "execute format('select %I from %I.%I where id = %L', c, s, t, v);",
    "return query execute format('select 100%% from %I', t);",
    "execute 'select 1';",
    'grant execute on function private.x() to authenticated;',
  ])('accepts %s', (statement) => {
    expect(checkSql('p.sql', definer(statement))).toEqual([]);
  });
});

describe('review round 2 (Codex): overloads, quoted bodies and split templates', () => {
  it('refuses two definitions of one name with different arguments (each routine has its own name)', () => {
    const sql = `create function private.f() returns int language sql as $$ select 1 $$;
revoke all on function private.f() from public, anon;
create function private.f(text) returns int language sql security definer set search_path = ''
as $$ select 1 $$;`;
    expect(checkSql('p.sql', sql)).toEqual([
      'p.sql: function private.f is defined with two argument lists; give each routine its own name',
    ]);
  });

  it('checks the dynamic SQL of a single-quoted body', () => {
    const sql = `create function private.run_sql(fragment text) returns void language plpgsql
as 'begin execute concat(''select '', fragment); end;';`;
    expect(checkSql('p.sql', sql)).toEqual([
      'p.sql: function private.run_sql builds dynamic SQL outside format() with %I and %L',
    ]);
  });

  it('refuses a format() template made of adjacent literals', () => {
    expect(checkSql('p.sql', definer("execute format('select '\n  '%s', fragment);"))).toEqual([
      'p.sql: function public.get_thing builds dynamic SQL outside format() with %I and %L',
    ]);
  });
});
