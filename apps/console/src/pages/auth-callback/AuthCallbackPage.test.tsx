// The callback page (design 06 §4.2 steps 3 to 5, §4.3, §4.6, §9.1; R-5; 08 §5.7), run over the real
// supabase-js 2.118 and the real consoleAuthStorage with a stubbed token endpoint: the code leaves the URL
// at once, the verifiers are cleared whatever the outcome, the provider's tokens are never kept, nothing
// reaches localStorage, and each outcome lands on its route. Queried by role and name (09 §4.10).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createConsoleClient, type ConsoleClient } from '../../api/client';
import { AuthProvider } from '../../auth/AuthProvider';
import { AUTH_STORAGE_KEY, createConsoleAuthStorage } from '../../auth/consoleAuthStorage';
import { consoleI18n } from '../../i18n';
import { AuthCallbackPage } from './AuthCallbackPage';

const t = consoleI18n.t.bind(consoleI18n);
const config = { apiUrl: 'http://127.0.0.1:54321', publishableKey: 'sb_publishable_x' };
const USER_ID = '00000000-0000-4000-8000-00000000a0d1';
const tokenAnswer = {
  access_token: 'access-placeholder',
  refresh_token: 'refresh-placeholder',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  provider_token: 'provider-placeholder',
  provider_refresh_token: 'provider-refresh-placeholder',
  user: { id: USER_ID, aud: 'authenticated', app_metadata: {} },
};
const REDIRECT = `${window.location.origin}/auth/callback`;

function requestUrl(input: RequestInfo | URL): string {
  return input instanceof Request ? input.url : input.toString();
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function whoami(over: Record<string, unknown> = {}) {
  return {
    user_id: USER_ID,
    display_name: 'Test Moderator',
    roles: ['moderator'],
    account_status: 'active',
    aal: 'aal2',
    mfa: { required: true, enrolled: true },
    environment: 'local',
    wallet_provider: 'mock',
    flags: {},
    ...over,
  };
}

interface Server {
  whoami: Record<string, unknown>;
  sessionStart: Response | null;
  paths: string[];
}

/** The token endpoint and the two staff RPCs, one fictitious answer each. */
function stubServer(over: Partial<Server> = {}): Server {
  const server: Server = { whoami: whoami(), sessionStart: null, paths: [], ...over };
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      server.paths.push(url.pathname);
      if (url.pathname === '/auth/v1/token') return Promise.resolve(json(tokenAnswer));
      if (url.pathname === '/auth/v1/logout')
        return Promise.resolve(new Response(null, { status: 204 }));
      if (url.pathname === '/rest/v1/rpc/admin_whoami') return Promise.resolve(json(server.whoami));
      if (url.pathname === '/rest/v1/rpc/admin_session_start') {
        return Promise.resolve(server.sessionStart ?? json({ started_at: '2026-12-17T08:00:00Z' }));
      }
      return Promise.resolve(json({ message: 'unexpected' }, 500));
    }),
  );
  return server;
}

const clients: ConsoleClient[] = [];

/** A sign-in started in an earlier page load: its verifiers wait in sessionStorage. */
async function startFlow() {
  const client = createConsoleClient(config, createConsoleAuthStorage());
  clients.push(client);
  await client.auth.signInWithOAuth({
    provider: 'keycloak',
    options: { redirectTo: REDIRECT, skipBrowserRedirect: true },
  });
}

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

/** The callback page is a new page load: a new client over a new store. */
async function renderCallback(url: string, strict = false) {
  window.history.pushState({ marker: 'router-state' }, '', url);
  const storage = createConsoleAuthStorage();
  const client = createConsoleClient(config, storage);
  clients.push(client);
  const router = createMemoryRouter(
    [
      { path: '/auth/callback', element: <AuthCallbackPage /> },
      { path: '*', element: <Where /> },
    ],
    { initialEntries: ['/auth/callback'] },
  );
  const tree = (
    <QueryClientProvider client={new QueryClient()}>
      <I18nextProvider i18n={consoleI18n}>
        <AuthProvider client={client} storage={storage}>
          <RouterProvider router={router} />
        </AuthProvider>
      </I18nextProvider>
    </QueryClientProvider>
  );
  await act(async () => {
    render(strict ? <StrictMode>{tree}</StrictMode> : tree);
    await Promise.resolve();
  });
  return { router, client };
}

function storageKeys(): string[] {
  const keys: string[] = [];
  for (let index = 0; index < window.sessionStorage.length; index += 1) {
    const key = window.sessionStorage.key(index);
    if (key !== null) keys.push(key);
  }
  return keys;
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});
afterEach(async () => {
  cleanup();
  for (const client of clients.splice(0)) await client.auth.stopAutoRefresh();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('the callback with a good code', () => {
  it('takes the code out of the URL, exchanges it, starts the staff session and goes to the Overview', async () => {
    await startFlow();
    const server = stubServer();
    // The code is already gone from the address when supabase-js asks GoTrue (it would read a crafted sb_flow_id).
    const tokenSeen: string[] = [];
    const answer = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation((input, init) => {
      if (requestUrl(input).includes('/auth/v1/token')) tokenSeen.push(window.location.href);
      return (answer as NonNullable<typeof answer>)(input, init);
    });
    const { router } = await renderCallback('/auth/callback?code=code-placeholder');
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe('/');
    });
    expect(tokenSeen).toHaveLength(1);
    expect(tokenSeen[0]).not.toContain('code');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(window.history.state).toEqual({ marker: 'router-state' });
    expect(window.location.search).toBe('');
    expect(window.location.href).not.toContain('code');
    expect(server.paths).toEqual([
      '/auth/v1/token',
      '/rest/v1/rpc/admin_whoami',
      '/rest/v1/rpc/admin_session_start',
    ]);
  });

  it('leaves no verifier and nothing in localStorage, and the session keeps no provider token (R-5)', async () => {
    await startFlow();
    expect(storageKeys().length).toBeGreaterThan(0);
    stubServer();
    const { client } = await renderCallback('/auth/callback?code=code-placeholder');
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe('/');
    });
    expect(storageKeys()).toEqual([]);
    expect(window.localStorage.length).toBe(0);
    const { data } = await client.auth.getSession();
    expect(data.session?.access_token).toBe('access-placeholder');
    expect(data.session).not.toHaveProperty('provider_token');
    expect(data.session).not.toHaveProperty('provider_refresh_token');
  });

  it('exchanges the code once under React StrictMode', async () => {
    await startFlow();
    const server = stubServer();
    await renderCallback('/auth/callback?code=code-placeholder', true);
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe('/');
    });
    expect(server.paths.filter((path) => path === '/auth/v1/token')).toHaveLength(1);
  });

  it('shows a status while it works', async () => {
    await startFlow();
    const server = stubServer();
    vi.mocked(fetch).mockImplementation(() => new Promise<Response>(() => undefined));
    await renderCallback('/auth/callback?code=code-placeholder');
    expect(screen.getByRole('status').textContent).toBe(t('console.auth.callback.working'));
    expect(server.paths).toEqual([]);
  });
});

describe('where each outcome lands (06 §4.2 step 5)', () => {
  it('puts a failure in a new alert, not in the status line re-labelled', async () => {
    await startFlow();
    stubServer();
    let fail: (error: Error) => void = () => undefined;
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise<Response>((_, reject) => {
          fail = reject;
        }),
    );
    await renderCallback('/auth/callback?code=code-placeholder');
    const status = screen.getByRole('status');
    await act(async () => {
      fail(new TypeError('offline'));
      await Promise.resolve();
    });
    expect(await screen.findByRole('alert')).not.toBe(status);
  });

  it('a member with no role goes to /no-access?cause=not_staff and is signed out of this tab', async () => {
    await startFlow();
    const server = stubServer({ whoami: whoami({ roles: [] }) });
    await renderCallback('/auth/callback?code=code-placeholder');
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe('/no-access?cause=not_staff');
    });
    await waitFor(() => {
      expect(server.paths).toContain('/auth/v1/logout');
    });
    expect(server.paths).not.toContain('/rest/v1/rpc/admin_session_start');
  });

  it('staff whose account is restricted go to /no-access?cause=restricted and are signed out', async () => {
    await startFlow();
    const server = stubServer({ whoami: whoami({ account_status: 'suspended' }) });
    await renderCallback('/auth/callback?code=code-placeholder');
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe('/no-access?cause=restricted');
    });
    await waitFor(() => {
      expect(server.paths).toContain('/auth/v1/logout');
    });
  });

  it('staff at aal1 who owe MFA go to /mfa and stay signed in', async () => {
    await startFlow();
    const server = stubServer({ whoami: whoami({ aal: 'aal1' }) });
    await renderCallback('/auth/callback?code=code-placeholder');
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe('/mfa');
    });
    expect(server.paths).not.toContain('/auth/v1/logout');
    expect(server.paths).not.toContain('/rest/v1/rpc/admin_session_start');
  });

  it('shows the failed sign-in when the staff calls fail, and signs this tab out', async () => {
    await startFlow();
    const server = stubServer();
    server.sessionStart = json({ message: 'internal' }, 500);
    await renderCallback('/auth/callback?code=code-placeholder');
    expect((await screen.findByRole('alert')).textContent).toContain(
      t('console.auth.callback_failed'),
    );
    await waitFor(() => {
      expect(server.paths).toContain('/auth/v1/logout');
    });
  });
});

describe('the callback without a good code', () => {
  it('shows "start again from this tab" when the verifier is missing (the link opened in another tab)', async () => {
    const server = stubServer();
    await renderCallback('/auth/callback?code=code-placeholder');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(t('console.auth.verifier_missing'));
    expect(
      screen.getByRole('link', { name: t('console.auth.back_to_login') }).getAttribute('href'),
    ).toBe('/login');
    expect(server.paths).toEqual([]);
    expect(window.location.search).toBe('');
  });

  it('shows the failed sign-in when the IdP sent an error, never its words, and clears the verifiers', async () => {
    await startFlow();
    const server = stubServer();
    await renderCallback(
      '/auth/callback?error=access_denied&error_description=Some+person+said+no&code=ignored',
    );
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(t('console.auth.callback_failed'));
    expect(document.body.textContent).not.toContain('Some person');
    expect(server.paths).toEqual([]);
    expect(storageKeys()).toEqual([]);
    expect(window.location.search).toBe('');
  });

  it('shows the failed sign-in when the code is empty, without any exchange', async () => {
    await startFlow();
    const server = stubServer();
    await renderCallback('/auth/callback?code=');
    expect((await screen.findByRole('alert')).textContent).toContain(
      t('console.auth.callback_failed'),
    );
    expect(server.paths).toEqual([]);
    expect(storageKeys()).toEqual([]);
  });

  it('shows the failed sign-in at once when the staff calls fail and the sign-out never answers', async () => {
    await startFlow();
    const server = stubServer();
    server.sessionStart = json({ message: 'internal' }, 500);
    const answer = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation((input, init) =>
      requestUrl(input).includes('/auth/v1/logout')
        ? new Promise<Response>(() => undefined)
        : (answer as NonNullable<typeof answer>)(input, init),
    );
    await renderCallback('/auth/callback?code=code-placeholder');
    expect((await screen.findByRole('alert')).textContent).toContain(
      t('console.auth.callback_failed'),
    );
  });

  it('shows the failed sign-in when there is no code at all', async () => {
    await startFlow();
    stubServer();
    await renderCallback('/auth/callback');
    expect((await screen.findByRole('alert')).textContent).toContain(
      t('console.auth.callback_failed'),
    );
    expect(storageKeys()).toEqual([]);
  });

  it('shows the failed sign-in when GoTrue refuses the code, and still clears the verifiers', async () => {
    await startFlow();
    stubServer();
    vi.mocked(fetch).mockImplementation(() =>
      Promise.resolve(json({ code: 400, error_code: 'flow_state_not_found', msg: 'bad' }, 400)),
    );
    await renderCallback('/auth/callback?code=expired');
    expect((await screen.findByRole('alert')).textContent).toContain(
      t('console.auth.callback_failed'),
    );
    expect(storageKeys().filter((key) => key.startsWith(AUTH_STORAGE_KEY))).toEqual([]);
  });
});
