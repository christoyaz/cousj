// The accepted advisory exceptions (design 08 §18.4; B04b). osv-scanner.toml holds each id with its reason
// and expiry, and blocks again on that date; pnpm-workspace.yaml's audit.ignore lists the same ids, since
// pnpm has no expiry. Nobody may hide an advisory in one list only, or push its review far away.
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { auditIgnore, osvConfigProblems, osvExceptions } from './lib/advisories.ts';
import { read } from './lib/repo.ts';

const osv = osvExceptions();
const pnpmIgnore = auditIgnore();

describe('the advisory exceptions (08 §18.4)', () => {
  // The list may be empty (the deepmerge advisory was withdrawn on Mon 16 Nov 2026,
  // evidence/deps/deepmerge-withdrawn.md), so the rule is: every table there is, if any, is [[IgnoredVulns]].
  it('holds only [[IgnoredVulns]] tables, if any: a package-wide ignore would have no expiry (review round 1)', () => {
    const tables = read('osv-scanner.toml').match(/^\s*\[\[?[^\]]+\]\]?/gm) ?? [];
    expect(
      tables.map((table) => table.trim()).filter((table) => table !== '[[IgnoredVulns]]'),
    ).toEqual([]);
    // The reader sees every table, so an empty list is really empty, not a parse that found nothing.
    expect(osv).toHaveLength(tables.length);
  });

  // Round 1 of deepmerge-withdrawn: an inline key (IgnoredVulns = [...], PackageOverrides = [...]) would hide
  // an advisory from every check above, so nothing may sit outside an [[IgnoredVulns]] entry.
  it('has no key outside its [[IgnoredVulns]] entries', () => {
    expect(osvConfigProblems()).toEqual([]);
  });

  it('osv-scanner and pnpm audit ignore the same advisories', () => {
    expect([...pnpmIgnore].sort()).toEqual(osv.map((entry) => entry.id).sort());
  });

  // 08 §18.4 as amended (S0-157): every entry comes back within 30 days, Medium ones too (review round 1).
  it('gives each one a GHSA id, a reason and an expiry at most 31 days away', () => {
    const limit = Date.now() + 31 * 24 * 60 * 60 * 1000;
    for (const entry of osv) {
      expect(entry.id).toMatch(/^GHSA(-[23456789cfghjmpqrvwx]{4}){3}$/);
      expect(entry.reason.length).toBeGreaterThan(20);
      expect(entry.ignoreUntil).not.toBe('');
      expect(Date.parse(entry.ignoreUntil)).toBeLessThanOrEqual(limit);
    }
  });
});

// osv-scanner reads the osv-scanner.toml beside a lockfile for that lockfile alone, so this file cannot
// hide anything in pnpm-lock.yaml. It was opened for one advisory only (the PC manager, Thu 24 Dec 2026).
describe("the one exception for eas-cli's lockfile (tools/ci/eas-cli)", () => {
  const toml = read('tools/ci/eas-cli/osv-scanner.toml');
  const entries = osvExceptions(toml);

  it('ignores the ts-deepmerge advisory by its id, and nothing else', () => {
    expect(entries.map((entry) => entry.id)).toEqual(['GHSA-87mf-gv2c-c62c']);
    expect(toml.match(/^\s*\[\[?[^\]]+\]\]?/gm)?.map((table) => table.trim())).toEqual([
      '[[IgnoredVulns]]',
    ]);
    expect(osvConfigProblems(toml)).toEqual([]);
  });

  it('gives it a reason and an expiry at most 31 days away', () => {
    const limit = Date.now() + 31 * 24 * 60 * 60 * 1000;
    for (const entry of entries) {
      expect(entry.reason.length).toBeGreaterThan(20);
      expect(Date.parse(entry.ignoreUntil)).toBeLessThanOrEqual(limit);
    }
  });
});

// ADR 0005, install rules item 2, is the list CONTRIBUTING.md sends readers to: every pnpm override in
// pnpm-workspace.yaml is named there, with its version and its reason (review round 2).
describe('ADR 0005 names every override', () => {
  const overrides =
    (parse(read('pnpm-workspace.yaml')) as { overrides?: Record<string, string> }).overrides ?? {};
  const adr = read('docs/adr/0005-mobile-dependencies.md');

  it('names each one as `selector: version`, so a new or moved override needs its ADR line', () => {
    const lines = Object.entries(overrides).map(
      ([selector, version]) => `\`${selector}: ${version}\``,
    );
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.filter((line) => !adr.includes(line))).toEqual([]);
  });
});
