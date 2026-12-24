// B49: the size baseline of design 05 §16. It runs after `pnpm mobile:bundle` and `pnpm console:build`. A size more
// than 10 % over the recorded baseline (docs/perf/bundle-baseline.json) fails; a new baseline in the same pull
// request is the recorded exception. The app's JavaScript over the design's budget only warns. It also fails when it
// can't measure. The Android download size, start-up and memory need a device (docs/perf/baseline.md).
// Usage: node tools/checks/bundle-budget.ts <mobile|console>
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { repoRoot } from './lib/repo.ts';

/** 05 §16: "JS bundle (Hermes bytecode) ≤ 6 MB", in the decimal megabytes `expo export` prints. */
export const MOBILE_BUDGET_BYTES = 6_000_000;
const TOLERANCE = 1.1;

export type Sizes = Record<string, number>;
export type Target = 'mobile' | 'console';
export interface Baseline {
  date: string;
  commit: string;
  mobile: Sizes;
  console: Sizes;
}

const filesUnder = (root: string): string[] =>
  readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((path) =>
    statSync(join(root, path)).isFile(),
  );

export function measureMobile(exportDir: string): Sizes {
  const bundles = filesUnder(exportDir).filter((path) => path.endsWith('.hbc'));
  if (bundles.length === 0) throw new Error(`no .hbc under ${exportDir}: run pnpm mobile:bundle`);
  return {
    js_bundle_bytes: bundles.reduce((sum, path) => sum + statSync(join(exportDir, path)).size, 0),
  };
}

const gzipped = (path: string) => gzipSync(readFileSync(path)).length;

export function measureConsole(dist: string): Sizes {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  // The scripts, preloads and style sheets the page names; /config.js is written on the host, not built.
  const first = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map(
    (match) => match[1] ?? '',
  );
  if (!first.some((path) => path.endsWith('.js')))
    throw new Error(`index.html of ${dist} names no script under /assets: nothing to measure`);
  const every = filesUnder(dist).filter((path) => /\.(js|css)$/.test(path));
  const sum = (paths: string[]) =>
    paths.reduce((total, path) => total + gzipped(join(dist, path)), 0);
  return { initial_gzip_bytes: sum(first), total_gzip_bytes: sum(every) };
}

export interface Verdict {
  failures: string[];
  warnings: string[];
}

export function judge(target: Target, sizes: Sizes, baseline: Baseline): Verdict {
  const failures: string[] = [];
  const warnings: string[] = [];
  const record = 'record a new baseline in docs/perf/bundle-baseline.json to accept it';
  for (const [name, size] of Object.entries(sizes)) {
    const before = baseline[target][name];
    if (before === undefined)
      failures.push(`${target} ${name}: ${String(size)} B has no baseline: ${record}`);
    else if (size > before * TOLERANCE)
      failures.push(
        `${target} ${name}: ${String(size)} B is more than 10 % over the baseline of ${String(before)} B (${baseline.commit}, ${baseline.date}): ${record}`,
      );
  }
  const js = sizes['js_bundle_bytes'];
  if (target === 'mobile' && js !== undefined && js > MOBILE_BUDGET_BYTES)
    warnings.push(
      `mobile js_bundle_bytes: ${String(js)} B is over the ${String(MOBILE_BUDGET_BYTES)} B budget of design 05 §16`,
    );
  return { failures, warnings };
}

export interface Options {
  dirs?: Record<Target, string>;
  baseline?: string;
  ci?: boolean;
  log?: (line: string) => void;
}

export function run(argv: string[], options: Options = {}): number {
  const {
    dirs = {
      mobile: join(repoRoot, 'node_modules/.cache/mobile-export'),
      console: join(repoRoot, 'apps/console/dist'),
    },
    baseline = join(repoRoot, 'docs/perf/bundle-baseline.json'),
    ci = process.env['GITHUB_ACTIONS'] === 'true',
    log = (line: string) => {
      console.log(line);
    },
  } = options;
  const [target] = argv;
  if (target !== 'mobile' && target !== 'console') {
    log('bundle-budget: usage: node tools/checks/bundle-budget.ts <mobile|console>');
    return 1;
  }
  const sizes = (target === 'mobile' ? measureMobile : measureConsole)(dirs[target]);
  log(`bundle-budget: ${target} ${JSON.stringify(sizes)}`);
  const recorded = JSON.parse(readFileSync(baseline, 'utf8')) as Baseline;
  const { failures, warnings } = judge(target, sizes, recorded);
  for (const warning of warnings) log(`${ci ? '::warning::' : 'warning: '}${warning}`);
  for (const failure of failures) log(`${ci ? '::error::' : 'error: '}${failure}`);
  return failures.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = run(process.argv.slice(2));
