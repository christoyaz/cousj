// The backup scripts of infra/scripts (design 01 §13; B17), run with bash against a scratch host folder and a
// stub Docker, so no database, restic repository, network or real host is touched. What they guard: backup.sh
// dumps, verifies, then pushes to restic and only then writes backup_ok; no secret value is printed or put on
// a command line; restore.sh never touches the live database without --live and a typed phrase; and
// restore-drill.sh works only on a scratch database and drops it again.
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  statSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { parseEnvNames } from './env-check.ts';
import { read, repoRoot } from './lib/repo.ts';

// Every test of this file starts shell scripts (backup.sh and restore.sh), so each gets 30 s, not Vitest's 5 s: CI's unit job failed on
// 22 Dec when one took over 5 s on a loaded runner. Only the limit grows; no assertion, wait or retry is added.
vi.setConfig({ testTimeout: 30_000 });

const SCRIPTS = join(repoRoot, 'infra/scripts');
// Fictitious, and low in entropy on purpose (gitleaks); the shapes are those the scripts accept.
const PASSWORD = 'fictitious-restic-password-0123456789abcdef';
const KEY = `${'k'.repeat(86)}==`;
const SAS = `sv=2022-11-02&sr=c&sp=racwdl&se=2027-03-01T00%3A00%3A00Z&spr=https&sig=${'s'.repeat(43)}`;
const VALUES = {
  APP_ENV: 'staging',
  RESTIC_REPOSITORY: 'azure:cousj-backups:/staging',
  RESTIC_PASSWORD: PASSWORD,
  AZURE_ACCOUNT_NAME: 'cousjtestbackups',
  AZURE_ACCOUNT_SAS: SAS,
};
const TOC = [
  '; fake table of contents',
  '1; 0 0 EXTENSION - pg_cron',
  '2; 0 0 EXTENSION - postgis',
  '3; 0 0 ACL cron FUNCTION schedule(schedule text) supabase_admin',
  '4; 0 17755 TABLE DATA cron job supabase_admin',
  '5; 0 0 TABLE DATA public trips supabase_admin',
].join('\n');

// One stub for `docker` (fixtures/backup-docker-stub.sh): it logs every call, answers the Compose database
// calls by the text of the command, and plays restic (a repository that exists once `init` ran, a restore that
// unpacks $COUSJ_ROOT/snapshot).
const DOCKER = readFileSync(join(import.meta.dirname, 'fixtures/backup-docker-stub.sh'), 'utf8');
const DATE = readFileSync(join(import.meta.dirname, 'fixtures/backup-date-stub.sh'), 'utf8');

interface Host {
  root: string;
  calls: () => string;
  run: (
    script: string,
    args?: string[],
    extra?: string | Record<string, string>,
  ) => { status: number | null; out: string };
}

function host(overrides: Record<string, string | undefined> = {}): Host {
  const root = mkdtempSync(join(tmpdir(), 'cousj-backup-'));
  mkdirSync(join(root, 'snapshot'));
  mkdirSync(join(root, 'bin'));
  mkdirSync(join(root, 'data/storage'), { recursive: true });
  const env: Record<string, string | undefined> = {
    COUSJ_DATA_DIR: join(root, 'data'),
    ...VALUES,
    ...overrides,
  };
  writeFileSync(
    join(root, '.env'),
    Object.entries(env)
      .filter(([, value]) => value !== undefined)
      .map(([name, value]) => `${name}=${value ?? ''}`)
      .join('\n'),
  );
  writeFileSync(join(root, 'toc'), TOC);
  writeFileSync(join(root, 'counts'), 'public.trips|10\nsvc.jobs|2\n');
  writeFileSync(join(root, 'counts-restored'), 'public.trips|10\nsvc.jobs|2\n');
  writeFileSync(join(root, 'snapshot/postgres.dump'), 'PGDMP-FAKE');
  writeFileSync(join(root, 'snapshot/globals.sql'), '-- fake globals');
  writeFileSync(
    join(root, 'snapshot/manifest.txt'),
    '# cousj backup manifest\nmigrations|3|20261201000000\nrows|public.trips|10|10\nrows|svc.jobs|2|2\n',
  );
  // Free space and inodes of the data filesystem, set by the tests (a lot by default).
  writeFileSync(
    join(root, 'bin/df'),
    `#!/usr/bin/env bash\nif [[ "$*" == *pcent* ]]; then [[ -e "$COUSJ_ROOT/df-pcent-fails" ]] && exit 1; printf 'Use%%\\n %s%%\\n' "$(cat "$COUSJ_ROOT/df-pcent" 2>/dev/null || echo 37)"; exit 0; fi\nf=df-avail; [[ "$*" == *iavail* ]] && f=df-iavail\nprintf 'Avail\\n%s\\n' "$(cat "$COUSJ_ROOT/$f" 2>/dev/null || echo 9000000000000)"\n`,
  );
  chmodSync(join(root, 'bin/df'), 0o755);
  writeFileSync(join(root, 'bin/docker'), DOCKER);
  writeFileSync(join(root, 'bin/date'), DATE);
  chmodSync(join(root, 'bin/docker'), 0o755);
  chmodSync(join(root, 'bin/date'), 0o755);
  return {
    root,
    calls: () =>
      existsSync(join(root, 'calls.log')) ? readFileSync(join(root, 'calls.log'), 'utf8') : '',
    // A string is typed on standard input (the --live phrase); an object is added to the environment.
    run: (script, args = [], extra = {}) => {
      const input = typeof extra === 'string' ? extra : '';
      const result = spawnSync('bash', [resolve(SCRIPTS, script), ...args], {
        encoding: 'utf8',
        input,
        env: {
          ...process.env,
          PATH: `${join(root, 'bin')}:${process.env['PATH'] ?? ''}`,
          COUSJ_ROOT: root,
          ...(typeof extra === 'string' ? {} : extra),
        },
      });
      return { status: result.status, out: `${result.stdout}${result.stderr}` };
    },
  };
}

const secretsIn = (text: string): string[] =>
  [PASSWORD, KEY, SAS, VALUES.AZURE_ACCOUNT_NAME].filter((value) => text.includes(value));

const stampOf = (h: Host): string | undefined => {
  const file = join(h.root, 'backups/backup_ok');
  return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
};
const callLines = (h: Host): string[] => h.calls().split('\n');

describe('backup.sh (01 §13.2)', () => {
  it('dumps, verifies, takes the manifest, pushes to restic, applies retention, then writes backup_ok', () => {
    const h = host();
    const { status, out } = h.run('backup.sh');
    expect(status, out).toBe(0);
    const calls = callLines(h);
    const at = (needle: string): number => calls.findIndex((line) => line.includes(needle));
    expect(at('pg_dump ')).toBeGreaterThan(-1);
    expect(at('pg_dump ')).toBeLessThan(at('pg_restore --list'));
    expect(at('pg_restore --list')).toBeLessThan(at(' backup '));
    expect(at(' backup ')).toBeLessThan(at(' forget '));
    expect(calls[at(' forget ')]).toContain('--keep-daily 7 --keep-weekly 4 --prune');
    expect(calls[at(' backup ')]).toContain('/data/stage');
    expect(calls[at(' backup ')]).toContain('/data/storage:ro');
    expect(calls[at(' backup ')]).toContain('--hostname cousj-staging');
    expect(stampOf(h)).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(calls.some((line) => line.includes(' check '))).toBe(false); // a Monday
    const manifest = readFileSync(join(h.root, 'backups/staging/manifest.txt'), 'utf8');
    expect(manifest).toContain('migrations|3|20261201000000');
    expect(manifest).toContain('rows|public.trips|10|10');
  });

  // 01 §11: an export file is deleted 24 hours after it is made; a snapshot keeps what it holds for 28 days. Storage's
  // file backend writes data/storage/<GLOBAL_S3_BUCKET>/<tenant>/<bucket>/<name>/<version>, hence the two `*`
  // (restic's `*` never crosses a `/`). The stub cannot apply the pattern: a real restic run is in the pull request.
  it('leaves the data export files out of the snapshot, and nothing else of the storage files', () => {
    const h = host();
    expect(h.run('backup.sh').status).toBe(0);
    const backup = callLines(h).find((line) => line.includes(' backup ')) ?? '';
    expect(backup).toContain(
      'backup --tag nightly --exclude /data/storage/*/*/exports /data/stage /data/storage',
    );
    expect(backup.match(/--exclude/g)).toHaveLength(1);
  });

  it('records the range of a row count that changed while the dump ran, and a table seen on one side', () => {
    const h = host();
    writeFileSync(join(h.root, 'counts-after'), 'public.trips|14\nsvc.jobs|1\nsvc.late|3\n');
    expect(h.run('backup.sh').status).toBe(0);
    const manifest = readFileSync(join(h.root, 'backups/staging/manifest.txt'), 'utf8');
    expect(manifest).toContain('rows|public.trips|10|14');
    expect(manifest).toContain('rows|svc.jobs|1|2');
    expect(manifest).toContain('rows|svc.late|0|3');
  });

  it('prints no secret and puts none on a command line; restic gets only the credential it will use', () => {
    const h = host({ AZURE_ACCOUNT_KEY: KEY });
    const { out } = h.run('backup.sh');
    expect(secretsIn(out)).toEqual([]);
    expect(secretsIn(h.calls())).toEqual([]);
    const seen = readFileSync(join(h.root, 'env-seen.log'), 'utf8');
    for (const name of [
      'RESTIC_REPOSITORY',
      'RESTIC_PASSWORD',
      'AZURE_ACCOUNT_NAME',
      'AZURE_ACCOUNT_SAS',
    ])
      expect(seen).toContain(name);
    expect(seen).not.toContain('AZURE_ACCOUNT_KEY'); // the SAS wins: restic would prefer a key
    expect(h.calls()).toContain('-e RESTIC_PASSWORD ');
    expect(h.calls()).not.toContain('-e AZURE_ACCOUNT_KEY');
  });

  it('falls back to the account key, and refuses a file that holds neither, or a bad SAS', () => {
    const key = host({ AZURE_ACCOUNT_SAS: undefined, AZURE_ACCOUNT_KEY: KEY });
    expect(key.run('backup.sh').status).toBe(0);
    expect(readFileSync(join(key.root, 'env-seen.log'), 'utf8')).toContain('AZURE_ACCOUNT_KEY');
    expect(secretsIn(key.calls())).toEqual([]);
    const none = host({ AZURE_ACCOUNT_SAS: undefined });
    const refused = none.run('backup.sh');
    expect(refused.status).toBe(1);
    expect(refused.out).toContain('AZURE_ACCOUNT_SAS');
    expect(refused.out).toContain('AZURE_ACCOUNT_KEY');
    for (const sas of [
      'sr=c&sp=racwdl&se=2027&no-signature-here-0123456789012345',
      SAS.replace('sr=c', 'srt=sco'), // an account SAS reaches more than the one container
    ]) {
      expect(host({ AZURE_ACCOUNT_SAS: sas }).run('backup.sh').status, sas).toBe(1);
    }
  });

  it('pins the restic image by digest, from images.lock, with no extra privilege', () => {
    const h = host();
    h.run('backup.sh');
    const lock = read('infra/compose/images.lock');
    const image = /^restic\/restic:[0-9.]+@sha256:[0-9a-f]{64}$/m.exec(lock)?.[0];
    expect(image).toBeDefined();
    const runs = callLines(h).filter((line) => line.startsWith('docker run '));
    expect(runs.length).toBeGreaterThan(2);
    for (const run of runs) {
      expect(run).toContain(` ${image ?? ''} `);
      expect(run).toContain('--security-opt no-new-privileges');
      expect(run).toContain('--cap-drop ALL');
      expect(run).toContain('--read-only');
      expect(run).not.toContain('--privileged');
      const caps = [...run.matchAll(/--cap-add (\S+)/g)].map((match) => match[1]);
      expect(caps.every((cap) => cap === 'DAC_READ_SEARCH')).toBe(true);
    }
  });

  it('initialises the repository only when restic says it does not exist (exit 10)', () => {
    const h = host();
    h.run('backup.sh');
    expect(h.calls()).toContain(' init');
    const again = host();
    writeFileSync(join(again.root, 'repo-exists'), '');
    again.run('backup.sh');
    expect(again.calls()).not.toContain(' init');
    const broken = host(); // restic cannot open it for another reason: no init, a message, no backup_ok
    writeFileSync(join(broken.root, 'cat-fails'), '');
    const { status, out } = broken.run('backup.sh');
    expect(status).toBe(1);
    expect(out).toContain('restic cannot open the repository');
    expect(broken.calls()).not.toContain(' init');
    expect(broken.calls()).not.toContain(' backup ');
  });

  it('refuses a missing or malformed setting, naming the variable only, before any Docker call', () => {
    for (const [name, value] of [
      ['APP_ENV', 'dev'],
      ['RESTIC_PASSWORD', undefined],
      ['RESTIC_PASSWORD', 'short'],
      ['RESTIC_REPOSITORY', 'local:/tmp/oops'],
      ['AZURE_ACCOUNT_NAME', 'Has Space'],
    ] as const) {
      const h = host({ [name]: value });
      const { status, out } = h.run('backup.sh');
      expect(status).toBe(1);
      expect(out).toContain(name);
      expect(secretsIn(out)).toEqual([]);
      expect(value === undefined || !out.includes(value)).toBe(true);
      expect(h.calls()).toBe('');
    }
  });

  it('stops before restic, and writes no backup_ok, when the dump fails, does not verify or is empty', () => {
    for (const [name, file, content] of [
      ['the dump fails', 'dump-fails', ''],
      ['the list fails', 'list-fails', ''],
      ['only comments', 'toc', '; only comments\n'],
      ['nothing at all', 'toc', ''],
    ] as const) {
      const h = host();
      writeFileSync(join(h.root, file), content);
      const { status } = h.run('backup.sh');
      expect(status, name).not.toBe(0);
      expect(h.calls()).not.toContain(' backup ');
      expect(stampOf(h)).toBeUndefined();
    }
  });

  it('keeps an older backup_ok when restic backup, forget or the Sunday check fails', () => {
    for (const [failing, weekday] of [
      ['^backup ', '1'],
      ['^forget ', '1'],
      ['^check ', '7'],
    ] as const) {
      const h = host();
      mkdirSync(join(h.root, 'backups'));
      writeFileSync(join(h.root, 'backups/backup_ok'), 'old');
      writeFileSync(join(h.root, 'restic-fails'), failing);
      const { status, out } = h.run('backup.sh', [], { STUB_WEEKDAY: weekday });
      expect(status, failing).not.toBe(0);
      expect(stampOf(h), failing).toBe('old');
      if (failing !== '^backup ') expect(out).toMatch(/error: restic (forget|check) /);
    }
  });

  describe('the status folder ops-health reads (01 §14.5; B17)', () => {
    const statusOf = (h: Host, name: string): string | undefined => {
      const file = join(h.root, 'data/status', name);
      return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
    };

    it('leaves backup_ok and the disk use in data/status, readable by the functions container', () => {
      const h = host();
      writeFileSync(join(h.root, 'df-pcent'), '61');
      const { status, out } = h.run('backup.sh');
      expect(status, out).toBe(0);
      const stamp = (stampOf(h) ?? '').trim();
      expect(stamp).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
      expect(statusOf(h, 'backup_ok')).toBe(`${stamp}\n`);
      expect(statusOf(h, 'disk')).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ 61\n$/);
      expect(statSync(join(h.root, 'data/status')).mode & 0o777).toBe(0o755);
      for (const name of ['backup_ok', 'disk'])
        expect(statSync(join(h.root, 'data/status', name)).mode & 0o777, name).toBe(0o644);
      expect(readdirSync(join(h.root, 'data/status')).sort()).toEqual(['backup_ok', 'disk']);
      expect(
        secretsIn(out + (statusOf(h, 'disk') ?? '') + (statusOf(h, 'backup_ok') ?? '')),
      ).toEqual([]);
    });

    it("sets the folder to 0755 itself, whatever mode it had or the caller's umask gives", () => {
      const h = host();
      mkdirSync(join(h.root, 'data/status'), { recursive: true, mode: 0o700 });
      chmodSync(join(h.root, 'data/status'), 0o700);
      expect(h.run('backup.sh').status).toBe(0);
      expect(statSync(join(h.root, 'data/status')).mode & 0o777).toBe(0o755);
    });

    // Issue 1353: a function of the self-hosted runtime cannot read a mounted file, so ops-health also needs the two
    // facts in the database.
    it('writes the two facts to the database too, the disk use first and backup_ok only at the end', () => {
      const h = host();
      writeFileSync(join(h.root, 'df-pcent'), '61');
      expect(h.run('backup.sh').status).toBe(0);
      const stamp = (stampOf(h) ?? '').trim();
      const reports = callLines(h).filter((line) => line.includes(' -v name='));
      expect(reports[0]).toMatch(/exec -T db psql .* -v name=disk -v at=\S+Z -v pct=61$/);
      expect(reports.at(-1)).toContain(`-v name=backup_ok -v at=${stamp} -v pct=`);
      expect(reports.map((line) => /name=(\w+)/.exec(line)?.[1])).toEqual([
        'disk',
        'disk',
        'backup_ok',
      ]);
    });

    it('does not fail the backup when the report to the database fails, and says so', () => {
      const h = host();
      writeFileSync(join(h.root, 'report-fails'), '');
      const run = h.run('backup.sh');
      expect(run.status).toBe(0);
      expect(stampOf(h)).toBeDefined();
      expect(run.out).toContain('backup: backup_ok could not be reported to the database');
      expect(run.out).toContain('backup: disk could not be reported to the database');
    });

    it('reports no backup_ok to the database when the backup fails', () => {
      const h = host();
      writeFileSync(join(h.root, 'dump-fails'), '');
      expect(h.run('backup.sh').status).not.toBe(0);
      expect(h.calls()).toContain('-v name=disk');
      expect(h.calls()).not.toContain('-v name=backup_ok');
    });

    it('writes the disk use first, so a backup that dies on a full disk still reports it', () => {
      const h = host();
      writeFileSync(join(h.root, 'df-pcent'), '93');
      writeFileSync(join(h.root, 'dump-fails'), '');
      expect(h.run('backup.sh').status).not.toBe(0);
      expect(statusOf(h, 'disk')).toMatch(/ 93\n$/);
      expect(statusOf(h, 'backup_ok')).toBeUndefined();
    });

    it('keeps an older status backup_ok when restic fails, as it does for backups/backup_ok', () => {
      const h = host();
      mkdirSync(join(h.root, 'data/status'), { recursive: true });
      writeFileSync(join(h.root, 'data/status/backup_ok'), '2026-12-17T02:00:00Z\n');
      writeFileSync(join(h.root, 'restic-fails'), '^forget ');
      expect(h.run('backup.sh').status).not.toBe(0);
      expect(statusOf(h, 'backup_ok')).toBe('2026-12-17T02:00:00Z\n');
    });

    it('does not fail the backup when the disk use cannot be read, and writes no figure then', () => {
      const h = host();
      writeFileSync(join(h.root, 'df-pcent-fails'), '');
      const { status, out } = h.run('backup.sh');
      expect(status, out).toBe(0);
      expect(out).toContain('the disk use could not be read');
      expect(statusOf(h, 'disk')).toBeUndefined();
      expect(statusOf(h, 'backup_ok')).toBeDefined();
    });
  });

  it('runs restic check on Sundays only, on a 5 % sample', () => {
    const sunday = host();
    expect(sunday.run('backup.sh', [], { STUB_WEEKDAY: '7' }).status).toBe(0);
    expect(sunday.calls()).toContain(' check --read-data-subset=5%');
    expect(stampOf(sunday)).toBeDefined();
  });

  it("finds its release when run through the host's bin link, as the timer does (B16b)", () => {
    // /opt/cousj/bin is a link to bin-releases/<sha>, which holds only the host scripts: the release (images.lock,
    // the Compose files) is the one /opt/cousj/current points to, not two folders above the script.
    const h = host();
    const bin = join(h.root, 'host/bin-releases/abc');
    mkdirSync(join(bin, 'lib'), { recursive: true });
    for (const file of ['backup.sh', 'lib/common.sh', 'lib/backup.sh']) {
      writeFileSync(join(bin, file), readFileSync(join(SCRIPTS, file), 'utf8'));
    }
    symlinkSync('bin-releases/abc', join(h.root, 'host/bin'));
    const release = join(h.root, 'releases/abc');
    mkdirSync(join(release, 'infra/compose'), { recursive: true });
    for (const file of ['images.lock', 'docker-compose.yml']) {
      writeFileSync(join(release, 'infra/compose', file), read(`infra/compose/${file}`));
    }
    symlinkSync('releases/abc', join(h.root, 'current'));
    const { status, out } = h.run(join(h.root, 'host/bin/backup.sh'));
    expect(status, out).toBe(0);
    expect(out).toContain('backup: done');
    expect(h.calls()).toContain(`-f ${release}/infra/compose/docker-compose.yml`);
  });

  it('takes no argument', () => {
    const h = host();
    expect(h.run('backup.sh', ['--now']).status).toBe(1);
    expect(h.calls()).toBe('');
  });
});

describe('restore.sh (01 §13.2)', () => {
  const dbCalls = (h: Host): string[] =>
    h
      .calls()
      .split('\n')
      .filter((line) => line.includes(' exec '));

  it('restores into a scratch database, without the pg_cron entries a second database cannot take', () => {
    const h = host();
    const { status, out } = h.run('restore.sh', ['latest']);
    expect(status, out).toBe(0);
    const calls = h.calls();
    expect(calls).toMatch(/create database restore_\d{14}/);
    expect(calls).toMatch(/pg_restore .*-d restore_\d{14} .*--no-owner/);
    const list = readFileSync(join(h.root, 'copied.list'), 'utf8');
    expect(list).toContain('TABLE DATA public trips');
    expect(list).not.toContain('pg_cron');
    expect(list).not.toContain(' cron ');
    expect(calls).not.toMatch(/ -d postgres/);
    expect(readdirSync(h.root).filter((name) => name.startsWith('restore.'))).toEqual([]);
    expect(secretsIn(out + calls)).toEqual([]);
  });

  it('refuses the live database, and any name that is not restore_<letters>, without --live', () => {
    for (const name of [
      'postgres',
      'template1',
      'restore_',
      'restore-x',
      'restore_X',
      'restore_a;drop',
    ]) {
      const h = host();
      const { status, out } = h.run('restore.sh', ['latest', '--db', name]);
      expect(status, name).toBe(1);
      expect(out).toContain('--db');
      expect(h.calls()).toBe('');
    }
  });

  it('--live needs the typed phrase for that snapshot, then dumps first and recreates the database', () => {
    const wrong = host();
    const refused = wrong.run('restore.sh', ['abcd1234', '--live'], 'yes\n');
    expect(refused.status).toBe(1);
    expect(wrong.calls()).not.toMatch(/drop database/);
    const h = host();
    const { status, out } = h.run('restore.sh', ['abcd1234', '--live'], 'restore live abcd1234\n');
    expect(status, out).toBe(0);
    const calls = dbCalls(h);
    const at = (needle: string): number => calls.findIndex((line) => line.includes(needle));
    const all = h.calls().split('\n');
    const stop = all.findIndex((line) => line.includes(' stop '));
    expect(all[stop]).toMatch(/ stop auth rest$/);
    expect(stop).toBeLessThan(all.findIndex((line) => line.includes('pg_dump ')));
    expect(at('pg_dump ')).toBeGreaterThan(-1);
    expect(at('pg_dump ')).toBeLessThan(at('drop database postgres with (force)'));
    expect(at('drop database postgres with (force)')).toBeLessThan(
      at('pg_restore -U supabase_admin -d template1 --create'),
    );
    expect(existsSync(join(h.root, 'backups/pre-restore'))).toBe(true);
  });

  it('--live and --db together, or a snapshot that is not an id or latest, are refused', () => {
    expect(host().run('restore.sh', ['latest', '--live', '--db', 'restore_x'], 'x\n').status).toBe(
      1,
    );
    expect(host().run('restore.sh', ['--oops']).status).toBe(1);
    expect(host().run('restore.sh', ['abc; rm -rf /']).status).toBe(1);
  });

  it('fails, and leaves no scratch database, when the dump of the snapshot does not verify', () => {
    const h = host();
    writeFileSync(join(h.root, 'list-fails'), '');
    expect(h.run('restore.sh', ['latest']).status).not.toBe(0);
    expect(h.calls()).not.toMatch(/create database/);
  });
});

// 08 §5.1, B16: a restored database holds the staff roles, and a rebuilt Keycloak has the public password on them.
describe('restore.sh --live on staging says what to do first about the staff password', () => {
  const WARNING = /run demo-reset\.sh staff-password BEFORE this restore/;

  it('says it before it asks for the phrase, for the database on staging only', () => {
    const asked = host().run('restore.sh', ['abcd1234', '--live'], 'no\n');
    expect(asked.out).toMatch(WARNING);
    expect(asked.out.search(WARNING)).toBeLessThan(asked.out.indexOf('Type exactly'));
    for (const run of [
      host({ APP_ENV: 'production' }).run('restore.sh', ['abcd1234', '--live'], 'no\n'),
      host().run('restore.sh', ['abcd1234', '--storage', '--live'], 'no\n'),
      host().run('restore.sh', ['abcd1234'], ''),
    ]) {
      expect(run.out).not.toMatch(WARNING);
    }
  });
});

describe('restore.sh: what a hostile snapshot, a failure or a deploy must not cause', () => {
  it('refuses a snapshot that holds a link, and writes through none', () => {
    const h = host();
    const victim = join(h.root, 'victim.txt');
    writeFileSync(victim, 'keep');
    symlinkSync(victim, join(h.root, 'snapshot/restore.list'));
    const { status, out } = h.run('restore.sh', ['latest']);
    expect(status).not.toBe(0);
    expect(out).toContain('link');
    expect(readFileSync(victim, 'utf8')).toBe('keep');
    expect(h.calls()).not.toMatch(/create database/);
  });

  it('drops the scratch database it made when the restore fails, and no other', () => {
    const h = host();
    writeFileSync(join(h.root, 'restore-fails'), '');
    expect(h.run('restore.sh', ['latest', '--db', 'restore_mine']).status).not.toBe(0);
    expect(h.calls()).toMatch(/drop database if exists restore_mine with \(force\)/);
  });

  it('never drops a database that already existed under the --db name', () => {
    const h = host();
    writeFileSync(join(h.root, 'create-fails'), '');
    expect(h.run('restore.sh', ['latest', '--db', 'restore_keep']).status).not.toBe(0);
    expect(h.calls()).not.toMatch(/drop database/);
  });

  it('--live refuses to start while a deploy runs, before anything is stopped or dropped', () => {
    const h = host();
    const wrapper = join(h.root, 'hold-deploy.sh');
    writeFileSync(
      wrapper,
      `exec 7>"$COUSJ_ROOT/deploy.lock"\nflock -n 7\nexec bash "${join(SCRIPTS, 'restore.sh')}" "$@"\n`,
    );
    const { status, out } = h.run(wrapper, ['abcd1234', '--live'], 'restore live abcd1234\n');
    expect(status).toBe(1);
    expect(out).toContain('deploy is running');
    expect(h.calls()).not.toMatch(/ stop | drop database|pg_dump /);
  });

  it('--live that fails before the drop says the services are stopped and the database untouched', () => {
    const h = host();
    writeFileSync(join(h.root, 'dump-fails'), '');
    const { status, out } = h.run('restore.sh', ['abcd1234', '--live'], 'restore live abcd1234\n');
    expect(status).not.toBe(0);
    expect(out).toContain('before the live database was touched');
    expect(out).not.toContain('is gone');
    expect(h.calls()).not.toMatch(/drop database/);
  });

  it('--live that fails after the drop says the database is gone and where the safety dump is', () => {
    const h = host();
    writeFileSync(join(h.root, 'restore-fails'), '');
    const { status, out } = h.run('restore.sh', ['abcd1234', '--live'], 'restore live abcd1234\n');
    expect(status).not.toBe(0);
    expect(out).toContain('live database is gone');
    expect(out).toContain('backups/pre-restore/');
  });
});

describe('restore.sh --storage: the storage files and the roles of a snapshot', () => {
  /** A host whose live storage holds one file, and whose snapshot holds another. */
  function withStorage(): Host {
    const h = host();
    writeFileSync(join(h.root, 'data/storage/live.txt'), 'live');
    mkdirSync(join(h.root, 'snapshot-storage/bucket'), { recursive: true });
    writeFileSync(join(h.root, 'snapshot-storage/bucket/photo.txt'), 'from the snapshot');
    return h;
  }
  const folders = (h: Host): string[] => readdirSync(join(h.root, 'data')).sort();

  it('restores into a new folder beside the live one, and copies the roles without applying them', () => {
    const h = withStorage();
    const { status, out } = h.run('restore.sh', ['abcd1234', '--storage']);
    expect(status, out).toBe(0);
    const side = folders(h).filter((name) => name.startsWith('storage.restored-'));
    expect(side).toHaveLength(1);
    expect(readFileSync(join(h.root, 'data', side[0] ?? '', 'bucket/photo.txt'), 'utf8')).toBe(
      'from the snapshot',
    );
    expect(readFileSync(join(h.root, 'data/storage/live.txt'), 'utf8')).toBe('live');
    const roles = readdirSync(join(h.root, 'backups')).filter((name) =>
      name.startsWith('restored-globals-'),
    );
    expect(roles).toHaveLength(1);
    expect(readFileSync(join(h.root, 'backups', roles[0] ?? ''), 'utf8')).toBe('-- fake globals');
    const calls = h.calls();
    expect(calls).not.toMatch(/ stop |drop database|create database|psql/);
    expect(folders(h).filter((name) => name.startsWith('.restore-storage'))).toEqual([]);
    expect(secretsIn(out + calls)).toEqual([]);
  });

  it('--storage --live needs the phrase for storage, stops the services, swaps, and keeps the old folder', () => {
    const wrong = withStorage();
    for (const phrase of ['yes\n', 'restore live abcd1234\n']) {
      expect(wrong.run('restore.sh', ['abcd1234', '--storage', '--live'], phrase).status).toBe(1);
    }
    expect(wrong.calls()).not.toMatch(/ stop /);
    expect(readFileSync(join(wrong.root, 'data/storage/live.txt'), 'utf8')).toBe('live');

    const h = withStorage();
    const { status, out } = h.run(
      'restore.sh',
      ['abcd1234', '--storage', '--live'],
      'restore storage abcd1234\n',
    );
    expect(status, out).toBe(0);
    const calls = h.calls().split('\n');
    expect(calls.some((line) => / stop auth rest$/.test(line))).toBe(true);
    expect(h.calls()).not.toMatch(/drop database|pg_dump |pg_restore -U/);
    expect(readFileSync(join(h.root, 'data/storage/bucket/photo.txt'), 'utf8')).toBe(
      'from the snapshot',
    );
    const old = folders(h).filter((name) => name.startsWith('storage.pre-restore-'));
    expect(old).toHaveLength(1);
    expect(readFileSync(join(h.root, 'data', old[0] ?? '', 'live.txt'), 'utf8')).toBe('live');
    expect(out).toContain('deploy.sh');
  });

  it('refuses --db with --storage, and a snapshot whose storage holds a link, before anything is stopped', () => {
    const h = withStorage();
    expect(h.run('restore.sh', ['latest', '--storage', '--db', 'restore_x']).status).toBe(1);
    const victim = join(h.root, 'victim.txt');
    writeFileSync(victim, 'keep');
    symlinkSync(victim, join(h.root, 'snapshot-storage/bucket/link'));
    const { status, out } = h.run(
      'restore.sh',
      ['abcd1234', '--storage', '--live'],
      'restore storage abcd1234\n',
    );
    expect(status).not.toBe(0);
    expect(out).toContain('link');
    expect(h.calls()).not.toMatch(/ stop /);
    expect(readFileSync(victim, 'utf8')).toBe('keep');
    expect(readFileSync(join(h.root, 'data/storage/live.txt'), 'utf8')).toBe('live');
    expect(folders(h)).toEqual(['storage']);
  });

  it('puts the old storage back, and says so, when the restored folder cannot be moved in', () => {
    const h = withStorage();
    // A stub `mv` that refuses the second move of the swap (the restored folder into place).
    writeFileSync(
      join(h.root, 'bin/mv'),
      '#!/usr/bin/env bash\n[[ "$*" == *".restore-storage"* && "$*" == */storage ]] && exit 1\nexec /usr/bin/mv "$@"\n',
    );
    chmodSync(join(h.root, 'bin/mv'), 0o755);
    const { status, out } = h.run(
      'restore.sh',
      ['abcd1234', '--storage', '--live'],
      'restore storage abcd1234\n',
    );
    expect(status).toBe(1);
    expect(out).toContain('the old one was put back');
    expect(readFileSync(join(h.root, 'data/storage/live.txt'), 'utf8')).toBe('live');
  });
});

describe('restore.sh --storage: failures say what state they left', () => {
  function withStorage(): Host {
    const h = host();
    writeFileSync(join(h.root, 'data/storage/live.txt'), 'live');
    mkdirSync(join(h.root, 'snapshot-storage/bucket'), { recursive: true });
    writeFileSync(join(h.root, 'snapshot-storage/bucket/photo.txt'), 'from the snapshot');
    return h;
  }
  const phrase = 'restore storage abcd1234\n';
  const stubMv = (h: Host, condition: string): void => {
    writeFileSync(
      join(h.root, 'bin/mv'),
      `#!/usr/bin/env bash\n${condition} && exit 1\nexec /usr/bin/mv "$@"\n`,
    );
    chmodSync(join(h.root, 'bin/mv'), 0o755);
  };

  it('names the old folder, and does not say it was put back, when the put-back fails too', () => {
    const h = withStorage();
    stubMv(
      h,
      '[[ "$*" == *".restore-storage"* && "$*" == */storage ]] || [[ "$*" == *"pre-restore-"* && "$*" == */storage ]]',
    );
    const { status, out } = h.run('restore.sh', ['abcd1234', '--storage', '--live'], phrase);
    expect(status).toBe(1);
    expect(out).toContain('data/storage is MISSING');
    expect(out).toMatch(/data\/storage\.pre-restore-\d{14}/);
    expect(out).not.toContain('the old one was put back');
    expect(out).not.toContain('database was touched');
    expect(existsSync(join(h.root, 'data/storage'))).toBe(false);
  });

  it('says the storage is untouched, not the database, when the first move fails after the stop', () => {
    const h = withStorage();
    stubMv(h, '[[ "$*" == *"pre-restore-"* ]]');
    const { status, out } = h.run('restore.sh', ['abcd1234', '--storage', '--live'], phrase);
    expect(status).toBe(1);
    expect(out).toContain('the live storage is untouched');
    expect(out).not.toContain('database was touched');
    expect(readFileSync(join(h.root, 'data/storage/live.txt'), 'utf8')).toBe('live');
  });

  it('refuses a snapshot with a set-user-ID or a world-writable file, before anything is stopped', () => {
    for (const mode of [0o4755, 0o2755, 0o666]) {
      const h = withStorage();
      const file = join(h.root, 'snapshot-storage/bucket/photo.txt');
      chmodSync(file, mode);
      const { status, out } = h.run('restore.sh', ['abcd1234', '--storage', '--live'], phrase);
      expect(status, out).toBe(1);
      expect(out).toContain('set-user-ID');
      expect(h.calls()).not.toMatch(/ stop /);
      expect(readdirSync(join(h.root, 'data')).sort()).toEqual(['storage']);
    }
  });

  it('refuses --storage --live while a deploy runs, and when storage is a mount point', () => {
    const h = withStorage();
    const wrapper = join(h.root, 'hold-deploy.sh');
    writeFileSync(
      wrapper,
      `exec 7>"$COUSJ_ROOT/deploy.lock"\nflock -n 7\nexec bash "${join(SCRIPTS, 'restore.sh')}" "$@"\n`,
    );
    const busy = h.run(wrapper, ['abcd1234', '--storage', '--live'], phrase);
    expect(busy.status).toBe(1);
    expect(busy.out).toContain('deploy is running');
    expect(h.calls()).not.toMatch(/ stop /);

    writeFileSync(join(h.root, 'bin/mountpoint'), '#!/usr/bin/env bash\nexit 0\n');
    chmodSync(join(h.root, 'bin/mountpoint'), 0o755);
    const mounted = h.run('restore.sh', ['abcd1234', '--storage', '--live'], phrase);
    expect(mounted.status).toBe(1);
    expect(mounted.out).toContain('mount point');
    expect(h.calls()).not.toMatch(/ stop /);
  });

  it('keeps the copy of the roles private (0600)', () => {
    const h = withStorage();
    expect(h.run('restore.sh', ['abcd1234', '--storage']).status).toBe(0);
    const roles = readdirSync(join(h.root, 'backups')).filter((name) =>
      name.startsWith('restored-globals-'),
    );
    expect(statSync(join(h.root, 'backups', roles[0] ?? '')).mode & 0o777).toBe(0o600);
  });

  it('a stop that arrives while the folder moves still names where the live files are', () => {
    for (const signal of ['TERM', 'HUP', 'INT']) {
      const h = withStorage();
      // The stub does the real first move, then sends the signal to the script and exits.
      writeFileSync(
        join(h.root, 'bin/mv'),
        `#!/usr/bin/env bash\n/usr/bin/mv "$@" || exit 1\n[[ "$*" == *"pre-restore-"* ]] && kill -${signal} $PPID\nexit 0\n`,
      );
      chmodSync(join(h.root, 'bin/mv'), 0o755);
      const { status, out } = h.run('restore.sh', ['abcd1234', '--storage', '--live'], phrase);
      expect(status, out).toBeGreaterThan(128);
      expect(out).toContain('data/storage is MISSING');
      expect(
        readdirSync(join(h.root, 'data')).some((n) => n.startsWith('storage.pre-restore-')),
      ).toBe(true);
    }
  });

  it('a stop that arrives after the swap says the live storage WAS replaced', () => {
    const h = withStorage();
    // The stub does the real move, and sends the signal only on the second one (restored folder into place).
    writeFileSync(
      join(h.root, 'bin/mv'),
      `#!/usr/bin/env bash\n/usr/bin/mv "$@" || exit 1\n[[ "$*" != *"pre-restore-"* ]] && kill -TERM $PPID\nexit 0\n`,
    );
    chmodSync(join(h.root, 'bin/mv'), 0o755);
    const { status, out } = h.run('restore.sh', ['abcd1234', '--storage', '--live'], phrase);
    expect(status, out).toBeGreaterThan(128);
    expect(out).toContain('the live storage WAS replaced');
    expect(out).toContain('data/storage.pre-restore-');
    expect(out).not.toContain('untouched');
  });

  it('a second stop during the cleanup does not cut the MISSING message short', () => {
    const h = withStorage();
    writeFileSync(
      join(h.root, 'bin/mv'),
      `#!/usr/bin/env bash\n/usr/bin/mv "$@" || exit 1\n[[ "$*" == *"pre-restore-"* ]] && kill -INT $PPID\nexit 0\n`,
    );
    // The cleanup removes the work folder: a second stop arrives then.
    writeFileSync(
      join(h.root, 'bin/rm'),
      `#!/usr/bin/env bash\nkill -INT $PPID\nexec /usr/bin/rm "$@"\n`,
    );
    chmodSync(join(h.root, 'bin/mv'), 0o755);
    chmodSync(join(h.root, 'bin/rm'), 0o755);
    const { status, out } = h.run('restore.sh', ['abcd1234', '--storage', '--live'], phrase);
    expect(status, out).toBeGreaterThan(128);
    expect(out).toContain('data/storage is MISSING');
  });

  it('refuses --storage --live when mountpoint is not installed, before anything is stopped', () => {
    const h = withStorage();
    const wrapper = join(h.root, 'no-mountpoint.sh');
    writeFileSync(
      wrapper,
      `command() { if [[ "$1" == -v && "$2" == mountpoint ]]; then return 1; fi; builtin command "$@"; }\nexport -f command\nexec bash "${join(SCRIPTS, 'restore.sh')}" "$@"\n`,
    );
    const { status, out } = h.run(wrapper, ['abcd1234', '--storage', '--live'], phrase);
    expect(status).toBe(1);
    expect(out).toContain('mountpoint is not installed');
    expect(h.calls()).not.toMatch(/ stop /);
  });
});

describe('restore.sh --storage: the free space (a snapshot must fit beside the live database)', () => {
  const GIB = 1024 ** 3;
  function withStorage(): Host {
    const h = host();
    writeFileSync(join(h.root, 'data/storage/live.txt'), 'live');
    mkdirSync(join(h.root, 'snapshot-storage/bucket'), { recursive: true });
    writeFileSync(join(h.root, 'snapshot-storage/bucket/photo.txt'), 'from the snapshot');
    return h;
  }
  const phrase = 'restore storage abcd1234\n';
  // The free bytes and free inodes of the filesystem of data/, as the df stub of host() prints them.
  const stubFree = (h: Host, bytes: number, inodes = 1e12): void => {
    writeFileSync(join(h.root, 'df-avail'), String(bytes));
    writeFileSync(join(h.root, 'df-iavail'), String(inodes));
  };
  const stubSize = (h: Host, bytes: number, files = 9): void => {
    writeFileSync(
      join(h.root, 'stats.json'),
      `{"total_size":${String(bytes)},"total_file_count":${String(files)},"snapshots_count":1}`,
    );
  };
  // What the check asks for: the size, a tenth more, and one GiB for the database to grow.
  const need = (size: number, files = 9): number =>
    size + Math.floor(size / 10) + files * 4096 + GIB;

  it('reads the size of the snapshot before it restores anything, and goes on when it fits', () => {
    const h = withStorage();
    stubSize(h, 5 * GIB);
    stubFree(h, need(5 * GIB));
    const { status, out } = h.run('restore.sh', ['abcd1234', '--storage']);
    expect(status, out).toBe(0);
    const calls = h.calls();
    const stats = calls.indexOf('stats abcd1234 --mode restore-size');
    expect(stats).toBeGreaterThan(-1);
    expect(stats).toBeLessThan(calls.indexOf(' restore abcd1234'));
    expect(calls).toMatch(/stats abcd1234 --mode restore-size --host cousj-staging --json/);
  });

  it('refuses when one byte is missing, before anything is restored or stopped, and says the sizes', () => {
    for (const args of [
      ['abcd1234', '--storage'],
      ['abcd1234', '--storage', '--live'],
    ]) {
      const h = withStorage();
      stubSize(h, 5 * GIB);
      stubFree(h, need(5 * GIB) - 1);
      const { status, out } = h.run('restore.sh', args, phrase);
      expect(status, out).toBe(1);
      expect(out).toContain('not enough free space');
      expect(out).toContain(`${String(Math.ceil(need(5 * GIB) / 1024 ** 2))} MiB`);
      expect(h.calls()).not.toMatch(/ restore abcd1234| stop /);
      expect(readdirSync(join(h.root, 'data')).sort()).toEqual(['storage']);
      expect(readFileSync(join(h.root, 'data/storage/live.txt'), 'utf8')).toBe('live');
    }
  });

  it('refuses when restic cannot tell the size, or tells none, and changes nothing', () => {
    const failing = withStorage();
    writeFileSync(join(failing.root, 'restic-fails'), 'stats\n');
    const a = failing.run('restore.sh', ['abcd1234', '--storage']);
    expect(a.status, a.out).toBe(1);
    expect(a.out).toContain('could not read the size of the snapshot');
    const empty = withStorage();
    writeFileSync(join(empty.root, 'stats.json'), '{"snapshots_count":0}');
    const b = empty.run('restore.sh', ['abcd1234', '--storage']);
    expect(b.status, b.out).toBe(1);
    expect(b.out).toContain('could not read the size of the snapshot');
    for (const h of [failing, empty]) {
      expect(h.calls()).not.toMatch(/ restore abcd1234| stop /);
      expect(readdirSync(join(h.root, 'data')).sort()).toEqual(['storage']);
    }
  });

  it('refuses when df cannot tell the free space', () => {
    const h = withStorage();
    writeFileSync(join(h.root, 'bin/df'), '#!/usr/bin/env bash\nexit 1\n');
    chmodSync(join(h.root, 'bin/df'), 0o755);
    const { status, out } = h.run('restore.sh', ['abcd1234', '--storage']);
    expect(status, out).toBe(1);
    expect(out).toContain('could not read the free space');
    expect(h.calls()).not.toMatch(/ restore abcd1234/);
  });

  it('resolves latest once, by host and storage path, then measures and restores that very snapshot', () => {
    const h = withStorage();
    const id = 'b'.repeat(64);
    writeFileSync(join(h.root, 'snapshots.json'), `[{"id":"${id}","short_id":"bbbbbbbb"}]`);
    const { status, out } = h.run('restore.sh', ['latest', '--storage']);
    expect(status, out).toBe(0);
    const calls = h.calls();
    expect(calls).toMatch(/snapshots latest --host cousj-staging --path \/data\/storage --json/);
    expect(calls).toContain(`stats ${id} --mode restore-size`);
    expect(calls).not.toContain('stats latest');
    expect(calls).not.toMatch(/restore latest/);
    expect(calls.match(new RegExp(`restore ${id} `, 'g'))?.length).toBe(2); // the dump files and the storage files
  });

  it('refuses latest when no snapshot holds storage files, or the id is not a full id', () => {
    for (const body of ['[]', '[{"id":"abc"}]', '[{"id":"zzzz"}]']) {
      const h = withStorage();
      writeFileSync(join(h.root, 'snapshots.json'), body);
      const { status, out } = h.run('restore.sh', ['latest', '--storage']);
      expect(status, out).toBe(1);
      expect(out).toContain('no snapshot with storage files');
      expect(h.calls()).not.toMatch(/ restore | stats /);
      expect(readdirSync(join(h.root, 'data')).sort()).toEqual(['storage']);
    }
  });

  it('counts a block for each small file: a million tiny files do not fit in the room of their bytes', () => {
    const h = withStorage();
    stubSize(h, 1_000_000, 1_000_000); // one MB of bytes in a million files: 4 GiB of blocks
    stubFree(h, need(1_000_000, 0) + 10 * GIB - 1); // the bytes alone would fit with 10 GiB to spare
    const refused = h.run('restore.sh', ['abcd1234', '--storage']);
    expect(refused.status, refused.out).toBe(0); // 4 GiB of blocks fit in 10 GiB
    const tight = withStorage();
    stubSize(tight, 1_000_000, 1_000_000);
    stubFree(tight, need(1_000_000, 1_000_000) - 1);
    const { status, out } = tight.run('restore.sh', ['abcd1234', '--storage']);
    expect(status, out).toBe(1);
    expect(out).toContain('not enough free space');
  });

  it('refuses when there are not enough free inodes, and at the exact limit goes on', () => {
    const h = withStorage();
    stubSize(h, 1000, 50_000);
    stubFree(h, 9e12, 150_000 - 1);
    const refused = h.run('restore.sh', ['abcd1234', '--storage']);
    expect(refused.status, refused.out).toBe(1);
    expect(refused.out).toContain('not enough free inodes');
    expect(h.calls()).not.toMatch(/ restore abcd1234/);
    stubFree(h, 9e12, 150_000);
    const ok = h.run('restore.sh', ['abcd1234', '--storage']);
    expect(ok.status, ok.out).toBe(0);
  });

  it('refuses a size or a count with a leading zero (bash would read it as octal and carry on)', () => {
    for (const body of [
      '{"total_size":099,"total_file_count":9,"snapshots_count":1}',
      '{"total_size":99,"total_file_count":009,"snapshots_count":1}',
    ]) {
      const h = withStorage();
      writeFileSync(join(h.root, 'stats.json'), body);
      const { status, out } = h.run('restore.sh', ['abcd1234', '--storage']);
      expect(status, out).toBe(1);
      expect(out).toContain('could not read the size of the snapshot');
      expect(out).not.toContain('value too great');
      expect(h.calls()).not.toMatch(/ restore abcd1234/);
    }
  });

  it('refuses free bytes or inodes with a leading zero, and reads a plain zero as zero', () => {
    for (const file of ['df-avail', 'df-iavail']) {
      const h = withStorage();
      stubFree(h, 9e12);
      writeFileSync(join(h.root, file), '0999999999999');
      const { status, out } = h.run('restore.sh', ['abcd1234', '--storage']);
      expect(status, out).toBe(1);
      expect(out).toContain('could not read the free space');
      expect(out).not.toContain('value too great');
    }
    const empty = withStorage();
    stubFree(empty, 0);
    const { status, out } = empty.run('restore.sh', ['abcd1234', '--storage']);
    expect(status, out).toBe(1);
    expect(out).toContain('not enough free space');
  });

  it('does not ask for the size of a database restore', () => {
    const h = host();
    expect(h.run('restore.sh', ['abcd1234']).status).toBe(0);
    expect(h.calls()).not.toContain('--mode restore-size');
  });
});

describe('restore-drill.sh (01 §13.2, §13.3)', () => {
  it('restores the latest snapshot into a scratch database, checks it, and drops it', () => {
    const h = host();
    const { status, out } = h.run('restore-drill.sh');
    expect(status, out).toBe(0);
    expect(out).toContain('drill: OK');
    const calls = h.calls();
    expect(calls).toMatch(/create database restore_drill_\d{14}/);
    expect(calls).toMatch(/drop database if exists restore_drill_\d{14} with \(force\)/);
    expect(calls).not.toMatch(/ -d postgres/);
    expect(calls).not.toMatch(/drop database postgres/);
    expect(calls).not.toContain('--create');
  });

  it('fails on a row count outside the manifest, and still drops the scratch database', () => {
    const h = host();
    writeFileSync(join(h.root, 'counts-restored'), 'public.trips|7\nsvc.jobs|2\n');
    const { status, out } = h.run('restore-drill.sh');
    expect(status).toBe(1);
    expect(out).toContain('public.trips');
    expect(h.calls()).toMatch(/drop database if exists restore_drill_\d{14} with \(force\)/);
  });

  it('fails, writes no drill_ok and still drops the scratch database when the restore itself fails', () => {
    const h = host();
    writeFileSync(join(h.root, 'restore-fails'), '');
    const { status, out } = h.run('restore-drill.sh');
    expect(status).toBe(1);
    expect(out).toContain('FAIL');
    expect(out).not.toContain('drill: OK');
    expect(existsSync(join(h.root, 'backups/drill_ok'))).toBe(false);
    expect(h.calls()).toMatch(/drop database if exists restore_drill_\d{14}/);
  });

  it('treats a manifest number with a leading zero as a failure, not as octal', () => {
    const h = host();
    writeFileSync(
      join(h.root, 'snapshot/manifest.txt'),
      'migrations|3|20261201000000\nrows|public.trips|08|99\nrows|svc.jobs|2|2\n',
    );
    const { status, out } = h.run('restore-drill.sh');
    expect(status).toBe(1);
    expect(out).toContain('not a pair of numbers');
  });

  it('treats a manifest range that is not a number as a failure and runs nothing from it', () => {
    const h = host();
    writeFileSync(
      join(h.root, 'snapshot/manifest.txt'),
      `migrations|3|20261201000000\nrows|public.trips|a[$(touch ${join(h.root, 'HIT')})]|99\nrows|svc.jobs|2|2\n`,
    );
    const { status, out } = h.run('restore-drill.sh');
    expect(status).toBe(1);
    expect(out).toContain('FAIL');
    expect(existsSync(join(h.root, 'HIT'))).toBe(false);
  });

  it('fails on a table that is missing after the restore, or a migration count that differs', () => {
    const missing = host();
    writeFileSync(join(missing.root, 'counts-restored'), 'public.trips|10\n');
    expect(missing.run('restore-drill.sh').status).toBe(1);
    const migrations = host();
    writeFileSync(
      join(migrations.root, 'snapshot/manifest.txt'),
      'migrations|9|20261201000000\nrows|public.trips|10|10\nrows|svc.jobs|2|2\n',
    );
    expect(migrations.run('restore-drill.sh').status).toBe(1);
  });
});

describe('the files themselves', () => {
  const files = ['backup.sh', 'restore.sh', 'restore-drill.sh', 'lib/backup.sh'];
  // ShellCheck is not a repository dependency yet (the author ran it by hand on both files); bash -n always runs.
  it('parse as bash', () => {
    for (const file of files) {
      const result = spawnSync('bash', ['-n', join(SCRIPTS, file)], { encoding: 'utf8' });
      expect({ file, status: result.status, stderr: result.stderr }).toEqual({
        file,
        status: 0,
        stderr: '',
      });
    }
  });
});

describe('the backup names and the restic pin', () => {
  it('lists the backup names in the staging example, and pins restic for both architectures by one index digest', () => {
    const names = parseEnvNames(read('infra/compose/.env.example'));
    for (const name of [
      'RESTIC_REPOSITORY',
      'RESTIC_PASSWORD',
      'AZURE_ACCOUNT_NAME',
      'AZURE_ACCOUNT_SAS',
      'AZURE_ACCOUNT_KEY',
    ])
      expect(names).toContain(name);
    expect(read('infra/compose/images.lock')).toMatch(
      /^restic\/restic:0\.19\.1@sha256:[0-9a-f]{64}$/m,
    );
  });
});
