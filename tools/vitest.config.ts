// Vitest for tools/. In GitHub Actions it also writes a JUnit report for the unit job's artefact (design
// 09 §5.2) and keeps Vitest's annotations, which a reporters list would otherwise turn off. `pnpm test`
// runs with --coverage and fails below 90 % of lines or branches (09 §4.12, B02c); the launchers alone may
// be left out, by the marker that tools/checks/coverage-markers.test.ts polices. The *.int.test.ts files need
// the running local stack and run apart, through their own configs (vitest.idp.config.ts, B07).
import { configDefaults, defineConfig } from 'vitest/config';

const ci = process.env['GITHUB_ACTIONS'] === 'true';

export default defineConfig({
  test: {
    setupFiles: ['./vitest.git-env.setup.ts'],
    exclude: [...configDefaults.exclude, '**/*.int.test.ts'],
    reporters: ci ? ['default', 'github-actions', 'junit'] : ['default'],
    outputFile: { junit: '../junit/tools.xml' },
    coverage: {
      provider: 'v8',
      include: ['**/*.ts'],
      exclude: ['**/*.test.ts', 'vitest*.config.ts'],
      reporter: ['text-summary'],
      reportsDirectory: '../coverage/tools',
      thresholds: { lines: 90, branches: 90 },
    },
  },
});
