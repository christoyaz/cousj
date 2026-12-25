// The nightly's "staging is behind main" check (design 09 §5.3; B21): a real git repository in a temporary folder
// stands for main, a fake fetch for ops-health.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { type Deps, gitIn, stagingBehind } from './staging-behind.ts';

const NOW = new Date('2026-12-25T00:00:00Z');
const TOKEN = 'x'.repeat(32);
const ENV = { STAGING_PUBLIC_DOMAIN: 'staging.example.test', OPS_HEALTH_TOKEN: TOKEN };

const dir = mkdtempSync(join(tmpdir(), 'behind-'));
const clean = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
);
const git = (args: string[], date?: string): string =>
  execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      ...clean,
      GIT_AUTHOR_NAME: 't',
      GIT_AUTHOR_EMAIL: 't@example.test',
      GIT_COMMITTER_NAME: 't',
      GIT_COMMITTER_EMAIL: 't@example.test',
      ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}),
    },
  }).trim();
const commit = (path: string, date: string): string => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), date);
  git(['add', '-A']);
  git(['commit', '-qm', path], date);
  return git(['rev-parse', 'HEAD']);
};

const at: Record<string, string> = {};
beforeAll(() => {
  git(['init', '-q', '-b', 'main']);
  at['base'] = commit('README.md', '2026-12-20T00:00:00Z');
  at['docs'] = commit('docs/a.md', '2026-12-21T00:00:00Z');
  at['console'] = commit('apps/console/a.ts', '2026-12-22T00:00:00Z');
  // Ten minutes before NOW: its deploy may still be running.
  at['fresh'] = commit('supabase/migrations/a.sql', '2026-12-24T23:50:00Z');
  git(['checkout', '-q', '-b', 'side', at['base']]);
  at['side'] = commit('infra/x', '2026-12-23T00:00:00Z');
  git(['checkout', '-q', 'main']);
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const answer = (version: unknown, status = 200): Response =>
  new Response(JSON.stringify({ ok: true, env: 'staging', version, checks: {} }), { status });

function deps(
  reply: () => Response | Promise<Response>,
): Deps & { calls: [string, RequestInit][] } {
  const calls: [string, RequestInit][] = [];
  return {
    calls,
    now: () => NOW,
    git: gitIn(dir),
    sleep: async () => {},
    fetch: async (url, init) => {
      calls.push([url, init]);
      return reply();
    },
  };
}

describe('staging-behind', () => {
  it('asks ops-health of the staging API host, with the token, following no redirect', async () => {
    const d = deps(() => answer(at['console']));
    await stagingBehind(ENV, d);
    const [url, init] = d.calls[0] ?? ['', {}];
    expect(url).toBe('https://api.staging.example.test/functions/v1/ops-health');
    expect(init.headers).toEqual({ 'x-ops-token': TOKEN });
    expect(init.redirect).toBe('manual');
  });

  it('passes when staging runs the newest commit old enough to be deployed', async () => {
    expect(
      (
        await stagingBehind(
          ENV,
          deps(() => answer(at['console'])),
        )
      ).failed,
    ).toBe(false);
  });

  it('passes when staging is already on a commit younger than the grace', async () => {
    expect(
      (
        await stagingBehind(
          ENV,
          deps(() => answer(at['fresh'])),
        )
      ).failed,
    ).toBe(false);
  });

  it('fails, naming the files, when a deployable change is not on staging', async () => {
    const result = await stagingBehind(
      ENV,
      deps(() => answer(at['docs'])),
    );
    expect(result.failed).toBe(true);
    expect(result.lines.join('\n')).toContain('staging is behind main');
    expect(result.lines.join('\n')).toContain('apps/console/a.ts');
    expect(result.lines.join('\n')).not.toContain('supabase/');
  });

  it('passes when what staging lacks touches nothing that is deployed', async () => {
    const d = { ...deps(() => answer(at['base'])), now: () => new Date('2026-12-21T12:00:00Z') };
    expect((await stagingBehind(ENV, d)).failed).toBe(false);
  });

  it.each([
    'supabase/migrations/b.sql',
    'infra/compose/a.yml',
    'tools/seed/seed.ts',
    'packages/schemas/a.ts',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'package.json',
  ])('counts %s, which a deploy builds from', async (path) => {
    git(['checkout', '-q', '-b', `t-${path.replaceAll('/', '-')}`, at['fresh'] ?? '']);
    const next = commit(path, '2026-12-24T23:55:00Z');
    const d = { ...deps(() => answer(at['fresh'])), now: () => new Date('2026-12-26T00:00:00Z') };
    const result = await stagingBehind(ENV, d);
    git(['checkout', '-q', 'main']);
    expect(next).toMatch(/^[0-9a-f]{40}$/);
    expect(result.lines.join('\n')).toContain(path);
  });

  it('does not yet owe staging a commit 75 minutes old: the queue and the deploy can take that', async () => {
    const d = { ...deps(() => answer(at['docs'])), now: () => new Date('2026-12-22T01:15:00Z') };
    expect((await stagingBehind(ENV, d)).failed).toBe(false);
  });

  it('reads the version of an unhealthy (503) answer too', async () => {
    expect(
      (
        await stagingBehind(
          ENV,
          deps(() => answer(at['console'], 503)),
        )
      ).failed,
    ).toBe(false);
  });

  it.each([
    ['a commit that is not on main', () => answer(at['side'])],
    ['a commit this repository lacks', () => answer('0'.repeat(40))],
    ['no commit', () => answer('dev')],
    ['no JSON', () => new Response('<html>', { status: 200 })],
    ['a refusal', () => answer(at['console'], 401)],
  ])('fails on %s', async (_name, reply) => {
    expect((await stagingBehind(ENV, deps(reply))).failed).toBe(true);
  });

  it('prints neither the token nor an answer that is no commit', async () => {
    const result = await stagingBehind(
      ENV,
      deps(() => answer('::error::injected')),
    );
    expect(result.lines.join('\n')).not.toContain('injected');
    expect(result.lines.join('\n')).not.toContain(TOKEN);
  });

  it('waits out the restarts of a running deploy: unreadable for a minute, then answers', async () => {
    let waited = 0;
    const d = {
      ...deps(() => {
        if (waited < 60_000) return new Response('', { status: 502 });
        return answer(at['console']);
      }),
      sleep: (ms: number) => {
        waited += ms;
        return Promise.resolve();
      },
    };
    expect((await stagingBehind(ENV, d)).failed).toBe(false);
  });

  it('gives up after some minutes, within the job timeout', async () => {
    let waited = 0;
    const d = {
      ...deps(() => {
        throw new TypeError('reset');
      }),
      sleep: (ms: number) => {
        waited += ms;
        return Promise.resolve();
      },
    };
    expect((await stagingBehind(ENV, d)).failed).toBe(true);
    expect(waited).toBeGreaterThanOrEqual(180_000);
    expect(waited + d.calls.length * 10_000).toBeLessThan(9 * 60_000);
  });

  it('does not ask again when the token is refused', async () => {
    const d = deps(() => answer(at['console'], 401));
    expect((await stagingBehind(ENV, d)).failed).toBe(true);
    expect(d.calls).toHaveLength(1);
  });

  it.each([
    [{ OPS_HEALTH_TOKEN: TOKEN }],
    [{ STAGING_PUBLIC_DOMAIN: 'https://x.test/', OPS_HEALTH_TOKEN: TOKEN }],
    [{ STAGING_PUBLIC_DOMAIN: 'staging.example.test' }],
  ])('fails on a missing or malformed setting, sending nothing (%#)', async (env) => {
    const d = deps(() => answer(at['console']));
    expect((await stagingBehind(env, d)).failed).toBe(true);
    expect(d.calls).toHaveLength(0);
  });
});

describe('nightly.yml: staging-behind', () => {
  interface Step {
    uses?: string;
    run?: string;
    with?: unknown;
    env?: Record<string, string>;
  }
  const read = (path: string): string =>
    readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');
  const job = (
    parse(read('.github/workflows/nightly.yml')) as {
      jobs: Record<
        string,
        { if?: string; environment?: string; permissions?: unknown; steps: Step[] }
      >;
    }
  ).jobs['staging-behind'];

  it('runs on main alone, once the variable is on, in staging-e2e, with one read', () => {
    expect(job?.if).toBe(
      "vars.STAGING_BEHIND_CHECK == 'on' && vars.STAGING_DEPLOY == 'on' && github.ref == 'refs/heads/main'",
    );
    expect(job?.environment).toBe('staging-e2e');
    expect(job?.permissions).toEqual({ contents: 'read' });
  });

  it("checks out main's whole history without credentials and installs nothing", () => {
    const checkout = job?.steps.find((s) => s.uses?.startsWith('actions/checkout@'));
    expect(checkout?.with).toEqual({ ref: 'main', 'fetch-depth': 0, 'persist-credentials': false });
    expect(job?.steps.some((s) => s.run?.includes('pnpm'))).toBe(false);
    const imports = [
      ...read('tools/ci/staging-behind.ts').matchAll(/^import .* from '([^']+)';$/gm),
    ];
    expect(imports.map((m) => m[1]).filter((from) => !from?.startsWith('node:'))).toEqual([]);
  });

  it('hands the token to the one step that runs the script', () => {
    const holders = job?.steps.filter((s) => s.env?.['OPS_HEALTH_TOKEN']);
    expect(holders?.map((s) => s.run)).toEqual(['node tools/ci/staging-behind.ts']);
    expect(holders?.[0]?.env).toEqual({
      STAGING_PUBLIC_DOMAIN: '${{ vars.STAGING_PUBLIC_DOMAIN }}',
      OPS_HEALTH_TOKEN: '${{ secrets.OPS_HEALTH_TOKEN }}',
    });
  });
});
