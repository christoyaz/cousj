// The console's build (design 06 §3.1, §6.2, §7.2). For the strict CSP: Vite writes the CSP_NONCE
// placeholder on its tags and a csp-nonce meta tag (scripts/inject-nonce.mjs turns it into Caddy's request
// UUID), emits no module-preload polyfill (an inline script) and inlines no asset as a data: URL. The dev
// server (`pnpm console:dev`) runs without a CSP; every CSP test runs on the built console behind Caddy.
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { consoleStrings } from './src/console-strings.ts';

/** en.json as the console carries it (src/console-strings.ts), before Vite reads it as a module. */
const ownStrings: Plugin = {
  name: 'console-strings',
  enforce: 'pre',
  transform(code, id) {
    if (!/[\\/]i18n[\\/]en\.json$/u.test(id)) return null;
    const catalogue = JSON.parse(code) as Record<string, string>;
    return { code: JSON.stringify(consoleStrings(catalogue)), map: null };
  },
};

export default defineConfig({
  plugins: [ownStrings, react(), tailwindcss()],
  html: { cspNonce: 'CSP_NONCE' },
  build: {
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    rolldownOptions: {
      output: {
        // zod and its jitless switch share a chunk, so the switch runs before any chunk that builds a schema
        // (06 R-7); otherwise a shared chunk builds schemas first and zod probes for eval (CSP violation).
        codeSplitting: {
          groups: [
            { name: 'zod', test: /[\\/](node_modules[\\/]zod[\\/]|src[\\/]zod-jitless\.ts)/ },
          ],
        },
      },
    },
  },
});
