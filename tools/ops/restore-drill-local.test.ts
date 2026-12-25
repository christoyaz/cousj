// The local restore drill (design 01 §13.2-§13.3; B17), run against a fake of the machine: no Docker, no database.
import { describe, expect, it } from 'vitest';
import { settleSql, drill, hostNetSql, refusal, type Machine } from './restore-drill-local.ts';
import { read } from '../checks/lib/repo.ts';

interface Fake extends Machine {
  log: string[];
}

/** A database that behaves as a restored one: the planted row comes back with the restore, the job removes it. */
function fake(
  options: { fail?: string; status?: number; answers?: Record<string, string> } = {},
): Fake {
  const log: string[] = [];
  let planted = 0;
  let atBackup = 0;
  let audit = 0;
  let pushes = 0;
  let pushesAtBackup = 0;
  const answer = (sql: string): string => {
    for (const [needle, value] of Object.entries(options.answers ?? {})) {
      if (sql.includes(needle)) return value;
    }
    if (sql.includes('private.audit(')) audit += 2;
    // A job on restored data queues pushes again; only a cancel after the last job leaves none.
    const job = sql.lastIndexOf('select private.job_');
    const cancel = sql.indexOf('update private.notification_outbox');
    if (job >= 0 && job > cancel && sql !== 'select private.job_trip_tick(now())') pushes = 1;
    if (cancel >= 0 && cancel > job) pushes = 0;
    if (sql.includes('insert into private.notification_outbox')) pushes = 1;
    else if (sql.includes("set status = 'sent'")) pushes = 0;
    else if (sql.includes('from private.notification_outbox')) return String(pushes);
    if (sql.includes('from private.audit_log')) return String(audit);
    if (sql.includes('insert into private.rate_limit_counters')) planted = 1;
    else if (sql.includes('delete from private.rate_limit_counters')) planted = 0;
    if (sql.includes('job_privacy_retention')) planted = 0;
    if (sql.includes('from private.rate_limit_counters where')) return String(planted);
    if (sql.includes('schema_migrations')) return '172';
    if (sql.includes('from cron.job')) return '9';
    if (sql.includes('private_only')) return 't';
    if (sql.includes('verify_audit_chain')) return '0';
    if (sql.includes('has_schema_privilege')) return 'f';
    if (sql.includes('from private.job_runs')) return 'none';
    return '';
  };
  return {
    log,
    sql: (statement) => answer(statement),
    script: (name, args) => {
      log.push([name, ...args].join(' '));
      if (name === 'backup.sh') [atBackup, pushesAtBackup] = [planted, pushes];
      if (name === 'restore.sh') [planted, pushes] = [atBackup, pushesAtBackup];
      return options.fail === name ? (options.status ?? 1) : 0;
    },
    restart: () => {
      log.push('restart');
    },
  };
}

describe('the local restore drill', () => {
  it('backs up, drills into a scratch database, replaces the local database, then starts the services again', () => {
    const machine = fake();
    const { ok, lines } = drill(machine);
    expect(lines.filter((line) => line.startsWith('FAIL'))).toEqual([]);
    expect(ok).toBe(true);
    expect(machine.log).toEqual([
      'backup.sh',
      'restore-drill.sh',
      'restore.sh latest --live',
      'restart',
    ]);
    expect(lines.join('\n')).toContain('expired data came back with the restore');
    expect(lines.join('\n')).toContain('the retention job removed it again');
  });

  it.each([
    ['from cron.job', '8', 'scheduled jobs'],
    ['private_only', 'f', 'Realtime'],
    ['has_schema_privilege', 't', 'pg_net'],
    ['verify_audit_chain', '2', 'audit chain'],
    ['from private.job_runs', 'retention_chat: P0001', 'retention job'],
  ])('fails when the restored database answers %s with %s', (needle, value, named) => {
    let restored = false;
    const machine = fake();
    const sql = machine.sql.bind(machine);
    const script = machine.script.bind(machine);
    machine.script = (name, args) => {
      if (name === 'restore.sh') restored = true;
      return script(name, args);
    };
    machine.sql = (statement) => (restored && statement.includes(needle) ? value : sql(statement));
    const { ok, lines } = drill(machine);
    expect(ok).toBe(false);
    expect(lines.some((line) => line.startsWith('FAIL') && line.includes(named))).toBe(true);
  });

  it('does not count an empty audit log as a chain that holds', () => {
    const machine = fake({ answers: { 'from private.audit_log': '0' } });
    const { ok, lines } = drill(machine);
    expect(ok).toBe(false);
    expect(lines.some((line) => line.startsWith('FAIL') && line.includes('audit'))).toBe(true);
  });

  it.each(['backup.sh', 'restore-drill.sh', 'restore.sh'])('stops at an interrupted %s', (name) => {
    const machine = fake({ fail: name, status: 130 });
    expect(drill(machine).ok).toBe(false);
    expect(machine.log.at(-1)).toBe('restart');
    expect(machine.log.at(-2)?.startsWith(name)).toBe(true);
  });

  it.each(['backup.sh', 'restore.sh'])(
    'stops at a failed %s and still starts the services again',
    (name) => {
      const machine = fake({ fail: name });
      expect(drill(machine).ok).toBe(false);
      expect(machine.log.at(-1)).toBe('restart');
      if (name === 'backup.sh') expect(machine.log).not.toContain('restore.sh latest --live');
    },
  );

  it('says to reset the local database when the live replacement fails, as the saved copy goes with the folder', () => {
    const failed = drill(fake({ fail: 'restore.sh' }));
    expect(failed.lines.join('\n')).toContain('pnpm db:reset');
    const earlier = drill(fake({ fail: 'backup.sh' }));
    expect(earlier.lines.join('\n')).not.toContain('pnpm db:reset');
  });

  it('sees the unsent push come back, and cancels it with the statement of the runbook', () => {
    const { ok, lines } = drill(fake());
    expect(ok).toBe(true);
    expect(lines).toContain(
      'PASS the unsent push came back with the restore, as it was in the backup',
    );
    expect(lines).toContain(
      'PASS the runbook’s statements left no push to send again, also after the next tick',
    );
  });

  it('reads the settling statements from the runbook: the jobs first, the cancel last', () => {
    const statements = settleSql(read('docs/runbooks/backups.md'))
      .split(';')
      .map((statement) => statement.trim())
      .filter((statement) => statement !== '');
    expect(statements.slice(0, -1)).toEqual(
      [
        'privacy_retention',
        'trip_tick',
        'auto_close',
        'moderation_expiry',
        'materialise_series',
      ].map((job) => `select private.job_${job}(now())`),
    );
    expect(statements.at(-1)).toMatch(
      /^update private\.notification_outbox set status = 'cancelled'[^]*'pending', 'sending', 'failed'\)$/,
    );
    expect(() => settleSql('no statements here')).toThrow('runbook');
  });

  it("applies the deploy's own pg_net statements, read from deploy.sh", () => {
    const sql = hostNetSql(read('infra/scripts/deploy.sh'));
    expect(sql).toContain('revoke usage on schema net from public, anon, authenticated');
    expect(sql.startsWith('do $$')).toBe(true);
    expect(() => hostNetSql('#!/bin/sh')).toThrow('pg_net');
  });
});

describe('who may run it', () => {
  const socket = 'unix:///var/run/docker.sock';
  const ask = (
    argv = ['--replace-local-database'],
    env = {},
    platform = 'linux',
    uid = 0,
    endpoint = socket,
  ) => refusal({ argv, env, platform, uid, endpoint });

  it('needs the word that says the local database is replaced, a Linux machine and root', () => {
    expect(ask()).toBeNull();
    expect(ask([])).toContain('--replace-local-database');
    expect(ask(undefined, {}, 'win32')).toContain('Linux');
    expect(ask(undefined, {}, 'linux', 1000)).toContain('root');
  });

  it('runs only against this machine’s Docker, however another one was chosen', () => {
    expect(ask(undefined, { DOCKER_HOST: 'tcp://x:1' })).toContain('DOCKER_HOST');
    expect(ask(undefined, {}, 'linux', 0, 'tcp://staging:2376')).toContain('tcp://staging:2376');
    expect(ask(undefined, {}, 'linux', 0, 'ssh://root@staging')).toContain('ssh://');
    expect(ask(undefined, {}, 'linux', 0, '')).toContain('local Docker socket');
  });
});
