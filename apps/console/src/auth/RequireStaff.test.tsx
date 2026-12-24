// The console's route guard (design 06 §4.2, §4.4): the shell is shown only to a staff session that has started; a
// member with no session goes to /login (with the reason the last session ended, so the page can say it), one still
// owing the second factor to /mfa. A read the server refuses with reauth_required (the sign-in is older than 8 hours)
// ends the session with `reason=expired`; a write refused with it (the step-up refusal) and any other refusal do not.
// Queried by role and name (09 §4.10).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { ReadFailure } from '../api/read-failure';
import { consoleI18n } from '../i18n';
import { AuthContext, type AuthContextValue } from './AuthProvider';
import { RequireStaff } from './RequireStaff';
import { fakeAuth } from './test-auth';

afterEach(cleanup);

const STAFF = { userId: 'u', displayName: 'Lina Fares', roles: ['moderator'] } as never;
const STARTED = '2026-12-23T08:00:00Z';

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

function mount(over: Partial<AuthContextValue>) {
  const queries = new QueryClient();
  const auth = fakeAuth(over);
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
    { initialEntries: ['/'] },
  );
  render(
    <QueryClientProvider client={queries}>
      <I18nextProvider i18n={consoleI18n}>
        <AuthContext.Provider value={auth}>
          <RouterProvider router={router} />
        </AuthContext.Provider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { auth, queries };
}

describe('the route guard', () => {
  it('shows the shell to a staff session that has started', () => {
    mount({ staff: STAFF, startedAt: STARTED });
    expect(screen.getByTestId('shell')).toBeTruthy();
  });

  it('sends a member with no session to /login', async () => {
    mount({});
    expect((await screen.findByTestId('where')).textContent).toBe('/login');
    expect(screen.queryByTestId('shell')).toBeNull();
  });

  it.each(['idle', 'expired', 'signed_out', 'denied'] as const)(
    'keeps the reason %s the last session ended with',
    async (endReason) => {
      mount({ endReason });
      expect((await screen.findByTestId('where')).textContent).toBe(`/login?reason=${endReason}`);
    },
  );

  it('sends a member who still owes the second factor to /mfa', async () => {
    mount({ staff: STAFF, startedAt: null });
    expect((await screen.findByTestId('where')).textContent).toBe('/mfa');
  });

  it('ends the session as expired when a read is refused with reauth_required', async () => {
    const { auth, queries } = mount({ staff: STAFF, startedAt: STARTED });
    await act(async () => {
      await queries
        .fetchQuery({
          queryKey: ['x'],
          queryFn: () => Promise.reject(new ReadFailure('reauth_required')),
          retry: false,
        })
        .catch(() => undefined);
    });
    await waitFor(() => {
      expect(auth.endLocal).toHaveBeenCalledWith('expired');
    });
  });

  it('leads to /mfa when a read is refused with mfa_required (06 §4.2 step 6)', async () => {
    const { auth, queries } = mount({ staff: STAFF, startedAt: STARTED });
    await act(async () => {
      await queries
        .fetchQuery({
          queryKey: ['m'],
          queryFn: () => Promise.reject(new ReadFailure('mfa_required')),
          retry: false,
        })
        .catch(() => undefined);
    });
    expect((await screen.findByTestId('where')).textContent).toBe('/mfa');
    expect(auth.endLocal).not.toHaveBeenCalled(); // the session is kept: the member answers the code, not signs in
  });

  it('keeps the session when a write is refused with reauth_required (the step-up refusal)', async () => {
    const { auth, queries } = mount({ staff: STAFF, startedAt: STARTED });
    await act(async () => {
      await queries
        .getMutationCache()
        .build(queries, { mutationFn: () => Promise.reject(new ReadFailure('reauth_required')) })
        .execute(undefined)
        .catch(() => undefined);
    });
    expect(auth.endLocal).not.toHaveBeenCalled();
  });

  it('does not end the session for any other refusal', async () => {
    const { auth, queries } = mount({ staff: STAFF, startedAt: STARTED });
    await act(async () => {
      await queries
        .fetchQuery({
          queryKey: ['y'],
          queryFn: () => Promise.reject(new ReadFailure('forbidden')),
          retry: false,
        })
        .catch(() => undefined);
    });
    expect(auth.endLocal).not.toHaveBeenCalled();
  });

  it('stops listening once the guard has gone', async () => {
    const { auth, queries } = mount({ staff: STAFF, startedAt: STARTED });
    cleanup();
    await act(async () => {
      await queries
        .fetchQuery({
          queryKey: ['z'],
          queryFn: () => Promise.reject(new ReadFailure('reauth_required')),
          retry: false,
        })
        .catch(() => undefined);
    });
    expect(auth.endLocal).not.toHaveBeenCalled();
  });
});
