// What the test WAF would have blocked in a weekly run (design 09 §5.4, 01 §7.4, 08 §16.6; B50a). The lane
// stays running after the suites; this reads its redacted match lines (infra/waf/redact.awk keeps no value a rule
// matched) and the edge's access log, writes dist/waf-report/ (the events, a count per rule and path, the exclusion
// list) and fails when the run proves nothing: no match for the probe the workflow sends, a suite that did not go
// through the lane, or a whole service that never did. Detection mode until B99: the events themselves fail
// nothing. Imports node: modules only.
// Usage: node tools/ci/waf-report.ts            write the report
//        node tools/ci/waf-report.ts count int  note how many calls the edge has seen, after a suite
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
/** The path the workflow sends a script tag to, which the rule set must log. */
export const PROBE_PATH = '/rest/v1/rpc/get_public_config';
/** Each suite's calls through the edge: about half of a run of 24 Dec 2026 (1156 and 66). */
const FLOORS: Record<Suite, number> = { int: 500, idp: 30 };
const SERVICES = ['/auth/v1/', '/rest/v1/', '/realtime/v1/'];
/** CRS's blocking evaluation rule: an event that carries it is over the threshold. */
const BLOCKING_RULE = 949110;

type Suite = 'int' | 'idp';
/** The edge's total of calls after each suite. */
export type Counts = Partial<Record<Suite, number>>;

interface Event {
  path: string;
  method: string;
  rules: number[];
}

const calls = (accessLog: string): string[] =>
  accessLog.split('\n').filter((line) => line.includes('"handled request"'));

const crsVersion = (): string =>
  /coreruleset-([\d.]+)-minimal/.exec(
    readFileSync(join(REPO, 'infra/waf/Dockerfile'), 'utf8'),
  )?.[1] ?? 'unknown';

export function summarise(
  wafLog: string,
  accessLog: string,
  counts: Counts,
): { events: string[]; text: string; findings: string[] } {
  const events = wafLog.match(/\{"waf":"match".*\}/g) ?? [];
  const parsed = events.map((line) => JSON.parse(line) as Event);
  const isProbe = (event: Event): boolean =>
    event.path === PROBE_PATH && event.rules.some((id) => String(id).startsWith('941'));
  const ruled = parsed.filter((event) => event.rules.length > 0 && !isProbe(event));
  const over = ruled.filter((event) => event.rules.includes(BLOCKING_RULE)).length;
  const statusOnly = parsed.filter((event) => event.rules.length === 0).length;
  const requests = calls(accessLog);
  const byRule = new Map<string, number>();
  for (const event of ruled) {
    // 949, 959 and 980 are the scoring rules: they follow another rule and name nothing of their own.
    for (const rule of event.rules.filter((id) => !/^9(49|59|80)/.test(String(id)))) {
      const key = `${String(rule)}  ${event.method} ${event.path}`;
      byRule.set(key, (byRule.get(key) ?? 0) + 1);
    }
  }
  const text = [
    `OWASP CRS ${crsVersion()}, detection mode, blocking paranoia 2. Commit ${process.env['GITHUB_SHA'] ?? 'local'}.`,
    `${String(requests.length)} requests; ${String(ruled.length)} matched a rule, ${String(over)} of them over the blocking threshold; ${String(statusOnly)} logged for their status only.`,
    'Not through the lane: the sign-in callback (/auth/v1/callback) and the Keycloak pages stay on the normal names;',
    'the Android app, the console in a browser and a load test are not run.',
    '',
    ...[...byRule]
      .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
      .map(([key, count]) => `${String(count)}  ${key}`),
    '',
  ].join('\n');
  const findings: string[] = [];
  if (!parsed.some(isProbe)) {
    findings.push('the WAF logged no match for the probe: it saw no call, or it is not inspecting');
  }
  let before = 0;
  for (const suite of ['int', 'idp'] as const) {
    const made = (counts[suite] ?? before) - before;
    if (made < FLOORS[suite]) {
      findings.push(
        `${suite}: ${String(made)} calls through the lane, under ${String(FLOORS[suite])}`,
      );
    }
    before = counts[suite] ?? before;
  }
  const suiteCalls = requests.filter((line) => !line.includes(`"uri":"${PROBE_PATH}?`));
  for (const service of SERVICES) {
    // Not the probe's own line: the workflow makes that REST call itself.
    if (!suiteCalls.some((line) => line.includes(`"uri":"${service}`))) {
      findings.push(`no call to ${service} went through the lane`);
    }
  }
  return { events, text, findings };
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

const accessLog = (): string => compose('exec', '-T', 'edge', 'cat', '/data/logs/access.log');

function main([command, suite]: string[]): void {
  const out = join(REPO, 'dist/waf-report');
  mkdirSync(out, { recursive: true });
  const marks = join(out, 'counts.json');
  const counts = (existsSync(marks) ? JSON.parse(readFileSync(marks, 'utf8')) : {}) as Counts;
  if (command === 'count') {
    if (suite !== 'int' && suite !== 'idp') throw new Error('waf-report: count int or count idp');
    const total = calls(accessLog()).length;
    writeFileSync(marks, JSON.stringify({ ...counts, [suite]: total }));
    console.log(`${suite}: ${String(total)} calls at the edge so far`);
    return;
  }
  const summary = summarise(compose('logs', '--no-log-prefix', 'waf'), accessLog(), counts);
  writeFileSync(join(out, 'events.jsonl'), `${summary.events.join('\n')}\n`);
  writeFileSync(join(out, 'summary.txt'), summary.text);
  copyFileSync(join(REPO, 'infra/waf/cousj-exclusions.conf'), join(out, 'cousj-exclusions.conf'));
  console.log(summary.text);
  if (summary.findings.length > 0) throw new Error(`waf-report: ${summary.findings.join('; ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
