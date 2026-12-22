// The staging wipe (tools/seed/demo-wipe.sql) and the load that follows it, against the running local stack
// (pnpm dev:up; pnpm int:test): the SQL infra/scripts/demo-reset.sh sends to staging's database, with the same
// role (supabase_admin) and in the same order (wipe, then `seed.ts --no-transaction`). What it proves: it runs on
// staging only; the members' rows, the append-only ones included, are gone and the demo ones are back; the
// reference data and the settings an admin chose survive; a failure leaves everything as it was. Every run is
// rolled back (or fails), so the local database keeps what it had.
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { read } from '../checks/lib/repo.ts';
import { DB_CONTAINER } from '../security/db.ts';
import { demoSql } from './seed.ts';

const WIPE = read('tools/seed/demo-wipe.sql');
const ISSUER = 'https://idp.cousj-staging.duckdns.org/realms/usj-dev';
const TESTER = 'f0000000-0000-4000-8000-000000000001';
const KEEP = [
  'public.app_settings',
  'public.campuses',
  'public.faculties',
  'public.holidays',
  'public.legal_documents',
  'public.places',
  'private.job_runs',
  'private.route_cache',
];

/** psql as supabase_admin (a superuser: demo-wipe.sql sets session_replication_role), as deploy.sh's psql_as does. */
function admin(script: string): { ok: boolean; out: string } {
  try {
    const out = execFileSync(
      'docker',
      [
        'exec',
        '-i',
        DB_CONTAINER,
        'psql',
        '-U',
        'supabase_admin',
        '-d',
        'postgres',
        '-qAt',
        '-v',
        'ON_ERROR_STOP=1',
      ],
      {
        input: script,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );
    return { ok: true, out };
  } catch (error) {
    const e = error as { stderr?: string; stdout?: string };
    return { ok: false, out: `${e.stdout ?? ''}${e.stderr ?? ''}` };
  }
}

/** A staging tester's account, with a profile and a setting it changed (a pointer from a kept table to a member). */
const TESTER_SQL = `insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at, confirmation_token,
  recovery_token, email_change_token_new, email_change)
values ('00000000-0000-0000-0000-000000000000', '${TESTER}', 'authenticated', 'authenticated', 'tester@net.demo.usj.test',
  now(), now(), '', '', '', '');
insert into public.profiles (id, first_name, last_name, badge) values ('${TESTER}', 'Tester', 'One', 'student');
update public.app_settings set updated_by = '${TESTER}' where key = 'profile';
`;

const last = (out: string): Record<string, unknown> =>
  JSON.parse(out.trim().split('\n').at(-1) ?? 'null') as Record<string, unknown>;

/** Runs `body` as the host script would (one transaction, app.env as given) and rolls it back; `body` ends with a select. */
const inTransaction = (body: string, env = 'staging'): ReturnType<typeof admin> =>
  admin(`begin;\nset local app.env = '${env}';\n${body}\nrollback;\n`);

const SUMMARY = `select json_build_object(
  'users', (select count(*) from auth.users),
  'identities', (select count(*) from auth.identities),
  'profiles', (select count(*) from public.profiles),
  'tester', (select count(*) from public.profiles where id = '${TESTER}'),
  'campuses', (select count(*) from public.campuses),
  'holidays', (select count(*) from public.holidays),
  'settings', (select count(*) from public.app_settings),
  'settings_by', (select count(*) from public.app_settings where updated_by is not null),
  'legal', (select count(*) from public.legal_documents),
  'audit', (select count(*) from private.audit_log),
  'issuers', (select json_agg(distinct issuer) from private.identity_links)
);`;

describe('demo-wipe.sql on the local database', () => {
  const now = new Date();
  const load = `${WIPE}\n${demoSql(now, ISSUER)}\n`;
  let reference: Record<string, unknown> = {};

  beforeAll(() => {
    // Whatever the local database holds (a demo seed or nothing) is emptied by the wipe, so the reference counts are
    // read from the kept tables, never from the members.
    reference = last(admin(`${SUMMARY}\n`).out);
  });
  afterAll(() => {
    admin(
      `delete from public.profiles where id = '${TESTER}'; delete from auth.users where id = '${TESTER}';\n`,
    );
  });

  it('empties a tester and the demo set that was there, loads the demo set, keeps the reference data', () => {
    const run = inTransaction(`${WIPE}\n${demoSql(now)}\ndiscard temp;\n${load}\n${SUMMARY}`);
    expect(run.ok, run.out).toBe(true);
    const after = last(run.out);
    expect(after['users']).toBe(40);
    expect(after['identities']).toBe(40);
    expect(after['profiles']).toBe(40);
    expect(after['issuers']).toEqual([ISSUER]);
    for (const kept of ['campuses', 'holidays', 'settings', 'legal'] as const) {
      expect(after[kept]).toBe(reference[kept]);
    }
  });

  it('deletes a tester and clears the setting that pointed at them', () => {
    const run = inTransaction(`${TESTER_SQL}\n${WIPE}\n${SUMMARY}`);
    expect(run.ok, run.out).toBe(true);
    const after = last(run.out);
    expect(after['users']).toBe(0);
    expect(after['profiles']).toBe(0);
    expect(after['tester']).toBe(0);
    expect(after['settings']).toBe(reference['settings']);
    expect(after['settings_by']).toBe(0);
    expect(after['audit']).toBe(0);
  });

  it('empties every table of our schemas that is not kept, and the sign-in tables', () => {
    const run = inTransaction(
      `${WIPE}\n${demoSql(now)}\n${WIPE}\nselect json_build_object('left', (select coalesce(json_agg(x.t), '[]'::json) from (
  select t from (select format('%I.%I', n.nspname, c.relname) as t,
      (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::int as n
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and not c.relispartition
      and (n.nspname in ('public', 'private', 'svc', 'wallet') or format('%I.%I', n.nspname, c.relname) in
        ('auth.users', 'auth.identities', 'auth.sessions', 'auth.refresh_tokens'))) y
  where n > 0 and t <> all (array[${KEEP.map((k) => `'${k}'`).join(', ')}])) x));`,
    );
    expect(run.ok, run.out).toBe(true);
    expect(last(run.out)['left']).toEqual([]);
  });

  it('refuses unless the database says staging', () => {
    for (const env of ['production', 'local', '']) {
      const run = inTransaction(`${WIPE}\n${SUMMARY}`, env);
      expect(run.ok).toBe(false);
      expect(run.out).toMatch(/demo wipe refused: app\.env is/);
    }
  });

  it('leaves everything as it was when it is refused or the load fails (one transaction, never committed)', () => {
    expect(admin(`begin;\n${TESTER_SQL}\ncommit;\n`).ok).toBe(true);
    const refused = admin(`begin;\nset local app.env = 'production';\n${WIPE}\ncommit;\n`);
    const failed = admin(`begin;\nset local app.env = 'staging';\n${WIPE}\nselect 1/0;\ncommit;\n`);
    const after = last(admin(`${SUMMARY}\n`).out);
    admin(`update public.app_settings set updated_by = null where key = 'profile';\n`);
    expect(refused.ok).toBe(false);
    expect(failed.ok).toBe(false);
    expect(after['tester']).toBe(1);
    expect(after['settings_by']).toBe(1);
  });

  it('keeps exactly the pinned reference tables, and each of them exists', () => {
    const match = /c_keep constant text\[\] := array\[([^\]]*)\]/.exec(WIPE);
    const keep = [...(match?.[1] ?? '').matchAll(/'([a-z_.]+)'/g)].map((m) => m[1] ?? '');
    expect(keep).toEqual(KEEP);
    const out = admin(
      `select count(*) from unnest(array[${KEEP.map((k) => `'${k}'`).join(',')}]) as k where to_regclass(k) is not null;\n`,
    );
    expect(out.out.trim()).toBe(String(KEEP.length));
  });
});
