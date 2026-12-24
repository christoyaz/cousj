// The licence check (design 09 A3 as written, S0-152): every package of every workspace has an
// OSI-approved licence (security/osi-licences.json, generated from a pinned SPDX release) or one of the
// four data, style and font licences, which the report lists for review; GPL, AGPL and LGPL never ship in
// the app or console bundles (a production dependency of apps/mobile or apps/console); anything else needs
// an entry in security/licence-exceptions.yaml (package, licence, why, where it runs, review date), and
// the check fails once a review date has passed.
// Usage: node tools/checks/licences.ts   (after pnpm install)
import { execSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { parse } from 'yaml';
import { exists, read, repoRoot } from './lib/repo.ts';

/** Allowed for data, styles, icons and fonts (09 A3); listed in the report for review. */
const EXTRA = new Set(['ODbL-1.0', 'CC-BY-4.0', 'CC0-1.0', 'OFL-1.1']);
const COPYLEFT = /^(?:A|L)?GPL-/;
/** The workspaces whose production dependencies ship to people (09 §2.2). */
export const BUNDLES = ['apps/mobile', 'apps/console'];

export interface Exception {
  package: string;
  licence: string;
  why: string;
  where: string;
  review: string;
}

export interface Package {
  name: string;
  versions: string[];
  license: string;
}

const OPERATORS = new Set(['AND', 'OR', 'WITH']);

// An SPDX expression: OR binds loosest, then AND, then WITH. Operators are read in any case, as npm
// metadata often lower-cases them. Anything that does not parse is refused, and so is a WITH rider: it can
// restrict as well as grant (Commons Clause), so it passes only through an exception entry (review round 1).
// The copyleft analysis reads past riders, since a rider never makes a term copyleft (review round 2).
function evaluate(
  expression: string,
  allowedId: (id: string) => boolean,
  riders: 'refuse' | 'ignore' = 'refuse',
): boolean {
  const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? [];
  let position = 0;
  const peek = (): string | undefined => tokens[position]?.toUpperCase();
  const fail = (): never => {
    throw new Error('not an SPDX expression');
  };
  const primary = (): boolean => {
    const token = tokens[position++];
    if (token === undefined || token === ')') return fail();
    if (token === '(') {
      const value = or();
      if (tokens[position++] !== ')') fail();
      return value;
    }
    if (OPERATORS.has(token.toUpperCase())) return fail();
    let rider = false;
    if (peek() === 'WITH') {
      position++;
      const exception = tokens[position++];
      if (
        exception === undefined ||
        '()'.includes(exception) ||
        OPERATORS.has(exception.toUpperCase())
      ) {
        fail();
      }
      rider = true;
    }
    return allowedId(token) && !(rider && riders === 'refuse');
  };
  const and = (): boolean => {
    let value = primary();
    while (peek() === 'AND') {
      position++;
      value = primary() && value;
    }
    return value;
  };
  const or = (): boolean => {
    let value = and();
    while (peek() === 'OR') {
      position++;
      value = and() || value;
    }
    return value;
  };
  try {
    const value = or();
    return position === tokens.length && tokens.length > 0 ? value : false;
  } catch {
    return false;
  }
}

// SPDX ids match in any case (the SPDX specification); a deprecated "GPL-2.0+" falls back to "GPL-2.0".
function canonical(token: string, osi: Set<string>): string | undefined {
  const known = new Map([...osi, ...EXTRA].map((id) => [id.toLowerCase(), id]));
  return known.get(token.toLowerCase()) ?? known.get(token.replace(/\+$/, '').toLowerCase());
}

/** Whether a package's licence expression passes 09 A3; `shipped` is true inside the app or console. */
export function licenceAllowed(licence: string, osi: Set<string>, shipped: boolean): boolean {
  return evaluate(licence, (token) => {
    const id = canonical(token, osi);
    return id !== undefined && !(shipped && COPYLEFT.test(id));
  });
}

// True when every way to satisfy the expression uses a GPL-family id: such a package never ships in the
// app or the console, whatever the exceptions file says (09 A3; review round 1).
function copyleftOnly(licence: string, osi: Set<string>): boolean {
  const isCopyleft = (token: string): boolean => COPYLEFT.test(canonical(token, osi) ?? token);
  const ids = licence.match(/[^\s()]+/g) ?? [];
  return ids.some(isCopyleft) && !evaluate(licence, (token) => !isCopyleft(token), 'ignore');
}

const label = (pkg: Package): string => `${pkg.name}@${pkg.versions.join('/')}`;

export function checkLicences(
  packages: Package[],
  shipped: Set<string>,
  osi: Set<string>,
  exceptions: Exception[],
): { findings: string[]; review: string[]; excepted: string[] } {
  const findings: string[] = [];
  const review: string[] = [];
  const excepted: string[] = [];
  for (const pkg of packages) {
    const inBundle = shipped.has(pkg.name);
    if (inBundle && copyleftOnly(pkg.license, osi)) {
      findings.push(
        `${label(pkg)}: ${pkg.license} is copyleft and ships in the app or the console (design 09 A3)`,
      );
    } else if (licenceAllowed(pkg.license, osi, inBundle)) {
      const ids = pkg.license.match(/[^\s()]+/g) ?? [];
      if (ids.some((id) => EXTRA.has(canonical(id, osi) ?? ''))) {
        review.push(`${label(pkg)} ${pkg.license}`);
      }
    } else if (
      exceptions.some((entry) => entry.package === pkg.name && entry.licence === pkg.license)
    ) {
      excepted.push(`${label(pkg)} ${pkg.license}`);
    } else {
      findings.push(
        `${label(pkg)}: ${pkg.license} is not on the allow-list (design 09 A3); add an exception to security/licence-exceptions.yaml only with the student`,
      );
    }
  }
  return { findings, review, excepted };
}

/** The exceptions file's shape, and its review dates against `today` (YYYY-MM-DD, UTC). */
export function checkExceptions(doc: unknown, today: string): string[] {
  const list = (doc as { exceptions?: unknown } | null)?.exceptions;
  if (!Array.isArray(list)) return ['security/licence-exceptions.yaml: exceptions must be a list'];
  const findings: string[] = [];
  list.forEach((raw: unknown, index) => {
    const entry = (raw ?? {}) as Record<string, unknown>;
    const name = typeof entry['package'] === 'string' ? entry['package'] : '?';
    const where = `licence exception ${String(index + 1)} (${name})`;
    for (const field of ['package', 'licence', 'why', 'where', 'review']) {
      const value = entry[field];
      if (typeof value !== 'string' || value.trim() === '')
        findings.push(`${where}: ${field} is missing`);
    }
    const review = entry['review'];
    if (typeof review === 'string' && review.trim() !== '') {
      // A real calendar day: 2027-02-30 would otherwise roll over to 2 March (review round 1).
      const day = new Date(`${review}T00:00:00Z`);
      if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== review) {
        findings.push(`${where}: review must be a date, YYYY-MM-DD`);
      } else if (review < today) {
        findings.push(`${where}: the review date ${review} has passed; review it with the student`);
      }
    }
  });
  return findings;
}

/** The OSI-approved ids of an SPDX licence list (licenses.json), deprecated ids included, sorted. */
export function osiIds(doc: unknown): string[] {
  const licenses = (doc as { licenses?: unknown } | null)?.licenses;
  if (!Array.isArray(licenses)) throw new Error('not an SPDX licence list');
  const ids = (licenses as { licenseId?: unknown; isOsiApproved?: unknown }[])
    .filter((licence) => licence.isOsiApproved === true && typeof licence.licenseId === 'string')
    .map((licence) => licence.licenseId as string);
  return [...new Set(ids)].sort();
}

/**
 * The packages of `pnpm licenses list --json`, or none for its plain-text "No licenses" answer. Anything
 * else throws, pnpm's JSON error object included, so a failed listing never passes as an empty one.
 */
export function packagesFromPnpm(text: string): Package[] {
  if (/^No licenses in packages found/.test(text.trim())) return [];
  const groups = JSON.parse(text) as Record<string, unknown>;
  return Object.entries(groups).flatMap(([group, entries]) => {
    if (!Array.isArray(entries)) throw new Error(`pnpm licenses list: unexpected "${group}" entry`);
    return (entries as Partial<Package>[]).map(({ name, versions, license }) => {
      if (typeof name !== 'string' || typeof license !== 'string' || !Array.isArray(versions)) {
        throw new Error(`pnpm licenses list: malformed package in "${group}"`);
      }
      return { name, versions, license };
    });
  });
}

type Dependencies = Record<string, string>;

export interface Workspace {
  dir: string;
  name: string;
  dependencies?: Dependencies;
  optionalDependencies?: Dependencies;
  peerDependencies?: Dependencies;
  devDependencies?: Dependencies;
  /** What pnpm-lock.yaml resolved for the production and optional dependencies, by name. */
  locked?: Dependencies;
}

type Importer = Partial<
  Record<'dependencies' | 'optionalDependencies', Record<string, { version: string }>>
>;

/** The workspaces pnpm-workspace.yaml lists (a folder, or every folder of a `dir/*`). */
export function readWorkspaces(): Workspace[] {
  const { importers } = parse(read('pnpm-lock.yaml')) as { importers: Record<string, Importer> };
  const locked = (dir: string): Dependencies => {
    const importer = importers[dir];
    if (importer === undefined) throw new Error(`licences: pnpm-lock.yaml has no importer ${dir}`);
    const entries = { ...importer.optionalDependencies, ...importer.dependencies };
    return Object.fromEntries(
      Object.entries(entries).map(([name, { version }]) => [name, version]),
    );
  };
  const { packages } = parse(read('pnpm-workspace.yaml')) as { packages: string[] };
  return packages
    .flatMap((pattern) => {
      if (!pattern.endsWith('/*')) return [pattern];
      const parent = pattern.slice(0, -2);
      if (!exists(parent)) return [];
      return readdirSync(join(repoRoot, parent)).map((child) => `${parent}/${child}`);
    })
    .filter((dir) => exists(`${dir}/package.json`))
    .map((dir) => ({
      ...(JSON.parse(read(`${dir}/package.json`)) as Workspace),
      dir,
      locked: locked(dir),
    }));
}

// The workspace a dependency names, by its name or by a path; undefined for a registry package.
function findWorkspace(
  workspaces: Workspace[],
  byName: Map<string, Workspace>,
  from: string,
  key: string,
  spec: string,
): Workspace | undefined {
  const path = /^(?:link:|file:|workspace:(?=\.))(.*)$/.exec(spec)?.[1];
  if (path !== undefined) {
    const dir = posix.normalize(posix.join(from, path)).replace(/\/$/, '');
    const found = workspaces.find((workspace) => workspace.dir === dir);
    if (found !== undefined) return found;
    throw new Error(`licences: ${from} depends on ${key} at ${path}, which is no workspace`);
  }
  // "workspace:@scope/name@*" installs that package under another name.
  const name = /^workspace:(@?[^@]+)@/.exec(spec)?.[1] ?? key;
  const found = byName.get(name);
  if (found === undefined && spec.startsWith('workspace:')) {
    throw new Error(`licences: ${from} depends on ${name}, which is no workspace`);
  }
  return found;
}

// Whether the app declares this package itself; an "npm:" alias of the same name is another package.
function ships(app: Workspace, key: string): boolean {
  const spec = app.dependencies?.[key] ?? app.optionalDependencies?.[key];
  return spec !== undefined && !spec.startsWith('npm:');
}

/**
 * The production packages a bundle ships: the app's own and those of every workspace package it depends
 * on, transitively. `pnpm --filter <app> licenses list` stops at the workspace boundary, so each workspace
 * is listed by itself. It fails closed: a `workspace:`, `link:` or `file:` dependency that is no workspace
 * throws, and so does a peer that is also a development dependency (pnpm's production listing leaves it
 * out) unless the workspace or the app declares it as a production or optional dependency.
 */
export function shippedPackages(
  app: string,
  workspaces: Workspace[],
  list: (dir: string) => Package[],
): Package[] {
  const byName = new Map(workspaces.map((workspace) => [workspace.name, workspace]));
  const start = workspaces.find((workspace) => workspace.dir === app);
  if (start === undefined) throw new Error(`licences: no workspace at ${app}`);
  const reached = new Set([start]);
  // A Set iterates the entries added during the loop too, and never adds one twice.
  for (const workspace of reached) {
    const declared = { ...workspace.optionalDependencies, ...workspace.dependencies };
    const dependencies = Object.entries({ ...workspace.peerDependencies, ...declared });
    for (const [key, spec] of dependencies) {
      // A link pnpm locked wins over the manifest: a bare path, an override or a catalog makes one too.
      const link = workspace.locked?.[key];
      const target = link?.startsWith('link:') === true ? link : spec;
      const found = findWorkspace(workspaces, byName, workspace.dir, key, target);
      if (found !== undefined) reached.add(found);
      else if (
        workspace.devDependencies?.[key] !== undefined &&
        declared[key] === undefined &&
        !ships(start, key)
      ) {
        throw new Error(
          `licences: ${workspace.dir} has ${key} as a peer and a development dependency, which the listing leaves out; declare it in ${app}`,
        );
      }
    }
  }
  return [...reached].flatMap(({ dir }) => list(dir));
}

// A fixed command line (no outside input), run through the shell so Windows finds pnpm's .CMD shim.
function pnpmLicences(options: string): Package[] {
  return packagesFromPnpm(
    execSync(`pnpm ${options} licenses list --json`, {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    }),
  );
}

/* v8 ignore next -- @preserve */
function main(): void {
  const osi = new Set((JSON.parse(read('security/osi-licences.json')) as { ids: string[] }).ids);
  const doc: unknown = parse(read('security/licence-exceptions.yaml'));
  const findings = checkExceptions(doc, new Date().toISOString().slice(0, 10));
  const exceptions = findings.length === 0 ? (doc as { exceptions: Exception[] }).exceptions : [];
  const packages = pnpmLicences('-r');
  const workspaces = readWorkspaces();
  const shipped = new Set(
    BUNDLES.filter((dir) => exists(`${dir}/package.json`)).flatMap((dir) =>
      shippedPackages(dir, workspaces, (workspace) =>
        pnpmLicences(`--filter ./${workspace} --prod`),
      ).map((pkg) => pkg.name),
    ),
  );
  const result = checkLicences(packages, shipped, osi, exceptions);
  findings.push(...result.findings);
  if (findings.length > 0) {
    console.error('licences: refused (design 09 A3)');
    for (const finding of findings) console.error(`  - ${finding}`);
    process.exit(1);
  }
  console.log(
    `licences: OK (${String(packages.length)} packages, ${String(shipped.size)} shipped in the app or the console)`,
  );
  for (const line of result.review)
    console.log(`  for review (data, style or font licence): ${line}`);
  for (const line of result.excepted) console.log(`  exception: ${line}`);
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
