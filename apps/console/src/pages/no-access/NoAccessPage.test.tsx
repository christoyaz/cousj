// The no-access page (design 06 §4.2 step 5, §4.6, §9.1): two fixed causes, a Sign out button, and nothing read from
// the address but a choice between those two. Queried by role and name (09 §4.10).
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, STAFF_CALL_TIMEOUT_MS } from '../../auth/AuthProvider';
import { fakeAuth } from '../../auth/test-auth';
import { consoleI18n } from '../../i18n';
import { NoAccessPage } from './NoAccessPage';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const t = consoleI18n.t.bind(consoleI18n);

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

function renderAt(path: string, endLocal = vi.fn(() => Promise.resolve())) {
  const router = createMemoryRouter(
    [
      { path: '/no-access', element: <NoAccessPage /> },
      { path: '*', element: <Where /> },
    ],
    { initialEntries: [path] },
  );
  render(
    <I18nextProvider i18n={consoleI18n}>
      <AuthContext.Provider value={fakeAuth({ endLocal })}>
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </I18nextProvider>,
  );
  return { endLocal, router };
}

describe('the no-access page', () => {
  it.each([
    ['not_staff', 'console.noAccess.not_staff'],
    ['restricted', 'console.noAccess.restricted'],
  ])('says the %s sentence of 06 §4.6', (cause, key) => {
    renderAt(`/no-access?cause=${cause}`);
    expect(screen.getByRole('heading', { name: t('console.noAccess.title') })).toBeTruthy();
    expect(screen.getByText(t(key))).toBeTruthy();
  });

  it.each(['', '?cause=', '?cause=other', '?cause=__proto__', '?cause=zz-marker<b>x</b>'])(
    'shows the not-staff sentence and nothing else of the address (%s)',
    (query) => {
      renderAt(`/no-access${query}`);
      expect(screen.getByText(t('console.noAccess.not_staff'))).toBeTruthy();
      expect(document.body.textContent).not.toContain('zz-marker');
      expect(document.body.textContent).not.toContain('__proto__');
      expect(document.body.textContent).not.toContain('other');
    },
  );

  it('sits on a card over the page colour (look B)', () => {
    renderAt('/no-access');
    const button = screen.getByRole('button', { name: t('common.signOut') });
    expect(button.closest('.shadow-card')).not.toBeNull();
    expect(button.closest('main')?.className).toContain('bg-page');
  });

  it('signs out of this tab and goes to the sign-in page with the denied reason', async () => {
    const { endLocal, router } = renderAt('/no-access?cause=restricted');
    fireEvent.click(screen.getByRole('button', { name: t('common.signOut') }));
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe('/login?reason=denied');
    });
    expect(endLocal).toHaveBeenCalledTimes(1);
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('waits for the local sign-out before it leaves the page', async () => {
    let finish: () => void = () => undefined;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    renderAt(
      '/no-access',
      vi.fn(() => pending),
    );
    fireEvent.click(screen.getByRole('button', { name: t('common.signOut') }));
    await Promise.resolve();
    expect(screen.queryByTestId('where')).toBeNull();
    finish();
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe('/login?reason=denied');
    });
  });

  it('leaves for the sign-in page anyway when the local sign-out never answers', async () => {
    vi.useFakeTimers();
    renderAt(
      '/no-access',
      vi.fn(() => new Promise<void>(() => undefined)),
    );
    fireEvent.click(screen.getByRole('button', { name: t('common.signOut') }));
    await vi.advanceTimersByTimeAsync(STAFF_CALL_TIMEOUT_MS - 1);
    expect(screen.queryByTestId('where')).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2);
    });
    expect(screen.getByTestId('where').textContent).toBe('/login?reason=denied');
  });
});
