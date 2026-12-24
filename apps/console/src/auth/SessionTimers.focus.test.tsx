// The idle dialog gives focus back (WCAG 2.4.3; console deep check, Thu 24 Dec 2026, row 25): the dialog opens by
// itself, so there is no button for the browser to return to; the field the person was in must get focus again.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { consoleI18n } from '../i18n';
import { AuthContext } from './AuthProvider';
import { SessionTimers } from './SessionTimers';
import { fakeAuth } from './test-auth';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the idle dialog', () => {
  it('gives focus back to the field the person was in', async () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
    });
    vi.setSystemTime(new Date('2026-12-23T08:00:00Z'));
    const router = createMemoryRouter([
      {
        path: '/',
        element: (
          <>
            <SessionTimers />
            <input data-testid="field" />
          </>
        ),
      },
    ]);
    render(
      <I18nextProvider i18n={consoleI18n}>
        <AuthContext.Provider value={fakeAuth({ startedAt: '2026-12-23T08:00:00Z' })}>
          <RouterProvider router={router} />
        </AuthContext.Provider>
      </I18nextProvider>,
    );
    const field = screen.getByTestId('field');
    field.focus();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(13 * 60_000 + 1000);
    });
    fireEvent.click(
      screen.getByRole('button', { name: consoleI18n.t('console.session.idle.stay') }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(field);
  });
});
