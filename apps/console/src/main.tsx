// The console's entry (design 06 §3.2): validate the build-time values, hand the style nonce to get-nonce,
// read get_public_config() (06 §7.2, 01 class C4) before anything else, then mount the router. No error
// tracking is wired: Sentry and GlitchTip are out of the project (decided Tue 15 Dec 2026). zod-jitless comes
// first: the shared schemas are built on import, and zod must know it may not probe for eval (06 R-7).
import './zod-jitless';
import '@fontsource-variable/inter';
import './index.css';
import { getPublicConfig } from '@cousj/api-client';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { createConsoleClient } from './api/client';
import { ConsoleClientProvider } from './api/client-context';
import { createQueryClient } from './api/query-client';
import { AuthProvider } from './auth/AuthProvider';
import { createConsoleAuthStorage } from './auth/consoleAuthStorage';
import { PublicConfigGate } from './boot/PublicConfigGate';
import { Toaster } from './components/Toaster';
import { parseConfig, readEnv } from './config';
import { consoleI18n } from './i18n';
import { applyStyleNonce } from './nonce';
import { createRoutes } from './router';

const config = parseConfig(readEnv());
applyStyleNonce(document);
const authStorage = createConsoleAuthStorage();
const client = createConsoleClient(config, authStorage);
const queryClient = createQueryClient();
const root = document.getElementById('root');
if (root === null) throw new Error('index.html has no #root element');
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={consoleI18n}>
        <Toaster>
          <ConsoleClientProvider client={client}>
            {/* Above the gate: a sign-out clears the query cache, so the gate may read the public config again and
                unmount what it holds at its next render; the provider (and the person's place in the sign-in)
                must not be rebuilt by that. */}
            <AuthProvider client={client} storage={authStorage}>
              <PublicConfigGate load={(signal) => getPublicConfig(client, signal)}>
                <RouterProvider
                  router={createBrowserRouter(
                    createRoutes(config.appEnv, config.idpEndSessionUrls),
                  )}
                />
              </PublicConfigGate>
            </AuthProvider>
          </ConsoleClientProvider>
        </Toaster>
      </I18nextProvider>
    </QueryClientProvider>
  </StrictMode>,
);
