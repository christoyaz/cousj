import { describe, expect, it } from 'vitest';
import { read } from '../checks/lib/repo.ts';
import { loadVersions, selectAsset } from './fetch-tool.ts';
import { imageRefs, scanVerdict, trivyArgs, trivyEnv } from './trivy.ts';

const DIGEST = `sha256:${'a'.repeat(64)}`;

describe('the Trivy image scan (design 08 §18.1; 09 §5.4)', () => {
  it('is pinned for Linux, with a checksum', () => {
    const asset = selectAsset(loadVersions(), 'trivy', 'linux-x64');
    expect(asset?.url).toContain('/v0.77.0/');
    expect(asset?.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('scans every image of images.lock by its digest', () => {
    const lock = `# a comment\n\nquay.io/a/b:1.2@${DIGEST}\ncaddy:2.0-builder@${DIGEST}\n`;
    expect(imageRefs(lock)).toEqual([`quay.io/a/b@${DIGEST}`, `caddy@${DIGEST}`]);
    const pinned = imageRefs(read('infra/compose/images.lock'));
    expect(pinned.length).toBeGreaterThan(15);
    expect(pinned.every((ref) => /^[^:@]+@sha256:[0-9a-f]{64}$/.test(ref))).toBe(true);
  });

  it('refuses a line with no digest instead of leaving it out', () => {
    expect(() => imageRefs('caddy:2.0\n')).toThrow('caddy:2.0');
  });

  it('asks for Critical findings that have a fix, of the platform the hosts run', () => {
    const args = trivyArgs('caddy@x', 'out.json');
    expect(args.join(' ')).toContain('--severity CRITICAL --ignore-unfixed --exit-code 10');
    expect(args.join(' ')).toContain('--platform linux/amd64');
    expect(args.join(' ')).toContain('--format json --output out.json');
    expect(args.join(' ')).toContain('--list-all-pkgs --timeout 15m');
    expect(args.at(-1)).toBe('caddy@x');
  });

  it('gives Trivy no TRIVY_* setting of the caller, any of which could hide a finding', () => {
    const env = { PATH: '/bin', HTTPS_PROXY: 'p', TRIVY_IGNOREFILE: 'f', trivy_skip_dirs: '/lib' };
    expect(trivyEnv(env)).toEqual({ PATH: '/bin', HTTPS_PROXY: 'p' });
  });

  const packages = JSON.stringify({
    Results: [{ Class: 'os-pkgs', Type: 'alpine', Packages: [{ Name: 'musl' }] }],
  });
  // What Trivy writes for an image whose system it names but whose package list it does not find.
  const systemOnly = '{"Results":[{"Class":"os-pkgs","Type":"debian"}]}';

  it('passes a clean scan of an image it could read', () => {
    expect(scanVerdict('img', 0, packages)).toBeUndefined();
    expect(scanVerdict('img', 10, packages)).toBe('img: Critical with a fix');
  });

  it('never passes an image it could not scan', () => {
    for (const status of [1, 2, null]) {
      expect(scanVerdict('img', status, packages)).toBe('img: not scanned');
    }
    for (const report of [undefined, '', '{}', '{"Results":[]}', systemOnly]) {
      expect(scanVerdict('img', 0, report)).toBe('img: nothing in it that Trivy can read');
    }
  });
});
