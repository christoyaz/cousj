// react-native-screens before 4.28.0 can crash an Android app at a cold start: SIGSEGV on the JS thread in
// MountingCoordinator::pullTransaction (upstream issue 4654; seen in Android run 51561858747, 24 Dec 2026). The
// fix is upstream PR 4413; Expo SDK 57 pins ~4.26.0, so pnpm's patch carries it (ADR 0031). These tests fail if
// the patch is lost or stops applying, and tell when an upgrade makes it unnecessary.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { read, repoRoot } from './lib/repo.ts';

function lockedVersion(): string {
  const lock = parse(read('pnpm-lock.yaml')) as {
    importers: Record<string, { dependencies?: Record<string, { version: string }> }>;
  };
  const entry = lock.importers['apps/mobile']?.dependencies?.['react-native-screens'];
  const match = /^(\d+\.\d+\.\d+)/.exec(entry?.version ?? '');
  if (match?.[1] === undefined)
    throw new Error('react-native-screens is not a dependency of apps/mobile');
  return match[1];
}

function installed(file: string): string {
  const found = ['node_modules', 'apps/mobile/node_modules']
    .map((dir) => join(repoRoot, dir, 'react-native-screens', file))
    .find((path) => existsSync(path));
  if (found === undefined)
    throw new Error('react-native-screens is not installed: run pnpm install');
  return readFileSync(found, 'utf8');
}

const version = lockedVersion();
const [major = 0, minor = 0] = version.split('.').map(Number);

describe('the react-native-screens fix for the cold-start crash (Android)', () => {
  it('keeps one mounting listener for the life of the process', () => {
    const source = installed('android/src/main/cpp/NativeProxy.cpp');
    expect(source).toContain('static const std::shared_ptr<RNSScreenRemovalListener> instance');
    expect(source).toContain('setMountingOverrideDelegate(removalListener())');
    // the callback holds the Java object, never the C++ proxy that can be destroyed first
    expect(source).not.toContain('[this](int tag)');
  });

  it('reads and replaces the callback under a lock', () => {
    const source = installed('cpp/RNSScreenRemovalListener.cpp');
    expect(source.match(/std::lock_guard<std::mutex> lock\(listenerMutex_\)/g)).toHaveLength(3);
  });

  it('comes from a patch for exactly the version the app resolves, until 4.28.0', () => {
    const patched = major === 4 && minor < 28;
    const workspace = parse(read('pnpm-workspace.yaml')) as {
      patchedDependencies?: Record<string, string>;
    };
    expect(workspace.patchedDependencies?.[`react-native-screens@${version}`]).toBe(
      patched ? `patches/react-native-screens@${version}.patch` : undefined,
    );
    const hash = new RegExp(`react-native-screens@${version.replaceAll('.', '\\.')}: [0-9a-f]{64}`);
    expect(hash.test(read('pnpm-lock.yaml'))).toBe(patched);
  });
});
