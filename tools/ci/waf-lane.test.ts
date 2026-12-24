// waf-lane (design 01 §7.4, 09 §5.4, 08 §16.6; B50a): every week the test WAF's own cases, then the integration
// and sign-in suites sent through it to the local stack, and a report of what it would have blocked. What the
// workflow says is pinned here, since a schedule runs only what is on main; so is the report's own judgement, so
// that a run which never went through the WAF cannot pass.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { PROBE_PATH, summarise } from './waf-report.ts';

const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');

interface Step {
  name?: string;
  if?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
}
interface Workflow {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<string, { 'timeout-minutes'?: number; env?: Record<string, string>; steps: Step[] }>;
}

const TEXT = read('.github/workflows/waf-lane.yml');
const workflow = parse(TEXT) as Workflow;
const steps = workflow.jobs['waf-lane']?.steps ?? [];
const runs = steps.map((step) => step.run ?? '').join('\n');
const at = (piece: string): number => {
  const index = runs.indexOf(piece);
  expect(index, piece).toBeGreaterThan(-1);
  return index;
};

describe('the waf-lane workflow', () => {
  it('runs weekly, by hand, and on a pull request that changes it', () => {
    expect(workflow.on).toEqual({
      schedule: [{ cron: '17 13 * * 6' }],
      workflow_dispatch: null,
      pull_request: {
        paths: [
          '.github/workflows/waf-lane.yml',
          'tools/ci/waf-report.ts',
          'infra/waf/**',
          'tools/waf/**',
        ],
      },
    });
  });

  it('reads the repository, holds no secret and is bounded', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(TEXT).not.toContain('secrets.');
    expect(TEXT).not.toContain('vars.');
    expect(workflow.jobs['waf-lane']?.['timeout-minutes']).toBe(45);
  });

  // Level 2 matches on calls that succeed are logged only with the blocking level at 2 (B50a part 2).
  it('keeps the WAF in detection mode and logs the second paranoia level', () => {
    expect(workflow.jobs['waf-lane']?.env).toEqual({ WAF_BLOCKING_PARANOIA: '2' });
    expect(TEXT).not.toContain('WAF_ENGINE_MODE');
  });

  it('runs the lane cases, then both suites through the lane in front of the local stack', () => {
    const order = [
      'supabase start',
      'pnpm db:reset',
      'up -d --wait keycloak',
      'pnpm waf:test',
      'docker-compose.stack.yml --profile waf up -d --build --wait',
      'SUPABASE_API_URL=http://127.0.0.1:18090 pnpm int:test',
      'node tools/ci/waf-report.ts count int',
      'SUPABASE_API_URL=http://127.0.0.1:18090 pnpm idp:test',
      'node tools/ci/waf-report.ts count idp',
    ].map(at);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(runs).toContain(PROBE_PATH);
  });

  // One failed suite must not leave the other one unrun, and a failed run must leave something to read.
  it('runs the sign-in suite whenever the lane came up, and prints the logs of a failed run', () => {
    const signIn = steps.find((step) => step.run?.includes('pnpm idp:test'));
    expect(signIn?.if).toBe("${{ !cancelled() && steps.lane.outcome == 'success' }}");
    const logs = steps.filter((step) => step.if === 'failure() || cancelled()');
    for (const name of ['logs keycloak', 'docker logs supabase_auth_cousj', 'supabase_realtime_']) {
      expect(logs.map((step) => step.run).join('\n')).toContain(name);
    }
  });

  it('writes and keeps the report even when a suite failed', () => {
    const report = steps.find((step) => step.run?.includes(PROBE_PATH));
    expect(report?.if).toBe('always()');
    const upload = steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'));
    expect(upload?.if).toBe('always()');
    expect(upload?.with).toMatchObject({ path: 'dist/waf-report/' });
    for (const step of steps.filter((s) => s.uses !== undefined && !s.uses.startsWith('$/'))) {
      expect(step.uses).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
    }
  });
});

const match = (path: string, rules: number[]): string =>
  JSON.stringify({
    waf: 'match',
    id: 'a',
    method: 'GET',
    path,
    blocked: false,
    rules,
    targets: [],
  });
const line = (uri: string): string => JSON.stringify({ msg: 'handled request', request: { uri } });
const access = (count: number, uris = ['/auth/v1/token', '/rest/v1/x', '/realtime/v1/y']): string =>
  Array.from({ length: count }, (_, i) => line(uris[i % uris.length] ?? '/')).join('\n');

describe('the report', () => {
  const probe = match(PROBE_PATH, [941100, 949110]);
  const counts = { int: 900, idp: 1200 };

  it('counts by rule and path, apart from the probe and the status-only entries', () => {
    const log = [
      'waf-1 {"level":"info","msg":"serving"}',
      probe,
      match('/auth/v1/token', [942100]),
      match('/auth/v1/token', [942100, 949110]),
      match('/rest/v1/rpc/x', []),
    ].join('\n');
    const summary = summarise(log, access(1200), counts);
    expect(summary.findings).toEqual([]);
    expect(summary.events).toHaveLength(4);
    expect(summary.text).toContain('2  942100  GET /auth/v1/token');
    expect(summary.text).toContain('2 matched a rule, 1 of them over the blocking threshold');
    expect(summary.text).toContain('1 logged for their status only');
    expect(summary.text).toContain('1200 requests');
    expect(summary.text).not.toContain('941100');
  });

  it('says what the run covered', () => {
    const { text } = summarise(probe, access(1200), counts);
    expect(text).toMatch(/OWASP CRS 4\.\d+\.\d+/);
    expect(text).toContain('/auth/v1/callback');
  });

  it.each([
    [
      'the WAF logged nothing for the probe',
      match('/auth/v1/token', [942100]),
      1200,
      counts,
      'probe',
    ],
    ['the integration suite did not use the lane', probe, 1200, { int: 40, idp: 1200 }, 'int:'],
    ['the sign-in suite did not use the lane', probe, 1200, { int: 900, idp: 910 }, 'idp:'],
    ['a suite was never counted', probe, 1200, { int: 900 }, 'idp:'],
  ])('fails when %s', (_, log, requests, marks, message) => {
    expect(summarise(log, access(requests), marks).findings.join('\n')).toContain(message);
  });

  // The workflow's own probe is a REST call: it must not stand in for a suite's.
  it('does not count the probe as a call to a service', () => {
    const log = `${access(1200, ['/auth/v1/token', '/realtime/v1/y'])}\n${line(`${PROBE_PATH}?redacted`)}`;
    expect(summarise(probe, log, counts).findings.join('\n')).toContain('/rest/v1/');
  });

  it('fails when a whole service never went through', () => {
    const log = access(1200, ['/auth/v1/token', '/rest/v1/x']);
    expect(summarise(probe, log, counts).findings.join('\n')).toContain('/realtime/v1/');
  });
});
