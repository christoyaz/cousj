// The idle and 8-hour limits (06 §4.4) keep running on /mfa while a session has started: a read refused with
// mfa_required sends a running session there (06 §4.2 step 6), and an unattended tab must not stay open on it.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../../auth/AuthProvider';
import { fakeAuth } from '../../auth/test-auth';
import { consoleI18n } from '../../i18n';
import { MfaPage } from './MfaPage';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const STAFF = { userId: 'u', displayName: null } as never;

describe('the MFA page of a session that has started', () => {
  it('still ends the session once the 8 hours have passed', async () => {
    const started = new Date(Date.now() - 9 * 3_600_000).toISOString();
    const auth = fakeAuth({
      staff: STAFF,
      startedAt: started,
      beginMfa: vi.fn(() => Promise.resolve({ kind: 'challenge' as const, factorId: 'f' })),
    });
    const router = createMemoryRouter(
      [
        { path: '/mfa', element: <MfaPage /> },
        { path: '*', element: null },
      ],
      { initialEntries: ['/mfa'] },
    );
    render(
      <I18nextProvider i18n={consoleI18n}>
        <AuthContext.Provider value={auth}>
          <RouterProvider router={router} />
        </AuthContext.Provider>
      </I18nextProvider>,
    );
    await waitFor(
      () => {
        expect(auth.endLocal).toHaveBeenCalledWith('expired');
      },
      { timeout: 4000 },
    );
  });

  it('runs no timers for a sign-in that has not started a session', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const auth = fakeAuth({
      staff: STAFF,
      startedAt: null,
      beginMfa: vi.fn(() => Promise.resolve({ kind: 'challenge' as const, factorId: 'f' })),
    });
    const router = createMemoryRouter([{ path: '/mfa', element: <MfaPage /> }], {
      initialEntries: ['/mfa'],
    });
    render(
      <I18nextProvider i18n={consoleI18n}>
        <AuthContext.Provider value={auth}>
          <RouterProvider router={router} />
        </AuthContext.Provider>
      </I18nextProvider>,
    );
    await act(() => vi.advanceTimersByTimeAsync(20 * 60_000));
    expect(auth.endLocal).not.toHaveBeenCalled();
  });

  it('keeps the reason a session ended with when the page sends the member to /login', () => {
    const auth = fakeAuth({ staff: null, startedAt: null, endReason: 'idle' });
    const router = createMemoryRouter(
      [
        { path: '/mfa', element: <MfaPage /> },
        { path: '/login', element: <Where /> },
      ],
      { initialEntries: ['/mfa'] },
    );
    render(
      <I18nextProvider i18n={consoleI18n}>
        <AuthContext.Provider value={auth}>
          <RouterProvider router={router} />
        </AuthContext.Provider>
      </I18nextProvider>,
    );
    expect(screen.getByTestId('where').textContent).toBe('/login?reason=idle');
  });
});

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}
