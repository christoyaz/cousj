// The local restore drill (design 01 §13.2-§13.3; B17), run against a fake of the machine: no Docker, no database.
import { describe, expect, it } from 'vitest';
import { drill, hostNetSql, refusal, type Machine } from './restore-drill-local.ts';
import { read } from '../checks/lib/repo.ts';

interface Fake extends Machine {
  log: string[];
}

/** A database that behaves as a restored one: the planted row comes back with the restore, the job removes it. */
function fake(options: { fail?: string; answers?: Record<string, string> } = {}): Fake {
  const log: string[] = [];
  let planted = 0;
  let atBackup = 0;
  const answer = (sql: string): string => {
    for (const [needle, value] of Object.entries(options.answers ?? {})) {
      if (sql.includes(needle)) return value;
    }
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
      if (name === 'backup.sh') atBackup = planted;
      if (name === 'restore.sh') planted = atBackup;
      return options.fail === name ? 1 : 0;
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

  it.each(['backup.sh', 'restore.sh'])(
    'stops at a failed %s and still starts the services again',
    (name) => {
      const machine = fake({ fail: name });
      expect(drill(machine).ok).toBe(false);
      expect(machine.log.at(-1)).toBe('restart');
      if (name === 'backup.sh') expect(machine.log).not.toContain('restore.sh latest --live');
    },
  );

  it("applies the deploy's own pg_net statements, read from deploy.sh", () => {
    const sql = hostNetSql(read('infra/scripts/deploy.sh'));
    expect(sql).toContain('revoke usage on schema net from public, anon, authenticated');
    expect(sql.startsWith('do $$')).toBe(true);
    expect(() => hostNetSql('#!/bin/sh')).toThrow('pg_net');
  });
});

describe('who may run it', () => {
  it("needs the word that says the local database is replaced, a Linux machine and this machine's Docker", () => {
    expect(refusal(['--replace-local-database'], {}, 'linux')).toBeNull();
    expect(refusal([], {}, 'linux')).toContain('--replace-local-database');
    expect(refusal(['--replace-local-database'], {}, 'win32')).toContain('Linux');
    expect(refusal(['--replace-local-database'], { DOCKER_HOST: 'tcp://x:1' }, 'linux')).toContain(
      'DOCKER_HOST',
    );
  });
});
