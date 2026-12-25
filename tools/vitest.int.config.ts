// Vitest for the integration suite against the running local stack (pnpm int:test; design 09 §4.4; B12):
// the Realtime topic harness first; B13a adds the push-token RPCs (tools/push); B23 the demo seed (tools/seed); B33 the races (tools/races); B45 the settings bounds (tools/db); B50 the attack tests (tools/pentest); B16c the staging checks (tools/staging). Personas sign in through Keycloak, so the stack and the realm must be up
// (`pnpm dev:up`, or the CI integration job's Keycloak step). One file at a time, as the idp suite runs.
import { defineConfig } from 'vitest/config';

const ci = process.env['GITHUB_ACTIONS'] === 'true';

export default defineConfig({
  test: {
    setupFiles: ['./vitest.git-env.setup.ts'],
    include: [
      'realtime/**/*.int.test.ts',
      'push/**/*.int.test.ts',
      'seed/**/*.int.test.ts',
      'races/**/*.int.test.ts',
      'db/**/*.int.test.ts',
      'pentest/**/*.int.test.ts',
      'staging/**/*.int.test.ts',
    ],
    // The sign-in allow-lists (tools/keycloak/auth-gucs.ts) and the Realtime tenant settings
    // (tools/realtime/tenant.ts), which a `supabase db reset` or a restart puts back to upstream's defaults.
    globalSetup: ['vitest.int.setup.ts'],
    fileParallelism: false,
    reporters: ci ? ['default', 'github-actions'] : ['default'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
