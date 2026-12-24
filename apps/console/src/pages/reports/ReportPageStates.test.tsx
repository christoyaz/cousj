// The report page after its first read (design 06 §8, §9.3; 07 5.11; WCAG 1.4.4, 2.4.3): a failed re-read is said,
// a refocus does not repeat the audited read, a decision keeps keyboard focus on the page and is seen by the member
// page, a reopened report offers the step again, and the decide column never lies over the report.
import { focusManager, onlineManager } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Link } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { createQueryClient } from '../../api/query-client';
import { consoleI18n } from '../../i18n';
import { UserDetailPage } from '../users/UserDetailPage';
import { ReportDetailPage } from './ReportDetailPage';
import { asStaff, fakeClient, ok, refused, renderPage, type Answer, type Call } from './testing';

const t = (key: string, options?: Record<string, unknown>) => consoleI18n.t(key, options);
const MEMBER_LINK = 'to member';
const RID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const ACTION = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const AT = '2026-12-17T08:00:00+00:00';
const UID = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const MAYA = { user_id: UID, display_name: 'Maya Khoury' };
const OMAR = { user_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', display_name: 'Omar Haddad' };
const REASON = 'Asked a rider for cash twice.';

const report = (status: string) => ({
  id: RID,
  target_kind: 'member',
  category: 'harassment',
  source: 'chat',
  status,
  escalated: status === 'escalated',
  created_at: AT,
  target: MAYA,
  reporter: OMAR,
  assigned_to: null,
  note: 'Please look.',
  resolution_reason: null,
  updated_at: AT,
  closed_at: status === 'dismissed' || status === 'actioned' ? AT : null,
  has_conversation: false,
  evidence: null,
  target_history: {
    account_status: 'active',
    reports_received_12m: 0,
    blocking_cancellations: 0,
    sanctions: [],
  },
  related: [],
});
const user = (over: Record<string, unknown> = {}) => ({
  ...MAYA,
  faculty: null,
  account_status: 'active',
  suspended_until: null,
  active_action_id: null,
  member_since: '2026-09-14',
  last_sign_in: '2026-12-17',
  verified: false,
  verified_on: null,
  attestations: { age_18_plus: null, driving: null, charter: null },
  reports: { received: 0, filed: 0 },
  reliability: { window_months: 12, no_shows: 0, late_cancellations: 0 },
  blocks: { system_cancellations: 0 },
  staff_roles: [] as string[],
  ...over,
});
const preview = {
  trips_cancelled: 0,
  bookings_cancelled: 0,
  passengers_affected: 0,
  series_affected: 0,
  held_amount_returned_minor: 0,
  suggested: 'warn',
};
const applied = (action = 'warn', status = 'active') => ({
  action_id: ACTION,
  action,
  ends_at: null,
  status,
  trips_cancelled: 0,
  bookings_cancelled: 0,
  reports_actioned: 1,
});
type Answers = Record<string, (call: Call) => Answer>;
function start(
  answers: Answers,
  path: string,
  roles = ['moderator'],
  queries = createQueryClient(),
) {
  const { client, calls } = fakeClient(
    asStaff(roles, (call) => {
      const a = answers[call.name];
      if (a === undefined) throw new Error(`unexpected call ${call.name}`);
      return a(call);
    }),
  );
  const router = renderPage(
    client,
    [
      { path: '/reports', Component: () => null },
      {
        path: '/reports/:id',
        element: (
          <>
            <ReportDetailPage />
            <Link to={`/users/${UID}`}>{MEMBER_LINK}</Link>
          </>
        ),
      },
      { path: '/users/:id', element: <UserDetailPage /> },
    ],
    path,
    queries,
  );
  return { router, named: (n: string) => calls.filter((c) => c.name === n) };
}
async function decide(button: string, confirm: string) {
  const b = await screen.findByRole('button', { name: button });
  await waitFor(() => expect(b).toHaveProperty('disabled', false));
  b.focus();
  fireEvent.click(b);
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox', { name: t('console.reason.label') }), {
    target: { value: REASON },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: confirm }));
}
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
});

const base: Answers = {
  admin_get_user: () => ok(user()),
  admin_preview_sanction: () => ok(preview),
  admin_entity_audit: () => ok([]),
};

describe('the member page after its report was dismissed', () => {
  it('shows the report as dismissed', async () => {
    let status = 'in_review';
    const { router } = start(
      {
        ...base,
        admin_get_user: () =>
          ok(
            user({
              reports: {
                received: 1,
                filed: 0,
                filed_recent: [],
                received_recent: [{ id: RID, category: 'harassment', status, created_at: AT }],
              },
            }),
          ),
        admin_get_report: () => ok(report(status)),
        admin_dismiss_report: () => {
          status = 'dismissed';
          return ok({
            id: RID,
            status,
            escalated: false,
            closed_at: AT,
            updated_at: AT,
            assigned_to: null,
          });
        },
      },
      `/users/${UID}`,
    );
    fireEvent.click(await screen.findByRole('link', { name: 'Harassment' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Dismiss' }));
    await decide('Dismiss', 'Dismiss');
    await screen.findByText(t('console.reports.decide.done'));
    await act(() => router.navigate(`/users/${UID}`));
    const link = await screen.findByRole('link', { name: 'Harassment' });
    await settle();
    expect(link.closest('li')?.textContent).toContain('Dismissed');
  });
});

describe('a report closed by a warning, then reopened by the admin', () => {
  it('offers the step again', async () => {
    let status = 'in_review';
    start(
      {
        ...base,
        admin_get_report: () => ok(report(status)),
        admin_apply_sanction: () => {
          status = 'actioned';
          return ok(applied());
        },
        admin_reopen_report: () => {
          status = 'in_review';
          return ok({
            id: RID,
            status,
            escalated: false,
            closed_at: null,
            updated_at: AT,
            assigned_to: null,
          });
        },
      },
      `/reports/${RID}`,
      ['admin'],
    );
    await decide(t('console.sanctions.button.warn'), t('console.sanctions.confirm.warn'));
    fireEvent.click(await screen.findByRole('radio', { name: 'Reopen' }));
    await decide('Reopen', 'Reopen');
    await screen.findByRole('radio', { name: 'Dismiss' }); // in review again
    await settle();
    expect(screen.queryByText(t('console.reports.sanction.done'))).toBeNull(); // "This report is closed as actioned."
    expect(
      screen.queryByRole('button', { name: t('console.sanctions.button.warn') }),
    ).not.toBeNull();
  });
});

describe('the tab regains focus on a report', () => {
  it('does not write another report.view audit row', async () => {
    const { named } = start(
      { ...base, admin_get_report: () => ok(report('in_review')) },
      `/reports/${RID}`,
    );
    await screen.findByRole('heading', { level: 1 });
    await settle();
    expect(named('admin_get_report')).toHaveLength(1);
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await settle();
    expect(named('admin_get_report')).toHaveLength(1);
  });
});

describe('keyboard focus after a decision', () => {
  const lost = () => document.activeElement === document.body;
  it('is not lost after a dismissal', async () => {
    let status = 'in_review';
    start(
      {
        ...base,
        admin_get_report: () => ok(report(status)),
        admin_dismiss_report: () => {
          status = 'dismissed';
          return ok({
            id: RID,
            status,
            escalated: false,
            closed_at: AT,
            updated_at: AT,
            assigned_to: null,
          });
        },
      },
      `/reports/${RID}`,
    );
    fireEvent.click(await screen.findByRole('radio', { name: 'Dismiss' }));
    await decide('Dismiss', 'Dismiss');
    await screen.findByText(t('console.reports.decide.none.dismissed'));
    await settle();
    expect(lost()).toBe(false);
  });
  it('is not lost after a warning from the report', async () => {
    let status = 'in_review';
    start(
      {
        ...base,
        admin_get_report: () => ok(report(status)),
        admin_apply_sanction: () => {
          status = 'actioned';
          return ok(applied());
        },
      },
      `/reports/${RID}`,
    );
    await decide(t('console.sanctions.button.warn'), t('console.sanctions.confirm.warn'));
    await screen.findByText(t('console.reports.sanction.done'));
    await settle();
    expect(lost()).toBe(false);
  });
});

describe('a re-read of the report that fails', () => {
  it('says so above the report it still shows (07 5.11)', async () => {
    let broken = false;
    const queries = createQueryClient();
    queries.setDefaultOptions({ queries: { retry: false } });
    start(
      {
        ...base,
        admin_get_report: () => (broken ? refused('internal', 500) : ok(report('in_review'))),
      },
      `/reports/${RID}`,
      ['moderator'],
      queries,
    );
    await screen.findByRole('heading', { level: 1 });
    broken = true;
    await act(() => queries.invalidateQueries({ queryKey: ['report', RID], exact: true }));
    expect(await screen.findByRole('alert')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).not.toBeNull();
    // The tab's focus no longer reads again, so the page offers it.
    broken = false;
    fireEvent.click(screen.getByRole('button', { name: t('console.table.retry') }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});

// 1.4.4: at 200 % text the window stays wide while the page's column does not, so the two columns follow the width
// they have (a container query, in rem of the page's text), never the window's breakpoint.
describe('the decide column', () => {
  it('sits beside the report only when the page itself is wide enough', async () => {
    start({ ...base, admin_get_report: () => ok(report('in_review')) }, `/reports/${RID}`);
    const decide = await screen.findByRole('region', { name: t('console.reports.decide.title') });
    const columns = decide.parentElement?.parentElement;
    expect(columns?.className).toMatch(/@3xl:grid-cols-/);
    expect(columns?.className).not.toMatch(/lg:/);
    expect(columns?.parentElement?.className).toContain('@container');
  });
});

describe('the network coming back', () => {
  it('does not write another report.view audit row', async () => {
    const { named } = start(
      { ...base, admin_get_report: () => ok(report('in_review')) },
      `/reports/${RID}`,
    );
    await screen.findByRole('heading', { level: 1 });
    await settle();
    act(() => {
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
    });
    await settle();
    expect(named('admin_get_report')).toHaveLength(1);
  });
});

describe('the member page while the report is still being read again', () => {
  it('already shows the decision', async () => {
    let status = 'in_review';
    let reads = 0;
    const queries = createQueryClient();
    const { router } = start(
      {
        ...base,
        admin_get_user: () =>
          ok(
            user({
              reports: {
                received: 1,
                filed: 0,
                filed_recent: [],
                received_recent: [{ id: RID, category: 'harassment', status, created_at: AT }],
              },
            }),
          ),
        admin_get_report: () => {
          reads += 1;
          // The read after the decision never answers.
          return reads === 1 ? ok(report(status)) : (new Promise<Answer>(() => undefined) as never);
        },
        admin_dismiss_report: () => {
          status = 'dismissed';
          return ok({
            id: RID,
            status,
            escalated: false,
            closed_at: AT,
            updated_at: AT,
            assigned_to: null,
          });
        },
      },
      `/users/${UID}`,
      ['moderator'],
      queries,
    );
    fireEvent.click(await screen.findByRole('link', { name: 'Harassment' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Dismiss' }));
    await decide('Dismiss', 'Dismiss');
    await settle();
    await act(() => router.navigate(`/users/${UID}`));
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Harassment' }).closest('li')?.textContent).toContain(
        'Dismissed',
      ),
    );
  });
});

describe('a first read that fails', () => {
  it('offers Retry, and puts focus on the report once it reads', async () => {
    let broken = true;
    const queries = createQueryClient();
    queries.setDefaultOptions({ queries: { retry: false } });
    start(
      {
        ...base,
        admin_get_report: () => (broken ? refused('internal', 500) : ok(report('in_review'))),
      },
      `/reports/${RID}`,
      ['moderator'],
      queries,
    );
    const retry = await screen.findByRole('button', { name: t('console.table.retry') });
    broken = false;
    retry.focus();
    fireEvent.click(retry);
    const title = await screen.findByRole('heading', { level: 1 });
    await waitFor(() => expect(document.activeElement).toBe(title));
  });

  it('offers no Retry for a report that is not there', async () => {
    const queries = createQueryClient();
    queries.setDefaultOptions({ queries: { retry: false } });
    start(
      { ...base, admin_get_report: () => refused('not_found', 404) },
      `/reports/${RID}`,
      ['moderator'],
      queries,
    );
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: t('console.table.retry') })).toBeNull();
  });
});

// A colleague acted first (the server answers forbidden), or the answer to a recorded step was lost.
const LOST: Answer = {
  data: null,
  error: { code: '', message: 'TypeError: Failed to fetch', details: null, hint: null },
  status: 0,
};
const cancel = () =>
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: t('console.reason.cancel') }),
  );
const badge = (status: string) => screen.queryAllByText(t(`console.reports.status.${status}`));

describe('a report a colleague escalated while the moderator was writing', () => {
  async function refusedStep(rpc: string, choose: () => Promise<void>) {
    let status = 'in_review';
    const { named } = start(
      {
        ...base,
        admin_get_report: () => ok(report(status)),
        [rpc]: () => {
          status = 'escalated';
          return refused('forbidden', 403);
        },
      },
      `/reports/${RID}`,
    );
    await choose();
    await waitFor(() => expect(named(rpc)).toHaveLength(1));
    await settle();
    if (screen.queryByRole('dialog') !== null) cancel();
    await settle();
    expect(badge('escalated').length).toBeGreaterThan(0);
  }
  it('is read again after a refused Dismiss', () =>
    refusedStep('admin_dismiss_report', async () => {
      fireEvent.click(await screen.findByRole('radio', { name: 'Dismiss' }));
      await decide('Dismiss', 'Dismiss');
    }));
  it('is read again once a refused warning is closed', () =>
    refusedStep('admin_apply_sanction', () =>
      decide(t('console.sanctions.button.warn'), t('console.sanctions.confirm.warn')),
    ));
});

describe('a dismissal that was recorded but not answered', () => {
  it('shows after Cancel', async () => {
    let status = 'in_review';
    start(
      {
        ...base,
        admin_get_report: () => ok(report(status)),
        admin_dismiss_report: () => {
          status = 'dismissed';
          return LOST;
        },
      },
      `/reports/${RID}`,
    );
    fireEvent.click(await screen.findByRole('radio', { name: 'Dismiss' }));
    await decide('Dismiss', 'Dismiss');
    await settle();
    expect(badge('dismissed')).toHaveLength(0); // not read under the open dialog
    cancel();
    await settle();
    expect(badge('dismissed').length).toBeGreaterThan(0);
  });
});

describe('a lost dismissal whose retry is refused as already done', () => {
  it('reads the report again once, not again when the dialog is closed', async () => {
    let sent = 0;
    const { named } = start(
      {
        ...base,
        admin_get_report: () => ok(report('in_review')),
        admin_dismiss_report: () => (++sent === 1 ? LOST : refused('invalid_state', 409)),
      },
      `/reports/${RID}`,
    );
    fireEvent.click(await screen.findByRole('radio', { name: 'Dismiss' }));
    await decide('Dismiss', 'Dismiss');
    await settle();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(named('admin_dismiss_report')).toHaveLength(2));
    await settle();
    const reads = named('admin_get_report').length;
    cancel();
    await settle();
    expect(named('admin_get_report')).toHaveLength(reads);
  });
});
