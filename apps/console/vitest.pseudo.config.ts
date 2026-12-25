// `pnpm pseudo:check`: the console's tests, with the texts they render written down.
import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config';

export default mergeConfig(
  base,
  defineConfig({ test: { setupFiles: ['src/pseudo-harvest.ts'], coverage: { enabled: false } } }),
);
