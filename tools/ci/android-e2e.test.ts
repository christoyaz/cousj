// android-e2e.yml (design 09 §5.6; B21): the Maestro flows on an emulator in Actions, against the local stack on the
// same runner. It holds no secret and no environment, and it is started by hand or called, never per pull request.
// Running it is the only proof that the steps work; these tests hold what it may do.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';

interface Step {
  name?: string;
  'timeout-minutes'?: number;
  uses?: string;
  run?: string;
  if?: string;
  env?: Record<string, string>;
  with?: Record<string, string | number | boolean>;
}
const text = readFileSync(join(repoRoot, '.github/workflows/android-e2e.yml'), 'utf8');
const workflow = parse(text) as {
  on: Record<string, { inputs?: Record<string, { default?: string }> } | null>;
  permissions: Record<string, string>;
  jobs: Record<
    string,
    {
      steps: Step[];
      'timeout-minutes': number;
      environment?: string;
      env?: Record<string, string>;
      strategy?: { 'fail-fast': boolean; matrix: { part: number[] } };
    }
  >;
};
const job = workflow.jobs['run'];
const steps = job?.steps ?? [];
const scripts = steps.map((s) => s.run ?? '').join('\n');
const step = (name: string) => steps.find((s) => s.name === name);

describe('when it runs', () => {
  it('is started by hand or called: no pull request, push or schedule until a run has passed', () => {
    expect(Object.keys(workflow.on).sort()).toEqual(['workflow_call', 'workflow_dispatch']);
    for (const trigger of Object.values(workflow.on))
      expect(trigger?.inputs?.['suite']?.default).toBe('core');
    expect(job?.['timeout-minutes']).toBeLessThanOrEqual(120);
  });
});

describe('what it may touch', () => {
  it('holds no secret and no environment, and only reads the repository', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(job?.environment).toBeUndefined();
    expect(text).not.toMatch(/secrets\.|secrets: inherit/);
  });

  it('uses only pinned or local actions, keeps no checkout token, and puts no expression in a script', () => {
    for (const s of steps) {
      if (s.uses !== undefined) expect(s.uses).toMatch(/^(\$\/|\.\/)|@[0-9a-f]{40}$/);
      expect(s.run ?? '').not.toMatch(/\$\{\{/);
    }
    const checkout = steps.find((s) => s.uses?.startsWith('actions/checkout@'));
    expect(checkout?.with?.['persist-credentials']).toBe(false);
  });

  it('talks to the stack on the runner only, never to staging', () => {
    expect(text).not.toMatch(/duckdns|STAGING_|ssh /);
  });
});

describe('the run', () => {
  it('builds the development app, starts the stack, loads the demo data and runs the suite, in that order', () => {
    const order = [
      'assembleDebug',
      'pnpm dev:up',
      'pnpm demo:reset --target local',
      'pnpm mobile:dev',
      'adb install',
      'node tools/ci/maestro-run.ts --suite "$SUITE" --retry 1 --record --reset --minutes 80 --part "$PART/2" --map test --font-scale "$FONT_SCALE" --out out',
    ].map((part) => scripts.indexOf(part));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('serves its own test map on the runner and lets the emulator reach it, before the flows', () => {
    const start = step('Start the dev server and install the app')?.run ?? '';
    expect(start).toContain('nohup node tools/ci/test-map.ts');
    expect(start).toContain('curl -sf http://127.0.0.1:8091/sprite.json');
    expect(start).toContain('for port in 8081 54321 8080 8091; do adb reverse');
    expect(text).not.toContain('openfreemap');
  });

  it('runs as two parts side by side, each to its end, with its own files', () => {
    expect(job?.strategy).toEqual({ 'fail-fast': false, matrix: { part: [1, 2] } });
    expect(job?.env?.['PART']).toBe('${{ matrix.part }}');
    const upload = steps.find((s) => s.uses?.startsWith('actions/upload-artifact@'));
    expect(upload?.with?.['name']).toBe(
      "android-e2e-${{ inputs.api-level }}-${{ inputs.profile || 'full' }}-${{ inputs.orientation }}-${{ inputs.dark-mode && 'dark' || 'light' }}-${{ inputs.font-scale }}-${{ matrix.part }}",
    );
  });

  it("hides the dev client's floating button in this build only", () => {
    const build = steps.find((s) => s.run?.includes('assembleDebug'));
    expect(build?.env?.['COUSJ_E2E_BUILD']).toBe('1');
  });

  it("serves the app's e2e build flag from the dev server too (the link recorder, flow day-02)", () => {
    // The dev client reads its config (`extra.e2eBuild`) from the server's manifest, not from the build's own env.
    const server = steps.find((s) => s.run?.includes('pnpm mobile:dev'));
    expect(server?.env?.['COUSJ_E2E_BUILD']).toBe('1');
  });

  it('names the AVD folder, gives up on a dead emulator, and warms the bundle before the flows', () => {
    expect(scripts).toContain('ANDROID_AVD_HOME=');
    expect(scripts).toContain('kill -0 "$emulator_pid"');
    expect(scripts).toContain('launchAsset.url');
  });

  it('keeps the reports and videos whatever the flows did', () => {
    const upload = steps.find((s) => s.uses?.startsWith('actions/upload-artifact@'));
    expect(upload?.if).toBe('always()');
    expect(upload?.with?.['path']).toContain('out/');
  });

  it('keeps the green scene videos on their own, as long as GitHub lets it (90 days)', () => {
    const uploads = steps.filter((s) => s.uses?.startsWith('actions/upload-artifact@'));
    const scenes = uploads.find((s) => s.with?.['path'] === 'out/scenes/');
    expect(scenes?.if).toBe('always()');
    expect(scenes?.with?.['name']).toBe(
      "android-scenes-${{ inputs.api-level }}-${{ inputs.profile || 'full' }}-${{ inputs.orientation }}-${{ inputs.dark-mode && 'dark' || 'light' }}-${{ inputs.font-scale }}-${{ matrix.part }}",
    );
    expect(scenes?.with?.['retention-days']).toBe(90);
    expect(scenes?.with?.['if-no-files-found']).toBe('ignore');
  });
});

describe('a failed run', () => {
  it('ends soon after: every command of the log step has its own limit, and so has the step', () => {
    const logs = step('Keep the logs');
    expect(logs?.['timeout-minutes']).toBeLessThanOrEqual(5);
    // `adb logcat` waits for a device for ever when the emulator was never made.
    for (const line of (logs?.run ?? '').split('\n'))
      if (/(adb"?|docker) logs/.test(line)) expect(line).toMatch(/timeout 30 /);
    expect(logs?.run).toMatch(/timeout 30 "\$ANDROID_HOME\/platform-tools\/adb" logcat -d/);
  });

  it('keeps the request lines of the gateway and PostgREST, cut down, never their raw logs', () => {
    const logs = step('Keep the logs')?.run ?? '';
    for (const name of ['supabase_kong_cousj', 'supabase_rest_cousj']) expect(logs).toContain(name);
    expect(logs).toContain(
      'timeout 30 docker logs "$name" 2>&1 | node tools/ci/gateway-log.ts >> out/logs/gateway.log || true',
    );
    expect(logs).not.toMatch(/(kong|rest)_cousj[^\n]*> "?out\/logs\/(supabase_)?(kong|rest)/);
  });

  it('keeps what the build printed among the uploaded files, and still fails when the build does', () => {
    const build =
      step("Build the development app (debug, the emulator's processor only)")?.run ?? '';
    expect(build).toContain('set -euo pipefail');
    expect(build).toContain('exec > >(tee "$GITHUB_WORKSPACE/out/logs/build.log") 2>&1');
  });

  it('tries the Gradle download again before building, since it comes from GitHub release files', () => {
    const build =
      step("Build the development app (debug, the emulator's processor only)")?.run ?? '';
    const retry = build.indexOf(
      'for wait in 30 60 90; do ./gradlew --version && break; sleep "$wait"; done',
    );
    expect(retry).toBeGreaterThan(0);
    expect(retry).toBeLessThan(build.indexOf('assembleDebug'));
  });

  it("guards the dependency downloads against Maven Central's rate limit, as native-guard does", () => {
    const build =
      step("Build the development app (debug, the emulator's processor only)")?.run ?? '';
    expect(build).toContain(
      '--init-script "$GITHUB_WORKSPACE/tools/checks/gradle/maven-central-mirror.init.gradle"',
    );
    expect(build).toContain('-Dorg.gradle.internal.repository.max.tentatives=5');
  });

  // Run 52118850962 (27 Dec): the app's settings name no plugin repository, so their classpath asked the plugin portal,
  // which redirects to Maven Central (429) for what it does not hold itself, three tries in a row.
  it("asks Google's mirror of Maven Central before the plugin portal for the app's settings", () => {
    const build =
      step("Build the development app (debug, the emulator's processor only)")?.run ?? '';
    expect(build).toContain(
      '--init-script "$GITHUB_WORKSPACE/tools/ci/gradle/plugin-mirror.init.gradle"',
    );
    const script = readFileSync(
      new URL('./gradle/plugin-mirror.init.gradle', import.meta.url),
      'utf8',
    );
    // The root is filled before its script runs, since its classpath is resolved while it does.
    expect(script).toContain('if (settings.gradle.parent != null) return');
    // The portal stays, since adding any repository removes Gradle's default.
    expect(script).toContain('mirrorThenPortal(settings.pluginManagement.repositories)');
    expect(script).toMatch(
      /repositories\.with \{\n\s+maven \{ url = 'https:\/\/maven-central\.storage-download\.googleapis\.com\/maven2\/' \}\n\s+gradlePluginPortal\(\)\n\s+\}/,
    );
  });

  // Review round 2: expo-modules-core's and expo-dev-launcher's Gradle plugins are included builds with no settings
  // file, so their list is empty too and Gradle asks the portal alone (429 reproduced with Gradle 9.3.1).
  it('fills the list of an included build that names no plugin repository, once its settings are read', () => {
    const script = readFileSync(
      new URL('./gradle/plugin-mirror.init.gradle', import.meta.url),
      'utf8',
    );
    const late = script.indexOf('settings.gradle.settingsEvaluated { evaluated ->');
    expect(late).toBeGreaterThan(0);
    expect(late).toBeLessThan(script.indexOf('if (settings.gradle.parent != null) return'));
    expect(script).toContain('if (!evaluated.pluginManagement.repositories.isEmpty()) return');
    expect(script).toContain('mirrorThenPortal(evaluated.pluginManagement.repositories)');
  });

  // Run 52095653234 (27 Dec): 429 from Maven Central through the plugin portal's redirect, which the first mirror script does not cover.
  it('builds again after a wait when the build fails, and fails when the third try does', () => {
    const build =
      step("Build the development app (debug, the emulator's processor only)")?.run ?? '';
    const loop = /^for wait in 60 180 0; do\n[\s\S]*?^done$/m.exec(build)?.[0] ?? '';
    expect(loop).toContain('assembleDebug');
    const attempt = (failures: number): { status: number | null; out: string } => {
      const dir = mkdtempSync(join(tmpdir(), 'gradle-retry-'));
      // A stand-in gradlew that fails the first `failures` times.
      writeFileSync(
        join(dir, 'gradlew'),
        `#!/bin/sh\necho build >> tries\n[ "$(wc -l < tries)" -gt ${String(failures)} ]\n`,
        { mode: 0o755 },
      );
      const ran = spawnSync(
        'bash',
        [
          '-c',
          `set -euo pipefail\nsleep() { echo "sleep $1"; }\nGITHUB_WORKSPACE=.\n${loop}\necho built`,
        ],
        { cwd: dir, encoding: 'utf8' },
      );
      rmSync(dir, { recursive: true, force: true });
      return { status: ran.status, out: ran.stdout };
    };
    expect(attempt(0)).toEqual({ status: 0, out: 'built\n' });
    expect(attempt(2)).toEqual({ status: 0, out: 'sleep 60\nsleep 180\nbuilt\n' });
    expect(attempt(3)).toEqual({ status: 1, out: 'sleep 60\nsleep 180\n' });
  });
});
