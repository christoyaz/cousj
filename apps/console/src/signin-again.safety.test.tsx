// A step refused because the sign-in or its second factor is too old (design 06 §8.2, §4.5; 08 §5.9): the dialog and
// its reason stay; an owed code is answered in the dialog, an old sign-in is said, with the way to sign in again.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from './auth/AuthProvider';
import { fakeAuth } from './auth/test-auth';
import { consoleI18n } from './i18n';
import { asStaff, fakeClient, ok, refused, renderPage } from './pages/reports/testing';
import { StaffPage } from './pages/staff/StaffPage';

const t = (key: string, values?: Record<string, unknown>) => consoleI18n.t(key, values);
const ID = '00000000-0000-4000-8000-0000000000a1';
const REASON = 'Left the moderation team.';
const staff = [
  {
    user_id: ID,
    display_name: 'Rita Nader',
    account_status: 'active',
    last_sign_in_at: '2026-12-17T08:00:00+00:00',
    mfa_enrolled: true,
    roles: [{ role: 'moderator', granted_at: '2026-12-17T08:00:00+00:00', granted_by: null }],
  },
];

async function refusedRevoke(code: string, auth = fakeAuth()) {
  const { client, calls } = fakeClient(
    asStaff(['admin'], (call) =>
      call.name === 'admin_list_staff' ? ok(staff) : refused(code, 401),
    ),
  );
  const element = (
    <AuthContext.Provider value={auth}>
      <StaffPage />
    </AuthContext.Provider>
  );
  renderPage(client, [{ path: '/', element }], '/');
  const values = { role: t('console.staff.role.moderator'), name: 'Rita Nader' };
  fireEvent.click(
    await screen.findByRole('button', { name: t('console.staff.revoke.title', values) }),
  );
  const dialog = within(screen.getByRole('dialog'));
  const reason = dialog.getByRole<HTMLTextAreaElement>('textbox', {
    name: t('console.reason.label'),
  });
  fireEvent.change(reason, { target: { value: REASON } });
  fireEvent.click(dialog.getByRole('button', { name: t('console.staff.revoke.confirm') }));
  await dialog.findByRole('alert');
  const sent = () => calls.filter((call) => call.name === 'admin_revoke_role').length;
  return { dialog, reason, auth, sent };
}
type InDialog = Awaited<ReturnType<typeof refusedRevoke>>['dialog'];
const answer = (dialog: InDialog, code: string) => {
  fireEvent.change(dialog.getByRole('textbox', { name: t('console.stepup.code') }), {
    target: { value: code },
  });
  fireEvent.click(dialog.getByRole('button', { name: t('console.stepup.verify') }));
};

afterEach(cleanup);

describe('a second factor owed again', () => {
  const owed = () =>
    fakeAuth({
      beginMfa: vi.fn(() => Promise.resolve({ kind: 'challenge' as const, factorId: 'f1' })),
    });

  it('is answered in the dialog, which keeps the reason; Confirm then sends again', async () => {
    const { dialog, reason, auth, sent } = await refusedRevoke('mfa_required', owed());
    answer(dialog, '123456');
    await dialog.findByText(t('console.stepup.done'));
    expect(auth.verifyMfa).toHaveBeenCalledWith('f1', '123456');
    // It would drop the staff session and with it the page (RequireStaff).
    expect(auth.startStaffSession).not.toHaveBeenCalled();
    expect(reason.value).toBe(REASON);
    expect(sent()).toBe(1);
    fireEvent.click(dialog.getByRole('button', { name: t('console.staff.revoke.confirm') }));
    await waitFor(() => expect(sent()).toBe(2));
  });

  it('says a refused code and lets another be typed', async () => {
    const auth = owed();
    auth.verifyMfa = vi.fn(() => Promise.resolve('rejected' as const));
    const { dialog } = await refusedRevoke('mfa_required', auth);
    answer(dialog, '000000');
    await dialog.findByText(t('console.mfa.rejected'));
    // The box again has the focus, as on /mfa (06 §8.3).
    const box = dialog.getByRole('textbox', { name: t('console.stepup.code') });
    await waitFor(() => expect(document.activeElement).toBe(box));
  });

  it('never enrols in the dialog: with no factor to answer it offers a new sign-in', async () => {
    const auth = fakeAuth({
      beginMfa: vi.fn(() =>
        Promise.resolve({ kind: 'enroll' as const, factorId: 'f2', qrCode: '', secret: 'x' }),
      ),
    });
    const { dialog } = await refusedRevoke('mfa_required', auth);
    answer(dialog, '123456');
    await dialog.findByRole('button', { name: t('console.stepup.signIn') });
    expect(auth.verifyMfa).not.toHaveBeenCalled();
  });
});

describe('a sign-in too old for the step', () => {
  it('keeps the reason on screen, says to copy it, and offers to sign in again', async () => {
    const { dialog, reason, auth } = await refusedRevoke('reauth_required');
    expect(dialog.getByText(t('console.stepup.copy'))).toBeTruthy();
    expect(reason.value).toBe(REASON);
    expect(auth.endLocal).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole('button', { name: t('console.stepup.signIn') }));
    expect(auth.endLocal).toHaveBeenCalledWith();
  });
});
