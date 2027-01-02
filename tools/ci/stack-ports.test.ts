// The local stack's published ports lie inside Linux's range for outgoing connections (32768 to 60999), so any
// connection of a runner can hold one when the stack starts ("address already in use", red db jobs of 23 and 24 Dec
// 2026). Every job that starts the stack reserves them first. The ports come from supabase/config.toml.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';

/** The first port Linux hands to an outgoing connection by default. */
const EPHEMERAL = 32_768;

const config = readFileSync(join(repoRoot, 'supabase/config.toml'), 'utf8');
const ports = [...config.matchAll(/^\s*(?:shadow_)?port\s*=\s*(\d+)/gm)]
  .map((m) => Number(m[1]))
  .filter((p) => p >= EPHEMERAL);

const folder = join(repoRoot, '.github/workflows');
const jobs = readdirSync(folder).flatMap((file) => {
  const workflow = parse(readFileSync(join(folder, file), 'utf8')) as {
    jobs: Record<string, { steps?: { run?: string }[] }>;
  };
  return Object.entries(workflow.jobs).map(([name, job]) => ({
    job: `${file} ${name}`,
    scripts: (job.steps ?? []).map((s) => s.run ?? ''),
  }));
});
const starting = jobs.filter((j) => j.scripts.some((s) => /supabase start|pnpm dev:up/.test(s)));

describe('the ports of the local stack', () => {
  it('are read from config.toml, and seven jobs start the stack', () => {
    expect(ports).toEqual(expect.arrayContaining([54320, 54321, 54322, 54324]));
    expect(starting.map((j) => j.job).sort()).toEqual([
      'android-e2e.yml run',
      'android-tour.yml tour',
      'pr-checks.yml db',
      'pr-checks.yml integration',
      'release.yml security',
      'waf-lane.yml waf-lane',
      'web-scan.yml local',
    ]);
  });

  it.each(starting)('are all reserved before the stack starts in $job', ({ scripts }) => {
    const start = scripts.findIndex((s) => /supabase start|pnpm dev:up/.test(s));
    const reserve = scripts.findIndex((s) => s.includes('net.ipv4.ip_local_reserved_ports='));
    expect(reserve).toBeGreaterThanOrEqual(0);
    expect(reserve).toBeLessThan(start);
    const script = scripts[reserve] ?? '';
    // The command itself, at the start of its line: a commented-out one does not count.
    const range = /^\s*sudo sysctl -w net\.ipv4\.ip_local_reserved_ports=(\d+)-(\d+)\s*$/m.exec(
      script,
    );
    for (const port of ports) {
      expect(port).toBeGreaterThanOrEqual(Number(range?.[1]));
      expect(port).toBeLessThanOrEqual(Number(range?.[2]));
    }
    // Whatever already holds one is named in the log: a reservation does not take it back.
    expect(script).toMatch(/ss -tanp/);
  });
});
