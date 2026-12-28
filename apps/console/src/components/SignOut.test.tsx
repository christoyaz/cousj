// The top bar's staff name and Sign out button (design 06 §4.4, §8.1): the button ends this tab's session, then the
// browser goes to the IdP's end-session URL for the configured provider; with none configured it goes to /login with
// `reason=signed_out`. A server that never answers must not hold the member in the console. Queried by role and name.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicConfig } from '@cousj/api-client';
import { STAFF_CALL_TIMEOUT_MS, AuthContext } from '../auth/AuthProvider';
import { fakeAuth } from '../auth/test-auth';
import { PublicConfigGate } from '../boot/PublicConfigGate';
import { consoleI18n } from '../i18n';
import type { AppEnv } from '../config';
import { endSessionUrl, SignOut } from './SignOut';

const t = consoleI18n.t.bind(consoleI18n);
const CONFIG: PublicConfig = {
  provider: 'keycloak',
  minVersion: { android: '1.0.0', ios: '1.0.0' },
  maintenance: false,
  supportEmail: null,
};
const KEYCLOAK = 'https://idp.example.test/logout';
const KEYCLOAK_BACK = `${KEYCLOAK}?post_logout_redirect_uri=${encodeURIComponent(`${window.location.origin}/login`)}&client_id=cousj-supabase`;

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

const assign = vi.fn();
beforeEach(() => {
  assign.mockClear();
  vi.stubGlobal('location', { ...window.location, assign });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function mount(
  urls: { keycloak?: string; azure?: string },
  endLocal: () => Promise<void> = () => Promise.resolve(),
  provider: PublicConfig['provider'] = 'keycloak',
  appEnv: AppEnv = 'production',
) {
  const end = vi.fn(endLocal);
  const router = createMemoryRouter(
    [
      { path: '/', element: <SignOut idpEndSessionUrls={urls} appEnv={appEnv} /> },
      { path: '*', element: <Where /> },
    ],
    { initialEntries: ['/'] },
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nextProvider i18n={consoleI18n}>
        <AuthContext.Provider
          value={fakeAuth({
            endLocal: end,
            staff: { userId: 'u', displayName: 'Lina Fares', roles: ['moderator'] } as never,
          })}
        >
          <PublicConfigGate load={() => Promise.resolve({ ...CONFIG, provider })}>
            <RouterProvider router={router} />
          </PublicConfigGate>
        </AuthContext.Provider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { end, button: await screen.findByRole('button', { name: t('common.signOut') }) };
}

describe('Sign out in the top bar', () => {
  it('shows the staff member by name next to the button', async () => {
    await mount({});
    expect(screen.getByText('Lina Fares')).toBeTruthy();
  });

  it('puts the role and the environment under the name, beside an icon button (look B)', async () => {
    const { button } = await mount({}, undefined, 'keycloak', 'staging');
    expect(screen.getByText('Moderator')).toBeTruthy();
    expect(screen.getByText('STAGING')).toBeTruthy();
    expect(screen.getByText('LF').getAttribute('aria-hidden')).toBe('true');
    expect(button.textContent).toBe('');
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows no environment in production', async () => {
    await mount({});
    expect(screen.queryByText('STAGING')).toBeNull();
    expect(screen.queryByText('LOCAL')).toBeNull();
  });

  it('ends the session with the reason signed_out, then goes to the provider’s end-session URL', async () => {
    const { end, button } = await mount({
      keycloak: KEYCLOAK,
      azure: 'https://other.example.test/x',
    });
    await act(() => {
      fireEvent.click(button);
      return Promise.resolve();
    });
    expect(end).toHaveBeenCalledWith('signed_out');
    expect(assign).toHaveBeenCalledWith(KEYCLOAK_BACK);
  });

  it('uses the URL of the provider the public config names', async () => {
    const { button } = await mount(
      { keycloak: KEYCLOAK, azure: 'https://azure.example.test/x' },
      undefined,
      'azure',
    );
    await act(() => {
      fireEvent.click(button);
      return Promise.resolve();
    });
    expect(assign).toHaveBeenCalledWith(
      `https://azure.example.test/x?post_logout_redirect_uri=${encodeURIComponent(`${window.location.origin}/login`)}`,
    );
  });

  it('goes to /login with reason=signed_out when no URL is configured', async () => {
    const { button } = await mount({});
    await act(() => {
      fireEvent.click(button);
      return Promise.resolve();
    });
    expect(screen.getByTestId('where').textContent).toBe('/login?reason=signed_out');
    expect(assign).not.toHaveBeenCalled();
  });

  it('leaves even when the server never answers, once the limit has passed', async () => {
    const { button } = await mount({ keycloak: KEYCLOAK }, () => new Promise(() => undefined));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await act(() => {
      fireEvent.click(button);
      return Promise.resolve();
    });
    expect(assign).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STAFF_CALL_TIMEOUT_MS);
    });
    expect(assign).toHaveBeenCalledWith(KEYCLOAK_BACK);
  });

  it('ignores a second click while it is leaving', async () => {
    const { end, button } = await mount({ keycloak: KEYCLOAK });
    await act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
      return Promise.resolve();
    });
    expect(end).toHaveBeenCalledTimes(1);
  });
});

describe('the end-session address', () => {
  it('asks Keycloak to come back to /login as the console client', () => {
    expect(
      endSessionUrl('https://idp.example.test/logout', 'keycloak', 'https://console.example.test'),
    ).toBe(
      'https://idp.example.test/logout?post_logout_redirect_uri=https%3A%2F%2Fconsole.example.test%2Flogin&client_id=cousj-supabase',
    );
  });

  it('asks Azure to come back to /login, with no client', () => {
    expect(
      endSessionUrl('https://login.example.test/x/logout', 'azure', 'https://console.example.test'),
    ).toBe(
      'https://login.example.test/x/logout?post_logout_redirect_uri=https%3A%2F%2Fconsole.example.test%2Flogin',
    );
  });

  it('keeps what the configured address already carries and sets its own two names once', () => {
    const url = new URL(
      endSessionUrl(
        'https://idp.example.test/logout?post_logout_redirect_uri=https://evil.test&a=1',
        'keycloak',
        'https://console.example.test',
      ),
    );
    expect(url.searchParams.getAll('post_logout_redirect_uri')).toEqual([
      'https://console.example.test/login',
    ]);
    expect(url.searchParams.get('a')).toBe('1');
  });
});
