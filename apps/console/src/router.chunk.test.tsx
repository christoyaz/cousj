// A page chunk that cannot be loaded (a deploy removed the old file; the connection dropped): the console shows its
// own sentence and a Reload button inside the shell, not React Router's developer screen with a stack
// (console deep check, Thu 24 Dec 2026, row 13).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicConfig } from '@cousj/api-client';
import type { ConsoleClient } from './api/client';
import { ConsoleClientProvider } from './api/client-context';
import { AuthContext } from './auth/AuthProvider';
import { fakeAuth } from './auth/test-auth';
import { PublicConfigGate } from './boot/PublicConfigGate';
import { consoleI18n } from './i18n';
import { createRoutes } from './router';

const CONFIG: PublicConfig = {
  provider: 'keycloak',
  minVersion: { android: '1.0.0', ios: '1.0.0' },
  maintenance: false,
  supportEmail: null,
};

vi.mock('./pages/not-found/NotFoundPage', () => ({
  // What the browser throws when a deploy removed the old page chunk.
  get NotFoundPage() {
    throw new TypeError('Failed to fetch dynamically imported module: /assets/NotFoundPage-abc.js');
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('a page chunk that cannot be loaded', () => {
  it("shows a console sentence and Reload inside the shell, not React Router's developer screen", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const never = new Promise(() => undefined);
    const client = {
      rpc: () => ({ abortSignal: () => never }),
    } as unknown as ConsoleClient;
    const router = createMemoryRouter(createRoutes('local'), { initialEntries: ['/nowhere'] });
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <I18nextProvider i18n={consoleI18n}>
          <ConsoleClientProvider client={client}>
            <AuthContext.Provider value={fakeAuth({ startedAt: new Date().toISOString() })}>
              <PublicConfigGate load={() => Promise.resolve(CONFIG)}>
                <RouterProvider router={router} />
              </PublicConfigGate>
            </AuthContext.Provider>
          </ConsoleClientProvider>
        </I18nextProvider>
      </QueryClientProvider>,
    );
    expect(
      await screen.findByRole(
        'heading',
        { name: consoleI18n.t('console.routeError.title') },
        { timeout: 10_000 },
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: consoleI18n.t('console.routeError.reload') }),
    ).toBeTruthy();
    expect(screen.getByRole('banner')).toBeTruthy(); // the top bar, with Sign out, is still there
    expect(document.body.textContent).not.toMatch(
      /Unexpected Application Error|dynamically imported/,
    );
  }, 20_000);
});
