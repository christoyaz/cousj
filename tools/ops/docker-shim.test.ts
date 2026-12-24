import { describe, expect, it } from 'vitest';
import { translate } from './docker-shim.ts';

const BOX = { db: 'supabase_db_cousj', project: 'cousj', repo: '/tmp/drill/repo' };
const COMPOSE = [
  'compose',
  '--project-name',
  'cousj',
  '--env-file',
  '/x/drill.conf',
  '-f',
  '/x/c.yml',
];

describe('the stand-in docker of the local restore drill', () => {
  it('sends `compose exec -T db` to the local database container', () => {
    expect(translate([...COMPOSE, 'exec', '-T', 'db', 'psql', '-c', 'select 1'], BOX)).toEqual({
      args: ['exec', '-i', 'supabase_db_cousj', 'psql', '-c', 'select 1'],
    });
  });

  it('copies into that container', () => {
    expect(translate([...COMPOSE, 'cp', '/tmp/a.list', 'db:/tmp/restore.list'], BOX)).toEqual({
      args: ['cp', '/tmp/a.list', 'supabase_db_cousj:/tmp/restore.list'],
    });
  });

  it('lists the services from the running containers, and stops only those', () => {
    expect(translate([...COMPOSE, 'config', '--services'], BOX)).toEqual({ services: true });
    expect(translate([...COMPOSE, 'stop', 'supabase_auth_cousj'], BOX)).toEqual({
      args: ['stop', 'supabase_auth_cousj'],
    });
    expect(() => translate([...COMPOSE, 'stop', 'someone_elses_db'], BOX)).toThrow(
      'not a container',
    );
  });

  it('points restic at a repository folder of this machine', () => {
    expect(
      translate(
        ['run', '--rm', '-e', 'RESTIC_REPOSITORY', 'restic/restic:1@sha256:ab', 'snapshots'],
        BOX,
      ),
    ).toEqual({
      args: [
        'run',
        '--rm',
        '-e',
        'RESTIC_REPOSITORY',
        '-v',
        '/tmp/drill/repo:/repo',
        'restic/restic:1@sha256:ab',
        'snapshots',
      ],
      env: { RESTIC_REPOSITORY: '/repo' },
    });
  });

  it('refuses anything else, so nothing reaches Docker by accident', () => {
    expect(() => translate([...COMPOSE, 'down', '-v'], BOX)).toThrow('not part of the drill');
    expect(() => translate(['volume', 'rm', 'x'], BOX)).toThrow('not part of the drill');
    expect(() => translate([...COMPOSE, 'exec', '-T', 'auth', 'sh'], BOX)).toThrow(
      'not part of the drill',
    );
  });
});
