import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  archFindings,
  checkImages,
  imageSources,
  lockImages,
  platformsOf,
  REQUIRED_PLATFORMS,
  type Fetch,
} from './images-arch.ts';
import { read } from './lib/repo.ts';

const sha = (text: string): string => `sha256:${createHash('sha256').update(text).digest('hex')}`;

function index(platforms: Array<[string, string]>, extra: object[] = []): string {
  return JSON.stringify({
    schemaVersion: 2,
    mediaType: 'application/vnd.oci.image.index.v1+json',
    manifests: [
      ...platforms.map(([os, architecture]) => ({
        digest: `sha256:${'1'.repeat(64)}`,
        mediaType: 'application/vnd.oci.image.manifest.v1+json',
        platform: { os, architecture },
      })),
      ...extra,
    ],
  });
}

const BOTH: Array<[string, string]> = [
  ['linux', 'amd64'],
  ['linux', 'arm64'],
];

describe('lockImages (images.lock lines)', () => {
  it('splits a line into registry, repository, tag and digest', () => {
    const digest = `sha256:${'a'.repeat(64)}`;
    const { images, findings } = lockImages(
      [
        '# comment',
        '',
        `busybox:1.38.0@${digest}`,
        `supabase/gotrue:v2.199.0@${digest}`,
        `quay.io/keycloak/keycloak:26.8.3@${digest}`,
        `ghcr.io/imgproxy/imgproxy:v4.0.25@${digest}`,
      ].join('\n'),
    );
    expect(findings).toEqual([]);
    expect(images.map((i) => [i.registry, i.repository])).toEqual([
      ['docker.io', 'library/busybox'],
      ['docker.io', 'supabase/gotrue'],
      ['quay.io', 'keycloak/keycloak'],
      ['ghcr.io', 'imgproxy/imgproxy'],
    ]);
    expect(images[0]).toMatchObject({ tag: '1.38.0', digest, ref: `busybox:1.38.0@${digest}` });
  });

  it('refuses a line that is not <image>:<tag>@sha256:<64 hex>', () => {
    const { images, findings } = lockImages('busybox:1.38.0\n');
    expect(images).toEqual([]);
    expect(findings).toEqual([expect.stringContaining('line 1')]);
  });
});

describe('platformsOf', () => {
  it('lists the linux platforms of an index and ignores attestation manifests', () => {
    const body = index(BOTH, [
      { platform: { os: 'unknown', architecture: 'unknown' }, digest: 'sha256:x' },
      { platform: { os: 'linux', architecture: 'arm', variant: 'v7' }, digest: 'sha256:y' },
    ]);
    expect(platformsOf(body)).toEqual({
      kind: 'index',
      platforms: ['linux/amd64', 'linux/arm', 'linux/arm64'],
    });
  });

  it('says a single manifest is not an index', () => {
    const body = JSON.stringify({
      schemaVersion: 2,
      mediaType: 'application/vnd.docker.distribution.manifest.v2+json',
      config: {},
      layers: [],
    });
    expect(platformsOf(body)).toEqual({ kind: 'manifest', platforms: [] });
  });

  it('says text that is not a manifest is unreadable', () => {
    expect(platformsOf('<html>')).toEqual({ kind: 'unreadable', platforms: [] });
    expect(platformsOf('{"a":1}')).toEqual({ kind: 'unreadable', platforms: [] });
  });
});

describe('archFindings', () => {
  it('passes an index that lists linux/amd64 and linux/arm64', () => {
    expect(archFindings('x:1@d', { kind: 'index', platforms: [...REQUIRED_PLATFORMS] })).toEqual(
      [],
    );
  });

  it('names each missing platform', () => {
    expect(archFindings('x:1@d', { kind: 'index', platforms: ['linux/amd64'] })).toEqual([
      expect.stringContaining('linux/arm64'),
    ]);
    expect(archFindings('x:1@d', { kind: 'index', platforms: ['linux/arm64'] })).toEqual([
      expect.stringContaining('linux/amd64'),
    ]);
  });

  it('refuses a digest that is a single manifest or unreadable (the lock pins indexes)', () => {
    expect(archFindings('x:1@d', { kind: 'manifest', platforms: [] })).toEqual([
      expect.stringContaining('not an index'),
    ]);
    expect(archFindings('x:1@d', { kind: 'unreadable', platforms: [] })).toEqual([
      expect.stringContaining('not a manifest'),
    ]);
  });
});

describe('checkImages (a fake registry)', () => {
  const both = index(BOTH);
  const amdOnly = index([['linux', 'amd64']]);
  const lock = (...bodies: string[]): string =>
    bodies.map((body, n) => `img${String(n)}/app:v1@${sha(body)}`).join('\n');
  const registry =
    (bodies: Map<string, string>, calls: string[] = []): Fetch =>
    (url) => {
      calls.push(url);
      const body = bodies.get(url.split('/manifests/')[1] ?? '');
      return Promise.resolve(
        body === undefined
          ? new Response('', { status: 404 })
          : new Response(body, { status: 200 }),
      );
    };

  it('passes when every pinned digest lists both platforms', async () => {
    const result = await checkImages(
      lockImages(lock(both, both + ' ')).images,
      registry(
        new Map([
          [sha(both), both],
          [sha(both + ' '), both + ' '],
        ]),
      ),
    );
    expect(result.findings).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({ platforms: ['linux/amd64', 'linux/arm64'] });
  });

  it('fails an image without arm64 and says which one', async () => {
    const result = await checkImages(
      lockImages(lock(both, amdOnly)).images,
      registry(
        new Map([
          [sha(both), both],
          [sha(amdOnly), amdOnly],
        ]),
      ),
    );
    expect(result.findings).toEqual([expect.stringContaining('img1/app:v1')]);
    expect(result.findings[0]).toContain('linux/arm64');
  });

  it('fails a body that does not hash to the pinned digest (a mirror cannot swap an index)', async () => {
    const images = lockImages(lock(both)).images;
    const result = await checkImages(images, registry(new Map([[sha(both), amdOnly]])));
    expect(result.findings).toEqual([expect.stringContaining('does not hash to')]);
  });

  it('fails closed when the registry cannot be reached or answers an error', async () => {
    const images = lockImages(lock(both)).images;
    const down: Fetch = () => Promise.reject(new Error('connection reset'));
    expect((await checkImages(images, down, 0)).findings).toEqual([
      expect.stringContaining('connection reset'),
    ]);
    expect((await checkImages(images, registry(new Map()))).findings).toEqual([
      expect.stringContaining('404'),
    ]);
  });

  it('waits out a busy registry (429) and then reads the index', async () => {
    const images = lockImages(lock(both)).images;
    let calls = 0;
    const busy: Fetch = () => {
      calls += 1;
      return Promise.resolve(
        calls < 3 ? new Response('', { status: 429 }) : new Response(both, { status: 200 }),
      );
    };
    expect((await checkImages(images, busy, 0)).findings).toEqual([]);
    expect(calls).toBe(3);
    const alwaysBusy: Fetch = () => Promise.resolve(new Response('', { status: 429 }));
    expect((await checkImages(images, alwaysBusy, 0)).findings).toEqual([
      expect.stringContaining('429'),
    ]);
  });

  it("hashes the registry's bytes, not decoded text (a BOM still hashes to its digest)", async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(both)]);
    const digest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
    const images = lockImages(`img/app:v1@${digest}`).images;
    const fetchBytes: Fetch = () => Promise.resolve(new Response(bytes, { status: 200 }));
    const result = await checkImages(images, fetchBytes, 0);
    expect(result.findings.filter((f) => f.includes('does not hash'))).toEqual([]);
  });

  it('asks Docker Hub images of the mirror and others of their own registry', async () => {
    const digest = `sha256:${'b'.repeat(64)}`;
    const images = lockImages(
      [
        `busybox:1@${digest}`,
        `quay.io/keycloak/keycloak:1@${digest}`,
        `ghcr.io/o/r:1@${digest}`,
      ].join('\n'),
    ).images;
    const calls: string[] = [];
    await checkImages(images, registry(new Map(), calls));
    expect(calls).toEqual([
      `https://mirror.gcr.io/v2/library/busybox/manifests/${digest}`,
      `https://quay.io/v2/keycloak/keycloak/manifests/${digest}`,
      `https://ghcr.io/v2/o/r/manifests/${digest}`,
    ]);
  });

  it('answers a bearer challenge from the registry itself, and refuses a token server elsewhere', async () => {
    const digest = `sha256:${sha(both).slice(7)}`;
    const images = lockImages(`ghcr.io/o/r:1@${digest}`).images;
    const calls: string[] = [];
    const challenging =
      (realm: string): Fetch =>
      (url, init) => {
        calls.push(url);
        if (url.startsWith('https://ghcr.io/token')) {
          return Promise.resolve(new Response(JSON.stringify({ token: 'T' }), { status: 200 }));
        }
        const auth = new Headers(init?.headers).get('authorization');
        if (auth === 'Bearer T') return Promise.resolve(new Response(both, { status: 200 }));
        return Promise.resolve(
          new Response('', {
            status: 401,
            headers: {
              'www-authenticate': `Bearer realm="${realm}",service="ghcr.io",scope="repository:o/r:pull"`,
            },
          }),
        );
      };
    const ok = await checkImages(images, challenging('https://ghcr.io/token'));
    expect(ok.findings).toEqual([]);
    expect(calls.some((url) => url.includes('scope=repository%3Ao%2Fr%3Apull'))).toBe(true);
    const bad = await checkImages(images, challenging('https://evil.example/token'));
    expect(bad.findings).toEqual([expect.stringContaining('token server')]);
  });
});

describe('the repository (images.lock and the Dockerfile bases)', () => {
  it('every lock line parses and the Caddy Dockerfile bases are in the lock', () => {
    const { images, findings } = lockImages(read('infra/compose/images.lock'));
    expect(findings).toEqual([]);
    expect(images.length).toBeGreaterThan(10);
    const sources = imageSources(read('infra/compose/images.lock'), [
      read('infra/caddy/Dockerfile'),
    ]);
    expect(sources.findings).toEqual([]);
    expect(sources.images.map((i) => i.ref)).toEqual(images.map((i) => i.ref));
  });

  it('refuses a Dockerfile base that the lock does not hold', () => {
    const digest = `sha256:${'c'.repeat(64)}`;
    const sources = imageSources(`busybox:1@${digest}`, [`FROM alpine:3@${digest}\n`]);
    expect(sources.findings).toEqual([expect.stringContaining('alpine:3')]);
  });
});
