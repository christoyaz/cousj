// The WAF lane (design 01 §7.4, 08 §16.6; B50a part 1) is local only for now. These tests pin what keeps it
// harmless to staging and honest about its versions: every input of its image is pinned, its compose file is its
// own project behind the `waf` profile and is never part of the deployed stack, and it publishes on loopback only.
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { read } from './lib/repo.ts';

const dockerfile = () => read('infra/waf/Dockerfile');
const lock = () => read('infra/compose/images.lock');

interface Compose {
  name?: string;
  services: Record<string, { profiles?: string[]; ports?: string[]; image?: string }>;
}
const compose = () => parse(read('infra/waf/docker-compose.waf.yml'), { merge: true }) as Compose;

describe('the WAF image', () => {
  it('builds only from images pinned by digest and listed in images.lock', () => {
    const froms = [...dockerfile().matchAll(/^FROM (\S+)/gm)].map((m) => m[1] ?? '');
    expect(froms.length).toBe(2);
    for (const image of froms) {
      expect(image).toMatch(/@sha256:[0-9a-f]{64}$/);
      expect(lock().split('\n')).toContain(image);
    }
  });

  it('runs as a user that is not root', () => {
    const users = [...dockerfile().matchAll(/^USER (\S+)/gm)].map((m) => m[1]);
    expect(users.at(-1)).toMatch(/^[1-9][0-9]*(:[1-9][0-9]*)?$/);
  });

  it('pins the Coraza module version and the rule set by checksum', () => {
    expect(dockerfile()).toMatch(/github\.com\/corazawaf\/coraza-caddy\/v2@v2\.6\.\d+/);
    expect(dockerfile()).toMatch(
      /ADD --checksum=sha256:[0-9a-f]{64} \\\n\s+https:\/\/github\.com\/coreruleset\/coreruleset\/releases\/download\/v4\.25\.\d+\//,
    );
  });
});

describe('the WAF compose file', () => {
  it('is its own project, and starts nothing unless the waf profile is asked for', () => {
    expect(compose().name).toBe('cousj-waf');
    for (const [name, service] of Object.entries(compose().services)) {
      expect(service.profiles, name).toEqual(['waf']);
    }
  });

  it('publishes on the loopback address only', () => {
    const ports = Object.values(compose().services).flatMap((s) => s.ports ?? []);
    expect(ports.length).toBeGreaterThan(0);
    for (const port of ports) expect(port).toMatch(/^127\.0\.0\.1:/);
  });

  it('is not part of the deployed stack or of any host script', () => {
    for (const path of [
      'infra/compose/docker-compose.yml',
      'infra/compose/docker-compose.cousj.yml',
      'infra/scripts/deploy.sh',
      'infra/scripts/lib/common.sh',
    ]) {
      expect(read(path), path).not.toMatch(/docker-compose\.waf|infra\/waf/);
    }
  });
});
