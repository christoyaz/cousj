import { describe, expect, it } from 'vitest';
import { read } from '../checks/lib/repo.ts';
import { loadVersions, selectAsset } from './fetch-tool.ts';
import { imageRefs, scanVerdict, trivyArgs } from './trivy.ts';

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

  it('asks for Critical findings that have a fix, and nothing can hide one', () => {
    const args = trivyArgs('caddy@x');
    expect(args).toEqual(
      expect.arrayContaining(['--severity', 'CRITICAL', '--ignore-unfixed', '--exit-code', '10']),
    );
    expect(args.at(-1)).toBe('caddy@x');
  });

  it('passes a clean scan only, and never an image it could not scan', () => {
    expect(scanVerdict('img', 0)).toBeUndefined();
    expect(scanVerdict('img', 10)).toBe('img: Critical with a fix');
    for (const status of [1, 2, null]) {
      expect(scanVerdict('img', status)).toBe('img: not scanned');
    }
  });
});
