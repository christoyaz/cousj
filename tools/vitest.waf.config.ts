// The WAF lane's own run (`pnpm waf:test`): it builds and starts infra/waf's containers, so it is not part of the
// unit or integration suites. The weekly job that runs it comes in a later part of B50a.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['waf/**/*.int.test.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 900_000,
  },
});
