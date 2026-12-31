import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BADGE_PERMISSIONS, introspect } from './cleartext-guard.ts';
import { IOS_DATA_TYPES } from './ios-data-types.ts';
import { cmdArgs } from './lib/windows.ts';
import {
  androidProblems,
  checkRepo,
  GRADLE,
  gradleMerge,
  mergedManifest,
  iosProblems,
  iosTarget,
  mergedManifestProblems,
  nativeFiles,
  pinGradle,
} from './native-guard.ts';

const manifest = (application: string, permissions: string[] = ['INTERNET']) => ({
  path: 'android/app/src/main/AndroidManifest.xml',
  text: `<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">
  ${permissions.map((p) => `<uses-permission android:name="android.permission.${p}"/>`).join('\n  ')}
  <uses-permission android:name="android.permission.VIBRATE" tools:node="remove"/>
  <application android:name=".MainApplication" ${application}>
  </application>
</manifest>`,
});

describe('androidProblems: the generated Android files of a release profile (Codex B04b r1 finding 3)', () => {
  it('accepts cleartext off, no network security file and only the listed permissions', () => {
    expect(androidProblems('staging', [manifest('android:usesCleartextTraffic="false"')])).toEqual(
      [],
    );
  });

  it('refuses a main or release manifest that leaves cleartext to the default or turns it on', () => {
    expect(androidProblems('staging', [manifest('android:allowBackup="false"')])).toEqual([
      'staging: android/app/src/main/AndroidManifest.xml does not set android:usesCleartextTraffic="false"',
    ]);
    const release = {
      path: 'android/app/src/release/AndroidManifest.xml',
      text: '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:usesCleartextTraffic="true"/></manifest>',
    };
    expect(
      androidProblems('production', [manifest('android:usesCleartextTraffic="false"'), release]),
    ).toEqual([
      'production: android/app/src/release/AndroidManifest.xml does not set android:usesCleartextTraffic="false"',
    ]);
  });

  it('refuses a network security config and a res/xml file that permits cleartext', () => {
    const files = [
      manifest(
        'android:usesCleartextTraffic="false" android:networkSecurityConfig="@xml/network_security_config"',
      ),
      {
        path: 'android/app/src/main/res/xml/network_security_config.xml',
        text: '<network-security-config><base-config cleartextTrafficPermitted="true"/></network-security-config>',
      },
    ];
    expect(androidProblems('staging', files)).toEqual([
      'staging: android/app/src/main/AndroidManifest.xml names a network security config',
      'staging: android/app/src/main/res/xml/network_security_config.xml permits cleartext',
    ]);
  });

  it('refuses a permission 08 §16.2 does not list, sdk-23 included', () => {
    const base = manifest('android:usesCleartextTraffic="false"', ['INTERNET', 'CAMERA']);
    const file = {
      ...base,
      text: base.text.replace(
        '<application',
        '<uses-permission-sdk-23 android:name="android.permission.RECORD_AUDIO"/>\n  <application',
      ),
    };
    expect(androidProblems('staging', [file])).toEqual([
      'staging: android/app/src/main/AndroidManifest.xml asks for android.permission.CAMERA, which 08 §16.2 does not list',
      'staging: android/app/src/main/AndroidManifest.xml asks for android.permission.RECORD_AUDIO, which 08 §16.2 does not list',
    ]);
  });

  it('ignores the debug source sets, which only development builds use', () => {
    const debug = {
      path: 'android/app/src/debug/AndroidManifest.xml',
      text: '<manifest><uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW"/><application android:usesCleartextTraffic="true"/></manifest>',
    };
    expect(
      androidProblems('staging', [manifest('android:usesCleartextTraffic="false"'), debug]),
    ).toEqual([]);
  });

  it('reads the XML, not its spelling: spaces around "=", single quotes, another prefix, ">" in a value (Codex B04c round 1)', () => {
    const files = [
      {
        path: 'android/app/src/main/AndroidManifest.xml',
        text: `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:label="a>b" android:usesCleartextTraffic="false"
    android:networkSecurityConfig = "@xml/policy"/>
</manifest>`,
      },
      {
        path: 'android/app/src/main/res/xml/policy.xml',
        text: "<network-security-config><base-config cleartextTrafficPermitted = 'true'/></network-security-config>",
      },
      {
        path: 'android/app/src/release/AndroidManifest.xml',
        text: "<manifest xmlns:a='http://schemas.android.com/apk/res/android'><uses-permission a:name='android.permission.CAMERA'/><application a:usesCleartextTraffic='true'/></manifest>",
      },
    ];
    expect(androidProblems('staging', files)).toEqual([
      'staging: android/app/src/main/AndroidManifest.xml names a network security config',
      'staging: android/app/src/main/res/xml/policy.xml permits cleartext',
      'staging: android/app/src/release/AndroidManifest.xml does not set android:usesCleartextTraffic="false"',
      'staging: android/app/src/release/AndroidManifest.xml asks for android.permission.CAMERA, which 08 §16.2 does not list',
    ]);
  });

  it('ignores a commented-out element and refuses a file that is not well-formed XML (fail closed)', () => {
    const ok = manifest('android:usesCleartextTraffic="false"');
    const commented = {
      ...ok,
      text: ok.text.replace(
        '<application',
        '<!-- <application android:usesCleartextTraffic="true"/> -->\n  <application',
      ),
    };
    expect(androidProblems('staging', [commented])).toEqual([]);
    expect(
      androidProblems('staging', [
        { path: 'android/app/src/main/AndroidManifest.xml', text: '<manifest><application' },
      ]),
    ).toEqual(['staging: android/app/src/main/AndroidManifest.xml is not well-formed XML']);
  });

  it('reads uses-permission-sdk-m and the qualified res/xml folders, and refuses an unknown source set (review round 1)', () => {
    const main = manifest('android:usesCleartextTraffic="false"');
    const files = [
      {
        ...main,
        text: main.text.replace(
          '<application',
          '<uses-permission-sdk-m android:name="android.permission.CAMERA"/>\n  <application',
        ),
      },
      {
        path: 'android/app/src/main/res/xml-v24/nsc.xml',
        text: '<network-security-config><base-config cleartextTrafficPermitted="true"/></network-security-config>',
      },
      { path: 'android/app/src/staging/AndroidManifest.xml', text: '<manifest/>' },
      {
        path: 'android/app/src/debugOptimized/AndroidManifest.xml',
        text: '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:usesCleartextTraffic="true"/></manifest>',
      },
    ];
    expect(androidProblems('production', files)).toEqual([
      'production: android/app/src/main/AndroidManifest.xml asks for android.permission.CAMERA, which 08 §16.2 does not list',
      'production: android/app/src/main/res/xml-v24/nsc.xml permits cleartext',
      'production: android/app/src/staging/AndroidManifest.xml is in a source set native-guard does not know (main and release ship; debug and debugOptimized serve development builds)',
    ]);
  });

  it('refuses a profile with no main manifest at all (fail closed)', () => {
    expect(androidProblems('staging', [])).toEqual([
      'staging: no android/app/src/main/AndroidManifest.xml was generated',
    ]);
  });
});

// B04d: the manifest Gradle merges from the app and every library (processReleaseMainManifest), which is
// what the release APK ships. A library adds its permissions there, where the source-set check never looks.
const merged = (
  permissions: string,
  application = 'android:usesCleartextTraffic="false"',
  components = '',
  backup = 'android:allowBackup="false"',
) =>
  `<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="app.cousj.staging">
  <uses-permission android:name="android.permission.INTERNET" />
  <permission android:name="app.cousj.staging.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION" android:protectionLevel="signature" />
  <uses-permission android:name="app.cousj.staging.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION" />
  ${permissions}
  <application android:name=".MainApplication" ${backup} ${application}>${components}</application>
</manifest>`;
const REFERRER =
  '<uses-permission android:name="com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE" />';

describe('mergedManifestProblems: the Gradle-merged release manifest (B04d; 08 §16.2)', () => {
  it("accepts 08 §16.2's permissions and the app's own signature-level permission", () => {
    expect(mergedManifestProblems('staging', merged(''))).toEqual([]);
  });

  it("refuses a permission a library's manifest adds, which the source-set check misses", () => {
    expect(androidProblems('staging', [manifest('android:usesCleartextTraffic="false"')])).toEqual(
      [],
    );
    expect(mergedManifestProblems('staging', merged(REFERRER))).toEqual([
      'staging: the merged release manifest asks for com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE, which 08 §16.2 does not list',
    ]);
  });

  it("allows only the app's own permissions that are signature-level", () => {
    const normal = merged(
      `<permission android:name="app.cousj.staging.SHARED" android:protectionLevel="normal" />
  <uses-permission android:name="app.cousj.staging.SHARED" />
  <uses-permission android:name="app.cousj.other.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION" />`,
    );
    expect(mergedManifestProblems('staging', normal)).toEqual([
      'staging: the merged release manifest asks for app.cousj.staging.SHARED, which 08 §16.2 does not list',
      'staging: the merged release manifest asks for app.cousj.other.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION, which 08 §16.2 does not list',
    ]);
  });

  it('refuses cleartext and a network security config that a library brings in', () => {
    expect(mergedManifestProblems('production', merged('', ''))).toEqual([
      'production: the merged release manifest does not set android:usesCleartextTraffic="false"',
    ]);
    expect(
      mergedManifestProblems(
        'production',
        merged(
          '',
          'android:usesCleartextTraffic="false" android:networkSecurityConfig="@xml/lib_config"',
        ),
      ),
    ).toEqual(['production: the merged release manifest names a network security config']);
  });

  it('fails closed on a missing or malformed merged manifest', () => {
    expect(mergedManifestProblems('staging', null)).toEqual([
      'staging: Gradle produced no merged release manifest',
    ]);
    expect(mergedManifestProblems('staging', '<manifest')).toEqual([
      'staging: the merged release manifest is not well-formed XML',
    ]);
  });
});

// PT-MOB-04 and -06 (B50; 08 §25.4): what a library adds at the merge can open the app to other apps.
const launcher =
  '<activity android:name="app.cousj.staging.MainActivity" android:exported="true" />';
const receiver = (name: string, permission: string) =>
  `<receiver android:name="${name}" android:exported="true"${permission === '' ? '' : ` android:permission="${permission}"`} />`;
const FIREBASE = 'com.google.firebase.iid.FirebaseInstanceIdReceiver';
const C2DM = 'com.google.android.c2dm.permission.SEND';
const PROFILE = 'androidx.profileinstaller.ProfileInstallReceiver';
const withComponents = (components: string) =>
  mergedManifestProblems('staging', merged('', 'android:usesCleartextTraffic="false"', components));

describe('mergedManifestProblems: exported components and backup (PT-MOB-04, PT-MOB-06)', () => {
  it('accepts the launcher and the two receivers only the system may call', () => {
    expect(
      withComponents(
        launcher +
          receiver(FIREBASE, C2DM) +
          receiver(PROFILE, 'android.permission.DUMP') +
          '<service android:name="com.lib.Quiet" android:exported="false" />',
      ),
    ).toEqual([]);
  });

  it.each([
    [
      'an activity',
      '<activity android:name="com.lib.Open" android:exported="true" />',
      'com.lib.Open',
    ],
    [
      'a service',
      '<service android:name="com.lib.Sync" android:exported="true" />',
      'com.lib.Sync',
    ],
    [
      'a provider',
      '<provider android:name="com.lib.Files" android:exported="true" />',
      'com.lib.Files',
    ],
    [
      'an alias',
      '<activity-alias android:name="com.lib.Alias" android:exported="true" />',
      'com.lib.Alias',
    ],
    [
      'a component that only an intent filter opens',
      '<receiver android:name="com.lib.Boot"><intent-filter /></receiver>',
      'com.lib.Boot',
    ],
    ['an allowed receiver without its permission', receiver(FIREBASE, ''), FIREBASE],
    ['an allowed receiver with another permission', receiver(PROFILE, C2DM), PROFILE],
    [
      'an export written in capitals',
      '<service android:name="com.lib.Loud" android:exported="TRUE" />',
      'com.lib.Loud',
    ],
    [
      'an export left to a resource',
      '<service android:name="com.lib.Ref" android:exported="@bool/open" />',
      'com.lib.Ref',
    ],
  ])('refuses %s that a library exports', (_what, component, name) => {
    expect(withComponents(launcher + component)).toEqual([
      `staging: the merged release manifest exports ${name} to other apps, which PT-MOB-04 does not list`,
    ]);
  });

  it("refuses a permission the merge declares in another package's name", () => {
    const declared = merged(
      `<permission android:name="${C2DM}" android:protectionLevel="normal" />`,
      'android:usesCleartextTraffic="false"',
      launcher + receiver(FIREBASE, C2DM),
    );
    expect(mergedManifestProblems('staging', declared)).toEqual([
      `staging: the merged release manifest declares ${C2DM}, a permission outside the app's own name`,
    ]);
  });

  it.each([['android:allowBackup="true"'], ['']])(
    'refuses a merge that leaves Android backup on (%s)',
    (backup) => {
      expect(
        mergedManifestProblems(
          'production',
          merged('', 'android:usesCleartextTraffic="false"', '', backup),
        ),
      ).toEqual([
        'production: the merged release manifest does not set android:allowBackup="false"',
      ]);
    },
  );
});

// B25: what expo-notifications brings into the merged manifest (its own manifest, firebase-messaging's and
// ShortcutBadger's), and what 08 §16.2 allows of it (amended Wed 9 Dec 2026: the student's yes, via the
// Orchestrator's chat): the prompt and Firebase's three, never the boot start or a launcher's badge.
const PUSH_ALLOWED = [
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.WAKE_LOCK',
  'android.permission.ACCESS_NETWORK_STATE',
  'com.google.android.c2dm.permission.RECEIVE',
];
const uses = (name: string) => `<uses-permission android:name="${name}" />`;

describe('mergedManifestProblems: the push permissions (B25; 08 §16.2, amended Wed 9 Dec 2026)', () => {
  it("accepts the notification prompt and Firebase Cloud Messaging's three permissions", () => {
    expect(mergedManifestProblems('staging', merged(PUSH_ALLOWED.map(uses).join('\n  ')))).toEqual(
      [],
    );
  });

  it("still refuses the boot start and every launcher's badge permission", () => {
    const refused = ['android.permission.RECEIVE_BOOT_COMPLETED', ...BADGE_PERMISSIONS];
    expect(mergedManifestProblems('production', merged(refused.map(uses).join('\n  ')))).toEqual(
      refused.map(
        (name) =>
          `production: the merged release manifest asks for ${name}, which 08 §16.2 does not list`,
      ),
    );
  });
});

describe('iosTarget: the iOS project file decides which Info.plist is checked (review round 2)', () => {
  // the shape of Expo SDK 57's template (expo-template-bare-minimum): one application target
  const target = (name: string, plist: string) =>
    `${name} /* ${name} */ = {\n\t\t\tisa = PBXNativeTarget;\n\t\t\tproductType = "com.apple.product-type.application";\n\t\t};\n\t\t\t\tINFOPLIST_FILE = ${plist};\n\t\t\t\tINFOPLIST_FILE = ${plist};\n`;

  it('takes the one target and the Info.plist it names', () => {
    expect(iosTarget(target('CoUSJ', 'CoUSJ/Info.plist'))).toEqual({
      infoPlist: 'CoUSJ/Info.plist',
      problems: [],
    });
  });

  it('refuses a second target, wherever its Info.plist sits, and a project that names none', () => {
    const two = target('CoUSJ', 'CoUSJ/Info.plist') + target('Share', 'CoUSJ/Share/Info.plist');
    expect(iosTarget(two).problems).toEqual([
      'the iOS project has 2 native targets (CoUSJ/Info.plist, CoUSJ/Share/Info.plist): native-guard checks one',
    ]);
    expect(iosTarget('isa = PBXNativeTarget;').problems).toEqual([
      'the iOS project names no Info.plist (INFOPLIST_FILE)',
    ]);
  });
});

describe('nativeFiles: what checkRepo hands to androidProblems (review round 1)', () => {
  it('takes every manifest and every res/xml file of every source set, and nothing else', () => {
    const root = mkdtempSync(join(tmpdir(), 'native-'));
    try {
      const files = [
        'android/app/src/main/AndroidManifest.xml',
        'android/app/src/release/AndroidManifest.xml',
        'android/app/src/debug/AndroidManifest.xml',
        'android/app/src/staging/AndroidManifest.xml',
        'android/app/src/main/res/xml/a.xml',
        'android/app/src/main/res/xml-v24/b.xml',
        'android/app/src/main/res/values/strings.xml',
        'android/app/build.gradle',
      ];
      for (const file of files) {
        mkdirSync(dirname(join(root, file)), { recursive: true });
        writeFileSync(join(root, file), '<x/>');
      }
      expect(
        nativeFiles(root)
          .map((file) => file.path)
          .sort(),
      ).toEqual(files.slice(0, 6).sort());
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

const plist = (ats: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleName</key><string>CoUSJ</string>${ats}</dict></plist>`;
const privacy = `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>NSPrivacyTracking</key><false/><key>NSPrivacyAccessedAPITypes</key><array><dict><key>NSPrivacyAccessedAPIType</key><string>NSPrivacyAccessedAPICategoryUserDefaults</string><key>NSPrivacyAccessedAPITypeReasons</key><array><string>CA92.1</string></array></dict></array></dict></plist>`;

describe('iosProblems: the generated Info.plist and privacy manifest', () => {
  it('accepts strict transport security and a privacy manifest that does not track', () => {
    expect(
      iosProblems(
        'staging',
        plist(
          '<key>NSAppTransportSecurity</key><dict><key>NSAllowsArbitraryLoads</key><false/></dict>',
        ),
        privacy,
      ),
    ).toEqual([]);
  });

  it('refuses arbitrary loads, local networking or an exception domain', () => {
    expect(
      iosProblems(
        'production',
        plist(
          '<key>NSAppTransportSecurity</key><dict><key>NSAllowsArbitraryLoads</key><true/><key>NSExceptionDomains</key><dict><key>localhost</key><dict/></dict></dict>',
        ),
        privacy,
      ),
    ).toEqual([
      'production: Info.plist NSAppTransportSecurity.NSAllowsArbitraryLoads allows cleartext HTTP',
      'production: Info.plist NSAppTransportSecurity.NSExceptionDomains allows cleartext HTTP',
    ]);
  });

  it('refuses each App Transport Security loosening key on its own (review round 1)', () => {
    for (const key of [
      'NSAllowsArbitraryLoads',
      'NSAllowsArbitraryLoadsForMedia',
      'NSAllowsArbitraryLoadsInWebContent',
      'NSAllowsLocalNetworking',
    ]) {
      expect(
        iosProblems(
          'staging',
          plist(`<key>NSAppTransportSecurity</key><dict><key>${key}</key><true/></dict>`),
          privacy,
        ),
      ).toEqual([`staging: Info.plist NSAppTransportSecurity.${key} allows cleartext HTTP`]);
    }
  });

  it('refuses tracking in any form: the tracking prompt, a tracking domain, a data type not marked as not tracking (review round 1)', () => {
    const tracked = privacy.replace(
      '<key>NSPrivacyAccessedAPITypes</key>',
      '<key>NSPrivacyTrackingDomains</key><array><string>ads.example.test</string></array><key>NSPrivacyCollectedDataTypes</key><array><dict><key>NSPrivacyCollectedDataType</key><string>NSPrivacyCollectedDataTypePreciseLocation</string><key>NSPrivacyCollectedDataTypeTracking</key><true/></dict><dict><key>NSPrivacyCollectedDataType</key><string>NSPrivacyCollectedDataTypeName</string><key>NSPrivacyCollectedDataTypeTracking</key><false/></dict></array><key>NSPrivacyAccessedAPITypes</key>',
    );
    expect(
      iosProblems(
        'staging',
        plist('<key>NSUserTrackingUsageDescription</key><string>Ads</string>'),
        tracked,
      ),
    ).toEqual([
      'staging: Info.plist asks for App Tracking Transparency (NSUserTrackingUsageDescription)',
      'staging: PrivacyInfo.xcprivacy lists tracking domains',
      'staging: PrivacyInfo.xcprivacy does not mark NSPrivacyCollectedDataTypePreciseLocation as not used for tracking',
    ]);
  });

  it('refuses any background mode, background push and location included (08 L-2; B25 round 2)', () => {
    for (const modes of [['remote-notification'], ['location'], ['fetch', 'processing']]) {
      const info = plist(
        `<key>UIBackgroundModes</key><array>${modes.map((mode) => `<string>${mode}</string>`).join('')}</array>`,
      );
      expect(iosProblems('production', info, privacy).join('\n'), modes.join()).toContain(
        'UIBackgroundModes',
      );
    }
    expect(
      iosProblems(
        'production',
        plist('<key>UIBackgroundModes</key><string>remote-notification</string>'),
        privacy,
      ).join('\n'),
    ).toContain('UIBackgroundModes is not a list');
    expect(
      iosProblems('production', plist('<key>UIBackgroundModes</key><array></array>'), privacy),
    ).toEqual([]);
  });

  it('refuses a missing privacy manifest, or one that tracks', () => {
    expect(iosProblems('staging', plist(''), null)).toEqual([
      'staging: no PrivacyInfo.xcprivacy was generated (05 §18.2)',
    ]);
    expect(
      iosProblems(
        'staging',
        plist(''),
        privacy.replace(
          '<key>NSPrivacyTracking</key><false/>',
          '<key>NSPrivacyTracking</key><true/>',
        ),
      ),
    ).toEqual(['staging: PrivacyInfo.xcprivacy declares tracking']);
  });
});

describe('the app as it stands (expo prebuild, staging and production)', () => {
  it('generates clean native files', () => {
    const report = checkRepo();
    expect(report.problems).toEqual([]);
    // iOS prebuild runs only on macOS and Linux (CI); Windows checks Android only, and says so.
    expect(report.skipped).toEqual(process.platform === 'win32' ? ['ios'] : []);
  }, 600_000);
});

describe('the iOS declarations in app.config.ts (05 §18.2; research 13; ADR 0006)', () => {
  it('declares the Required Reason APIs of the linked packages, no tracking, and the collected data types', () => {
    const config = introspect('production') as {
      ios?: {
        privacyManifests?: {
          NSPrivacyTracking?: boolean;
          NSPrivacyCollectedDataTypes?: unknown[];
          NSPrivacyAccessedAPITypes?: {
            NSPrivacyAccessedAPIType: string;
            NSPrivacyAccessedAPITypeReasons: string[];
          }[];
        };
        config?: { usesNonExemptEncryption?: boolean };
      };
    };
    const manifest = config.ios?.privacyManifests;
    expect(manifest?.NSPrivacyTracking).toBe(false);
    // ADR 0006: the types of ios-data-types.ts (ios-data-types.test.ts ties them to the data inventory), each
    // linked to the member for making the app work, never tracking; the push token is the DeviceID (B25).
    expect(manifest?.NSPrivacyCollectedDataTypes).toEqual(
      Object.keys(IOS_DATA_TYPES).map((type) => ({
        NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`,
        NSPrivacyCollectedDataTypeLinked: true,
        NSPrivacyCollectedDataTypeTracking: false,
        NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
      })),
    );
    expect(
      Object.fromEntries(
        (manifest?.NSPrivacyAccessedAPITypes ?? []).map((entry) => [
          entry.NSPrivacyAccessedAPIType,
          entry.NSPrivacyAccessedAPITypeReasons,
        ]),
      ),
    ).toEqual({
      NSPrivacyAccessedAPICategoryFileTimestamp: ['C617.1', '0A2A.1', '3B52.1'],
      NSPrivacyAccessedAPICategoryUserDefaults: ['CA92.1'],
      NSPrivacyAccessedAPICategorySystemBootTime: ['35F9.1'],
      NSPrivacyAccessedAPICategoryDiskSpace: ['E174.1', '85F4.1'],
    });
  }, 180_000);

  // B25 part 3, critical review round 2 (cross-checked): ADR 0014's push entitlement and "no background mode"
  // had no check. Apple's production push service in staging and production, its sandbox in development, no
  // other entitlement, and no background mode in any profile (08 L-2: foreground only).
  it('pushes through the production service in staging and production, the sandbox in development, with no background mode', () => {
    for (const [env, aps] of [
      ['development', 'development'],
      ['staging', 'production'],
      ['production', 'production'],
    ] as const) {
      const config = introspect(env) as {
        ios?: { entitlements?: Record<string, unknown> };
        _internal?: { modResults?: { ios?: { infoPlist?: Record<string, unknown> } } };
      };
      expect(config.ios?.entitlements, env).toEqual({ 'aps-environment': aps });
      expect(
        config._internal?.modResults?.ios?.infoPlist?.['UIBackgroundModes'],
        env,
      ).toBeUndefined();
    }
  }, 600_000);

  it('says the app uses no non-exempt encryption (ADR 0006)', () => {
    const config = introspect('production') as {
      ios?: { config?: { usesNonExemptEncryption?: boolean } };
    };
    expect(config.ios?.config?.usesNonExemptEncryption).toBe(false);
  }, 180_000);
});

// Tue 15 Dec 2026: the app is linked to the Expo project @cousj/cousj (owner cousj), so EAS builds from Actions find
// it. Neither value is a secret; the access token stays outside the repository.
describe('the Expo project link in app.config.ts (hand-over, 15 Dec 2026)', () => {
  it.each(['development', 'staging'])(
    '%s: owner cousj and the project id',
    (env) => {
      const config = introspect(env) as {
        owner?: string;
        extra?: { eas?: { projectId?: string } };
      };
      expect(config.owner).toBe('cousj');
      expect(config.extra?.eas?.projectId).toBe('4f07cd67-1253-4597-a119-b313c1df8ba3');
    },
    180_000,
  );
});

// B13c (prep): Android push needs the Firebase app's google-services.json in the build. It is not a secret, but the
// repository is public and the file names the student's Firebase project, so it stays out of git (.gitignore): EAS
// hands its path in the file variable GOOGLE_SERVICES_JSON, and a local build reads a path outside the repository.
// Only the two Android apps of cousj-nonprod (01 §10.3: app.cousj.dev, app.cousj.staging) take it; e2e sends no
// push, and production (lb.edu.usj.cousj) is never built by us.
describe('the Firebase file for Android push in app.config.ts (B13c)', () => {
  // A throwaway file with a fixture project id, made and removed around this block only (lane review).
  let dir = '';
  let file = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'b13c-'));
    file = join(dir, 'google-services.json');
    writeFileSync(file, JSON.stringify({ project_info: { project_id: 'fixture-project' } }));
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const googleServicesFile = (env: string, path: string | undefined): unknown => {
    const before = process.env['GOOGLE_SERVICES_JSON'];
    if (path === undefined) delete process.env['GOOGLE_SERVICES_JSON'];
    else process.env['GOOGLE_SERVICES_JSON'] = path;
    try {
      return (introspect(env) as { android?: { googleServicesFile?: unknown } }).android
        ?.googleServicesFile;
    } finally {
      if (before === undefined) delete process.env['GOOGLE_SERVICES_JSON'];
      else process.env['GOOGLE_SERVICES_JSON'] = before;
    }
  };

  it.each(['development', 'staging'])(
    '%s: takes the file EAS names in GOOGLE_SERVICES_JSON',
    (env) => {
      expect(googleServicesFile(env, file)).toBe(file);
    },
    180_000,
  );

  it.each(['e2e', 'production'])(
    '%s: never takes one, even when the variable is set',
    (env) => {
      expect(googleServicesFile(env, file)).toBeUndefined();
    },
    180_000,
  );

  it('staging without the variable: no file, so the build still configures (push then stays off)', () => {
    expect(googleServicesFile('staging', undefined)).toBeUndefined();
  }, 180_000);
});

describe('gradleMerge: the Gradle run behind the merged-manifest check (B04d)', () => {
  const dir = join('cache', 'staging');
  // Wed 16 Dec 2026 (B02a): repo.maven.apache.org answered 429 to the shared runners. Every run reads Maven Central
  // through Google's mirror (the init script) and waits longer between retries of a refused download: 5 tries,
  // 2, 4, 8 and 16 s apart, instead of Gradle's 3 tries, 1 and 2 s apart.
  const rateLimitArgs = [
    '--init-script',
    fileURLToPath(new URL('./gradle/maven-central-mirror.init.gradle', import.meta.url)),
    '-Dorg.gradle.internal.repository.max.tentatives=5',
    '-Dorg.gradle.internal.repository.initial.backoff=2000',
  ];

  it('runs the wrapper with the release manifest task and the profile in APP_ENV (Linux and macOS)', () => {
    const run = gradleMerge(dir, 'staging', 'linux', { ANDROID_HOME: '/sdk' });
    expect(run.command).toBe(join(dir, 'android', 'gradlew'));
    expect(run.args).toEqual([
      ':app:processReleaseMainManifest',
      '--quiet',
      '--console=plain',
      ...rateLimitArgs,
    ]);
    expect(run.cwd).toBe(join(dir, 'android'));
    expect(run.env).toMatchObject({ APP_ENV: 'staging', ANDROID_HOME: '/sdk' });
  });

  // Changed with the student's approval (B04d review): it expected cmd's bare '/s' with the path as its own
  // argument, which broke on a path with a space; every word is now quoted inside one verbatim line.
  it('runs gradlew.bat through cmd.exe by its full path on Windows, every word quoted', () => {
    const run = gradleMerge(dir, 'production', 'win32', { ANDROID_HOME: 'C:/sdk' });
    expect(run.command).toBe('cmd.exe');
    expect(run.args).toEqual(
      cmdArgs(join(dir, 'android', 'gradlew.bat'), [
        ':app:processReleaseMainManifest',
        '--quiet',
        '--console=plain',
        ...rateLimitArgs,
      ]),
    );
    expect(run.windowsVerbatimArguments).toBe(true);
  });

  it('falls back to the default SDK folder only when ANDROID_HOME is unset and the folder exists', () => {
    const local = { LOCALAPPDATA: 'C:/Users/x/AppData/Local' };
    const sdk = join(local.LOCALAPPDATA, 'Android', 'Sdk');
    expect(gradleMerge(dir, 'staging', 'win32', local, () => true).env['ANDROID_HOME']).toBe(sdk);
    expect(
      gradleMerge(dir, 'staging', 'win32', local, () => false).env['ANDROID_HOME'],
    ).toBeUndefined();
  });
});

describe('pinGradle: the wrapper checks the Gradle download against its published SHA-256 (B04d review)', () => {
  const wrapper = [
    'distributionBase=GRADLE_USER_HOME',
    'distributionUrl=https\\://services.gradle.org/distributions/gradle-9.3.1-bin.zip',
    'validateDistributionUrl=true',
    '',
  ].join('\n');

  it('adds the pinned checksum to the wrapper of the expected version', () => {
    expect(pinGradle(wrapper)).toEqual({
      text: `${wrapper}distributionSha256Sum=${GRADLE.sha256}\n`,
      problems: [],
    });
  });

  it('refuses a wrapper for another Gradle version, so the pin is reviewed when Expo moves', () => {
    const other = wrapper.replace('9.3.1', '9.4.0');
    expect(pinGradle(other).problems).toEqual([
      `the Gradle wrapper asks for gradle-9.4.0-bin.zip; native-guard pins gradle-${GRADLE.version}-bin.zip (update GRADLE with the new release's published SHA-256)`,
    ]);
  });

  it('refuses a wrapper that already names another checksum', () => {
    expect(pinGradle(`${wrapper}distributionSha256Sum=${'0'.repeat(64)}\n`).problems).toEqual([
      'the Gradle wrapper already names a checksum that is not the pinned one',
    ]);
  });

  it('leaves a wrapper that already names the pinned checksum as it is', () => {
    const pinned = `${wrapper}distributionSha256Sum=${GRADLE.sha256}\n`;
    expect(pinGradle(pinned)).toEqual({ text: pinned, problems: [] });
  });

  // B04d review round 2: with no final newline, the checksum was joined onto the last property.
  it('starts the checksum on its own line when the wrapper has no final newline', () => {
    expect(pinGradle(wrapper.trimEnd())).toEqual({
      text: `${wrapper}distributionSha256Sum=${GRADLE.sha256}\n`,
      problems: [],
    });
  });

  it('refuses a wrapper whose last line continues onto the next (fail closed)', () => {
    expect(pinGradle(`${wrapper}zipStorePath=wrapper/dists\\\n`).problems).toEqual([
      "the Gradle wrapper's last line ends in a backslash, which would swallow the checksum line",
    ]);
  });

  it('refuses a wrapper with no distribution URL (fail closed)', () => {
    expect(pinGradle('distributionBase=GRADLE_USER_HOME\n').problems).toEqual([
      `the Gradle wrapper asks for ; native-guard pins gradle-${GRADLE.version}-bin.zip (update GRADLE with the new release's published SHA-256)`,
    ]);
  });
});

describe('mergedManifest: pin, run Gradle, read what it merged (B04d review)', () => {
  const copy = (properties: string): string => {
    const dir = mkdtempSync(join(tmpdir(), 'native-guard-merged-'));
    mkdirSync(join(dir, 'android', 'gradle', 'wrapper'), { recursive: true });
    writeFileSync(
      join(dir, 'android', 'gradle', 'wrapper', 'gradle-wrapper.properties'),
      properties,
    );
    return dir;
  };
  const properties = `distributionUrl=https\\://services.gradle.org/distributions/gradle-${GRADLE.version}-bin.zip\n`;

  it('pins the wrapper before Gradle runs, and returns the merged manifest', () => {
    const dir = copy(properties);
    try {
      const text = mergedManifest(dir, 'staging', (run) => {
        expect(
          readFileSync(join(run.cwd, 'gradle', 'wrapper', 'gradle-wrapper.properties'), 'utf8'),
        ).toContain(`distributionSha256Sum=${GRADLE.sha256}`);
        const out = join(
          dir,
          'android/app/build/intermediates/merged_manifest/release/processReleaseMainManifest',
        );
        mkdirSync(out, { recursive: true });
        writeFileSync(join(out, 'AndroidManifest.xml'), '<manifest/>');
        return { status: 0, stderr: '' };
      });
      expect(text).toBe('<manifest/>');
      expect(mergedManifest(dir, 'staging', () => ({ status: 0, stderr: '' }))).toBe('<manifest/>');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails closed: a wrapper it cannot pin, a failed merge, no merged manifest', () => {
    const dir = copy(properties.replace(GRADLE.version, '9.9.9'));
    const good = copy(properties);
    try {
      expect(() => mergedManifest(dir, 'staging', () => ({ status: 0, stderr: '' }))).toThrow(
        /native-guard pins gradle-/,
      );
      expect(() =>
        mergedManifest(good, 'production', () => ({ status: 1, stderr: 'boom' })),
      ).toThrow(/production manifest merge failed\nboom/);
      expect(mergedManifest(good, 'production', () => ({ status: 0, stderr: '' }))).toBeNull();
      // B04d review round 2: a wrapper that cannot start said "undefined" instead of why.
      const enoent = new Error('spawnSync gradlew ENOENT');
      expect(() =>
        mergedManifest(good, 'staging', () => ({ status: null, stderr: '', error: enoent })),
      ).toThrow(/staging manifest merge failed\nspawnSync gradlew ENOENT/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(good, { recursive: true, force: true });
    }
  });
});

// The student's answer of Tue 15 Dec 2026 (option A, PR #232): MapLibre's own manifest also asks for the
// network state, which its connectivity check reads, and the Wi-Fi state. The network state joins 08 §16.2's
// list; the Wi-Fi state is removed by app.config.ts and stays refused if a library brings it back.
describe('B14b: the network state MapLibre brings (08 §16.2, 15 Dec)', () => {
  it('accepts ACCESS_NETWORK_STATE in the merged release manifest', () => {
    expect(
      mergedManifestProblems(
        'production',
        merged('<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />'),
      ),
    ).toEqual([]);
  });

  it('refuses ACCESS_WIFI_STATE in the merged release manifest', () => {
    expect(
      mergedManifestProblems(
        'staging',
        merged('<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />'),
      ),
    ).toEqual([
      'staging: the merged release manifest asks for android.permission.ACCESS_WIFI_STATE, which 08 §16.2 does not list',
    ]);
  });
});

// Q8b (the student's answer of Wed 9 Dec 2026, relayed by the Orchestrator): MapLibre's own manifest asks for
// foreground location, fine and coarse, which 08 §16.2 lists ("requested just in time"); nothing else joins.
describe('B14b: the foreground location MapLibre brings (08 §16.2, Q8b)', () => {
  const location =
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />\n  <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />';

  it('accepts fine and coarse location in the merged release manifest and in the source sets', () => {
    expect(mergedManifestProblems('staging', merged(location))).toEqual([]);
    expect(
      androidProblems('production', [
        manifest('android:usesCleartextTraffic="false"', [
          'INTERNET',
          'ACCESS_FINE_LOCATION',
          'ACCESS_COARSE_LOCATION',
        ]),
      ]),
    ).toEqual([]);
  });

  it('still refuses background location and any other new permission beside them', () => {
    const extra = `${location}
  <uses-permission android:name="android.permission.ACCESS_BACKGROUND_LOCATION" />
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE_CAMERA" />
  <uses-permission android:name="android.permission.ACCESS_MEDIA_LOCATION" />
  <uses-permission android:name="android.permission.CAMERA" />`;
    expect(mergedManifestProblems('staging', merged(extra))).toEqual(
      [
        'ACCESS_BACKGROUND_LOCATION',
        'FOREGROUND_SERVICE_CAMERA',
        'ACCESS_MEDIA_LOCATION',
        'CAMERA',
      ].map(
        (p) =>
          `staging: the merged release manifest asks for android.permission.${p}, which 08 §16.2 does not list`,
      ),
    );
  });

  // The student's answer of Thu 17 Dec 2026 (live car sharing): exactly these two foreground-service permissions.
  it('accepts the foreground service and its location type in the merged manifest, and nothing beside them', () => {
    const fgs = `${location}
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />`;
    expect(mergedManifestProblems('staging', merged(fgs))).toEqual([]);
    expect(
      mergedManifestProblems(
        'staging',
        merged(`${fgs}
  <uses-permission android:name="android.permission.ACCESS_BACKGROUND_LOCATION" />`),
      ),
    ).toEqual([
      'staging: the merged release manifest asks for android.permission.ACCESS_BACKGROUND_LOCATION, which 08 §16.2 does not list',
    ]);
  });

  it('refuses an Info.plist that asks for location always or runs location in the background (08 L-2)', () => {
    const info = plist(
      '<key>NSLocationWhenInUseUsageDescription</key><string>x</string>' +
        '<key>NSLocationAlwaysAndWhenInUseUsageDescription</key><string>x</string>' +
        '<key>NSLocationAlwaysUsageDescription</key><string>x</string>' +
        '<key>UIBackgroundModes</key><array><string>remote-notification</string><string>location</string></array>',
    );
    expect(iosProblems('production', info, privacy)).toEqual([
      'production: Info.plist asks for location always (NSLocationAlwaysAndWhenInUseUsageDescription), not only in use (08 L-2)',
      'production: Info.plist asks for location always (NSLocationAlwaysUsageDescription), not only in use (08 L-2)',
      'production: Info.plist runs location in the background (UIBackgroundModes location; 08 L-2)',
      'production: Info.plist UIBackgroundModes asks to run in the background (remote-notification)',
    ]);
  });

  // B25 (08 L-2, foreground only): no other background mode is accepted beside location in use either.
  it('accepts location in use only, with no background mode', () => {
    const info = plist(
      '<key>NSLocationWhenInUseUsageDescription</key><string>x</string>' +
        '<key>UIBackgroundModes</key><array></array>',
    );
    expect(iosProblems('production', info, privacy)).toEqual([]);
    expect(
      iosProblems(
        'production',
        plist(
          '<key>NSLocationWhenInUseUsageDescription</key><string>x</string>' +
            '<key>UIBackgroundModes</key><array><string>remote-notification</string></array>',
        ),
        privacy,
      ),
    ).toEqual([
      'production: Info.plist UIBackgroundModes asks to run in the background (remote-notification)',
    ]);
  });
});

// Wed 16 Dec 2026 (B02a): HTTP 429 from repo.maven.apache.org failed native-guard in static on the merge queue.
// The init script's behaviour was proven with Gradle 9.3.1 on a scratch build (the pull request has the runs); these
// tests keep its wiring: the mirror, the fallback and every repository list it reaches.
describe('the Maven Central mirror init script (B02a)', () => {
  const path = fileURLToPath(new URL('./gradle/maven-central-mirror.init.gradle', import.meta.url));
  const script = existsSync(path) ? readFileSync(path, 'utf8') : '';

  it("reads Maven Central from Google's mirror, over https", () => {
    expect(script).toContain(
      "final String MIRROR = 'https://maven-central.storage-download.googleapis.com/maven2/'",
    );
  });

  it('moves only the https Maven Central repositories to it, by host', () => {
    expect(script).toContain(
      "final Set<String> CENTRAL_HOSTS = ['repo.maven.apache.org', 'repo1.maven.org'] as Set",
    );
    expect(script).toContain(
      "if (central == null || central.scheme != 'https' || !CENTRAL_HOSTS.contains(central.host)) return",
    );
  });

  // Review round 1: an unfiltered fallback to the real Maven Central served a group the build's content filter kept
  // off Maven Central (a scratch build with excludeGroup). Only the URL changes: same object, place and filters.
  it('adds, removes and moves no repository: it only sets the URL of a Maven Central one', () => {
    expect(script).not.toMatch(
      /\.(maven|mavenCentral|google|gradlePluginPortal|ivy|flatDir)\s*[({]/,
    );
    expect(script).not.toMatch(/\b(add|addFirst|addLast|remove|removeAll|clear)\s*\(/);
    expect(script.match(/repository\.url = /g)).toEqual(['repository.url = ']);
    expect(script).toContain('repository.url = MIRROR');
  });

  it("covers the settings' lists and each project's lists", () => {
    for (const list of [
      'settings.buildscript.repositories',
      'settings.pluginManagement.repositories',
      'settings.dependencyResolutionManagement.repositories',
      'project.buildscript.repositories',
      'project.repositories',
    ]) {
      expect(script).toContain(`mirrorCentral(${list})`);
    }
  });

  it('adds no http URL and no other host', () => {
    const urls = script.match(/https?:\/\/[^\s'"]+/g) ?? [];
    expect(urls).toEqual(['https://maven-central.storage-download.googleapis.com/maven2/']);
  });
});
