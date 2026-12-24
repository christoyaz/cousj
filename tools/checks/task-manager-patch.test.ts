// expo-task-manager schedules a PERSISTED Android job to hand the live location's fixes to the app, and Android
// refuses a persisted job unless the app holds RECEIVE_BOOT_COMPLETED: without it the app crashes seconds after
// Start trip ("Requested job cannot be persisted without holding android.permission.RECEIVE_BOOT_COMPLETED",
// Android run 51509266795, 24 Dec 2026). The app blocks that permission on purpose (08 §16.2, the student's answer of
// 9 Dec 2026), so pnpm's patch (patches/expo-task-manager@<version>.patch, ADR 0030) turns the persisted job off.
// The module also ships a PREBUILT Android binary, which Gradle links unless autolinking is told to build it from
// source: the patch only reaches the app with `expo.autolinking.android.buildFromSource` naming the module (the
// build log of that run says `📦 expo-task-manager`, the prebuilt mark). These tests fail if the patch is lost, stops applying, or the module's version moves past it, and if the
// permission guard is loosened instead.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { read, repoRoot } from './lib/repo.ts';

const UTILS = 'android/src/main/java/expo/modules/taskManager/TaskManagerUtils.java';

/** The version the app resolves, from the lockfile's importer entry for apps/mobile. */
function lockedVersion(): string {
  const lock = parse(read('pnpm-lock.yaml')) as {
    importers: Record<string, { dependencies?: Record<string, { version: string }> }>;
  };
  const entry = lock.importers['apps/mobile']?.dependencies?.['expo-task-manager'];
  const match = /^(\d+\.\d+\.\d+)/.exec(entry?.version ?? '');
  if (match?.[1] === undefined)
    throw new Error('expo-task-manager is not a dependency of apps/mobile');
  return match[1];
}

function installedUtils(): string {
  const candidates = [
    join(repoRoot, 'node_modules/expo-task-manager', UTILS),
    join(repoRoot, 'apps/mobile/node_modules/expo-task-manager', UTILS),
  ];
  const found = candidates.find((path) => existsSync(path));
  if (found === undefined) throw new Error('expo-task-manager is not installed: run pnpm install');
  return readFileSync(found, 'utf8');
}

describe('the expo-task-manager patch (live location, Android)', () => {
  const version = lockedVersion();

  it('is registered for exactly the version the app resolves', () => {
    const workspace = parse(read('pnpm-workspace.yaml')) as {
      patchedDependencies?: Record<string, string>;
    };
    expect(workspace.patchedDependencies?.[`expo-task-manager@${version}`]).toBe(
      `patches/expo-task-manager@${version}.patch`,
    );
    const others = Object.keys(workspace.patchedDependencies ?? {}).filter(
      (name) => name.startsWith('expo-task-manager@') && name !== `expo-task-manager@${version}`,
    );
    expect(others).toEqual([]);
  });

  it('is part of the resolved package in the lockfile', () => {
    expect(read('pnpm-lock.yaml')).toMatch(
      new RegExp(`expo-task-manager@${version.replaceAll('.', '\\.')}: [0-9a-f]{64}`),
    );
  });

  it('turns the persisted job off, and only that', () => {
    const patch = read(`patches/expo-task-manager@${version}.patch`);
    const changed = patch.split('\n').filter((line) => /^[+-][^+-]/.test(line));
    expect(changed.filter((line) => line.startsWith('-'))).toEqual([
      '-        .setPersisted(true)',
    ]);
    // the added lines: comments and the one flag, nothing else
    const added = changed.filter((line) => line.startsWith('+') && !/^\+\s*\/\//.test(line));
    expect(added).toEqual(['+        .setPersisted(false)']);
  });

  it('is applied in the installed module: no job is built persisted', () => {
    const source = installedUtils();
    expect(source).toContain('.setPersisted(false)');
    expect(source).not.toMatch(/setPersisted\(\s*true\s*\)/);
  });

  it('is not replaced by the boot permission: app.config.ts still blocks RECEIVE_BOOT_COMPLETED', () => {
    const code = read('apps/mobile/app.config.ts')
      .split('\n')
      .filter((line) => !/^\s*\/\//.test(line));
    expect(code.some((line) => line.includes("'android.permission.RECEIVE_BOOT_COMPLETED'"))).toBe(
      true,
    );
  });

  it('is compiled into the app: autolinking builds it, and every project it needs, from source (not the prebuilt binaries)', () => {
    // what Gradle's autolinking plugin is given (`expo-modules-autolinking resolve`), run for the app
    const out = execFileSync(
      process.execPath,
      [
        join(repoRoot, 'node_modules/expo-modules-autolinking/bin/expo-modules-autolinking.js'),
        'resolve',
        '-p',
        'android',
        '--json',
      ],
      { cwd: join(repoRoot, 'apps/mobile'), encoding: 'utf8', timeout: 30_000 },
    );
    const resolved = JSON.parse(out) as {
      configuration?: { buildFromSource?: string[] };
      modules: { projects: { name: string; publication?: unknown }[] }[];
    };
    const projects = resolved.modules.flatMap((module) => module.projects);
    // Gradle matches each entry as a whole-name regular expression against the project's name
    const patterns = (resolved.configuration?.buildFromSource ?? []).map(
      (pattern) => new RegExp(`^(?:${pattern})$`),
    );
    const fromSource = (name: string): boolean => {
      const project = projects.find((candidate) => candidate.name === name);
      // a project with no publication is always built from source; with one, only when named
      return (
        project !== undefined && (project.publication == null || patterns.some((p) => p.test(name)))
      );
    };
    expect(fromSource('expo-task-manager')).toBe(true);
    // A project the module needs that is NOT built from source is never included in the Gradle build, and the
    // module's own `project(':x')` then fails to configure ("Project with path ':x' could not be found").
    const gradle = readFileSync(
      join(repoRoot, 'node_modules/expo-task-manager/android/build.gradle'),
      'utf8',
    );
    const needed = [...gradle.matchAll(/project\(['"]:([^'"]+)['"]\)/g)].map(
      (match) => match[1] ?? '',
    );
    expect(needed).toContain('unimodules-app-loader');
    expect(needed.filter((name) => !fromSource(name))).toEqual([]);
  }, 30_000);
});
