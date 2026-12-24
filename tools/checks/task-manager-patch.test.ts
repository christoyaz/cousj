// expo-task-manager schedules a PERSISTED Android job to hand the live location's fixes to the app, and Android
// refuses a persisted job unless the app holds RECEIVE_BOOT_COMPLETED: without it the app crashes seconds after
// Start trip ("Requested job cannot be persisted without holding android.permission.RECEIVE_BOOT_COMPLETED",
// Android run 51509266795, 24 Dec 2026). The app blocks that permission on purpose (08 §16.2, the student's answer of
// 9 Dec 2026), so pnpm's patch (patches/expo-task-manager@<version>.patch, ADR 0030) turns the persisted job off.
// These tests fail if the patch is lost, stops applying, or the module's version moves past it, and if the
// permission guard is loosened instead.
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
    expect(
      changed
        .filter((line) => line.startsWith('+'))
        .some((l) => l.includes('.setPersisted(false)')),
    ).toBe(true);
    expect(patch).not.toMatch(/\+.*setPersisted\(true\)/);
  });

  it('is applied in the installed module: no job is built persisted', () => {
    const source = installedUtils();
    expect(source).toContain('.setPersisted(false)');
    expect(source).not.toMatch(/setPersisted\(\s*true\s*\)/);
  });

  it('is not replaced by the boot permission: app.config.ts still blocks RECEIVE_BOOT_COMPLETED', () => {
    expect(read('apps/mobile/app.config.ts')).toContain(
      "'android.permission.RECEIVE_BOOT_COMPLETED'",
    );
  });
});
