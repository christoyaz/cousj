// react-native-reanimated before 4.5.4, on Android only, folds several updates of one view in one commit the wrong
// way round: the oldest wins, so a bottom sheet can be put back off the screen after it opened (the likely cause of
// Android run 53188859582, look/search: the sheet was drawn for one frame, then only the scrim stayed). The fix is
// upstream PR 10052 (its pick 10209 on 4.5-stable); pnpm's patch carries it (ADR 0036). These tests fail if the
// patch is lost or stops applying. Whoever upgrades to 4.5.4 or later removes the patch and this file together.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { read, repoRoot } from './lib/repo.ts';

const SOURCE = 'Common/cpp/reanimated/Fabric/ShadowTreeCloner.cpp';

function lockedVersion(): string {
  const lock = parse(read('pnpm-lock.yaml')) as {
    importers: Record<string, { dependencies?: Record<string, { version: string }> }>;
  };
  const entry = lock.importers['apps/mobile']?.dependencies?.['react-native-reanimated'];
  const match = /^(\d+\.\d+\.\d+)/.exec(entry?.version ?? '');
  if (match?.[1] === undefined)
    throw new Error('react-native-reanimated is not a dependency of apps/mobile');
  return match[1];
}

function installed(file: string): string {
  const found = ['node_modules', 'apps/mobile/node_modules']
    .map((dir) => join(repoRoot, dir, 'react-native-reanimated', file))
    .find((path) => existsSync(path));
  if (found === undefined)
    throw new Error('react-native-reanimated is not installed: run pnpm install');
  return readFileSync(found, 'utf8');
}

const version = lockedVersion();

describe('the react-native-reanimated fix for lost updates of a view (Android)', () => {
  it('folds the updates of one commit in order, so the newest wins', () => {
    // folly::dynamic::merge(a, b) keeps b's value for a key both hold: the newer update must come second
    const merges = installed(SOURCE).match(/folly::dynamic::merge\(.*\);/g);
    expect(merges).toEqual([
      'folly::dynamic::merge(newPropsDynamic, props.operator folly::dynamic());',
    ]);
  });

  it('comes from a patch for exactly the version the app resolves', () => {
    const workspace = parse(read('pnpm-workspace.yaml')) as {
      patchedDependencies?: Record<string, string>;
    };
    expect(workspace.patchedDependencies?.[`react-native-reanimated@${version}`]).toBe(
      `patches/react-native-reanimated@${version}.patch`,
    );
    expect(read('pnpm-lock.yaml')).toMatch(
      new RegExp(`react-native-reanimated@${version.replaceAll('.', '\\.')}: [0-9a-f]{64}`),
    );
  });

  it('changes that one line and nothing else', () => {
    const changed = read(`patches/react-native-reanimated@${version}.patch`)
      .split('\n')
      .filter((line) => /^(\+|-)/.test(line) && !/^(\+\+\+|---) /.test(line));
    expect(changed).toEqual([
      '-      newPropsDynamic = folly::dynamic::merge(props.operator folly::dynamic(), newPropsDynamic);',
      '+      newPropsDynamic = folly::dynamic::merge(newPropsDynamic, props.operator folly::dynamic());',
    ]);
  });
});
