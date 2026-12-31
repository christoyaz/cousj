// The sign-in page (design 06 §4.2 step 1, §4.4's reasons, §9.1): one button, no password field, the provider
// from get_public_config(). Queried by role and name (09 §4.10).
import type { PublicConfig } from '@cousj/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '../../auth/AuthProvider';
import { fakeAuth } from '../../auth/test-auth';
import { PublicConfigGate } from '../../boot/PublicConfigGate';
import { consoleI18n } from '../../i18n';
import { LoginPage } from './LoginPage';

afterEach(cleanup);

const t = consoleI18n.t.bind(consoleI18n);
const CONFIG: PublicConfig = {
  provider: 'keycloak',
  minVersion: { android: '1.0.0', ios: '1.0.0' },
  maintenance: false,
  supportEmail: null,
};

async function renderLogin(
  signIn: AuthContextValue['signIn'],
  path = '/login',
  provider = 'keycloak',
) {
  const router = createMemoryRouter([{ path: '/login', element: <LoginPage /> }], {
    initialEntries: [path],
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nextProvider i18n={consoleI18n}>
        <AuthContext.Provider value={fakeAuth({ signIn })}>
          <PublicConfigGate
            load={() =>
              Promise.resolve({ ...CONFIG, provider: provider as PublicConfig['provider'] })
            }
          >
            <RouterProvider router={router} />
          </PublicConfigGate>
        </AuthContext.Provider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return screen.findByRole('button', { name: t('console.login.button') });
}

describe('the sign-in page', () => {
  it('sits on a card over the page colour (look B)', async () => {
    const button = await renderLogin(vi.fn());
    expect(button.closest('.shadow-card')).not.toBeNull();
    expect(button.closest('main')?.className).toContain('bg-page');
  });

  it('shows one sign-in button and no password field', async () => {
    await renderLogin(vi.fn());
    expect(screen.getByRole('heading', { name: t('console.login.title') })).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByLabelText(/password/i)).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it.each(['keycloak', 'azure'])('signs in with the configured provider (%s)', async (provider) => {
    const signIn = vi.fn(() => Promise.resolve(true));
    const button = await renderLogin(signIn, '/login', provider);
    fireEvent.click(button);
    expect(signIn).toHaveBeenCalledWith(provider);
  });

  it('is busy while the sign-in starts, and starts it once', async () => {
    const signIn = vi.fn(() => new Promise<boolean>(() => undefined));
    const button = await renderLogin(signIn);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(signIn).toHaveBeenCalledTimes(1);
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe(t('console.login.starting'));
  });

  it('says so when the sign-in could not start, and lets the person try again', async () => {
    const signIn = vi.fn(() => Promise.resolve(false));
    const button = await renderLogin(signIn);
    fireEvent.click(button);
    expect((await screen.findByRole('alert')).textContent).toBe(t('console.login.failed'));
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });

  it.each(['idle', 'expired', 'signed_out', 'denied'])(
    'explains ?reason=%s from a fixed list',
    async (reason) => {
      await renderLogin(vi.fn(), `/login?reason=${reason}`);
      expect(screen.getByRole('status').textContent).toBe(t(`console.login.reason.${reason}`));
    },
  );

  it('shows nothing of an unknown or crafted reason', async () => {
    await renderLogin(vi.fn(), '/login?reason=<img src=x onerror=alert(1)>');
    expect(screen.queryByRole('status')).toBeNull();
    expect(document.body.innerHTML).not.toContain('onerror');
  });
});
