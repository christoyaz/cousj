// B49: the size baseline of design 05 §16. It runs after `pnpm mobile:bundle` and `pnpm console:build` and warns,
// without failing, when a size is more than 10 % over the recorded baseline (docs/perf/bundle-baseline.json) or the
// app's JavaScript is over the design's budget. It exits 1 only when it can't measure. The Android download size,
// start-up and memory need a device and are not checked here (docs/perf/baseline.md).
// Usage: node tools/checks/bundle-budget.ts <mobile|console>
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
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
  const every = filesUnder(dist).filter((path) => /\.(js|css)$/.test(path));
  const sum = (paths: string[]) =>
    paths.reduce((total, path) => total + gzipped(join(dist, path)), 0);
  return { initial_gzip_bytes: sum(first), total_gzip_bytes: sum(every) };
}

export function judge(target: Target, sizes: Sizes, baseline: Baseline): string[] {
  const warnings: string[] = [];
  for (const [name, size] of Object.entries(sizes)) {
    const before = baseline[target][name];
    if (before === undefined) warnings.push(`${target} ${name}: ${String(size)} B has no baseline`);
    else if (size > before * TOLERANCE)
      warnings.push(
        `${target} ${name}: ${String(size)} B is more than 10 % over the baseline of ${String(before)} B (${baseline.commit}, ${baseline.date})`,
      );
  }
  const js = sizes['js_bundle_bytes'];
  if (target === 'mobile' && js !== undefined && js > MOBILE_BUDGET_BYTES)
    warnings.push(
      `mobile js_bundle_bytes: ${String(js)} B is over the ${String(MOBILE_BUDGET_BYTES)} B budget of design 05 §16`,
    );
  return warnings;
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
  for (const warning of judge(target, sizes, recorded))
    log(`${ci ? '::warning::' : 'warning: '}${warning}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  process.exitCode = run(process.argv.slice(2));
