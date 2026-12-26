// Jest's setup for every app test (jest.config.js `setupFiles`). The root layout reads the build's values at
// boot (B08b, lib/build-env.ts) and shows M01's problem state when they are bad, and a Jest run has no
// build: so every test that renders the root layout gets a good development build, with fictitious values
// (the local stack's sslip.io host and a zero publishable key). A test of the problem state overrides this
// with its own `jest.mock('../lib/build-env', ...)` (router.test.tsx), and lib/build-env.test.ts unmocks the
// module to test the real reader.
import type { BuildEnv } from '../lib/build-env';

jest.mock('../lib/build-env', () => {
  const good: BuildEnv = {
    ok: true,
    appEnv: 'development',
    env: {
      supabaseUrl: 'http://api.127.0.0.1.sslip.io:54321',
      supabasePublishableKey: 'sb_publishable_0000000000000000',
      idpEndSessionUrl: undefined,
    },
  };
  return { readBuildEnv: () => good };
});

// MapLibre ships untranspiled ES modules: a test that only imports the trip feature's index (which holds M36's
// map screen) gets these stubs; a map screen's own test mocks the library itself (PinPickerScreen.test.tsx).
jest.mock('@maplibre/maplibre-react-native', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const stub = () => createElement(View);
  return {
    Map: stub,
    Camera: stub,
    UserLocation: stub,
    GeoJSONSource: stub,
    Images: stub,
    Layer: stub,
    LocationManager: { requestPermissions: jest.fn() },
  };
});

// No font file loads in Jest: the brand headlines stay in the phone's font, as before the file has loaded
// (theme/brand-font.ts). Its own test sets the other answers.
jest.mock('expo-font', () => ({
  ...jest.requireActual<typeof import('expo-font')>('expo-font'),
  useFonts: jest.fn(() => [false, null]),
}));

// React Native Testing Library's waits (`waitFor`, `findBy*`) give up after 1 s by default, which a stalled CI
// runner passes (PR 841, 24 Dec); 5 s, inside the 30 s a test may take. A wait ends as soon as it holds, and one
// that never holds still fails. From the `pure` entry: the main one registers clean-up hooks, which need the
// framework that is not there yet.
jest
  .requireActual<typeof import('@testing-library/react-native/pure')>(
    '@testing-library/react-native/pure',
  )
  .configure({ asyncUtilTimeout: 5_000 });
