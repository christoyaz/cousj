// native-guard (design 01 §5.2.4, 08 §16.2, 05 §18.2; B04c, from the B04b review's round 1, Codex finding 3).
// cleartext-guard reads the configuration as the config plugins leave it, but a plugin can also write native
// files directly (a dangerous mod), which that reading never sees. This check runs `expo prebuild` for staging
// and production in a cache copy of the app and reads what it generates: the release build's Android manifests
// and network security files (the debug source sets serve development builds only), and, on macOS and Linux,
// the iOS Info.plist and privacy manifest. Expo generates no iOS project on Windows, so CI (Linux) checks both
// platforms and a Windows run checks Android and says it skipped iOS. Since B04d it also runs Gradle's manifest
// merge for each release build (processReleaseMainManifest) and checks the merged manifest, where libraries
// add their permissions; that needs a JDK 17 and the Android SDK (ANDROID_HOME, or the default SDK folder).
// Usage: node tools/checks/native-guard.ts
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLOWED_PERMISSIONS } from './cleartext-guard.ts';
import { cmdArgs } from './lib/windows.ts';
import { repoRoot, walk } from './lib/repo.ts';

const require = createRequire(import.meta.url);
const plist = (require('@expo/plist') as { default: { parse(xml: string): unknown } }).default;
// @xmldom/xmldom 0.9 (already in the lockfile through Expo's tools): a namespace-aware XML reader
interface XmlElement {
  tagName: string;
  getElementsByTagName(name: string): ArrayLike<XmlElement>;
  getAttribute(name: string): string | null;
  getAttributeNS(namespace: string, name: string): string | null;
  hasAttributeNS(namespace: string, name: string): boolean;
}
interface XmlDocument {
  getElementsByTagName(name: string): ArrayLike<XmlElement>;
}
const { DOMParser } = require('@xmldom/xmldom') as {
  DOMParser: new (options: { onError: (level: string) => void }) => {
    parseFromString(text: string, mimeType: string): XmlDocument;
  };
};

export interface NativeFile {
  path: string;
  text: string;
}

const MAIN_MANIFEST = 'android/app/src/main/AndroidManifest.xml';
// android/app/src/<source set>/AndroidManifest.xml, or a file in res/xml or a qualified res/xml-* folder
const SOURCE_SET_FILE =
  /^android\/app\/src\/([^/]+)\/(?:AndroidManifest\.xml|res\/xml(?:-[^/]+)?\/[^/]+\.xml)$/;
const RELEASE_SETS = new Set(['main', 'release']);
// React Native 0.86's debuggable build types, used by development builds only
const DEVELOPMENT_SETS = new Set(['debug', 'debugOptimized']);
const PERMISSION_ELEMENTS = ['uses-permission', 'uses-permission-sdk-23', 'uses-permission-sdk-m'];
const ANDROID = 'http://schemas.android.com/apk/res/android';
const TOOLS = 'http://schemas.android.com/tools';

/** The file as XML (namespaces resolved, comments ignored), or null when it is not well-formed. */
export function parseXml(text: string): XmlDocument | null {
  // xmldom reports every problem to onError; anything above a warning stops the parse
  const parser = new DOMParser({
    onError: (level) => {
      if (level !== 'warning') throw new Error(`XML ${level}`);
    },
  });
  try {
    return parser.parseFromString(text, 'text/xml');
  } catch {
    return null;
  }
}

/** The release build's Android files: cleartext off, no network security file, 08 §16.2's permissions. */
export function androidProblems(env: string, files: NativeFile[]): string[] {
  if (!files.some((file) => file.path === MAIN_MANIFEST)) {
    return [`${env}: no ${MAIN_MANIFEST} was generated`];
  }
  const problems: string[] = [];
  for (const file of files) {
    const sourceSet = SOURCE_SET_FILE.exec(file.path)?.[1];
    if (sourceSet === undefined || DEVELOPMENT_SETS.has(sourceSet)) continue;
    if (!RELEASE_SETS.has(sourceSet)) {
      problems.push(
        `${env}: ${file.path} is in a source set native-guard does not know (main and release ship; debug and debugOptimized serve development builds)`,
      );
      continue;
    }
    const release = file.path.endsWith('/AndroidManifest.xml');
    const doc = parseXml(file.text);
    if (doc === null) {
      problems.push(`${env}: ${file.path} is not well-formed XML`);
      continue;
    }
    const elements = (name: string) => Array.from(doc.getElementsByTagName(name));
    if (!release) {
      if (
        elements('*').some((el) => el.getAttribute('cleartextTrafficPermitted')?.trim() === 'true')
      ) {
        problems.push(`${env}: ${file.path} permits cleartext`);
      }
      continue;
    }
    const application = elements('application')[0];
    const cleartext = application?.getAttributeNS(ANDROID, 'usesCleartextTraffic') ?? null;
    // The main manifest must say "false" (Android 8 allows HTTP when it says nothing); a release overlay may
    // stay silent, but never say anything else.
    if (
      file.path === MAIN_MANIFEST
        ? cleartext !== 'false'
        : cleartext !== null && cleartext !== 'false'
    ) {
      problems.push(`${env}: ${file.path} does not set android:usesCleartextTraffic="false"`);
    }
    if (application?.hasAttributeNS(ANDROID, 'networkSecurityConfig') === true) {
      problems.push(`${env}: ${file.path} names a network security config`);
    }
    for (const permission of PERMISSION_ELEMENTS.flatMap(elements)) {
      if (permission.getAttributeNS(TOOLS, 'node') === 'remove') continue;
      const name = permission.getAttributeNS(ANDROID, 'name') ?? '';
      if (!ALLOWED_PERMISSIONS.has(name)) {
        problems.push(`${env}: ${file.path} asks for ${name}, which 08 §16.2 does not list`);
      }
    }
  }
  return problems;
}

const LOOSENING = [
  'NSAllowsArbitraryLoads',
  'NSAllowsArbitraryLoadsForMedia',
  'NSAllowsArbitraryLoadsInWebContent',
  'NSAllowsLocalNetworking',
];

/** The iOS Info.plist (strict App Transport Security) and the privacy manifest (present, no tracking). */
export function iosProblems(
  env: string,
  infoPlist: string,
  privacyManifest: string | null,
): string[] {
  const problems: string[] = [];
  const info = plist.parse(infoPlist) as Record<string, unknown>;
  const ats = (info['NSAppTransportSecurity'] ?? {}) as Record<string, unknown>;
  for (const key of LOOSENING) {
    if (key in ats && ats[key] !== false) {
      problems.push(`${env}: Info.plist NSAppTransportSecurity.${key} allows cleartext HTTP`);
    }
  }
  if ('NSExceptionDomains' in ats) {
    problems.push(
      `${env}: Info.plist NSAppTransportSecurity.NSExceptionDomains allows cleartext HTTP`,
    );
  }
  // No tracking, ever (app.config.ts, ADR 0006): no App Tracking Transparency prompt either
  if ('NSUserTrackingUsageDescription' in info) {
    problems.push(
      `${env}: Info.plist asks for App Tracking Transparency (NSUserTrackingUsageDescription)`,
    );
  }
  // Location in use only, never always nor in the background (08 L-2; B14b, Q8b)
  for (const key of [
    'NSLocationAlwaysAndWhenInUseUsageDescription',
    'NSLocationAlwaysUsageDescription',
  ]) {
    if (key in info) {
      problems.push(
        `${env}: Info.plist asks for location always (${key}), not only in use (08 L-2)`,
      );
    }
  }
  // Foreground only (08 L-2): no background mode at all, background push and location included (B25)
  const modes = info['UIBackgroundModes'];
  if (Array.isArray(modes) && modes.includes('location')) {
    problems.push(
      `${env}: Info.plist runs location in the background (UIBackgroundModes location; 08 L-2)`,
    );
  }
  const others = Array.isArray(modes) ? modes.filter((mode) => mode !== 'location') : [];
  if (others.length > 0) {
    problems.push(
      `${env}: Info.plist UIBackgroundModes asks to run in the background (${others.join(', ')})`,
    );
  } else if (modes !== undefined && !Array.isArray(modes)) {
    problems.push(`${env}: Info.plist UIBackgroundModes is not a list`);
  }
  if (privacyManifest === null) {
    problems.push(`${env}: no PrivacyInfo.xcprivacy was generated (05 §18.2)`);
    return problems;
  }
  const privacy = plist.parse(privacyManifest) as Record<string, unknown>;
  const tracking = privacy['NSPrivacyTracking'];
  if (tracking === true) problems.push(`${env}: PrivacyInfo.xcprivacy declares tracking`);
  else if (tracking !== false) {
    problems.push(`${env}: PrivacyInfo.xcprivacy does not declare NSPrivacyTracking false`);
  }
  const domains = privacy['NSPrivacyTrackingDomains'];
  if (Array.isArray(domains) && domains.length > 0) {
    problems.push(`${env}: PrivacyInfo.xcprivacy lists tracking domains`);
  }
  const types = privacy['NSPrivacyCollectedDataTypes'];
  for (const entry of (Array.isArray(types) ? types : []) as Record<string, unknown>[]) {
    if (entry['NSPrivacyCollectedDataTypeTracking'] !== false) {
      problems.push(
        `${env}: PrivacyInfo.xcprivacy does not mark ${String(entry['NSPrivacyCollectedDataType'])} as not used for tracking`,
      );
    }
  }
  return problems;
}

/** The app target's Info.plist (relative to ios/), read from the project file: exactly one native target. */
export function iosTarget(pbxproj: string): { infoPlist: string | null; problems: string[] } {
  const targets = (pbxproj.match(/isa = PBXNativeTarget;/g) ?? []).length;
  const plists = [
    ...new Set([...pbxproj.matchAll(/INFOPLIST_FILE = "?([^";]+)"?;/g)].map((m) => m[1] ?? '')),
  ];
  if (plists.length === 0)
    return { infoPlist: null, problems: ['the iOS project names no Info.plist (INFOPLIST_FILE)'] };
  if (targets !== 1 || plists.length > 1) {
    return {
      infoPlist: null,
      problems: [
        `the iOS project has ${String(Math.max(targets, plists.length))} native targets (${plists.join(', ')}): native-guard checks one`,
      ],
    };
  }
  return { infoPlist: plists[0] ?? null, problems: [] };
}

// PT-MOB-04 (08 §25.4): what another app may reach in the release build. The launcher, which also takes the app's
// links, and two receivers that only the system may call: each must keep the permission named here.
const COMPONENTS = ['activity', 'activity-alias', 'service', 'receiver', 'provider'];
const EXPORTED_BEHIND = new Map([
  ['com.google.firebase.iid.FirebaseInstanceIdReceiver', 'com.google.android.c2dm.permission.SEND'],
  ['androidx.profileinstaller.ProfileInstallReceiver', 'android.permission.DUMP'],
]);

/** The components the merged manifest opens to other apps beyond that list. */
function exportedProblems(env: string, pkg: string, components: XmlElement[]): string[] {
  return components.flatMap((el) => {
    const name = el.getAttributeNS(ANDROID, 'name') ?? '';
    const exported = el.getAttributeNS(ANDROID, 'exported');
    // Closed only when it says "false": aapt2 also reads TRUE, and a resource can resolve to true. Android 12
    // refuses a filtered component that does not say; counted as open all the same.
    const open = el.hasAttributeNS(ANDROID, 'exported')
      ? exported !== 'false'
      : el.getElementsByTagName('intent-filter').length > 0;
    const permission = EXPORTED_BEHIND.get(name);
    const listed =
      (el.tagName === 'activity' && name === `${pkg}.MainActivity`) ||
      (el.tagName === 'receiver' &&
        permission !== undefined &&
        el.getAttributeNS(ANDROID, 'permission') === permission);
    return open && !listed
      ? [
          `${env}: the merged release manifest exports ${name} to other apps, which PT-MOB-04 does not list`,
        ]
      : [];
  });
}

/**
 * The manifest Gradle merges from the app and every library (processReleaseMainManifest; B04d), which the
 * release APK ships: a library adds its permissions there, where the source-set check never looks. The
 * app's own permissions are allowed only when the same manifest declares them signature-level (AndroidX's
 * DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION), so no other app can hold them.
 */
export function mergedManifestProblems(env: string, text: string | null): string[] {
  if (text === null) return [`${env}: Gradle produced no merged release manifest`];
  const doc = parseXml(text);
  if (doc === null) return [`${env}: the merged release manifest is not well-formed XML`];
  const elements = (name: string) => Array.from(doc.getElementsByTagName(name));
  const pkg = elements('manifest')[0]?.getAttribute('package') ?? '';
  const own = new Set(
    elements('permission')
      .filter((el) => el.getAttributeNS(ANDROID, 'protectionLevel') === 'signature')
      .map((el) => el.getAttributeNS(ANDROID, 'name') ?? '')
      .filter((name) => pkg !== '' && name.startsWith(`${pkg}.`)),
  );
  const problems: string[] = [];
  for (const permission of PERMISSION_ELEMENTS.flatMap(elements)) {
    const name = permission.getAttributeNS(ANDROID, 'name') ?? '';
    if (!ALLOWED_PERMISSIONS.has(name) && !own.has(name)) {
      problems.push(
        `${env}: the merged release manifest asks for ${name}, which 08 §16.2 does not list`,
      );
    }
  }
  const application = elements('application')[0];
  if (application?.getAttributeNS(ANDROID, 'usesCleartextTraffic') !== 'false') {
    problems.push(
      `${env}: the merged release manifest does not set android:usesCleartextTraffic="false"`,
    );
  }
  if (application?.hasAttributeNS(ANDROID, 'networkSecurityConfig') === true) {
    problems.push(`${env}: the merged release manifest names a network security config`);
  }
  if (application?.getAttributeNS(ANDROID, 'allowBackup') !== 'false') {
    problems.push(`${env}: the merged release manifest does not set android:allowBackup="false"`);
  }
  // A permission declared here under another's name (Play services' SEND) would be ours to weaken where its owner
  // is absent, and a receiver behind it open to any app.
  for (const el of elements('permission')) {
    const name = el.getAttributeNS(ANDROID, 'name') ?? '';
    if (pkg === '' || !name.startsWith(`${pkg}.`)) {
      problems.push(
        `${env}: the merged release manifest declares ${name}, a permission outside the app's own name`,
      );
    }
  }
  problems.push(...exportedProblems(env, pkg, COMPONENTS.flatMap(elements)));
  return problems;
}

const APP = join(repoRoot, 'apps/mobile');
const CACHE = join(repoRoot, 'node_modules/.cache/native-guard');
// What prebuild reads; inside node_modules/.cache the copy still resolves the workspace's hoisted packages.
const COPIED = ['app.config.ts', 'package.json', 'tsconfig.json', 'plugins', 'assets'];

/** Runs `expo prebuild` for one profile in a fresh copy of the app and returns the copy's folder. */
export function prebuild(env: string, platform: string): string {
  const dir = join(CACHE, env);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const name of COPIED) {
    if (existsSync(join(APP, name))) {
      cpSync(join(APP, name), join(dir, name), {
        recursive: true,
        filter: (source) => !source.includes('__tests__'),
      });
    }
  }
  execFileSync(
    process.execPath,
    [
      join(repoRoot, 'node_modules/expo/bin/cli'),
      'prebuild',
      '--platform',
      platform,
      '--no-install',
    ],
    {
      cwd: dir,
      env: {
        ...process.env,
        APP_ENV: env,
        CI: '1',
        EXPO_NO_TELEMETRY: '1',
        EXPO_NO_GIT_STATUS: '1',
      },
      stdio: 'pipe',
      maxBuffer: 64 << 20,
    },
  );
  return dir;
}

/** Every manifest and res/xml file of every source set under `dir`/android, for androidProblems to judge. */
export function nativeFiles(dir: string): NativeFile[] {
  return walk('android', dir)
    .filter((path) => SOURCE_SET_FILE.test(path))
    .map((path) => ({ path, text: readFileSync(join(dir, path), 'utf8') }));
}

const MERGED_MANIFEST =
  'android/app/build/intermediates/merged_manifest/release/processReleaseMainManifest/AndroidManifest.xml';

export interface GradleRun {
  command: string;
  args: string[];
  cwd: string;
  env: Record<string, string | undefined>;
  /** On Windows the args are one cmd.exe line, already quoted (lib/windows.ts). */
  windowsVerbatimArguments: boolean;
}

/**
 * The Gradle the Android template's wrapper downloads, with the SHA-256 Gradle publishes for it (read from
 * services.gradle.org and gradle.org's release-checksums page on Tue 3 Nov 2026, B04d review). The wrapper
 * refuses a download that does not match; a template that asks for another Gradle stops native-guard until
 * this pin moves with it.
 */
export const GRADLE = {
  version: '9.3.1',
  sha256: 'b266d5ff6b90eada6dc3b20cb090e3731302e553a27c5d3e4df1f0d76beaff06',
};

/** gradle-wrapper.properties with the pinned checksum added, or why it cannot be pinned. */
export function pinGradle(text: string): { text: string; problems: string[] } {
  const zip = /distributionUrl=.*\/(gradle-[^/]+\.zip)\s*$/m.exec(text)?.[1] ?? '';
  const pinned = `gradle-${GRADLE.version}-bin.zip`;
  if (zip !== pinned) {
    return {
      text,
      problems: [
        `the Gradle wrapper asks for ${zip}; native-guard pins ${pinned} (update GRADLE with the new release's published SHA-256)`,
      ],
    };
  }
  const named = /^distributionSha256Sum=(.*)$/m.exec(text)?.[1]?.trim();
  if (named !== undefined && named !== GRADLE.sha256) {
    return {
      text,
      problems: ['the Gradle wrapper already names a checksum that is not the pinned one'],
    };
  }
  if (named !== undefined) return { text, problems: [] };
  // A trailing backslash continues the last property onto the next line, which would swallow the checksum.
  if (/\\\s*$/.test(text)) {
    return {
      text,
      problems: [
        "the Gradle wrapper's last line ends in a backslash, which would swallow the checksum line",
      ],
    };
  }
  const lines = text.endsWith('\n') ? text : `${text}\n`;
  return {
    text: `${lines}distributionSha256Sum=${GRADLE.sha256}\n`,
    problems: [],
  };
}

/**
 * Wed 16 Dec 2026 (B02a): repo.maven.apache.org answered HTTP 429 to the shared GitHub runners and failed
 * native-guard. Gradle reads Maven Central through Google's mirror of it (the init script), and retries a refused
 * download 5 times, 2, 4, 8 and 16 s apart, instead of its 3 tries, 1 and 2 s apart (Gradle 9.3.1's
 * ErrorHandlingModuleComponentRepository reads these two properties; it retries a 429, a 408 and a 5xx).
 */
const RATE_LIMITS = [
  '--init-script',
  fileURLToPath(new URL('./gradle/maven-central-mirror.init.gradle', import.meta.url)),
  '-Dorg.gradle.internal.repository.max.tentatives=5',
  '-Dorg.gradle.internal.repository.initial.backoff=2000',
];

/**
 * The Gradle manifest merge for one profile's release build in a prebuilt copy. Windows runs the wrapper
 * through cmd.exe by its full path; without ANDROID_HOME (CI sets it) the SDK's default Windows folder is
 * used when it exists (B04d).
 */
export function gradleMerge(
  dir: string,
  env: string,
  platform: string,
  environment: Record<string, string | undefined>,
  sdkExists: (path: string) => boolean = existsSync,
): GradleRun {
  const windows = platform === 'win32';
  const sdk = join(environment['LOCALAPPDATA'] ?? '', 'Android', 'Sdk');
  const task = [':app:processReleaseMainManifest', '--quiet', '--console=plain', ...RATE_LIMITS];
  return {
    command: windows ? 'cmd.exe' : join(dir, 'android', 'gradlew'),
    args: windows ? cmdArgs(join(dir, 'android', 'gradlew.bat'), task) : task,
    cwd: join(dir, 'android'),
    env: {
      ...environment,
      APP_ENV: env,
      ANDROID_HOME: environment['ANDROID_HOME'] ?? (sdkExists(sdk) ? sdk : undefined),
    },
    windowsVerbatimArguments: windows,
  };
}

/** Pins the Gradle download, runs the merge and returns the merged manifest (null when Gradle wrote none). */
export function mergedManifest(
  dir: string,
  env: string,
  spawn: (run: GradleRun) => { status: number | null; stderr: string; error?: Error } = (run) =>
    spawnSync(run.command, run.args, {
      cwd: run.cwd,
      env: run.env,
      windowsVerbatimArguments: run.windowsVerbatimArguments,
      encoding: 'utf8',
      maxBuffer: 64 << 20,
    }),
): string | null {
  const wrapper = join(dir, 'android', 'gradle', 'wrapper', 'gradle-wrapper.properties');
  const pin = pinGradle(readFileSync(wrapper, 'utf8'));
  if (pin.problems.length > 0) throw new Error(`native-guard: ${pin.problems.join('; ')}`);
  writeFileSync(wrapper, pin.text);
  const run = gradleMerge(dir, env, process.platform, process.env);
  const result = spawn(run);
  if (result.status !== 0) {
    // spawnSync sets error, and no stderr, when the wrapper cannot start at all (B04d review round 2).
    const why = result.error?.message ?? result.stderr;
    throw new Error(`native-guard: Gradle's ${env} manifest merge failed\n${why}`);
  }
  const path = join(dir, MERGED_MANIFEST);
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

/**
 * The check on the repository: staging and production, Android always, iOS where Expo can generate it.
 * With `merged`, Gradle also merges each release manifest (B04d; slow, so `pnpm native-guard` asks for it
 * and the unit tests do not).
 */
export function checkRepo(merged = false): { problems: string[]; skipped: string[] } {
  const ios = process.platform !== 'win32';
  const problems: string[] = [];
  for (const env of ['staging', 'production']) {
    const dir = prebuild(env, ios ? 'all' : 'android');
    problems.push(...androidProblems(env, nativeFiles(dir)));
    if (merged) problems.push(...mergedManifestProblems(env, mergedManifest(dir, env)));
    if (ios) {
      // The project file names the app target and its Info.plist; a second target (an extension) must be
      // added to this check before it ships (review rounds 1 and 2)
      const projects = walk('ios', dir).filter((path) =>
        /^ios\/[^/]+\.xcodeproj\/project\.pbxproj$/.test(path),
      );
      const project = projects[0];
      if (project === undefined || projects.length > 1) {
        problems.push(
          `${env}: expected one ios/<app>.xcodeproj/project.pbxproj, found ${String(projects.length)}`,
        );
        continue;
      }
      const target = iosTarget(readFileSync(join(dir, project), 'utf8'));
      problems.push(...target.problems.map((problem) => `${env}: ${problem}`));
      if (target.infoPlist === null) continue;
      const infoPlist = join(dir, 'ios', target.infoPlist);
      const privacy = infoPlist.replace(/Info\.plist$/, 'PrivacyInfo.xcprivacy');
      problems.push(
        ...iosProblems(
          env,
          readFileSync(infoPlist, 'utf8'),
          existsSync(privacy) ? readFileSync(privacy, 'utf8') : null,
        ),
      );
    }
  }
  return { problems, skipped: ios ? [] : ['ios'] };
}

/* v8 ignore next -- @preserve */
function main(): void {
  const { problems, skipped } = checkRepo(true);
  if (problems.length > 0) {
    console.error('native-guard: refused (design 01 §5.2.4, 08 §16.2, 05 §18.2)');
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exitCode = 1;
    return;
  }
  const note =
    skipped.length > 0
      ? `; ${skipped.join(', ')} skipped: Expo generates it on macOS and Linux only`
      : '';
  console.log(
    `native-guard: OK (staging and production native files and merged release manifests${note})`,
  );
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
