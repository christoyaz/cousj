// The watchdog probe (B17; design 01 §14.4, §5.4.6): the monitors, the certificate check, the `ops-health` verdict,
// and the wiring of .github/workflows/uptime-probe.yml (pinned actions, no secret on a run line, skips while
// STAGING_DEPLOY is off, its own environment). actionlint and zizmor run over every workflow in the `static` job.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  CERT_MIN_DAYS,
  certDaysLeft,
  evaluateOpsHealth,
  monitors,
  parseConfig,
  probe,
  type Deps,
} from './uptime-probe.ts';

const repoFile = (path: string): string =>
  readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');

const DOMAIN = 'cousj-staging.test';
const TOKEN = 'fake-ops-token';
const NOW = new Date('2026-12-20T00:10:00Z');
const NOT_AN_ERROR: unknown = 'plain';
const FAR = '2027-03-01T00:00:00Z';
const base = { STAGING_PUBLIC_DOMAIN: DOMAIN };
const all = { ...base, STAGING_PROBES: 'console, tiles ,www,ops-health', OPS_HEALTH_TOKEN: TOKEN };

/** ops-health's own limit, read from its source: the probe holds a copy to name the check. */
const OUTBOX_LAG_MAX_S = Number(
  /OUTBOX_LAG_MAX_S = (\d+)/.exec(
    readFileSync(new URL('../../supabase/functions/ops-health/health.ts', import.meta.url), 'utf8'),
  )?.[1],
);

describe('parseConfig', () => {
  it('reads the domain; no optional probe is on by default', () => {
    expect(parseConfig(base)).toEqual({ domain: DOMAIN, probes: [], opsToken: '' });
  });

  it.each([
    '',
    'https://x.test',
    'a b.test',
    'x.test/..',
    'x.test:443',
    'X.TEST',
    'x.test.',
    '-x.test',
    'a..test',
    'x.test-',
  ])('refuses the domain %j', (domain) => {
    expect(() => parseConfig({ STAGING_PUBLIC_DOMAIN: domain })).toThrow(/STAGING_PUBLIC_DOMAIN/);
  });

  it('refuses a missing domain', () => {
    expect(() => parseConfig({})).toThrow(/STAGING_PUBLIC_DOMAIN/);
  });

  it('trims the names and keeps the design order', () => {
    expect(parseConfig({ ...all, STAGING_PROBES: ' ops-health, www ,,console' }).probes).toEqual([
      'console',
      'www',
      'ops-health',
    ]);
  });

  it('refuses an unknown probe name: a typo must not switch a probe off silently', () => {
    const bad = { ...base, STAGING_PROBES: 'tiles,x::add-mask::y' };
    expect(() => parseConfig(bad)).toThrow(/1 unknown probe/);
    expect(() => parseConfig(bad)).not.toThrow(/add-mask/);
  });

  it.each(['ops-health', 'idle-margin'])('%s needs the token', (name) => {
    expect(() => parseConfig({ ...base, STAGING_PROBES: name })).toThrow(/OPS_HEALTH_TOKEN/);
  });
});

describe('monitors', () => {
  const list = (env: Record<string, string>) => monitors(parseConfig(env));
  const idp = `https://idp.${DOMAIN}/realms/usj-dev/.well-known/openid-configuration`;

  it('always probes the keyless health URL and the identity provider', () => {
    expect(list(base).map((m) => [m.name, m.method, m.url])).toEqual([
      ['api healthz', 'GET', `https://api.${DOMAIN}/healthz`],
      ['idp discovery', 'GET', idp],
    ]);
  });

  it('adds the named ones; tiles is a HEAD of the style, as the design says', () => {
    expect(list(all).map((m) => [m.name, m.method, m.url])).toEqual([
      ['api healthz', 'GET', `https://api.${DOMAIN}/healthz`],
      ['idp discovery', 'GET', idp],
      ['console', 'GET', `https://console.${DOMAIN}/`],
      ['tiles', 'HEAD', `https://tiles.${DOMAIN}/style.json`],
      ['www', 'GET', `https://www.${DOMAIN}/`],
      ['ops-health', 'GET', `https://api.${DOMAIN}/functions/v1/ops-health`],
    ]);
  });

  it('idle-margin reads the ops-health answer: one request, even when both are named', () => {
    for (const named of ['idle-margin', 'ops-health,idle-margin']) {
      const env = { ...base, STAGING_PROBES: named, OPS_HEALTH_TOKEN: TOKEN };
      expect(list(env).map((m) => m.name)).toEqual(['api healthz', 'idp discovery', 'ops-health']);
    }
  });

  it('only ops-health carries the token, in the x-ops-token header, never in a URL', () => {
    for (const m of list(all)) {
      expect(m.headers?.['x-ops-token']).toBe(m.name === 'ops-health' ? TOKEN : undefined);
      expect(m.url).not.toContain(TOKEN);
    }
  });
});

describe('certDaysLeft', () => {
  it('counts whole days, rounding down, and reads the date format Node prints', () => {
    expect(certDaysLeft('2026-12-30T00:10:00Z', NOW)).toBe(10);
    expect(certDaysLeft('2026-12-30T12:00:00Z', NOW)).toBe(10);
    expect(certDaysLeft('2026-12-20T00:09:00Z', NOW)).toBeLessThan(0);
    expect(certDaysLeft('Jan  3 00:10:00 2027 GMT', NOW)).toBe(14);
  });

  it('treats an unreadable date as expired, not as fine; the threshold is the design 14 days', () => {
    expect(certDaysLeft('never', NOW)).toBe(-Infinity);
    expect(CERT_MIN_DAYS).toBe(14);
  });
});

describe('evaluateOpsHealth', () => {
  it('passes a healthy answer, and one with no idle_margin unless the margin is required', () => {
    expect(evaluateOpsHealth({ ok: true, checks: { db: { ok: true } } }, false)).toEqual([]);
    expect(evaluateOpsHealth({ ok: true }, false)).toEqual([]);
    expect(evaluateOpsHealth({ ok: true, checks: { idle_margin: { ok: true } } }, true)).toEqual(
      [],
    );
  });

  it('fails on ok:false and names the failed checks, never their content', () => {
    const checks = { db: { ok: true }, osrm: { ok: false, x: 'leak' }, backup_age_h: false };
    expect(evaluateOpsHealth({ ok: false, checks }, false)).toEqual([
      'ops-health ok is false (osrm, backup_age_h)',
    ]);
  });

  it('prints a check name only if it looks like one: a server cannot inject a log line', () => {
    const checks = { 'db\n::warning::injected': false, ok_name: false };
    expect(evaluateOpsHealth({ ok: false, checks }, false)).toEqual([
      'ops-health ok is false (?, ok_name)',
    ]);
  });

  it.each([{}, { ok: 'true' }, null, 'x'])('fails when ok is not the boolean true: %j', (body) => {
    expect(evaluateOpsHealth(body, false)).toHaveLength(1);
  });

  it('when the margin is required, a gone, missing or malformed idle_margin fails (01 §14.4)', () => {
    const margins = [{ ok: false }, { ok: null }, { ok: 'false' }, false, {}, undefined];
    for (const idle of margins)
      expect(evaluateOpsHealth({ ok: true, checks: { idle_margin: idle } }, true)).toEqual([
        'ops-health idle_margin: the host memory margin is gone or not reported',
      ]);
    expect(evaluateOpsHealth({ ok: true, checks: {} }, true)).toHaveLength(1);
    expect(evaluateOpsHealth({ ok: true }, true)).toHaveLength(1);
    expect(evaluateOpsHealth({ ok: true, checks: { idle_margin: { ok: false } } }, false)).toEqual(
      [],
    );
  });
});

describe('probe', () => {
  const fine = (url: string): Response =>
    new Response(url.includes('ops-health') ? '{"ok":true}' : '{}', { status: 200 });

  function setup(over: Partial<Deps> = {}) {
    const inits: RequestInit[] = [];
    const sleeps: number[] = [];
    const deps: Deps = {
      now: () => NOW,
      fetch: (url, init) => {
        inits.push(init);
        return Promise.resolve(fine(url));
      },
      cert: () => Promise.resolve(FAR),
      sleep: (ms) => Promise.resolve(void sleeps.push(ms)),
      ...over,
    };
    return { deps, inits, sleeps };
  }
  const run = (env: Record<string, string>, over: Partial<Deps> = {}) =>
    probe(parseConfig(env), setup(over).deps);

  it('passes when every monitor answers and every certificate is far from expiry', async () => {
    const { failed, lines } = await run(all);
    expect(failed).toBe(false);
    expect(lines).toEqual([
      'PASS api healthz',
      'PASS idp discovery',
      'PASS console',
      'PASS tiles',
      'PASS www',
      'PASS ops-health',
      'PASS cert api',
      'PASS cert idp',
      'PASS cert console',
      'PASS cert tiles',
      'PASS cert www',
    ]);
  });

  it('never follows a redirect, sets a timeout and omits credentials', async () => {
    const s = setup();
    await probe(parseConfig(base), s.deps);
    expect(s.inits).toHaveLength(2);
    for (const init of s.inits) {
      expect(init).toMatchObject({ redirect: 'manual', credentials: 'omit' });
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it.each([503, 302, 404])('a status of %i fails the run, naming the monitor', async (status) => {
    const { failed, lines } = await run(base, {
      fetch: (url) =>
        Promise.resolve(new Response('', { status: url.includes('idp.') ? status : 200 })),
    });
    expect(failed).toBe(true);
    expect(lines).toContain(`FAIL idp discovery: status ${String(status)}`);
    expect(lines).toContain('PASS api healthz');
  });

  it('tries a failing monitor once more after a pause: one dropped packet is no alert', async () => {
    let calls = 0;
    const s = setup({
      fetch: (url) =>
        ++calls === 1 ? Promise.reject(new TypeError('fetch failed')) : Promise.resolve(fine(url)),
    });
    expect((await probe(parseConfig(base), s.deps)).failed).toBe(false);
    expect(s.sleeps).toEqual([10_000]);
  });

  it('still fails after the second try, printing the error class and never its message', async () => {
    const { failed, lines } = await run(base, {
      fetch: () => Promise.reject(new TypeError('fetch failed: https://x/?apikey=abc')),
    });
    expect(failed).toBe(true);
    expect(lines).toContain('FAIL api healthz: TypeError');
    expect(lines.join('\n')).not.toContain('apikey');
  });

  it('prints "error" for a thrown value that is no Error', async () => {
    const { lines } = await run(base, {
      fetch: () =>
        Promise.resolve().then(() => {
          throw NOT_AN_ERROR;
        }),
    });
    expect(lines).toContain('FAIL api healthz: error');
  });

  it('fails a certificate with under 14 days left, naming the host only', async () => {
    const { failed, lines } = await run(base, {
      cert: (host) => Promise.resolve(host.startsWith('idp.') ? '2026-12-30T00:00:00Z' : FAR),
    });
    expect(failed).toBe(true);
    expect(lines).toContain('FAIL cert idp: 9 days left, under 14');
    expect(lines).toContain('PASS cert api');
  });

  it('fails when a certificate cannot be read, without the message', async () => {
    const { lines } = await run(base, {
      cert: () => Promise.reject(new Error('ECONNREFUSED 10.0.0.1')),
    });
    expect(lines).toContain('FAIL cert api: Error');
    expect(lines.join('\n')).not.toContain('10.0.0.1');
  });

  it.each([
    [
      'ok:false',
      () => new Response('{"ok":false,"checks":{"db":{"ok":false}}}'),
      'ops-health ok is false (db)',
    ],
    ['not JSON', () => new Response('<html>'), 'not JSON'],
    ['a wrong status', () => new Response('', { status: 401 }), 'status 401'],
  ])('fails on ops-health %s', async (_name, make, text) => {
    const { failed, lines } = await run(all, {
      fetch: (url) => Promise.resolve(url.includes('ops-health') ? make() : new Response('{}')),
    });
    expect(failed).toBe(true);
    expect(lines).toContain(`FAIL ops-health: ${text}`);
  });

  it('names the failed checks of a 503, the stale jobs with them, and never a value', async () => {
    const checks = {
      db: true,
      outbox_lag_s: OUTBOX_LAG_MAX_S + 1,
      outbox_failed_24h: 0,
      cron_failed_24h: 2,
      cron_stale: ['saved-search-match', 'Not A Job\n::error::x'],
      backup_age_h: 30,
      backup_fresh: false,
      disk_used_pct: null,
      disk_ok: null,
      osrm: false,
    };
    const { failed, lines } = await run(all, {
      fetch: (url) =>
        Promise.resolve(
          url.includes('ops-health')
            ? new Response(JSON.stringify({ ok: false, checks }), { status: 503 })
            : new Response('{}'),
        ),
    });
    expect(failed).toBe(true);
    expect(lines).toContain(
      'FAIL ops-health: status 503, ops-health ok is false ' +
        '(outbox_lag_s, cron_failed_24h, cron_stale: saved-search-match ?, backup_fresh, osrm)',
    );
  });

  it('does not name a queue wait at the limit', () => {
    const checks = { db: true, outbox_lag_s: OUTBOX_LAG_MAX_S, osrm: false };
    expect(evaluateOpsHealth({ ok: false, checks }, false)).toEqual([
      'ops-health ok is false (osrm)',
    ]);
  });

  it.each([
    ['no JSON', '<html>'],
    ['not configured', '{"error":"not_configured"}'],
  ])('a 503 with %s is just the status', async (_name, body) => {
    const { lines } = await run(all, {
      fetch: (url) =>
        Promise.resolve(
          url.includes('ops-health') ? new Response(body, { status: 503 }) : new Response('{}'),
        ),
    });
    expect(lines).toContain('FAIL ops-health: status 503');
  });

  it('reads idle_margin on the first run of the day (00:00 and 01:00 UTC) and on a manual run only', async () => {
    const idle = '{"ok":true,"checks":{"idle_margin":{"ok":false}}}';
    const at = async (iso: string, probes: string, manual = false): Promise<boolean> => {
      const deps = setup({
        now: () => new Date(iso),
        fetch: (url) => Promise.resolve(new Response(url.includes('ops-health') ? idle : '{}')),
      }).deps;
      const config = parseConfig({ ...all, STAGING_PROBES: probes });
      return (await probe({ ...config, manual }, deps)).failed;
    };
    expect(await at('2026-12-20T00:05:00Z', 'idle-margin')).toBe(true);
    expect(await at('2026-12-20T01:40:00Z', 'ops-health,idle-margin')).toBe(true);
    expect(await at('2026-12-20T02:05:00Z', 'idle-margin')).toBe(false);
    expect(await at('2026-12-20T13:05:00Z', 'idle-margin')).toBe(false);
    expect(await at('2026-12-20T13:05:00Z', 'idle-margin', true)).toBe(true);
    // Not option (a): the margin is never read.
    expect(await at('2026-12-20T00:05:00Z', 'ops-health', true)).toBe(false);
  });

  it('never prints the token or a URL', async () => {
    const { lines } = await run(all, {
      fetch: () => Promise.resolve(new Response('', { status: 500 })),
    });
    expect(lines.join('\n')).not.toMatch(new RegExp(`${TOKEN}|https?://`));
  });
});

describe('.github/workflows/uptime-probe.yml', () => {
  const text = repoFile('.github/workflows/uptime-probe.yml');
  type Step = { uses?: string; run?: string; env?: Record<string, string>; with?: unknown };
  const workflow = parse(text) as {
    on: Record<string, unknown>;
    permissions: unknown;
    concurrency: unknown;
    jobs: Record<
      string,
      {
        if?: string;
        environment?: string;
        'timeout-minutes'?: number;
        permissions?: unknown;
        steps: Step[];
      }
    >;
  };
  const job = workflow.jobs['probe'];
  const steps = job?.steps ?? [];

  it('runs every two hours and by hand (09 §5.1): one job, the least permissions', () => {
    expect(Object.keys(workflow.on).sort()).toEqual(['schedule', 'workflow_dispatch']);
    expect(workflow.on['schedule']).toEqual([{ cron: '0 */2 * * *' }]);
    expect(Object.keys(workflow.jobs)).toEqual(['probe']);
    expect(workflow.permissions).toEqual({});
    expect(job?.permissions).toEqual({ contents: 'read' });
  });

  it('skips cleanly while STAGING_DEPLOY is not on, and outside the repository and main', () => {
    expect(job?.if).toContain("vars.STAGING_DEPLOY == 'on'");
    expect(job?.if).toContain("github.repository == 'christoyaz/cousj'");
    expect(job?.if).toContain("github.ref == 'refs/heads/main'");
  });

  it('runs in its own environment, with a timeout and a concurrency group that does not cancel', () => {
    expect(job?.environment).toBe('staging-probe');
    expect(job?.['timeout-minutes']).toBeLessThanOrEqual(10);
    expect(workflow.concurrency).toEqual({ group: 'uptime-probe', 'cancel-in-progress': false });
  });

  it('pins every action to a full commit SHA, and checks out without keeping the token', () => {
    const uses = steps.flatMap((step) => (step.uses ? [step.uses] : []));
    expect(uses).toHaveLength(2);
    for (const value of uses) expect(value).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}( |$)/);
    expect(steps.find((step) => step.uses?.startsWith('actions/checkout@'))?.with).toEqual({
      'persist-credentials': false,
    });
  });

  it('has no expression and no secret name on a run line', () => {
    for (const step of steps) {
      expect(step.run ?? '').not.toContain('${{');
      expect(step.run ?? '').not.toMatch(/secrets|OPS_HEALTH_TOKEN/);
    }
  });

  it('gives the token to one step only, through its env, and runs the probe there', () => {
    expect(text.match(/secrets\./g)).toHaveLength(1);
    const holder = steps.find((step) => step.env?.['OPS_HEALTH_TOKEN']);
    expect(holder?.env).toEqual({
      STAGING_PUBLIC_DOMAIN: '${{ vars.STAGING_PUBLIC_DOMAIN }}',
      STAGING_PROBES: '${{ vars.STAGING_PROBES }}',
      OPS_HEALTH_TOKEN: '${{ secrets.OPS_HEALTH_TOKEN }}',
      EVENT_NAME: '${{ github.event_name }}',
    });
    expect(holder?.run).toBe('node tools/ci/uptime-probe.ts');
  });

  it('every name it uses is written in the runbook for the student', () => {
    const runbook = repoFile('docs/runbooks/uptime-probe.md');
    const names = ['staging-probe', 'STAGING_PUBLIC_DOMAIN', 'STAGING_PROBES', 'OPS_HEALTH_TOKEN'];
    for (const name of [...names, 'STAGING_DEPLOY']) expect(runbook, name).toContain(name);
  });
});
