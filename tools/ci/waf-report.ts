// What the test WAF would have blocked in a weekly run (design 09 §5.4, 01 §7.4, 08 §16.6; B50a). The lane
// stays running after the suites; this reads its redacted match lines (infra/waf/redact.awk keeps no value a rule
// matched) and the edge's access log, writes dist/waf-report/ (the events, a count per rule and path, the exclusion
// list) and fails when the run proves nothing: no match for the probe the workflow sends, or too few requests for
// the suites to have gone through the lane. Detection mode until B99: the events themselves fail nothing.
// Imports node: modules only.
// Usage: node tools/ci/waf-report.ts
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
/** The path the workflow sends a script tag to, which the rule set must log. */
export const PROBE_PATH = '/rest/v1/rpc/get_public_config';
/** The sign-ins of the suites alone make more calls than this. */
const MIN_REQUESTS = 20;

interface Event {
  path: string;
  method: string;
  rules: number[];
}

export function summarise(
  wafLog: string,
  accessLog: string,
): { events: string[]; text: string; findings: string[] } {
  const events = wafLog.match(/\{"waf":"match".*\}/g) ?? [];
  const parsed = events.map((line) => JSON.parse(line) as Event);
  const requests = accessLog
    .split('\n')
    .filter((line) => line.includes('"handled request"')).length;
  const counts = new Map<string, number>();
  for (const event of parsed) {
    // 949, 959 and 980 are the scoring rules: they follow another rule and name nothing of their own.
    for (const rule of event.rules.filter((id) => !/^9(49|59|80)/.test(String(id)))) {
      const key = `${String(rule)}  ${event.method} ${event.path}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const lines = [...counts]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([key, count]) => `${String(count)}  ${key}`);
  return {
    events,
    text: `${String(requests)} requests, ${String(events.length)} matched (detection mode)\n${lines.join('\n')}\n`,
    findings: [
      ...(parsed.some((event) => event.path === PROBE_PATH && event.rules.length > 0)
        ? []
        : ['the WAF logged no match for the probe: it saw no call, or it is not inspecting']),
      ...(requests >= MIN_REQUESTS
        ? []
        : [`only ${String(requests)} requests reached the edge: the suites did not use the lane`]),
    ],
  };
}

const compose = (...args: string[]): string =>
  execFileSync(
    'docker',
    [
      ...['compose', '-f', 'infra/waf/docker-compose.waf.yml'],
      ...['-f', 'infra/waf/docker-compose.stack.yml', '--profile', 'waf'],
      ...args,
    ],
    { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
  );

function main(): void {
  const summary = summarise(
    compose('logs', '--no-log-prefix', 'waf'),
    compose('exec', '-T', 'edge', 'cat', '/data/logs/access.log'),
  );
  const out = join(REPO, 'dist/waf-report');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'events.jsonl'), `${summary.events.join('\n')}\n`);
  writeFileSync(join(out, 'summary.txt'), summary.text);
  copyFileSync(join(REPO, 'infra/waf/cousj-exclusions.conf'), join(out, 'cousj-exclusions.conf'));
  console.log(summary.text);
  if (summary.findings.length > 0) throw new Error(`waf-report: ${summary.findings.join('; ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
