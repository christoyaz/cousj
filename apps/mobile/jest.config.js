// Jest for the app (design 05 §19.1): jest-expo and React Native Testing Library. In GitHub Actions it
// also writes a JUnit report for the unit job's artefact (09 §5.2), as tools/vitest.config.ts does.
// `pnpm test` runs with --coverage and fails below 90 % of the lines of src/lib (05 §19.1), and below 60 %
// of the lines of the components and the theme, src/ui and src/theme (09 §4.12; B05b).
const ci = process.env.GITHUB_ACTIONS === 'true';
// On the student's PC (neither GITHUB_ACTIONS nor CI set) two workers and a memory limit per worker keep a busy machine from running
// out of memory (#100). CI keeps 50 % of its runner's cores and no limit. maxWorkers lives here, not on the
// command line, because a command-line value would win over this file.
const local = !ci && !process.env.CI;

module.exports = {
  maxWorkers: local ? 2 : '50%',
  ...(local ? { workerIdleMemoryLimit: '1GB' } : {}),
  preset: 'jest-expo',
  testMatch: ['<rootDir>/**/*.test.{ts,tsx}'],
  // plist 5 (GHSA-rwwr-mcmf-whxp; xcode's simple-plist, loaded by the config-plugin tests) is ES modules only,
  // which Jest 29 cannot require: it joins the packages Babel transforms. The preset's own list, plus 'plist/'. It only loads there: simple-plist's
  // parse() and build() would not work under Jest (no default export after Babel); no test calls them.
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base|standard-navigation|plist/))',
    '/node_modules/react-native-reanimated/plugin/',
    '/node_modules/@react-native/babel-preset/',
  ],
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/android/', '<rootDir>/ios/'],
  // The first render of a suite loads React Native's preset and the coverage instrumentation: over 5 s on
  // CI's 2-core runner (B04b, run 39108689798). A wait, not a weaker assertion.
  testTimeout: 30_000,
  // A good build's values for the root layout's boot check (B08b): src/test/jest-setup.ts.
  setupFiles: ['<rootDir>/src/test/jest-setup.ts'],
  collectCoverageFrom: ['src/{lib,ui,theme}/**/*.{ts,tsx}', '!src/**/*.test.{ts,tsx}'],
  coverageReporters: ['text-summary'],
  coverageDirectory: '../../coverage/mobile',
  coverageThreshold: {
    './src/lib/': { lines: 90 },
    './src/ui/': { lines: 60 },
    './src/theme/': { lines: 60 },
  },
  reporters: ci
    ? [
        'default',
        'github-actions',
        ['jest-junit', { outputDirectory: '../../junit', outputName: 'mobile.xml' }],
      ]
    : ['default'],
};
