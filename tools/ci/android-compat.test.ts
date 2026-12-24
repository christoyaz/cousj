// The weekly android-compat run (design 09 §5.4; B21): the Android lane again on an older Android, with a small screen,
// large text, landscape and dark mode. On the schedule it runs only once the variable ANDROID_COMPAT is `on`, since a
// red scheduled run on main stops the line.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';

interface Job {
  if?: string;
  uses?: string;
  secrets?: unknown;
  permissions?: Record<string, string>;
  strategy?: { 'fail-fast'?: boolean; matrix: { include: Record<string, unknown>[] } };
  with?: Record<string, string>;
  steps?: { uses?: string; run?: string; with?: Record<string, string> }[];
}
const read = (file: string): string =>
  readFileSync(join(repoRoot, '.github/workflows', file), 'utf8');
const weekly = (parse(read('weekly.yml')) as { jobs: Record<string, Job> }).jobs['android-compat'];
const lane = parse(read('android-e2e.yml')) as {
  on: Record<string, { inputs: Record<string, { default?: unknown; type: string }> }>;
  jobs: Record<string, Job>;
};
const steps = lane.jobs['run']?.steps ?? [];

describe('the weekly call', () => {
  it('calls the Android lane with no secret, on the schedule only once the variable is on', () => {
    expect(weekly?.uses).toBe('./.github/workflows/android-e2e.yml');
    expect(weekly?.secrets).toBeUndefined();
    expect(weekly?.permissions).toEqual({ contents: 'read' });
    expect(weekly?.if).toBe(
      "${{ github.event_name == 'workflow_dispatch' || vars.ANDROID_COMPAT == 'on' }}",
    );
  });

  it('runs a small screen with large text, landscape and dark mode on Android 11, each to the end', () => {
    expect(weekly?.strategy?.['fail-fast']).toBe(false);
    expect(weekly?.strategy?.matrix.include).toEqual([
      { variant: 'small', suite: 'core', profile: 'small', font: '2.0' },
      { variant: 'landscape', suite: 'a11y', orientation: 'landscape' },
      { variant: 'dark', suite: 'core', dark: true },
    ]);
    expect(weekly?.with).toEqual({
      suite: '${{ matrix.suite }}',
      'api-level': '30',
      profile: "${{ matrix.profile || '' }}",
      'font-scale': "${{ matrix.font || '1.0' }}",
      orientation: "${{ matrix.orientation || 'portrait' }}",
      'dark-mode': '${{ matrix.dark == true }}',
    });
  });
});

describe('the display the lane is given', () => {
  it('takes the profile, font scale, orientation and dark mode, by hand or called', () => {
    for (const trigger of ['workflow_call', 'workflow_dispatch']) {
      const inputs = lane.on[trigger]?.inputs ?? {};
      expect(inputs['profile']?.default).toBe('');
      expect(inputs['font-scale']?.default).toBe('1.0');
      expect(inputs['orientation']?.default).toBe('portrait');
      expect(inputs['dark-mode']?.default).toBe(false);
    }
  });

  it('refuses other values, sets the device before the flows, and keeps the scale through them', () => {
    const scripts = steps.map((s) => s.run ?? '').join('\n');
    for (const part of [
      'wm size 720x1280',
      'wm density 360',
      'settings put system font_scale "$FONT_SCALE"',
      'settings put system user_rotation 1',
      'cmd uimode night yes',
      "'^(small)?$'",
      '--font-scale "$FONT_SCALE"',
    ])
      expect(scripts).toContain(part);
    expect(scripts.indexOf('wm size')).toBeLessThan(scripts.indexOf('maestro-run.ts'));
  });

  it('names each run’s artifact apart, so three runs of one workflow never collide', () => {
    const upload = steps.find((s) => s.uses?.startsWith('actions/upload-artifact@'));
    for (const input of ['api-level', 'profile', 'orientation', 'dark-mode', 'font-scale'])
      expect(upload?.with?.['name']).toContain(`inputs.${input}`);
  });
});

describe('the flows on a small screen', () => {
  // A campus row can lie below the fold, where Maestro does not see it.
  it('scroll to the campus row before tapping it', () => {
    const folder = join(repoRoot, 'e2e/maestro');
    const missing = readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.yaml'))
      // The iPhone lane's flows (ios-*) never run on the Android screens above.
      .filter((file) => !/(^|[\\/])ios-/.test(file))
      .filter((file) => {
        const text = readFileSync(join(folder, file), 'utf8');
        const tap = /tapOn:\s*\n\s*id: ["'](?:publish-campus|find\.campus)\./.exec(text);
        return tap !== null && !text.slice(0, tap.index).includes('scrollUntilVisible:');
      });
    expect(missing).toEqual([]);
  });
});
