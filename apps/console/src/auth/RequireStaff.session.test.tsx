// The guard over the real AuthProvider and the real session timers (design 06 §4.4): when a limit passes, the timers end
// the session and the guard sees "no session" in the same moment; the login page must still read the reason, so it is
// held by the provider, not by the redirect that happens to win. Also: a read refused with reauth_required ends the
// session as expired. The server answers through a fake client; the clock is faked.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReadFailure } from '../api/read-failure';
import { consoleI18n } from '../i18n';
import { AuthProvider, useAuth, type AuthClient, type AuthContextValue } from './AuthProvider';
import { createConsoleAuthStorage } from './consoleAuthStorage';
import { RequireStaff } from './RequireStaff';

const MIN = 60_000;
const START = new Date('2026-12-23T08:00:00Z');

const WHOAMI = {
  data: {
    user_id: '00000000-0000-4000-8000-00000000a0d1',
    display_name: 'Test Moderator',
    roles: ['moderator'],
    account_status: 'active',
    aal: 'aal2',
    mfa: { required: true, enrolled: true },
    environment: 'local',
    wallet_provider: 'mock',
    flags: {},
  },
  error: null,
  status: 200,
};

let latest: AuthContextValue;
let queries: QueryClient;
function Probe() {
  const auth = useAuth();
  useEffect(() => {
    latest = auth;
  });
  return null;
}
function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

async function signedIn() {
  const client = {
    rpc: (name: string) => ({
      abortSignal: () =>
        Promise.resolve(
          name.includes('whoami')
            ? WHOAMI
            : { data: { started_at: START.toISOString() }, error: null, status: 200 },
        ),
    }),
    auth: {
      signOut: vi.fn(() => Promise.resolve({ error: null })),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
  } as unknown as AuthClient;
  queries = new QueryClient();
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: (
          <RequireStaff>
            <p data-testid="shell" />
          </RequireStaff>
        ),
      },
      { path: '*', element: <Where /> },
    ],
    { initialEntries: ['/start'] },
  );
  render(
    <QueryClientProvider client={queries}>
      <I18nextProvider i18n={consoleI18n}>
        <AuthProvider client={client} storage={createConsoleAuthStorage()}>
          <Probe />
          <RouterProvider router={router} />
        </AuthProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await act(async () => {
    expect(await latest.startStaffSession()).toBe('ready');
    await router.navigate('/');
  });
  expect(screen.getByTestId('shell')).toBeTruthy();
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });
  vi.setSystemTime(START);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the guard over the real provider', () => {
  it('keeps reason=idle on the login page when the idle limit passes', async () => {
    await signedIn();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15 * MIN + 1000);
    });
    expect(screen.getByTestId('where').textContent).toBe('/login?reason=idle');
  });

  it('keeps reason=expired when the 8 hours pass, whatever the activity', async () => {
    await signedIn();
    for (let i = 0; i < 40; i += 1) {
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
        await vi.advanceTimersByTimeAsync(12 * MIN);
      });
    }
    expect(screen.getByTestId('where').textContent).toBe('/login?reason=expired');
  });

  it('ends the session as expired when a read is refused with reauth_required', async () => {
    await signedIn();
    await act(async () => {
      await queries
        .fetchQuery({
          queryKey: ['x'],
          queryFn: () => Promise.reject(new ReadFailure('reauth_required')),
          retry: false,
        })
        .catch(() => undefined);
    });
    expect(screen.getByTestId('where').textContent).toBe('/login?reason=expired');
  });

  it('forgets the reason at the next sign-in', async () => {
    await signedIn();
    await act(async () => {
      await latest.endLocal('signed_out');
    });
    expect(latest.endReason).toBe('signed_out');
    await act(async () => {
      await latest.startStaffSession();
    });
    expect(latest.endReason).toBeNull();
  });
});
