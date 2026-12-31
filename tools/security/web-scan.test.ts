// The weekly web scan (design 08 §18.1; 09 §5.4 `zap`; B50). It scans our own local stack and our staging host and
// nothing else: the targets are constants, and the command line takes no address. The repository is public, so only
// counts and grades are ever printed.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import {
  LOCAL_CONSOLE,
  answers,
  signIn,
  STAGING_CONSOLE,
  STAGING_TLS_HOSTS,
  failures,
  localSpec,
  parseTarget,
  scanImage,
  stillMember,
  summaryLines,
  testsslArgs,
  tlsResult,
  zapApiArgs,
  zapBaselineArgs,
  zapCounts,
} from './web-scan.ts';

/** Node's Response, as far as the preflight reads it. */
const reply =
  (status: number, body = ''): typeof fetch =>
  () =>
    Promise.resolve(new Response(body, { status }));

const lock = readFileSync(join(repoRoot, 'infra/compose/images.lock'), 'utf8');

describe('what may be scanned', () => {
  it('takes only the words local and staging, never an address', () => {
    expect(parseTarget(['local'])).toBe('local');
    expect(parseTarget(['staging'])).toBe('staging');
    for (const argv of [[], ['https://example.test'], ['staging', 'example.test'], ['prod']])
      expect(() => parseTarget(argv)).toThrow(/web-scan/);
  });

  it('knows our staging host and this machine, and no other', () => {
    expect(STAGING_CONSOLE).toBe('https://console.cousj-staging.duckdns.org/');
    expect(STAGING_TLS_HOSTS).toEqual([
      'console.cousj-staging.duckdns.org',
      'api.cousj-staging.duckdns.org',
      'idp.cousj-staging.duckdns.org',
      'tiles.cousj-staging.duckdns.org',
    ]);
    expect(LOCAL_CONSOLE).toBe('http://localhost:8088/');
  });

  it('reads no address from the environment: it is only handed on to the console build', () => {
    const source = readFileSync(join(repoRoot, 'tools/security/web-scan.ts'), 'utf8');
    expect(source.match(/process\.env[^,]*/g)).toEqual(['process.env']);
  });
});

describe('the scanners', () => {
  it('come from images.lock, pinned by digest', () => {
    for (const name of ['zaproxy/zap-stable', 'ghcr.io/testssl/testssl.sh'])
      expect(scanImage(lock, name)).toMatch(new RegExp(`^${name}:[\\w.-]+@sha256:[0-9a-f]{64}$`));
    expect(() => scanImage('', 'zaproxy/zap-stable')).toThrow(/web-scan/);
  });

  it('only listens (baseline) on staging, for one minute of crawling', () => {
    const args = zapBaselineArgs({ image: 'zap', work: '/w', url: STAGING_CONSOLE });
    expect(args).toContain('zap-baseline.py');
    expect(args).not.toContain('zap-api-scan.py');
    expect(args).not.toContain('--network');
    expect(args.join(' ')).toContain(`-t ${STAGING_CONSOLE} -J report.json -I -m 1`);
  });

  it('attacks the API of the local stack only', () => {
    const args = zapApiArgs({
      image: 'zap',
      work: '/w',
      publishableKey: 'sb_publishable_x',
      token: 'a.b.c',
    });
    expect(args).toContain('zap-api-scan.py');
    expect(args.join(' ')).toContain('--network host');
    expect(args.join(' ')).toContain('-t openapi.json -f openapi');
    expect(args.join(' ')).toContain('replacement=sb_publishable_x');
    expect(args.join(' ')).toContain('matchstr=Authorization');
    expect(args.join(' ')).toContain('replacement=Bearer a.b.c"');
    expect(args.join(' ')).not.toContain('duckdns');
  });

  it('refuses a key that could break out of ZAP’s option string', () => {
    expect(() =>
      zapApiArgs({ image: 'zap', work: '/w', publishableKey: 'a -config b', token: 't' }),
    ).toThrow(/web-scan/);
  });

  it('asks testssl for one host, as JSON', () => {
    const args = testsslArgs({
      image: 'testssl',
      work: '/w',
      host: 'api.cousj-staging.duckdns.org',
    });
    expect(args.slice(-1)).toEqual(['api.cousj-staging.duckdns.org:443']);
    expect(args).toContain('--jsonfile');
  });

  it('points the API description at the local gateway, whatever host it names', () => {
    const spec = JSON.stringify({
      swagger: '2.0',
      host: 'db.example.test:3000',
      basePath: '/',
      schemes: ['https'],
      paths: Object.fromEntries(
        [
          '/',
          '/rpc/get_public_config',
          ...Array.from({ length: 10 }, (_, i) => `/rpc/f${String(i)}`),
        ].map((path) => [path, {}]),
      ),
    });
    expect(JSON.parse(localSpec(spec))).toMatchObject({
      host: '127.0.0.1:54321',
      basePath: '/rest/v1',
      schemes: ['http'],
    });
  });

  it('leaves out the one call that would end the persona it signs in as', () => {
    const paths = [
      '/rpc/get_public_config',
      '/rpc/request_account_deletion',
      ...Array.from({ length: 10 }, (_, i) => `/rpc/f${String(i)}`),
    ];
    const spec = JSON.stringify({
      swagger: '2.0',
      paths: Object.fromEntries(paths.map((p) => [p, {}])),
    });
    const scanned = Object.keys((JSON.parse(localSpec(spec)) as { paths: object }).paths);
    expect(scanned).toEqual(paths.filter((p) => p !== '/rpc/request_account_deletion'));
  });

  it('knows whether the persona is still an active member, so a scan that lost it is red', async () => {
    const answer = (status: number) =>
      (() => Promise.resolve(new Response('[]', { status }))) as unknown as typeof fetch;
    const who = { apiUrl: 'http://127.0.0.1:54321', publishableKey: 'k', token: 't' };
    await expect(stillMember(answer(200), who)).resolves.toBeUndefined();
    await expect(stillMember(answer(403), who)).rejects.toThrow(/web-scan/);
  });

  it('refuses a description that lists next to nothing, which would scan green', () => {
    for (const paths of [{}, { '/': {} }, { '/': {}, '/rpc/get_public_config': {} }])
      expect(() => localSpec(JSON.stringify({ swagger: '2.0', paths }))).toThrow(/web-scan/);
  });

  it('signs a demo persona in through Keycloak, as the app does, so member functions are reached', async () => {
    const seen: { url: string; init: RequestInit | undefined }[] = [];
    const redirect = (location: string): Response =>
      new Response(null, { status: 302, headers: { location, 'set-cookie': 'S=1; Path=/' } });
    const replies = [
      redirect('http://idp.example.test/auth?x=1'),
      new Response('<form id="kc-form-login" action="http://idp.example.test/login?a=1&amp;b=2">'),
      redirect('http://api.example.test/auth/v1/callback?code=k'),
      redirect('cousj-dev://auth/callback?code=c0de'),
      new Response(JSON.stringify({ access_token: 'a.b.c' })),
    ];
    const get: typeof fetch = (url, init) => {
      const asked = url instanceof URL ? url.href : typeof url === 'string' ? url : url.url;
      seen.push({ url: asked, init });
      return Promise.resolve(replies.shift() ?? new Response('', { status: 500 }));
    };
    const token = await signIn(get, {
      apiUrl: 'http://127.0.0.1:54321',
      publishableKey: 'k',
      scopes: 'openid profile email',
      username: 'karim.haddad',
      password: 'pw',
    });
    expect(token).toBe('a.b.c');
    expect(seen[0]?.url).toContain('/auth/v1/authorize?provider=keycloak');
    expect(seen[2]?.url).toBe('http://idp.example.test/login?a=1&b=2');
    expect(seen[2]?.init?.headers).toMatchObject({ cookie: 'S=1' });
    expect(seen[4]?.url).toBe('http://127.0.0.1:54321/auth/v1/token?grant_type=pkce');
    expect(seen[4]?.init?.body).toContain('c0de');
  });

  it('fails a sign-in that gives no token, rather than scanning as a stranger', async () => {
    await expect(
      signIn(reply(500), {
        apiUrl: 'http://127.0.0.1:54321',
        publishableKey: 'k',
        scopes: 'openid',
        username: 'u',
        password: 'p',
      }),
    ).rejects.toThrow(/web-scan/);
  });

  it('asks nothing of add-on servers, so the pinned image is what runs', () => {
    const base = zapBaselineArgs({ image: 'zap', work: '/w', url: STAGING_CONSOLE });
    const api = zapApiArgs({ image: 'zap', work: '/w', publishableKey: 'k', token: 't' });
    expect(base.slice(base.indexOf('-z'))[1]).toBe('-silent');
    expect(api.slice(api.indexOf('-z'))[1]).toMatch(/^-silent /);
  });

  it('scans only a target that answers as it should, over a certificate that verifies', async () => {
    await expect(answers(reply(200, '<div id="root">'), LOCAL_CONSOLE, 'id="root"')).resolves.toBe(
      true,
    );
    await expect(answers(reply(502, 'id="root"'), LOCAL_CONSOLE, 'id="root"')).resolves.toBe(false);
    await expect(answers(reply(200, 'parked'), LOCAL_CONSOLE, 'id="root"')).resolves.toBe(false);
    // A TLS host only has to answer at all, whatever the status.
    await expect(answers(reply(404), 'https://api.cousj-staging.duckdns.org/')).resolves.toBe(true);
    const broken: typeof fetch = () => Promise.reject(new Error('certificate'));
    await expect(answers(broken, 'https://api.cousj-staging.duckdns.org/')).resolves.toBe(false);
  });
});

// A scanner runs for minutes with the process blocked, so a kept connection is closed by the time it is used
// again: the first call on it throws "other side closed" (run 52137300184, at the API scan).
describe('after a long scan', () => {
  const closedOnce = (): typeof fetch => {
    let calls = 0;
    return () => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new TypeError('fetch failed'))
        : Promise.resolve(new Response('id="root"', { status: 200 }));
    };
  };
  const who = { apiUrl: 'http://127.0.0.1:54321', publishableKey: 'k', token: 't' };

  it('asks once more, on a new connection, whether the persona is still a member', async () => {
    await expect(stillMember(closedOnce(), who)).resolves.toBeUndefined();
  });

  it('asks once more whether the next target answers', async () => {
    await expect(answers(closedOnce(), LOCAL_CONSOLE, 'id="root"')).resolves.toBe(true);
  });

  it('still fails when the second try fails too', async () => {
    const down: typeof fetch = () => Promise.reject(new TypeError('fetch failed'));
    await expect(stillMember(down, who)).rejects.toThrow('fetch failed');
    await expect(answers(down, LOCAL_CONSOLE)).resolves.toBe(false);
  });
});

describe('what comes out', () => {
  const report = (name: string, codes: string[]): string =>
    JSON.stringify({
      site: [{ '@name': name, alerts: codes.map((riskcode) => ({ riskcode, name: 'x' })) }],
    });

  it('counts the alerts by risk', () => {
    expect(zapCounts(report('http://localhost:8088', ['3', '2', '2', '0']), LOCAL_CONSOLE)).toEqual(
      {
        high: 1,
        medium: 2,
        low: 0,
        info: 1,
      },
    );
  });

  it('fails a report that did not reach the target, rather than counting it clean', () => {
    expect(() => zapCounts('{"site":[]}', LOCAL_CONSOLE)).toThrow(/web-scan/);
    expect(() => zapCounts(report('http://other.test', []), LOCAL_CONSOLE)).toThrow(/web-scan/);
  });

  it('reads testssl’s grade and its serious findings, and fails without a grade', () => {
    const rows = [
      { id: 'overall_grade', severity: 'OK', finding: 'A+' },
      { id: 'x', severity: 'HIGH', finding: 'y' },
      { id: 'z', severity: 'CRITICAL', finding: 'w' },
    ];
    expect(tlsResult(JSON.stringify(rows))).toEqual({ grade: 'A+', serious: 2 });
    // testssl tests every address of a name: the worst grade counts.
    const two = [...rows, { id: 'overall_grade', severity: 'CRITICAL', finding: 'F' }];
    expect(tlsResult(JSON.stringify(two)).grade).toBe('F');
    expect(() => tlsResult('[]')).toThrow(/web-scan/);
  });

  it('prints counts and grades only: no alert name, no address, no finding', () => {
    const lines = summaryLines([
      { scan: 'console baseline', counts: { high: 0, medium: 1, low: 2, info: 3 } },
      { scan: 'tls api', tls: { grade: 'A', serious: 0 } },
      { scan: 'api scan', error: true },
    ]);
    expect(lines).toEqual([
      'console baseline: 0 high, 1 medium, 2 low, 3 info',
      'tls api: grade A, 0 serious findings',
      'api scan: DID NOT RUN',
    ]);
  });

  it('fails on a high alert, a grade under A, or a scan that did not run', () => {
    expect(
      failures([
        { scan: 'a', counts: { high: 0, medium: 5, low: 0, info: 0 } },
        { scan: 'b', tls: { grade: 'A+', serious: 0 } },
      ]),
    ).toEqual([]);
    expect(
      failures([
        { scan: 'c', counts: { high: 1, medium: 0, low: 0, info: 0 } },
        { scan: 'd', tls: { grade: 'A-', serious: 0 } },
        { scan: 'e', error: true },
      ]),
    ).toEqual(['c', 'd', 'e']);
  });
});
