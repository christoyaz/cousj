// Every deploy recreated Keycloak and took sign-in down for about 90 s (PR 1284's comment): the realm file was
// mounted from inside the release folder, a new path per release. compose() now gives it a path named by content.
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { read, repoRoot } from './lib/repo.ts';

type Host = {
  root: string;
  realmFor: (sha: string, realm?: string, script?: string) => string;
};

function host(): Host {
  const root = mkdtempSync(join(tmpdir(), 'cousj-realm-'));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  // Stands for `docker compose`: prints the realm path compose would get.
  writeFileSync(join(bin, 'docker'), '#!/bin/sh\nprintf %s "$COUSJ_KEYCLOAK_REALM"\n');
  chmodSync(join(bin, 'docker'), 0o755);
  writeFileSync(join(root, '.env'), 'APP_ENV=staging\n');
  const realmFor = (sha: string, realm?: string, script = 'compose "$2" ps'): string => {
    const release = join(root, 'releases', sha);
    mkdirSync(join(release, 'infra/keycloak'), { recursive: true });
    if (realm !== undefined) {
      writeFileSync(join(release, 'infra/keycloak/realm-usj-dev.json'), realm);
    }
    return execFileSync(
      'bash',
      [
        '-c',
        `umask 077; set -euo pipefail; source "$1"; ${script}`,
        'bash',
        join(repoRoot, 'infra/scripts/lib/common.sh'),
        release,
      ],
      {
        encoding: 'utf8',
        env: { PATH: `${bin}:${process.env['PATH'] ?? ''}`, COUSJ_ROOT: root },
      },
    );
  };
  return { root, realmFor };
}

describe('the Keycloak realm mount', () => {
  it('is taken from the path the host scripts name, with the file of the checkout as the default', () => {
    expect(read('infra/compose/docker-compose.cousj.yml')).toContain(
      '      - ${COUSJ_KEYCLOAK_REALM:-../keycloak/realm-usj-dev.json}:/opt/keycloak/data/import/realm-usj-dev.json:ro',
    );
  });

  it('keeps one path, outside the releases, while the realm file does not change', () => {
    const h = host();
    const first = h.realmFor('a'.repeat(40), '{"realm":"one"}');
    const second = h.realmFor('b'.repeat(40), '{"realm":"one"}');
    expect(second).toBe(first);
    expect(first.startsWith(join(h.root, 'mounts/'))).toBe(true);
    expect(readFileSync(first, 'utf8')).toBe('{"realm":"one"}');
    // Keycloak runs as uid 1000: readable whatever the umask of the script.
    expect(statSync(first).mode & 0o777).toBe(0o644);
  });

  it('gives a changed realm file a new path and leaves the old one for a rollback', () => {
    const h = host();
    const first = h.realmFor('a'.repeat(40), '{"realm":"one"}');
    const changed = h.realmFor('b'.repeat(40), '{"realm":"two"}');
    expect(changed).not.toBe(first);
    expect(readFileSync(changed, 'utf8')).toBe('{"realm":"two"}');
    expect(h.realmFor('a'.repeat(40))).toBe(first);
  });

  // A full disk must not stop the calls that start the services again after a failed deploy or restore.
  it('still runs compose, with the default path, when the copy cannot be written', () => {
    const h = host();
    writeFileSync(join(h.root, 'mounts'), 'not a folder');
    expect(h.realmFor('a'.repeat(40), '{"realm":"one"}')).toBe('');
  });

  // Docker makes a folder where a mounted file is missing: it must not be mounted as the realm.
  it('keeps the default when a folder stands at the copy’s path', () => {
    const h = host();
    const path = h.realmFor('a'.repeat(40), '{"realm":"one"}');
    rmSync(path);
    mkdirSync(path);
    expect(h.realmFor('a'.repeat(40))).toBe('');
  });

  it('leaves the default for a release without the file', () => {
    expect(host().realmFor('c'.repeat(40))).toBe('');
  });

  it('names the same path in the shell demo-reset.sh starts the API from', () => {
    const exports = read('infra/scripts/demo-reset.sh')
      .split('\n')
      .filter((line) => line.startsWith('export '))
      .join('\n');
    const h = host();
    const direct = h.realmFor('a'.repeat(40), '{"realm":"one"}');
    const child = `${exports}\nbash -c 'compose "$1" ps' bash "$2"`;
    expect(h.realmFor('a'.repeat(40), undefined, child)).toBe(direct);
  });
});
