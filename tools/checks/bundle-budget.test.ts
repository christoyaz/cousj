// B49: the size baseline of design 05 §16. A size more than 10 % over the baseline fails; the design's 6 MB budget
// only warns. Every file below is made in a temporary folder.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { read } from './lib/repo.ts';
import {
  type Baseline,
  judge,
  MOBILE_BUDGET_BYTES,
  measureConsole,
  measureMobile,
  run,
} from './bundle-budget.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'bundle-budget-'));

function file(root: string, path: string, content: string | Buffer): void {
  const full = join(root, path);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content);
}

const BASELINE: Baseline = {
  date: '2026-12-23',
  commit: 'abc1234',
  mobile: { js_bundle_bytes: 1000 },
  console: { initial_gzip_bytes: 1000, total_gzip_bytes: 2000 },
};

const TAG = 'nonce="{{placeholder "http.request.uuid"}}"';

function consoleDist(): string {
  const root = folder();
  file(
    root,
    'index.html',
    `<script type="module" crossorigin src="/assets/index-a.js" ${TAG}></script>
<link rel="modulepreload" crossorigin href="/assets/dep-b.js" ${TAG}>
<link rel="stylesheet" crossorigin href="/assets/index-c.css" ${TAG}>
<script src="/config.js" ${TAG}></script>`,
  );
  file(root, 'assets/index-a.js', 'a'.repeat(500));
  file(root, 'assets/dep-b.js', 'b'.repeat(300));
  file(root, 'assets/index-c.css', 'c'.repeat(100));
  file(root, 'assets/Page-d.js', 'd'.repeat(400));
  return root;
}

const size = (text: string) => gzipSync(text).length;

describe('measuring', () => {
  it('adds up the Hermes bytecode of the Android export', () => {
    const root = folder();
    file(root, '_expo/static/js/android/entry-1.hbc', Buffer.alloc(1200));
    file(root, 'assets/picture.png', Buffer.alloc(900));
    expect(measureMobile(root)).toEqual({ js_bundle_bytes: 1200 });
  });

  it('refuses an export with no bytecode', () => {
    expect(() => measureMobile(folder())).toThrow(/no \.hbc/);
  });

  it("counts the first load from index.html's own files, and every JS and CSS file in the total", () => {
    const initial = size('a'.repeat(500)) + size('b'.repeat(300)) + size('c'.repeat(100));
    expect(measureConsole(consoleDist())).toEqual({
      initial_gzip_bytes: initial,
      total_gzip_bytes: initial + size('d'.repeat(400)),
    });
  });

  it('refuses an index.html whose scripts it cannot find, rather than count nothing', () => {
    const root = folder();
    file(root, 'index.html', '<script src="./assets/index-a.js"></script>');
    file(root, 'assets/index-a.js', 'a');
    expect(() => measureConsole(root)).toThrow(/no script/);
  });

  it('refuses an index.html that names a missing file', () => {
    const root = folder();
    file(root, 'index.html', '<script src="/assets/gone.js"></script>');
    expect(() => measureConsole(root)).toThrow(/gone\.js/);
  });
});

describe('judging', () => {
  it('says nothing up to 10 % over the baseline and inside the budget', () => {
    expect(judge('mobile', { js_bundle_bytes: 1100 }, BASELINE)).toEqual({
      failures: [],
      warnings: [],
    });
  });

  it('fails above 10 % over the baseline, naming the baseline commit', () => {
    const { failures } = judge(
      'console',
      { initial_gzip_bytes: 1101, total_gzip_bytes: 2000 },
      BASELINE,
    );
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatch(/initial_gzip_bytes.*abc1234.*bundle-baseline\.json/);
  });

  it('fails on a size the baseline does not record', () => {
    expect(judge('mobile', { other_bytes: 1 }, BASELINE).failures).toHaveLength(1);
  });

  it("only warns above the design's 6 MB for the app's JavaScript", () => {
    const big = { ...BASELINE, mobile: { js_bundle_bytes: MOBILE_BUDGET_BYTES + 1 } };
    const { failures, warnings } = judge(
      'mobile',
      { js_bundle_bytes: MOBILE_BUDGET_BYTES + 1 },
      big,
    );
    expect(failures).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/design 05 §16/);
  });
});

describe('running', () => {
  const baseline = () => {
    const path = join(folder(), 'baseline.json');
    writeFileSync(path, JSON.stringify(BASELINE));
    return path;
  };

  const mobileRun = (bytes: number) => {
    const root = folder();
    file(root, 'entry.hbc', Buffer.alloc(bytes));
    const lines: string[] = [];
    const code = run(['mobile'], {
      dirs: { mobile: root, console: root },
      baseline: baseline(),
      ci: true,
      log: (line) => lines.push(line),
    });
    return { code, lines };
  };

  it('succeeds in silence at the baseline', () => {
    const { code, lines } = mobileRun(1000);
    expect(code).toBe(0);
    expect(lines.filter((line) => line.startsWith('::'))).toEqual([]);
  });

  it('fails with a CI annotation when a size grew past the baseline', () => {
    const { code, lines } = mobileRun(5000);
    expect(code).toBe(1);
    expect(lines.some((line) => line.startsWith('::error::'))).toBe(true);
    expect(lines.join('\n')).toContain('5000');
  });

  it('fails on an unknown target', () => {
    expect(run(['tablet'])).toBe(1);
  });

  it('has a baseline in the repository with its date and commit', () => {
    const real = JSON.parse(read('docs/perf/bundle-baseline.json')) as Baseline;
    expect(real.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(real.commit).toMatch(/^[0-9a-f]{7,40}$/);
    expect(real.mobile['js_bundle_bytes']).toBeGreaterThan(0);
    expect(real.console['initial_gzip_bytes']).toBeGreaterThan(0);
  });

  it('is run by both root build scripts, so CI shows the warnings', () => {
    const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    expect(scripts['mobile:bundle']).toMatch(/&& node tools\/checks\/bundle-budget\.ts mobile$/);
    expect(scripts['console:build']).toMatch(/&& node tools\/checks\/bundle-budget\.ts console$/);
  });
});
