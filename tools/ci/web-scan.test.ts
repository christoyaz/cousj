// web-scan.yml (design 09 §5.4 `zap`; B50): the weekly scan, its targets and its switches.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';

interface Job {
  if?: string;
  'timeout-minutes'?: number;
  environment?: string;
  steps: { uses?: string; run?: string; with?: Record<string, unknown> }[];
}
const text = readFileSync(join(repoRoot, '.github/workflows/web-scan.yml'), 'utf8');
const workflow = parse(text) as {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<string, Job>;
};

describe('the weekly web scan', () => {
  it('runs weekly or by hand, never on a pull request or a push', () => {
    expect(Object.keys(workflow.on).sort()).toEqual(['schedule', 'workflow_dispatch']);
  });

  it('holds no secret and no environment, reads the repository only, and takes no input', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(text).not.toMatch(/secrets\.|secrets: inherit|inputs\./);
    for (const job of Object.values(workflow.jobs)) expect(job.environment).toBeUndefined();
  });

  it('keeps each job off the schedule, and staging off entirely, until a variable is on', () => {
    expect(workflow.jobs['local']?.if).toBe(
      "${{ github.event_name == 'workflow_dispatch' || vars.WEB_SCAN == 'on' }}",
    );
    expect(workflow.jobs['staging']?.if?.replace(/\s+/g, ' ').trim()).toBe(
      "vars.WEB_SCAN_STAGING == 'on' && github.repository == 'christoyaz/cousj' && github.ref == 'refs/heads/main'",
    );
  });

  it('gives the local scan the whole stack and the demo members to sign in as', () => {
    const scripts = workflow.jobs['local']?.steps.map((s) => s.run ?? '').join('\n') ?? '';
    expect(scripts).toContain('pnpm dev:up');
    expect(scripts).toContain('pnpm demo:reset --target local');
  });

  it('uploads nothing and writes no address: the script picks the targets', () => {
    expect(text).not.toContain('upload-artifact');
    expect(text).not.toMatch(/duckdns/);
    for (const [name, job] of Object.entries(workflow.jobs)) {
      expect(job['timeout-minutes']).toBeLessThanOrEqual(60);
      for (const s of job.steps) {
        if (s.uses !== undefined) expect(s.uses).toMatch(/^(\$\/|\.\/)|@[0-9a-f]{40}$/);
        expect(s.run ?? '').not.toMatch(/\$\{\{/);
      }
      expect(job.steps.map((s) => s.run ?? '').join('\n')).toContain(
        `node tools/security/web-scan.ts ${name}`,
      );
    }
  });
});
