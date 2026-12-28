// The staging wipe (tools/seed/demo-wipe.sql) and the load that follows it, against the running local stack
// (pnpm dev:up; pnpm int:test): the SQL infra/scripts/demo-reset.sh sends to staging's database, with the same
// role (supabase_admin) and in the same order (wipe, then `seed.ts --no-transaction`). What it proves: it runs on
// staging only; the members' rows, the append-only ones included, are gone and the demo ones are back; the
// reference data and the settings an admin chose survive; a failure leaves everything as it was. Every run is
// rolled back (or fails), so the local database keeps what it had.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
  'public.vehicle_models',
  'public.fuel_prices',
  'public.electricity_prices',
  'public.fx_rates',
  'public.pricing_settings',
  'private.job_runs',
  'private.route_cache',
  'private.host_status',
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

/** The same as `admin`, without blocking the test process (two sessions at once). */
function adminAsync(script: string): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(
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
      { stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.on('close', (code) => {
      resolve({ ok: code === 0, out });
    });
    child.stdin.end(script);
  });
}

/** psql as supabase_admin WITHOUT ON_ERROR_STOP, as a careless caller would run the file: it carries on after an error. */
function adminKeepGoing(script: string): { ok: boolean; out: string } {
  const result = spawnSync(
    'docker',
    ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'supabase_admin', '-d', 'postgres', '-qAt'],
    { input: script, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  return { ok: result.status === 0, out: `${result.stdout}${result.stderr}` };
}

/** A staging tester's account, with a profile and a setting it changed (a pointer from a kept table to a member). */
const TESTER_SQL = `insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at, confirmation_token,
  recovery_token, email_change_token_new, email_change)
values ('00000000-0000-0000-0000-000000000000', '${TESTER}', 'authenticated', 'authenticated', 'tester@net.demo.usj.test',
  now(), now(), '', '', '', '');
insert into public.profiles (id, first_name, last_name, badge) values ('${TESTER}', 'Tester', 'One', 'student');
update public.app_settings set updated_by = '${TESTER}' where key = 'profile';
-- what a sign-in leaves in GoTrue's tables: a session and its refresh token (foreign keys), an audit entry with an
-- address and a flow state with a provider token (no foreign key to the user)
insert into auth.sessions (id, user_id) values ('f0000000-0000-4000-8000-000000000011', '${TESTER}');
insert into auth.refresh_tokens (token, user_id, session_id) values ('fictitious-token', '${TESTER}', 'f0000000-0000-4000-8000-000000000011');
insert into auth.audit_log_entries (id, payload, ip_address) values ('f0000000-0000-4000-8000-000000000012', '{"actor_username": "tester@net.demo.usj.test"}', '203.0.113.7');
insert into auth.flow_state (id, user_id, authentication_method, provider_type, provider_access_token)
values ('f0000000-0000-4000-8000-000000000013', '${TESTER}', 'oauth', 'keycloak', 'fictitious-provider-token');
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
  'faculties', (select count(*) from public.faculties),
  'settings', (select count(*) from public.app_settings),
  'prices', (select count(*) from public.electricity_prices) + (select count(*) from public.fx_rates)
    + (select count(*) from public.pricing_settings),
  'settings_by', (select count(*) from public.app_settings where updated_by is not null),
  'legal', (select count(*) from public.legal_documents),
  'models', (select count(*) from public.vehicle_models),
  'audit', (select count(*) from private.audit_log),
  'sessions', (select count(*) from auth.sessions),
  'refresh', (select count(*) from auth.refresh_tokens),
  'auth_audit', (select count(*) from auth.audit_log_entries),
  'flow', (select count(*) from auth.flow_state),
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
  // The tests that commit a tester (to see that a refused run keeps it) must not leave it for the next one.
  const clean = (): void => {
    admin(
      `delete from auth.audit_log_entries where id = 'f0000000-0000-4000-8000-000000000012'; delete from auth.flow_state where id = 'f0000000-0000-4000-8000-000000000013'; update public.app_settings set updated_by = null where updated_by = '${TESTER}'; delete from public.profiles where id = '${TESTER}'; delete from auth.users where id = '${TESTER}';\n`,
    );
  };
  beforeEach(clean);
  afterAll(clean);

  it('empties a tester and the demo set that was there, loads the demo set, keeps the reference data', () => {
    const run = inTransaction(`${WIPE}\n${demoSql(now)}\ndiscard temp;\n${load}\n${SUMMARY}`);
    expect(run.ok, run.out).toBe(true);
    const after = last(run.out);
    expect(after['users']).toBe(40);
    expect(after['identities']).toBe(40);
    expect(after['profiles']).toBe(40);
    expect(after['issuers']).toEqual([ISSUER]);
    for (const kept of [
      'campuses',
      'holidays',
      'faculties',
      'settings',
      'prices',
      'legal',
      'models',
    ] as const) {
      expect(after[kept]).toBe(reference[kept]);
    }
  });

  it('keeps the common spots through a wipe and loads them again without a duplicate', () => {
    const count = `select json_build_object('places', (select count(*) from public.places), 'named', (select count(*) from public.places where name = 'Kaslik exit'))`;
    const run = inTransaction(
      `${WIPE}\n${demoSql(now)}\n${count};\ndiscard temp;\n${load}\n${count};`,
    );
    expect(run.ok, run.out).toBe(true);
    const lines = run.out
      .trim()
      .split('\n')
      .filter((line) => line.startsWith('{'));
    const first = JSON.parse(lines.at(-2) ?? 'null') as { places: number; named: number };
    const second = JSON.parse(lines.at(-1) ?? 'null') as { places: number; named: number };
    expect(first.named).toBe(1);
    expect(second).toEqual(first);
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
    // GoTrue's own traces of the sign-in go too, the two without a foreign key to the account included
    expect(after['sessions']).toBe(0);
    expect(after['refresh']).toBe(0);
    expect(after['auth_audit']).toBe(0);
    expect(after['flow']).toBe(0);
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

  it('wipes exactly: every table of our schemas but the kept ones, and the pinned auth tables', () => {
    const run = inTransaction(
      `${WIPE}\nselect json_build_object('set', (select json_agg(format('%I.%I', n.nspname, c.relname) order by 1) from pg_temp.demo_wipe_oids w join pg_class c on c.oid = w.oid join pg_namespace n on n.oid = c.relnamespace),
  'ours', (select json_agg(format('%I.%I', n.nspname, c.relname) order by 1) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and not c.relispartition and n.nspname in ('public', 'private', 'svc', 'wallet')
      and format('%I.%I', n.nspname, c.relname) <> all (array[${KEEP.map((k) => `'${k}'`).join(', ')}])));`,
    );
    expect(run.ok, run.out).toBe(true);
    const { set, ours } = last(run.out) as { set: string[]; ours: string[] };
    const wiped = set;
    for (const table of ours) expect(wiped, table).toContain(table);
    const auth = wiped.filter((t) => t.startsWith('auth.')).sort();
    expect(auth).toEqual(
      [
        'users',
        'identities',
        'sessions',
        'refresh_tokens',
        'one_time_tokens',
        'mfa_factors',
        'mfa_challenges',
        'mfa_amr_claims',
        'mfa_recovery_codes',
        'mfa_recovery_code_sets',
        'oauth_authorizations',
        'oauth_consents',
        'scim_users',
        'webauthn_challenges',
        'webauthn_credentials',
        'audit_log_entries',
        'flow_state',
        'saml_relay_states',
      ]
        .map((t) => `auth.${t}`)
        .sort(),
    );
  });

  it('deletes nothing when it is run without its transaction or without stopping at the first error', () => {
    expect(admin(`begin;\n${TESTER_SQL}\ncommit;\n`).ok).toBe(true);
    // Other tests of the suite leave sessions behind in a CI database: compare with the count before, not with 1.
    const before = last(admin(`${SUMMARY}\n`).out);
    // No begin: `set local` only warns, the guard and the block must still refuse; session-level app.env as a
    // psql session that was not set up by the host script would have it.
    const bare = (env: string, body: string): ReturnType<typeof admin> =>
      adminKeepGoing(`set app.env = '${env}';\n${body}\n`);
    const noBegin = bare('staging', `${WIPE}\n${SUMMARY}`);
    const prod = bare('production', `begin;\n${WIPE}\n${SUMMARY}\ncommit;\n`);
    const noStop = adminKeepGoing(
      `begin;\nset local app.env = 'production';\n\\set ON_ERROR_ROLLBACK on\n${WIPE}\n${SUMMARY}\ncommit;\n`,
    );
    const after = last(admin(`${SUMMARY}\n`).out);
    admin(`update public.app_settings set updated_by = null where key = 'profile';\n`);
    expect(noBegin.out).toMatch(/not inside a transaction/);
    expect(prod.out).toMatch(/refused/);
    expect(noStop.out).toMatch(/refused/);
    expect(after['tester']).toBe(1);
    expect(after['sessions']).toBe(before['sessions']);
    expect(after['flow']).toBe(before['flow']);
    expect(after['users']).toBe(before['users']);
  });

  it('waits for a writer that is still running, so no row is left pointing at a deleted member', async () => {
    // A second session inserts the tester's account and holds its transaction 4 s; the wipe may not run past it.
    const writer = adminAsync(`begin;\n${TESTER_SQL}\nselect pg_sleep(4);\ncommit;\n`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const started = Date.now();
    const run = await adminAsync(
      `begin;\nset local app.env = 'staging';\n${WIPE}\n${SUMMARY}\nrollback;\n`,
    );
    const waited = Date.now() - started;
    expect((await writer).ok).toBe(true);
    expect(run.ok, run.out).toBe(true);
    // Without the table locks the wipe finished at once and left the writer's rows behind.
    expect(waited).toBeGreaterThan(1500);
    expect(last(run.out)['tester']).toBe(0);
    expect(last(run.out)['sessions']).toBe(0);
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
