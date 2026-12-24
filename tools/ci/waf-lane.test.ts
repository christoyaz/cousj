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
      pull_request: { paths: ['.github/workflows/waf-lane.yml', 'tools/ci/waf-report.ts'] },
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
      'SUPABASE_API_URL=http://127.0.0.1:18090 pnpm idp:test',
      'node tools/ci/waf-report.ts',
    ].map(at);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(runs).toContain(PROBE_PATH);
  });

  it('writes and keeps the report even when a suite failed', () => {
    const report = steps.find((step) => step.run?.includes('waf-report.ts'));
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
const access = (count: number): string =>
  Array.from({ length: count }, () => '{"msg":"handled request"}').join('\n');

describe('the report', () => {
  const probe = match('/rest/v1/rpc/get_public_config', [941100, 949110]);

  it('keeps only the redacted match lines and counts them by rule and path', () => {
    const log = [
      'waf-1 {"level":"info","msg":"serving"}',
      probe,
      match('/auth/v1/token', [942100]),
      match('/auth/v1/token', [942100]),
    ].join('\n');
    const summary = summarise(log, access(50));
    expect(summary.findings).toEqual([]);
    expect(summary.events).toHaveLength(3);
    expect(summary.text).toContain('2  942100  GET /auth/v1/token');
    expect(summary.text).toContain('50 requests');
  });

  it.each([
    ['the WAF logged nothing for the probe', match('/auth/v1/token', [942100]), 50, 'probe'],
    ['the suites did not go through the lane', probe, 3, 'only 3 requests'],
  ])('fails when %s', (_, log, requests, message) => {
    expect(summarise(log, access(requests)).findings.join('\n')).toContain(message);
  });
});
