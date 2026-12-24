// The shell says so when the browser is offline (design 06 §3.1, 07 §5.11): the console's reads are paused
// offline and resume on reconnect, so without a word every page would read "Loading…" for ever. One notice
// in the shell covers every page and every search. Queried by role and name (09 §4.10).
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { PublicConfig } from '@cousj/api-client';
import type { ConsoleClient } from '../api/client';
import { ConsoleClientProvider } from '../api/client-context';
import { AuthContext } from '../auth/AuthProvider';
import { fakeAuth } from '../auth/test-auth';
import { PublicConfigGate } from '../boot/PublicConfigGate';
import { consoleI18n } from '../i18n';
import { Shell } from './Shell';

// Every read waits for ever: these tests are about the shell, not a page.
const api = {
  rpc: () => ({ abortSignal: () => new Promise(() => undefined) }),
} as unknown as ConsoleClient;

const CONFIG: PublicConfig = {
  provider: 'keycloak',
  minVersion: { android: '1.0.0', ios: '1.0.0' },
  maintenance: false,
  supportEmail: null,
};

async function mount() {
  const router = createMemoryRouter(
    [{ path: '/', element: <Shell appEnv="local" idpEndSessionUrls={{}} /> }],
    { initialEntries: ['/'] },
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nextProvider i18n={consoleI18n}>
        <ConsoleClientProvider client={api}>
          <AuthContext.Provider value={fakeAuth({ startedAt: new Date().toISOString() })}>
            <PublicConfigGate load={() => Promise.resolve(CONFIG)}>
              <RouterProvider router={router} />
            </PublicConfigGate>
          </AuthContext.Provider>
        </ConsoleClientProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole('banner');
}

const OFFLINE = /you are offline/i;

afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
});

describe('the offline notice', () => {
  it('shows nothing while the browser is online', async () => {
    await mount();
    expect(screen.queryByRole('alert', { name: OFFLINE })).toBeNull();
    expect(screen.queryByText(OFFLINE)).toBeNull();
  });

  it('appears when the connection drops and goes when it returns', async () => {
    await mount();
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => {
      onlineManager.setOnline(false);
    });
    const notice = screen.getByRole('alert');
    expect(notice.textContent).toMatch(OFFLINE);
    expect(notice.textContent).toMatch(/connection returns/i);
    act(() => {
      onlineManager.setOnline(true);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
