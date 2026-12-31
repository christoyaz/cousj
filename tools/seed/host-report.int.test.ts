// The statement the backup job reports with (infra/scripts/lib/backup.sh host_report), run against the real
// table and read back through svc.ops_health, on the running local stack (pnpm dev:up; pnpm int:test). The
// docker stub of the script tests throws the SQL away, so only this run proves it matches the database.
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import { DB_CONTAINER, psql, psqlJson } from '../security/db.ts';

const report = (args: string): string =>
  execFileSync(
    'bash',
    [
      '-euo',
      'pipefail',
      '-c',
      `eval "$(sed -n '/^host_report() {/,/^}/p' infra/scripts/lib/backup.sh)"
db() { docker exec -i ${DB_CONTAINER} "$@"; }
log() { echo "$*"; }
host_report ${args}`,
    ],
    { cwd: repoRoot, encoding: 'utf8' },
  );

const host = (): unknown => psqlJson("select svc.ops_health(now()) -> 'host'");

describe('host_report', () => {
  let before = '';
  beforeAll(() => {
    before = psql("select coalesce(json_agg(h), '[]') from private.host_status h;\n").trim();
    psql('delete from private.host_status;\n');
  });
  afterAll(() => {
    psql(`delete from private.host_status;
insert into private.host_status select * from json_populate_recordset(null::private.host_status, '${before}');\n`);
  });

  it('writes what svc.ops_health returns, and replaces it on the next run', () => {
    expect(report('disk 2026-12-27T00:30:00Z 40')).toBe('');
    expect(report('disk 2026-12-28T00:30:00Z 61')).toBe('');
    expect(report('backup_ok 2026-12-28T00:31:00Z')).toBe('');
    expect(host()).toEqual({
      backup_at: '2026-12-28T00:31:00Z',
      disk_at: '2026-12-28T00:30:00Z',
      disk_used_pct: 61,
    });
  });

  it('logs a report the database refuses and does not fail the script', () => {
    expect(report('disk 2026-12-28T00:30:00Z 101')).toContain('could not be reported');
  });
});
