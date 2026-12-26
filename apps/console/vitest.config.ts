// Vitest for the console (design 06 §13.2): React Testing Library in jsdom. In GitHub Actions it also writes
// the JUnit report of the unit job (design 09 §5.2). `pnpm test` runs it with --coverage and fails below
// 70 % of lines (09 §4.12).
import { configDefaults, defineConfig } from 'vitest/config';
import { ownStrings } from './src/console-strings.ts';

const ci = process.env['GITHUB_ACTIONS'] === 'true';

export default defineConfig({
  // The component tests run on the strings the build ships (src/console-strings.ts).
  plugins: [ownStrings()],
  test: {
    environment: 'jsdom',
    // Room for a few of the 4 s waits of src/test-setup.ts, so that a missing element fails with its own message.
    testTimeout: 20_000,
    setupFiles: ['src/test-setup.ts'],
    exclude: [...configDefaults.exclude, 'e2e/**', 'e2e-stack/**', 'e2e-shots/**'],
    reporters: ci ? ['default', 'github-actions', 'junit'] : ['default'],
    outputFile: { junit: '../../junit/console.xml' },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}', 'scripts/**/*.mjs'],
      exclude: ['**/*.test.{ts,tsx}', 'src/vite-env.d.ts'],
      reporter: ['text-summary'],
      reportsDirectory: '../../coverage/console',
      thresholds: { lines: 70 },
    },
  },
});
