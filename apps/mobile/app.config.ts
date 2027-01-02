// One configuration for the four build profiles, driven by APP_ENV (design 05 §18.2, 01 §7.3). Only the
// plugins of the packages installed so far: the rest join with their steps; the map came with B14b and
// notifications with B25. No over-the-air updates in any profile.
import { execFileSync } from 'node:child_process';
import type { ConfigContext, ExpoConfig } from 'expo/config';
import { z } from 'zod';

const ENV = z.enum(['development', 'e2e', 'staging', 'production']).parse(process.env.APP_ENV);

// The builds that record the links the app opens instead of opening them (lib/open-link.ts; flow day-02): the e2e
// profile, and the Android e2e run's own development build (android-e2e.yml sets COUSJ_E2E_BUILD for it). Never a
// staging or production build, whatever that variable says.
const E2E_BUILD = ENV === 'e2e' || (ENV === 'development' && process.env.COUSJ_E2E_BUILD === '1');

const EAS_PROJECT_ID = '4f07cd67-1253-4597-a119-b313c1df8ba3';

// B13c: Android push needs the Firebase app's google-services.json (01 §10.3: cousj-nonprod's app.cousj.dev and
// app.cousj.staging). It stays out of git (.gitignore; the repository is public): EAS hands its path in the file
// variable GOOGLE_SERVICES_JSON, a local build a path outside the repository. Without it the build still
// configures, and push registration then fails quietly (lib/push.ts: no_token). e2e sends no push, and production is
// USJ's to build.
const googleServicesJson: unknown = process.env.GOOGLE_SERVICES_JSON; // typed `any` by expo-modules-core
const GOOGLE_SERVICES_FILE =
  (ENV === 'development' || ENV === 'staging') &&
  typeof googleServicesJson === 'string' &&
  googleServicesJson !== ''
    ? googleServicesJson
    : undefined;

// lb.edu.usj.cousj is USJ's, built only in USJ's store accounts (01 §7.3).
const ID = {
  development: 'app.cousj.dev',
  e2e: 'app.cousj.dev',
  staging: 'app.cousj.staging',
  production: 'lb.edu.usj.cousj',
}[ENV];

// The U3 icon and the splash (07 §7.2, §7.3; S0-147): PNGs made by `pnpm brand:build` from the SVG redraws in
// assets/brand/src. Staging and e2e builds carry the TEST ribbon; development also has a grey tile.
const BRAND = './assets/brand/';
const ICON = `${BRAND}icon/${{ development: 'development', e2e: 'test', staging: 'test', production: 'production' }[ENV]}/`;
// color.ref.neutral.90 behind the development icon, color.ref.neutral.100 otherwise (tools/brand/brand.ts)
const ICON_BACKGROUND = ENV === 'development' ? '#E3E1EC' : '#FFFFFF';

/** The commit the build is made from, for the About stub (M66b). */
function commit(): string | null {
  const fromCi: unknown = process.env.GIT_COMMIT; // expo-modules-core types env values as `any`
  if (typeof fromCi === 'string' && fromCi !== '') return fromCi.slice(0, 7);
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: {
    development: 'CoUSJ Dev',
    e2e: 'CoUSJ E2E',
    staging: 'CoUSJ Staging',
    production: 'CoUSJ',
  }[ENV],
  slug: 'cousj',
  // The Expo project @cousj/cousj, so EAS builds from GitHub Actions find it. Neither value is a secret.
  owner: 'cousj',
  scheme: {
    development: 'cousj-dev',
    e2e: 'cousj-dev',
    staging: 'cousj-staging',
    production: 'cousj',
  }[ENV],
  version: '1.0.0',
  orientation: 'default',
  userInterfaceStyle: 'light',
  icon: `${ICON}ios-light.png`,
  ios: {
    bundleIdentifier: ID,
    icon: {
      light: `${ICON}ios-light.png`,
      dark: `${ICON}ios-dark.png`,
      tinted: `${ICON}ios-tinted.png`,
    },
    supportsTablet: false,
    // Location while the app is in use only (05 §10.1's string; Q8b; 08 §16.2, L-2): no "always" key and no
    // background mode, which native-guard refuses.
    infoPlist: {
      NSLocationWhenInUseUsageDescription:
        'CoUSJ uses your location only when you ask it to place a pickup or departure point, and, when you drive, to share your position with your booked passengers during the trip.',
    },
    // HTTPS and the Keychain are the operating system's own encryption (ADR 0006).
    config: { usesNonExemptEncryption: false },
    // The Required Reason APIs of the linked packages: Apple does not read the manifests that Expo's
    // statically linked pods carry, so the app declares their union (research 13; ADR 0006). Data types are
    // added step by step, in the PR of the feature that collects them; no tracking, ever.
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      // Which columns of docs/data-inventory.yaml each type stands for: tools/checks/ios-data-types.ts, whose test
      // fails when the two drift. All linked to the member, to make the app work; never tracking.
      NSPrivacyCollectedDataTypes: [
        'Name',
        'EmailAddress',
        'UserID',
        'DeviceID',
        'PreciseLocation',
        'EmailsOrTextMessages',
        'OtherUserContent',
        'OtherDataTypes',
      ].map((type) => ({
        NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`,
        NSPrivacyCollectedDataTypeLinked: true,
        NSPrivacyCollectedDataTypeTracking: false,
        NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
      })),
      NSPrivacyAccessedAPITypes: [
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp',
          NSPrivacyAccessedAPITypeReasons: ['C617.1', '0A2A.1', '3B52.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults',
          NSPrivacyAccessedAPITypeReasons: ['CA92.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime',
          NSPrivacyAccessedAPITypeReasons: ['35F9.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace',
          NSPrivacyAccessedAPITypeReasons: ['E174.1', '85F4.1'],
        },
      ],
    },
  },
  android: {
    package: ID,
    ...(GOOGLE_SERVICES_FILE === undefined ? {} : { googleServicesFile: GOOGLE_SERVICES_FILE }),
    adaptiveIcon: {
      foregroundImage: `${ICON}android-foreground.png`,
      monochromeImage: `${ICON}android-monochrome.png`,
      backgroundColor: ICON_BACKGROUND,
    },
    allowBackup: false,
    // No permission until a step needs one (location, notifications, camera come with their steps).
    permissions: [],
    // Foreground location only, ever (08 L-2); and none of the permissions Expo's template adds, which
    // 08 §16.2 does not list (review round 1; cleartext-guard checks the list).
    blockedPermissions: [
      'android.permission.ACCESS_BACKGROUND_LOCATION',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.VIBRATE',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      // Google Play's install referrer (which link or ad led to an install), added by expo-application's
      // library; CoUSJ reads only the version and build from expo-application (B04d, native-guard's
      // merged-manifest check).
      'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
      // Added by expo-secure-store's library for its `requireAuthentication` option, which LargeSecureStore
      // never sets: the session key is guarded by the device lock alone (08 §5.7; B08a, native-guard).
      'android.permission.USE_BIOMETRIC',
      'android.permission.USE_FINGERPRINT',
      // Added by MapLibre's library with the network state it does need (08 §16.2, amended Tue 15 Dec 2026);
      // nothing in CoUSJ reads Wi-Fi details, so it is removed (the student's answer, option A).
      'android.permission.ACCESS_WIFI_STATE',
      // expo-notifications (B25; 08 §16.2, amended Wed 9 Dec 2026): its receiver restores scheduled local
      // notifications after a reboot, which CoUSJ never schedules (pushes come from the server); and
      // ShortcutBadger's launcher badge permissions (BADGE_PERMISSIONS in tools/checks/cleartext-guard.ts).
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'com.android.launcher.permission.READ_SETTINGS',
      'com.android.launcher.permission.WRITE_SETTINGS',
      'com.android.launcher.permission.INSTALL_SHORTCUT',
      'com.android.launcher.permission.UNINSTALL_SHORTCUT',
      'com.sec.android.provider.badge.permission.READ',
      'com.sec.android.provider.badge.permission.WRITE',
      'com.htc.launcher.permission.READ_SETTINGS',
      'com.htc.launcher.permission.UPDATE_SHORTCUT',
      'com.sonyericsson.home.permission.BROADCAST_BADGE',
      'com.sonymobile.home.permission.PROVIDER_INSERT_BADGE',
      'com.anddoes.launcher.permission.UPDATE_COUNT',
      'com.majeur.launcher.permission.UPDATE_BADGE',
      'com.huawei.android.launcher.permission.CHANGE_BADGE',
      'com.huawei.android.launcher.permission.READ_SETTINGS',
      'com.huawei.android.launcher.permission.WRITE_SETTINGS',
      'android.permission.READ_APP_BADGE',
      'com.oppo.launcher.permission.READ_SETTINGS',
      'com.oppo.launcher.permission.WRITE_SETTINGS',
      'me.everything.badger.permission.BADGE_COUNT_READ',
      'me.everything.badger.permission.BADGE_COUNT_WRITE',
    ],
  },
  updates: { enabled: false },
  plugins: [
    'expo-router',
    // Sign-in in the system browser (05 §1.3, §6.1; ADR 0008, amended B08b). With no props it changes
    // nothing native; listed as 05 §18.2 lists it.
    'expo-web-browser',
    // Dark clock and icons on the light pages, before the app's own StatusBar is mounted.
    ['expo-status-bar', { style: 'dark' }],
    [
      'expo-build-properties',
      { android: { minSdkVersion: 26 }, ios: { deploymentTarget: '16.4' } },
    ],
    // USJ's French colour logo alone, centred on white (07 §7.3, S0-57, S0-147).
    [
      'expo-splash-screen',
      {
        backgroundColor: '#FFFFFF',
        image: `${BRAND}splash-usj.png`,
        imageWidth: 170,
        resizeMode: 'contain',
      },
    ],
    // The profile photo (B58; 05 M45; ADR 0036): the system's photo picker only. No camera, no microphone and no
    // photo-library permission is declared or asked.
    [
      'expo-image-picker',
      { photosPermission: false, cameraPermission: false, microphonePermission: false },
    ],
    // MapLibre React Native 11.4.0 (ADR 0015): its library manifest brings foreground location, fine and
    // coarse (Q8b); its default location engine, no Google Play Services.
    '@maplibre/maplibre-react-native',
    // Push (B25; 05 §10.2; ADR 0014): the APNs entitlement, production for the builds a store or TestFlight
    // carries; no background remote notifications. Its Android permissions are trimmed above.
    [
      'expo-notifications',
      { mode: ENV === 'staging' || ENV === 'production' ? 'production' : 'development' },
    ],
    // The driver's live task (B38a; 04 §5.3, ADR 0019): foreground use only.
    [
      'expo-location',
      {
        // the iOS prompt text stays the one of ios.infoPlist above (05 §10.1); no motion purpose string is added
        motionUsagePermission: false,
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        // Foreground only (08 L-2): no UIBackgroundModes location, which native-guard refuses.
        isIosBackgroundLocationEnabled: false,
        isAndroidBackgroundLocationEnabled: false,
        // 04 §5.3: adds FOREGROUND_SERVICE and FOREGROUND_SERVICE_LOCATION, allowed by cleartext-guard (08 §16.2).
        isAndroidForegroundServiceEnabled: true,
      },
    ],
    // expo-task-manager's plugin adds the iOS `fetch` background mode; native-guard allows none (08 L-2).
    './plugins/without-background-fetch',
    './plugins/with-dark-nav-buttons',
    // Cleartext: the development build's LAN exception; none in any other profile (01 §5.2.4).
    ['./plugins/with-dev-cleartext', { development: ENV === 'development' }],
    // The development client's own link scheme, exp+cousj: a development server opens the app with it, and no
    // other profile runs the client, so no other profile registers it.
    ['expo-dev-client', { addGeneratedScheme: ENV === 'development' }],
    // The Android e2e run's build only (android-e2e.yml).
    ...(process.env.COUSJ_E2E_BUILD === '1' ? ['./plugins/without-dev-fab'] : []),
  ],
  extra: { appEnv: ENV, e2eBuild: E2E_BUILD, commit: commit(), eas: { projectId: EAS_PROJECT_ID } },
});
