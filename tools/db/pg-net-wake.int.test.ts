// The deploy closes pg_net to members (08 §23 P1.7). Its revoke from public also took the right of the database's own
// role to call out, and private.call_function runs as that role: no push could be sent and, because the wake runs
// inside the member's own transaction, an action that notified a registered phone failed (found 25 Dec 2026). This
// runs deploy.sh's own SQL on the local database, from a self-hosted database's starting rights, in a transaction
// that is rolled back.
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { read } from '../checks/lib/repo.ts';
import { DB_CONTAINER } from '../security/db.ts';

/** The lockdown as deploy.sh sends it: its `do` block, and nothing else of the script. */
function lockdown(): string {
  const script = read('infra/scripts/deploy.sh');
  const from = script.indexOf('# pg_net closed to members');
  const block = /^do \$\$\n[\s\S]*?^end \$\$;$/m.exec(script.slice(from))?.[0];
  if (from < 0 || block === undefined) throw new Error('deploy.sh has no pg_net lockdown block');
  return block;
}

/**
 * A self-hosted database before its first deploy, as the stack's own image makes it: the network functions run as the
 * caller, are public, and nobody has them by name. (The local CLI database grants them by name instead.)
 */
const UNTOUCHED = `
do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'net'::regnamespace loop
    execute format('alter function %s security invoker', f);
  end loop;
end $$;
revoke all on all functions in schema net from postgres, anon, authenticated, service_role, supabase_functions_admin;
grant execute on all functions in schema net to public;`;

/** For a made-up member: pushes due, failed, already sent, and one due only in an hour. */
const QUEUE = `
set local session_replication_role = replica;
insert into public.notifications (id, user_id, type, ctx, dedupe_key)
select ('5a000000-0000-4000-8000-' || lpad((m + 1000)::text, 12, '0'))::uuid, '5a000000-0000-4000-8000-0000000000ff', 'rating.requested', '{}', 'pg-net-wake:' || m
from unnest(array[120, 5, 180, 90, -60]) as m;
insert into private.notification_outbox (notification_id, recipient_id, event_type, generic_key, priority, dedupe_key, not_before, next_attempt_at)
select ('5a000000-0000-4000-8000-' || lpad((m + 1000)::text, 12, '0'))::uuid, '5a000000-0000-4000-8000-0000000000ff', 'rating.requested', 'push.rating', 'low', 'pg-net-wake:' || m, now() - make_interval(mins => m), now() - make_interval(mins => m)
from unnest(array[120, 5, 180, 90, -60]) as m;
update private.notification_outbox set status = 'sent', sent_at = now() where dedupe_key = 'pg-net-wake:180';
update private.notification_outbox set status = 'failed', attempts = 1 where dedupe_key = 'pg-net-wake:90';
set local session_replication_role = origin;`;

const run = (body: string): string[] =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      DB_CONTAINER,
      'psql',
      '-X',
      '-qAt',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
    ],
    { input: `begin;\n${body}\nrollback;\n`, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  )
    .split('\n')
    .filter((line) => line !== '');

/** Calls out as postgres, as private.call_function does; the request it queues is rolled back with the rest. */
const CALL = `
select vault.create_secret('http://functions:9000', 'internal_functions_url')
  where not exists (select 1 from vault.secrets where name = 'internal_functions_url');
select vault.create_secret(repeat('s', 40), 'internal_functions_secret')
  where not exists (select 1 from vault.secrets where name = 'internal_functions_secret');
set local role postgres;
select 'queued ' || (private.call_function('notify-dispatch') > 0);
reset role;`;

/** Rights on net of every role but the database's two, and of members on its schema and tables. */
const OPEN_TO_OTHERS = `
select 'open ' || count(*) from pg_roles as r, pg_proc as p
  where p.pronamespace = 'net'::regnamespace and not r.rolsuper and r.rolname <> 'postgres' and r.rolname !~ '^pg_'
    and has_function_privilege(r.oid, p.oid, 'execute');
select 'public ' || count(*) from pg_proc as p, aclexplode(p.proacl) as a
  where p.pronamespace = 'net'::regnamespace and a.grantee = 0;
select 'members ' || count(*) from (values ('anon'), ('authenticated')) as r(role)
  where has_schema_privilege(r.role, 'net', 'usage')
    or has_table_privilege(r.role, 'net.http_request_queue', 'select,insert,update,delete')
    or has_table_privilege(r.role, 'net._http_response', 'select,insert,update,delete');`;

const PUSHES = `select dedupe_key || ' ' || status from private.notification_outbox where dedupe_key like 'pg-net-wake:%' order by not_before;`;

/** A member whose suspension ran out while the host was broken: lifting it is a job's work, and it notifies. */
const STUCK_WORK = `
set local session_replication_role = replica;
insert into auth.users (id, instance_id, aud, role)
  values ('5a000000-0000-4000-8000-0000000000fe', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
insert into public.profiles (id, first_name, last_name) values ('5a000000-0000-4000-8000-0000000000fe', 'Test', 'Member');
insert into public.profile_private (user_id, account_status, suspended_until)
  values ('5a000000-0000-4000-8000-0000000000fe', 'suspended', now() - interval '2 days');
insert into public.push_tokens (user_id, token, platform, app_version)
  values ('5a000000-0000-4000-8000-0000000000fe', 'ExponentPushToken[pgnetwake000000000000]', 'android', '0.0.0');
set local session_replication_role = origin;`;

/** The jobs whose work had failed, and what the stuck work sent. */
const CAUGHT_UP = `select 'ran ' || string_agg(distinct job, ',' order by job) from private.job_runs
  where started_at >= now() and job in ('auto-close', 'complete-deletions', 'materialise-series', 'moderation-expiry', 'trip-tick');
select 'stuck ' || event_type || ' ' || status from private.notification_outbox where recipient_id = '5a000000-0000-4000-8000-0000000000fe';`;

describe("deploy.sh's pg_net lockdown (08 §23 P1.7)", () => {
  it('lets the database call its functions, and nobody else', () => {
    const out = run([UNTOUCHED, lockdown(), CALL, OPEN_TO_OTHERS].join('\n'));
    expect(out).toContain('queued true');
    expect(out).toContain('open 0');
    expect(out).toContain('public 0');
    expect(out).toContain('members 0');
  });

  it('keeps that right when a later deploy runs it again', () => {
    const out = run([UNTOUCHED, lockdown(), lockdown(), CALL].join('\n'));
    expect(out).toContain('queued true');
  });

  it('on a host that lost the right: gives it back, catches the jobs up and drops every push then due', () => {
    const lost = `${UNTOUCHED}\nrevoke execute on all functions in schema net from public;`;
    const out = run([lost, QUEUE, STUCK_WORK, lockdown(), CALL, PUSHES, CAUGHT_UP].join('\n'));
    expect(out).toContain('queued true');
    expect(out).toContain('pg-net-wake:120 cancelled');
    expect(out).toContain('pg-net-wake:90 cancelled');
    expect(out).toContain('pg-net-wake:5 cancelled');
    expect(out).toContain('pg-net-wake:180 sent');
    expect(out).toContain('pg-net-wake:-60 pending');
    expect(out).toContain('stuck moderation.lifted cancelled');
    expect(out).toContain(
      'ran auto-close,complete-deletions,materialise-series,moderation-expiry,trip-tick',
    );
  });

  it('leaves every queued push alone when the database could call all along', () => {
    const out = run([UNTOUCHED, QUEUE, lockdown(), PUSHES].join('\n'));
    expect(out).toContain('pg-net-wake:120 pending');
    expect(out).toContain('pg-net-wake:5 pending');
    const again = run([UNTOUCHED, lockdown(), QUEUE, lockdown(), PUSHES].join('\n'));
    expect(again).toContain('pg-net-wake:120 pending');
  });
});
