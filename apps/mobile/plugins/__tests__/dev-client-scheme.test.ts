// expo-dev-client registers a second link scheme, exp+cousj, so a development server can open the app. Only the
// development build needs it: every other profile keeps to its own scheme (05 §18.2; 01 §7.3).
import type { ExpoConfig } from 'expo/config';

const PROFILES = ['development', 'e2e', 'staging', 'production'] as const;

function configFor(profile: string): ExpoConfig {
  const before = process.env.APP_ENV as string | undefined;
  process.env.APP_ENV = profile;
  try {
    let config: ExpoConfig | undefined;
    jest.isolateModules(() => {
      const { default: build } =
        jest.requireActual<typeof import('../../app.config')>('../../app.config');
      config = build({ config: {} } as never);
    });
    return config as ExpoConfig;
  } finally {
    process.env.APP_ENV = before;
  }
}

describe('the development client scheme (exp+cousj)', () => {
  it.each(PROFILES)('%s registers it only if it is the development build', (profile) => {
    const entry = configFor(profile).plugins?.find(
      (plugin) => Array.isArray(plugin) && plugin[0] === 'expo-dev-client',
    );
    expect(entry).toEqual(['expo-dev-client', { addGeneratedScheme: profile === 'development' }]);
  });
});
