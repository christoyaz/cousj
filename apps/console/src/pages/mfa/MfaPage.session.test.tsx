// The MFA page over the real AuthProvider (design 06 §4.5): the provider clears `staff` while the staff session
// starts, so a page that redirects on "no staff" would leave for /login in the middle of a good code. The server
// answers after a short delay and nothing is wrapped in act(), so each re-render of the wait is seen.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AuthProvider,
  useAuth,
  type AuthClient,
  type AuthContextValue,
} from '../../auth/AuthProvider';
import { createConsoleAuthStorage } from '../../auth/consoleAuthStorage';
import { consoleI18n } from '../../i18n';
import { MfaPage } from './MfaPage';

afterEach(cleanup);

const t = consoleI18n.t.bind(consoleI18n);

function whoami(aal: string) {
  return {
    data: {
      user_id: '00000000-0000-4000-8000-00000000a0d1',
      display_name: 'Test Moderator',
      roles: ['moderator'],
      account_status: 'active',
      aal,
      mfa: { required: true, enrolled: true },
      environment: 'local',
      wallet_provider: 'mock',
      flags: {},
    },
    error: null,
    status: 200,
  };
}
const BROKEN = { data: null, error: { message: 'down' }, status: 500 };
const STARTED = { data: { started_at: '2026-12-17T08:00:00Z' }, error: null, status: 200 };

let latest: AuthContextValue;
function Probe() {
  const auth = useAuth();
  useEffect(() => {
    latest = auth;
  });
  return null;
}

// First whoami: aal1 (mfa_required), so the page is reached with a staff snapshot; the second is `second`.
async function run(second: unknown) {
  let whoamiCalls = 0;
  const client = {
    rpc: (name: string) => ({
      abortSignal: async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        if (!name.includes('whoami')) return STARTED;
        whoamiCalls += 1;
        return whoamiCalls === 1 ? whoami('aal1') : second;
      },
    }),
    auth: {
      signOut: vi.fn(() => Promise.resolve({ error: null })),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      mfa: {
        listFactors: () => Promise.resolve({ data: { all: [] }, error: null }),
        enroll: () =>
          Promise.resolve({
            data: { id: 'f', totp: { qr_code: 'data:image/svg+xml;utf8,<svg/>', secret: 'S' } },
            error: null,
          }),
        challengeAndVerify: () => Promise.resolve({ data: {}, error: null }),
      },
    },
  } as unknown as AuthClient;
  const paths: string[] = [];
  const router = createMemoryRouter(
    [
      { path: '/mfa', element: <MfaPage /> },
      { path: '*', element: <p data-testid="elsewhere" /> },
    ],
    { initialEntries: ['/start'] },
  );
  router.subscribe((state) => {
    if (paths.at(-1) !== state.location.pathname) paths.push(state.location.pathname);
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nextProvider i18n={consoleI18n}>
        <AuthProvider client={client} storage={createConsoleAuthStorage()}>
          <Probe />
          <RouterProvider router={router} />
        </AuthProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await act(async () => {
    expect(await latest.startStaffSession()).toBe('mfa_required');
    await router.navigate('/mfa');
  });
  fireEvent.change(await screen.findByLabelText(t('console.mfa.code')), {
    target: { value: '123456' },
  });
  fireEvent.click(screen.getByRole('button', { name: t('console.mfa.verify') }));
  return { paths, router };
}

describe('the MFA page over the real AuthProvider', () => {
  it('goes to the Overview after a good code without passing through the sign-in page', async () => {
    const { paths } = await run(whoami('aal2'));
    await waitFor(() => {
      expect(paths.at(-1)).toBe('/');
    });
    expect(paths).not.toContain('/login');
  });

  it.each([
    ['the server asks for the second factor again', whoami('aal1')],
    ['the staff call fails', BROKEN],
  ])('stays on the page and says so when %s', async (_name, second) => {
    const { paths } = await run(second);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText(t('console.mfa.failed'))).toBeTruthy();
    expect(paths).toEqual(['/mfa']);
    expect(screen.getByLabelText<HTMLInputElement>(t('console.mfa.code')).value).toBe('');
    // The code is asked for again: a new one can be typed and sent.
    fireEvent.change(screen.getByLabelText(t('console.mfa.code')), { target: { value: '654321' } });
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: t('console.mfa.verify') }).disabled,
    ).toBe(false);
  });
});
