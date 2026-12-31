// The MFA page (design 06 §4.5, §9.1): enrol a TOTP factor (QR code, the key for manual entry) or answer its
// challenge, then start the staff session. The TOTP secret lives only in the page's state and is gone once the
// code is accepted. Queried by role and name (09 §4.10).
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '../../auth/AuthProvider';
import { fakeAuth } from '../../auth/test-auth';
import { consoleI18n } from '../../i18n';
import { MfaPage } from './MfaPage';

afterEach(cleanup);

const t = consoleI18n.t.bind(consoleI18n);
const STAFF = { userId: 'u', displayName: null } as unknown as NonNullable<
  AuthContextValue['staff']
>;
const ENROLL = {
  kind: 'enroll' as const,
  factorId: 'factor-new',
  qrCode: 'data:image/svg+xml;utf8,<svg/>',
  secret: 'SECRET-PLACEHOLDER',
};

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

function renderMfa(over: Partial<AuthContextValue> = {}) {
  const auth = fakeAuth({ staff: STAFF, beginMfa: vi.fn(() => Promise.resolve(ENROLL)), ...over });
  const router = createMemoryRouter(
    [
      { path: '/mfa', element: <MfaPage /> },
      { path: '*', element: <Where /> },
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
  return auth;
}

const field = () => screen.findByLabelText(t('console.mfa.code'));
async function submit(code: string) {
  fireEvent.change(await field(), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: t('console.mfa.verify') }));
}

describe('the MFA page, enrolling', () => {
  it('shows the QR code, the key for manual entry and a six-digit field', async () => {
    renderMfa();
    const input = (await field()) as HTMLInputElement;
    // Look B: on a card over the page colour.
    expect(input.closest('.shadow-card')).not.toBeNull();
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
    expect(screen.getByRole('heading', { name: t('console.mfa.title.enroll') })).toBeTruthy();
    const qr = screen.getByRole('img', { name: t('console.mfa.qr') });
    expect(qr.getAttribute('src')).toBe(ENROLL.qrCode);
    expect(screen.getByText(ENROLL.secret)).toBeTruthy();
    expect(screen.getByText(t('console.mfa.manual'))).toBeTruthy();
  });

  it('draws only a data image: any other QR address is not shown', async () => {
    renderMfa({
      beginMfa: vi.fn(() => Promise.resolve({ ...ENROLL, qrCode: 'https://evil.test/qr.svg' })),
    });
    await field();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText(ENROLL.secret)).toBeTruthy();
  });

  it('starts the staff session after a good code, and the secret is gone from the page', async () => {
    const auth = renderMfa();
    await submit('123456');
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe('/');
    });
    expect(auth.verifyMfa).toHaveBeenCalledWith('factor-new', '123456');
    expect(auth.startStaffSession).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain(ENROLL.secret);
  });
});

describe('the MFA page, challenging', () => {
  it('asks for the code only, with no QR code and no key', async () => {
    renderMfa({
      beginMfa: vi.fn(() => Promise.resolve({ kind: 'challenge' as const, factorId: 'totp-1' })),
    });
    await field();
    expect(screen.getByRole('heading', { name: t('console.mfa.title.challenge') })).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByText(t('console.mfa.manual'))).toBeNull();
    await submit('654321');
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe('/');
    });
  });
});

describe('the MFA page, when it goes wrong', () => {
  it.each(['12345', '1234567', 'abcdef', ''])('does not send the code "%s"', async (code) => {
    const auth = renderMfa();
    fireEvent.change(await field(), { target: { value: code } });
    const verify = screen.getByRole<HTMLButtonElement>('button', { name: t('console.mfa.verify') });
    expect(verify.disabled).toBe(true);
    expect(auth.verifyMfa).not.toHaveBeenCalled();
  });

  it('says "Code not accepted" for a wrong code, empties the field and lets the person retry', async () => {
    const auth = renderMfa({ verifyMfa: vi.fn(() => Promise.resolve('rejected' as const)) });
    await submit('111111');
    expect((await screen.findByRole('alert')).textContent).toBe(t('console.mfa.rejected'));
    expect(screen.getByLabelText<HTMLInputElement>(t('console.mfa.code')).value).toBe('');
    expect(auth.startStaffSession).not.toHaveBeenCalled();
  });

  it('sends nothing when the form is submitted with a bad code', async () => {
    const auth = renderMfa();
    const input = await field();
    fireEvent.change(input, { target: { value: '12ab' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    await Promise.resolve();
    expect(auth.verifyMfa).not.toHaveBeenCalled();
  });

  it('sends one code while the answer is pending', async () => {
    const auth = renderMfa({ verifyMfa: vi.fn(() => new Promise<'verified'>(() => undefined)) });
    const input = await field();
    fireEvent.change(input, { target: { value: '123456' } });
    const form = input.closest('form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await Promise.resolve();
    expect(auth.verifyMfa).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: t('console.mfa.verify') }).disabled,
    ).toBe(true);
  });

  it('takes a second code after a rejected one', async () => {
    const verifyMfa = vi
      .fn<AuthContextValue['verifyMfa']>()
      .mockResolvedValueOnce('rejected')
      .mockResolvedValueOnce('verified');
    renderMfa({ verifyMfa });
    await submit('111111');
    await screen.findByRole('alert');
    await submit('222222');
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe('/');
    });
    expect(verifyMfa).toHaveBeenNthCalledWith(2, 'factor-new', '222222');
  });

  it('says it could not verify when the call fails', async () => {
    renderMfa({ verifyMfa: vi.fn(() => Promise.resolve('failed' as const)) });
    await submit('111111');
    expect((await screen.findByRole('alert')).textContent).toBe(t('console.mfa.failed'));
  });

  it.each([
    ['not_staff', '/no-access?cause=not_staff'],
    ['restricted', '/no-access?cause=restricted'],
  ] as const)('sends %s to %s and signs this tab out', async (outcome, target) => {
    const auth = renderMfa({ startStaffSession: vi.fn(() => Promise.resolve(outcome)) });
    await submit('123456');
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe(target);
    });
    expect(auth.endLocal).toHaveBeenCalledTimes(1);
  });

  it.each(['mfa_required', 'failed'] as const)(
    'stays on the page with a failure when the session start says %s after a good code',
    async (outcome) => {
      renderMfa({ startStaffSession: vi.fn(() => Promise.resolve(outcome)) });
      await submit('123456');
      expect((await screen.findByRole('alert')).textContent).toBe(t('console.mfa.failed'));
      // The key and the QR code left the page when the code was accepted; the code is asked for again.
      expect(document.body.textContent).not.toContain(ENROLL.secret);
      expect(screen.queryByRole('img')).toBeNull();
    },
  );

  it('says it could not start when the factor cannot be set up, with a way back', async () => {
    renderMfa({ beginMfa: vi.fn(() => Promise.resolve({ kind: 'failed' as const })) });
    expect((await screen.findByRole('alert')).textContent).toBe(t('console.mfa.startFailed'));
    expect(
      screen.getByRole('link', { name: t('console.auth.back_to_login') }).getAttribute('href'),
    ).toBe('/login');
  });

  it('goes to the sign-in page when nobody is signed in in this tab (a reload)', async () => {
    const auth = renderMfa({ staff: null });
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe('/login');
    });
    expect(auth.beginMfa).not.toHaveBeenCalled();
  });

  it('asks for the factor once under React StrictMode', async () => {
    const { StrictMode } = await import('react');
    const auth = fakeAuth({ staff: STAFF, beginMfa: vi.fn(() => Promise.resolve(ENROLL)) });
    const router = createMemoryRouter([{ path: '/mfa', element: <MfaPage /> }], {
      initialEntries: ['/mfa'],
    });
    render(
      <StrictMode>
        <I18nextProvider i18n={consoleI18n}>
          <AuthContext.Provider value={auth}>
            <RouterProvider router={router} />
          </AuthContext.Provider>
        </I18nextProvider>
      </StrictMode>,
    );
    await field();
    expect(auth.beginMfa).toHaveBeenCalledTimes(1);
  });
});
