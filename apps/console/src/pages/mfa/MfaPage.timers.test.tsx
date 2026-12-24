// The idle and 8-hour limits (06 §4.4) keep running on /mfa while a session has started: a read refused with
// mfa_required sends a running session there (06 §4.2 step 6), and an unattended tab must not stay open on it.
import { cleanup, render, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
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

  it('runs no timers for a sign-in that has not started a session', () => {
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
    expect(auth.endLocal).not.toHaveBeenCalled();
  });
});
