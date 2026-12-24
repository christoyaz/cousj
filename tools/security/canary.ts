// The canary (design 08 §7.5, 09 §4.3; B10): proves that the generated suite catches a wrong policy. It applies
// the test-only migration supabase/canary/canary-wrong-policy.sql to the local database (private.canary with a
// policy and a grant that let every member read it), runs `supabase test db`, and passes only when that run
// fails on supabase/tests/rls/private.canary.test.sql and on no other file, with at least one persona read
// check among its failures. It then drops private.canary, so the main run that follows is the normal one.
// Local stack and CI only (the integration job of pr-checks.yml).
// Usage: node tools/security/canary.ts   (after pnpm db:reset)
import { spawnSync } from 'node:child_process';
import { read } from '../checks/lib/repo.ts';
import { psql } from './db.ts';

export const CANARY_SQL = 'supabase/canary/canary-wrong-policy.sql';
const CANARY_TEST = 'supabase/tests/rls/private.canary.test.sql';

/** The failing files of pg_prove's "Test Summary Report", repo-relative. */
export function failedFiles(output: string): string[] {
  const files: string[] = [];
  for (const line of output.split(/\r?\n/)) {
    const match = /^\S*?(supabase\/tests\/\S+\.sql)\s+\(Wstat:/.exec(line);
    if (match?.[1] !== undefined) files.push(match[1]);
  }
  return files;
}

export function canaryFindings(exitCode: number, output: string, error?: Error): string[] {
  // Node could not run the command to its end (its output passed maxBuffer, for one): the text is cut, so
  // it is not judged (B02a; the audit of Thu 26 Nov 2026, T11).
  if (error !== undefined) {
    return [`pnpm db:test did not run to its end (${error.message}), so its output proves nothing`];
  }
  if (exitCode === 0) {
    return [
      'the pgTAP run passed with the wrong policy on private.canary: the harness does not catch it',
    ];
  }
  const failed = failedFiles(output);
  if (!failed.includes(CANARY_TEST)) return [`the run failed, but not on ${CANARY_TEST}`];
  return failed
    .filter((file) => file !== CANARY_TEST)
    .map((file) => `${file} failed too: the canary run must fail on the canary alone`);
}

/**
 * The canary must be caught by a persona read check, not only by the catalog checks (no policy, no grant)
 * that the wrong-policy migration trips whatever the persona checks do (review round 1, F2).
 */
export function canaryReadFindings(output: string): string[] {
  const read =
    /^# Failed test \d+: "(?:U-[A-Z]+|MOD|ADM) reads nothing of \S+ of private\.canary\b/m;
  return read.test(output)
    ? []
    : [
        `no persona read check of ${CANARY_TEST} failed: the persona checks did not catch the wrong policy`,
      ];
}

/* v8 ignore next -- @preserve */
function main(): number {
  psql(read(CANARY_SQL));
  let findings: string[];
  try {
    // One command string through the shell: pnpm is a .cmd file on Windows.
    const run = spawnSync('pnpm db:test', {
      encoding: 'utf8',
      shell: true,
      maxBuffer: 64 * 1024 * 1024,
    });
    const output = `${run.stdout}${run.stderr}`;
    console.log(
      output
        .split(/\r?\n/)
        .filter((line) => /canary|Failed|Result:|Files=/.test(line) && !line.includes('NOTICE'))
        .join('\n'),
    );
    findings = canaryFindings(run.status ?? 1, output, run.error);
    if (run.status !== 0 && run.error === undefined) findings.push(...canaryReadFindings(output));
  } finally {
    psql('drop table if exists private.canary;');
  }
  if (findings.length > 0) {
    console.error('canary: refused (design 08 §7.5: the canary run must fail on the wrong policy)');
    for (const finding of findings) console.error(`  - ${finding}`);
    return 1;
  }
  console.log(`canary: OK (the run failed on ${CANARY_TEST} alone; private.canary dropped)`);
  return 0;
}

/* v8 ignore next -- @preserve */
if (import.meta.main) process.exitCode = main();
