// The console's shared behaviour (design 06 §8.2 to §8.4): a read that fails again is said, never drawn as the old
// all-clear; a refused overview is not asked every minute; a passing fault does not take a staff member's role
// away; the contests queue polls; an empty list is announced; focus stays in the page; an audit entry of a rules
// setting opens the page that shows it.
import {
  focusManager,
  onlineManager,
  QueryClientProvider,
  type QueryClient,
} from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from './api/query-client';
import { AuthContext } from './auth/AuthProvider';
import { fakeAuth } from './auth/test-auth';
import { useStaff } from './auth/useStaff';
import { AuditTrail } from './components/AuditTrail';
import { DataTable } from './components/DataTable';
import { consoleI18n } from './i18n';
import { AuditPage } from './pages/audit/AuditPage';
import { ContestsPage } from './pages/contests/ContestsPage';
import { MfaPage } from './pages/mfa/MfaPage';
import { OverviewPage } from './pages/overview/OverviewPage';
import {
  asStaff,
  fakeClient,
  ok,
  refused,
  renderPage,
  staffWhoami,
  type Answer,
  type Call,
} from './pages/reports/testing';
import { SettingsPage } from './pages/settings/SettingsPage';
import { StaffPage } from './pages/staff/StaffPage';

const t = consoleI18n.t.bind(consoleI18n);
const AT = '2026-12-18T08:00:00+00:00';
const REASON = 'Longer notice for the demo';
const pause = (ms = 40) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const reasonBox = () => screen.getByRole('textbox', { name: t('console.reason.label') });
const quiet = {
  campus_id: null,
  reports: {
    open_unassigned: 0,
    assigned_to_me: 0,
    escalated: 0,
    queue_total: 0,
    oldest_open_at: null,
    overdue: 0,
  },
  contests: { open: 0, overdue: 0 },
  campuses: [],
};
const row = (key: string, value: unknown, value_schema: unknown, group: string) => ({
  key,
  value,
  value_schema,
  editable: true,
  group,
  phase: 'Core',
  description_key: null,
  version: 3,
  updated_at: '2026-12-18T08:00:00+00:00',
  reason: null,
});
const tick = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

const ADMIN = '00000000-0000-4000-8000-0000000000a1';
const MOD = '00000000-0000-4000-8000-0000000000b2';
const member = (id: string, name: string, role: string) => ({
  user_id: id,
  display_name: name,
  account_status: 'active',
  roles: [{ role, granted_at: AT, granted_by: null }],
  last_sign_in_at: AT,
  mfa_enrolled: true,
});
async function revokeOmar(after: () => Answer) {
  let revoked = false;
  const { client } = fakeClient((c: Call) => {
    if (c.name === 'admin_revoke_role') {
      revoked = true;
      return ok({ user_id: MOD, role: 'moderator' });
    }
    if (c.name === 'admin_list_staff')
      return revoked
        ? after()
        : ok([member(ADMIN, 'Rita Nader', 'admin'), member(MOD, 'Omar Haddad', 'moderator')]);
    throw new Error(c.name);
  });
  renderPage(client, [{ path: '/staff', element: <StaffPage /> }], '/staff');
  const button = await screen.findByRole('button', { name: /Revoke .* from Omar Haddad/ });
  button.focus();
  fireEvent.click(button);
  type(reasonBox(), 'Leaves the moderation rota today.');
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: t('console.staff.revoke.confirm'),
    }),
  );
  await screen.findByText(/no longer has the role/);
  await pause();
}
const wrapTable = (total: number) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <I18nextProvider i18n={consoleI18n}>
        <DataTable<{ id: string }>
          caption="Queue"
          queryKey={['q']}
          columns={[{ id: 'id', header: 'Id', cell: (r) => r.id }]}
          rowKey={(r) => r.id}
          emptyText="No open report"
          fetchPage={({ cursor }) =>
            Promise.resolve({
              rows: total === 0 ? [] : [{ id: cursor ?? 'first' }],
              nextCursor: total > 1 && cursor === null ? 'second' : null,
            })
          }
        />
      </I18nextProvider>
    </QueryClientProvider>,
  );

describe('a re-read that fails is said', () => {
  it.each(['forbidden', 'mfa_required'])(
    'Overview: says so when the next read is refused (%s), not "Nothing needs you"',
    async (code) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      let answer: Answer = ok(quiet);
      const { client, calls } = fakeClient(() => answer);
      renderPage(client, [{ path: '/', element: <OverviewPage /> }], '/');
      await screen.findByText('Nothing needs you right now.');
      answer = refused(code, 403);
      await tick(61_000);
      await waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(2));
      await tick(100);
      expect(screen.queryByRole('alert'), 'an alert says the read failed').not.toBeNull();
    },
  );

  it('AuditTrail: says so when the re-read after a decision fails', async () => {
    let answer: Answer = ok([]);
    const { client, calls } = fakeClient(() => answer);
    const queries = createQueryClient();
    renderPage(
      client,
      [{ path: '/', element: <AuditTrail entity="report" id="r1" /> }],
      '/',
      queries,
    );
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    answer = refused('forbidden', 403);
    await act(async () => {
      await queries.invalidateQueries({ queryKey: ['report', 'r1'] });
    });
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(await screen.findByRole('alert'), 'an alert says the read failed').toBeTruthy();
  });
});

describe('a refused overview', () => {
  it('is not asked again every minute', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { client, calls } = fakeClient(() => refused('forbidden', 403));
    renderPage(client, [{ path: '/', element: <OverviewPage /> }], '/');
    await screen.findByRole('alert');
    const reads = () => calls.filter((c) => c.name === 'admin_overview').length;
    const before = reads();
    await tick(185_000);
    expect(reads() - before, 'reads in the 3 minutes after the refusal').toBe(0);
  });
});

describe('a role that cannot be read again', () => {
  it('on a window focus does not throw away what an admin is typing', async () => {
    let down = false;
    const { client } = fakeClient((call) =>
      down
        ? { data: null, error: { message: 'x' }, status: 0 }
        : asStaff(['admin'], () =>
            ok([row('app.max', 4, { type: 'integer', minimum: 1, maximum: 9 }, 'public_config')]),
          )(call),
    );
    vi.useFakeTimers({ toFake: ['Date'] });
    renderPage(client, [{ path: '/settings', element: <SettingsPage /> }], '/settings');
    const field = await screen.findByRole('spinbutton', { name: /app\.max/ });
    fireEvent.change(field, { target: { value: '7' } });
    // Six minutes later the admin comes back to the tab while the network is briefly away.
    vi.setSystemTime(Date.now() + 6 * 60_000);
    down = true;
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByText('These settings are for admins.')).toBeNull();
    expect(screen.getByRole<HTMLInputElement>('spinbutton', { name: /app\.max/ }).value).toBe('7');
  });
});

describe('an empty list', () => {
  it('is announced in the live region that announced the loading', async () => {
    wrapTable(0);
    await screen.findByText('No open report');
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('The list is empty.'));
  });
});

describe('a refused MFA code', () => {
  it('puts focus in the code box after a refused code', async () => {
    const router = createMemoryRouter([{ path: '/', element: <MfaPage /> }]);
    render(
      <I18nextProvider i18n={consoleI18n}>
        <AuthContext.Provider
          value={fakeAuth({
            staff: {} as never,
            beginMfa: () => Promise.resolve({ kind: 'challenge', factorId: 'f' }),
            verifyMfa: () => Promise.resolve('rejected'),
          })}
        >
          <RouterProvider router={router} />
        </AuthContext.Provider>
      </I18nextProvider>,
    );
    const box = await screen.findByLabelText('6-digit code');
    fireEvent.change(box, { target: { value: '123456' } });
    const verify = screen.getByRole('button', { name: 'Verify' });
    verify.focus();
    fireEvent.click(verify);
    await screen.findByRole('alert');
    await waitFor(() => expect((box as HTMLInputElement).value).toBe(''));
    expect(document.activeElement).toBe(box);
  });
});

describe('the staff page after a revoke', () => {
  it('T1 keeps the focus in the page after a revoke', async () => {
    await revokeOmar(() => ok([member(ADMIN, 'Rita Nader', 'admin')]));
    expect(document.activeElement).not.toBe(document.body);
  });
  it('T2 warns when the list could not be read again, instead of still listing the revoked role', async () => {
    await revokeOmar(() => refused('internal_error', 500));
    const stale = screen.queryByRole('button', { name: /Revoke .* from Omar Haddad/ }) !== null;
    expect({ stale, told: screen.queryByRole('alert') !== null }).not.toEqual({
      stale: true,
      told: false,
    });
  });
});

describe('an audit entry for a rules setting', () => {
  it('A1 links a rules setting to the page that shows it', async () => {
    const { client } = fakeClient((c) =>
      c.name === 'admin_list_staff'
        ? ok([])
        : ok({
            next_cursor: null,
            rows: [
              {
                id: 1,
                at: AT,
                actor: { user_id: ADMIN, display_name: 'Rita Nader' },
                action: 'settings.update',
                entity: 'setting',
                entity_id: 'cancel.passenger_late_before',
                reason: REASON,
                diff: { version: 2 },
                withheld: false,
              },
            ],
          }),
    );
    renderPage(client, [{ path: '/audit', element: <AuditPage /> }], '/audit');
    fireEvent.click(await screen.findByRole('button', { name: /^Details of/ }));
    expect(
      screen.getByRole('link', { name: t('console.auditLog.detail.open') }).getAttribute('href'),
    ).toBe('/rules');
  });
});

describe('the contests queue', () => {
  it('Q1 polls every 60 s while the tab is visible (06 §8.4)', async () => {
    const queries = createQueryClient();
    const { client } = fakeClient(() => ok({ rows: [], next_cursor: null }));
    renderPage(client, [{ path: '/contests', element: <ContestsPage /> }], '/contests', queries);
    await screen.findByText(t('console.contests.empty'));
    const observer = queries.getQueryCache().findAll({ queryKey: ['contests'] })[0]?.observers[0];
    const interval = observer?.options.refetchInterval;
    expect(typeof interval === 'function' && observer && interval(observer.getCurrentQuery())).toBe(
      60_000,
    );
  });
});

// The console's own query client from here on: it is what drops what a refused caller had read.
const lost: Answer = { data: null, error: { message: 'x' }, status: 0 };
const reread = (queries: QueryClient, key: string) =>
  act(async () => {
    await queries.invalidateQueries({ queryKey: [key] });
  });
const console_ = () => {
  const queries = createQueryClient();
  queries.setDefaultOptions({ queries: { retry: false } });
  return queries;
};

describe('what a refused caller had read is dropped, and stays dropped', () => {
  it.each(['forbidden', 'mfa_required', 'reauth_required'])(
    'the overview (%s, then a lost connection)',
    async (code) => {
      let answer: Answer = ok(quiet);
      const { client } = fakeClient(() => answer);
      const queries = console_();
      renderPage(client, [{ path: '/', element: <OverviewPage /> }], '/', queries);
      await screen.findByText(t('console.overview.needs.empty'));
      for (const next of [refused(code, 403), lost]) {
        answer = next;
        await reread(queries, 'overview');
        await pause();
        expect(screen.queryByText(t('console.overview.needs.empty'))).toBeNull();
        expect(screen.getByRole('alert')).toBeTruthy();
      }
    },
  );

  it('the admin role', async () => {
    let answer: Answer = ok(staffWhoami(['admin']));
    const { client } = fakeClient(() => answer);
    const queries = console_();
    const Role = () => <p>{useStaff()?.admin === true ? 'admin here' : 'no role'}</p>;
    renderPage(client, [{ path: '/', element: <Role /> }], '/', queries);
    await screen.findByText('admin here');
    for (const next of [refused('forbidden', 403), lost]) {
      answer = next;
      await reread(queries, 'whoami');
      await pause();
      expect(screen.queryByText('admin here')).toBeNull();
    }
  });

  it('the staff list', async () => {
    let answer: Answer = ok([member(ADMIN, 'Rita Nader', 'admin')]);
    const { client } = fakeClient(() => answer);
    const queries = console_();
    renderPage(client, [{ path: '/staff', element: <StaffPage /> }], '/staff', queries);
    await screen.findByText('Rita Nader');
    answer = refused('forbidden', 403);
    await reread(queries, 'staff');
    await pause();
    expect(screen.queryByText('Rita Nader')).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();
  });
});

describe('a passing fault keeps what was read, and says so', () => {
  it('on the overview', async () => {
    let answer: Answer = ok(quiet);
    const { client } = fakeClient(() => answer);
    const queries = console_();
    renderPage(client, [{ path: '/', element: <OverviewPage /> }], '/', queries);
    await screen.findByText(t('console.overview.needs.empty'));
    answer = lost;
    await reread(queries, 'overview');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText(t('console.overview.needs.empty'))).toBeTruthy();
  });

  it('on the audit trail', async () => {
    let answer: Answer = ok([]);
    const { client } = fakeClient(() => answer);
    const queries = console_();
    renderPage(
      client,
      [{ path: '/', element: <AuditTrail entity="report" id="r1" /> }],
      '/',
      queries,
    );
    await screen.findByText(t('console.audit.empty.report'));
    answer = lost;
    await reread(queries, 'report');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText(t('console.audit.empty.report'))).toBeTruthy();
  });
});

describe('a refused contests queue', () => {
  it('is not asked again every minute', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { client, calls } = fakeClient(() => refused('forbidden', 403));
    renderPage(client, [{ path: '/contests', element: <ContestsPage /> }], '/contests', console_());
    await screen.findByRole('alert');
    const before = calls.length;
    await tick(185_000);
    expect(calls.length - before).toBe(0);
  });
});

describe('a code accepted but no session', () => {
  it('puts the focus back in the code box', async () => {
    const router = createMemoryRouter([{ path: '/', element: <MfaPage /> }]);
    render(
      <I18nextProvider i18n={consoleI18n}>
        <AuthContext.Provider
          value={fakeAuth({
            staff: {} as never,
            beginMfa: () => Promise.resolve({ kind: 'challenge', factorId: 'f' }),
            verifyMfa: () => Promise.resolve('verified'),
            startStaffSession: () => Promise.resolve('failed' as never),
          })}
        >
          <RouterProvider router={router} />
        </AuthContext.Provider>
      </I18nextProvider>,
    );
    const box = await screen.findByLabelText('6-digit code');
    fireEvent.change(box, { target: { value: '123456' } });
    const verify = screen.getByRole('button', { name: 'Verify' });
    verify.focus();
    fireEvent.click(verify);
    await screen.findByRole('alert');
    await waitFor(() => expect(document.activeElement).toBe(box));
  });
});
