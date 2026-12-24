// The Android e2e run's build only (android-e2e.yml sets COUSJ_E2E_BUILD): the dev client's floating developer
// button sits over the app's own controls (the chat's three dots, run 51538003716), so its manifest switch is
// off. The development build the student uses keeps the button.
import { AndroidConfig, type ConfigPlugin, withAndroidManifest } from 'expo/config-plugins';

const SWITCH = 'EXDevMenuShowFloatingActionButton';

interface Application {
  'meta-data'?: { $: { 'android:name': string; 'android:value'?: string } }[];
}

export function withoutFab<T extends Application>(application: T): T {
  const others = (application['meta-data'] ?? []).filter((m) => m.$['android:name'] !== SWITCH);
  return {
    ...application,
    'meta-data': [...others, { $: { 'android:name': SWITCH, 'android:value': 'false' } }],
  };
}

const withoutDevFab: ConfigPlugin = (config) =>
  withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    Object.assign(application, withoutFab(application));
    return mod;
  });

export default withoutDevFab;
