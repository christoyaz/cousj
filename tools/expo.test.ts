import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { expoCommand } from './expo.ts';
import { repoRoot } from './checks/lib/repo.ts';

describe('expoCommand: the Expo CLI with APP_ENV set, on Windows and Linux (review round 1)', () => {
  it('runs the hoisted CLI with this Node in apps/mobile, with the profile in APP_ENV', () => {
    const run = expoCommand('development', ['start', '--dev-client', '--localhost']);
    expect(run.command).toBe(process.execPath);
    expect(run.args).toEqual([
      join(repoRoot, 'node_modules/expo/bin/cli'),
      'start',
      '--dev-client',
      '--localhost',
    ]);
    expect(run.cwd).toBe(join(repoRoot, 'apps/mobile'));
    expect(run.env['APP_ENV']).toBe('development');
  });

  // Trial (B49, 05 §16): the release builds drop unused modules; development builds stay as they are.
  it.each(['staging', 'production'])('turns Expo tree shaking on for %s', (profile) => {
    const { env } = expoCommand(profile, ['export']);
    expect(env['EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH']).toBe('1');
    expect(env['EXPO_UNSTABLE_TREE_SHAKING']).toBe('1');
  });

  it.each(['development', 'e2e'])('leaves it off for %s', (profile) => {
    expect(expoCommand(profile, ['start']).env['EXPO_UNSTABLE_TREE_SHAKING']).toBeUndefined();
  });

  // Node 24 resolves "localhost" to ::1 first, so `expo start --localhost` listened on IPv6 only and the
  // phone's `adb reverse tcp:8081` (which connects to 127.0.0.1) never reached Metro (B04d).
  it('makes Node prefer IPv4, keeping any NODE_OPTIONS already set', () => {
    const before = process.env['NODE_OPTIONS'];
    try {
      delete process.env['NODE_OPTIONS'];
      expect(expoCommand('development', ['start']).env['NODE_OPTIONS']).toBe(
        '--dns-result-order=ipv4first',
      );
      process.env['NODE_OPTIONS'] = '--max-old-space-size=4096';
      expect(expoCommand('development', ['start']).env['NODE_OPTIONS']).toBe(
        '--max-old-space-size=4096 --dns-result-order=ipv4first',
      );
    } finally {
      if (before === undefined) delete process.env['NODE_OPTIONS'];
      else process.env['NODE_OPTIONS'] = before;
    }
  });

  it('refuses a profile that does not exist', () => {
    expect(() => expoCommand('prod', ['export'])).toThrow(/development, e2e, staging, production/);
  });
});
