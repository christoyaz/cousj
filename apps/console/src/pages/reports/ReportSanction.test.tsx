// Warn or suspend the reported member from the report page (design 06 §9.3 Actions; demo scene DS-08: "Take, then Warn,
// a reason, the button Warn…"). The section reuses the Decide controls of the Sanctions page (DecideControls) with
// this report as the one it closes, and shows only while the server would take the step: a report in review, or an
// escalated one for an admin. The server checks every rule again (R-3, R-15). Queried by role and name (09 §4.10).
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { consoleI18n } from '../../i18n';
import { ReportDetailPage } from './ReportDetailPage';
import { asStaff, fakeClient, ok, refused, renderPage, type Answer, type Call } from './testing';

const t = (key: string, options?: Record<string, unknown>) => consoleI18n.t(key, options);
const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const ACTION = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const AT = '2026-12-17T08:00:00+00:00';
const OTHER = { user_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', display_name: 'Omar Haddad' };
const MAYA = { user_id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f', display_name: 'Maya Khoury' };
const REASON = 'Asked a rider for cash twice.';

function report(status: string) {
  return {
    id: ID,
    target_kind: 'member',
    category: 'asked_for_cash_or_fare',
    source: 'chat',
    status,
    escalated: status === 'escalated',
    created_at: AT,
    target: MAYA,
    reporter: OTHER,
    assigned_to: null,
    note: 'Please look.',
    resolution_reason: null,
    updated_at: AT,
    closed_at: status === 'actioned' ? AT : null,
    has_conversation: false,
    evidence: null,
    target_history: {
      account_status: 'active',
      reports_received_12m: 0,
      blocking_cancellations: 0,
      sanctions: [],
    },
    related: [],
  };
}

const member = (over: Record<string, unknown> = {}) => ({
  user_id: MAYA.user_id,
  display_name: MAYA.display_name,
  account_status: 'active',
  suspended_until: null,
  staff_roles: [] as string[],
  active_action_id: null,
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
const applied = {
  action_id: ACTION,
  action: 'warn',
  ends_at: null,
  status: 'active',
  trips_cancelled: 0,
  bookings_cancelled: 0,
  reports_actioned: 1,
};

const routes = [
  { path: '/reports', Component: () => null },
  { path: '/reports/:id', Component: ReportDetailPage },
];

/** A console whose report closes as actioned once the warning is applied. */
function setup(status: string, roles: string[], extra: (call: Call) => Answer | null = () => null) {
  let current = report(status);
  const { client, calls } = fakeClient(
    asStaff(roles, (call) => {
      const answer = extra(call);
      if (answer !== null) return answer;
      switch (call.name) {
        case 'admin_get_report':
          return ok(current);
        case 'admin_get_user':
          return ok(member());
        case 'admin_preview_sanction':
          return ok(preview);
        case 'admin_apply_sanction':
          current = { ...current, status: 'actioned', closed_at: AT };
          return ok(applied);
        case 'admin_entity_audit': // the trail holds the warning once it is applied (06 §9.3: "the warn appears in its Audit trail block")
          return ok(
            current.status === 'actioned'
              ? [{ action: 'moderation.warn', at: AT, actor: MAYA, reason: REASON, diff: {} }]
              : [],
          );
        default:
          throw new Error(`unexpected call ${call.name}`);
      }
    }),
  );
  renderPage(client, routes, `/reports/${ID}`);
  return { calls, named: (name: string) => calls.filter((c) => c.name === name) };
}

const title = () => t('console.reports.sanction.title');
const section = () => screen.findByRole('region', { name: title() });
const warnButton = (panel: HTMLElement) =>
  within(panel).getByRole('button', { name: t('console.sanctions.button.warn') });

describe('the report page offers Warn and Suspend', () => {
  afterEach(cleanup);

  it('shows the section on a report in review, reading the reported member once', async () => {
    const { named } = setup('in_review', ['moderator']);
    const panel = await section();
    await within(panel).findByText(t('console.sanctions.impact.warn'));
    expect(named('admin_get_user')).toHaveLength(1);
    expect(named('admin_get_user')[0]?.args).toEqual({ p_user_id: MAYA.user_id });
    expect(
      within(panel)
        .getAllByRole('radio')
        .map((r) => (r as HTMLInputElement).value),
    ).toEqual(['warn', 'suspend_7d', 'suspend_30d']);
    // A moderator has no ban (an admin's step, 06 §9.5).
    expect(
      within(panel).queryByRole('button', { name: t('console.sanctions.ban.button') }),
    ).toBeNull();
  });

  it('warns with a reason, names this report as the one to close, then shows the report as actioned', async () => {
    const { named } = setup('in_review', ['moderator']);
    const panel = await section();
    await waitFor(() => expect(warnButton(panel)).toHaveProperty('disabled', false));
    fireEvent.click(warnButton(panel));
    const dialog = await screen.findByRole('dialog', { name: t('console.sanctions.button.warn') });
    fireEvent.change(within(dialog).getByRole('textbox', { name: t('console.reason.label') }), {
      target: { value: REASON },
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: t('console.sanctions.confirm.warn') }),
    );
    expect(await screen.findByText(t('console.reports.sanction.done'))).toBeTruthy();
    const args = named('admin_apply_sanction')[0]?.args as Record<string, unknown>;
    expect(args).toMatchObject({
      p_user_id: MAYA.user_id,
      p_action: 'warn',
      p_reason: REASON,
      p_report_ids: [ID],
    });
    expect(args['p_client_request_id']).toMatch(/^[0-9a-f-]{36}$/);
    // The report is read again and now closed: the page shows it, and no step is offered a second time.
    expect(await screen.findByText(t('console.reports.status.actioned'))).toBeTruthy();
    expect(named('admin_get_report')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: t('console.sanctions.button.warn') })).toBeNull();
    // DS-08: the warning appears in the report's Audit trail block, which was read again with the report.
    const trail = await screen.findByRole('region', { name: t('console.audit.title') });
    expect(await within(trail).findByText(t('console.audit.action.moderation.warn'))).toBeTruthy();
    expect(named('admin_entity_audit')).toHaveLength(2);
  });

  it('offers no step on an open report and never reads the member', async () => {
    const { named } = setup('open', ['moderator']);
    await screen.findByRole('region', { name: t('console.reports.decide.title') });
    expect(screen.queryByRole('region', { name: title() })).toBeNull();
    expect(named('admin_get_user')).toHaveLength(0);
  });

  it('offers no step on a closed report', async () => {
    const { named } = setup('actioned', ['admin']);
    await screen.findByRole('region', { name: t('console.reports.decide.title') });
    expect(screen.queryByRole('region', { name: title() })).toBeNull();
    expect(named('admin_get_user')).toHaveLength(0);
  });

  it('leaves an escalated report to an admin: a moderator gets no step, an admin does, with a ban', async () => {
    setup('escalated', ['moderator']);
    await screen.findByRole('region', { name: t('console.reports.decide.title') });
    expect(screen.queryByRole('region', { name: title() })).toBeNull();
    cleanup();
    setup('escalated', ['admin']);
    const panel = await section();
    expect(
      await within(panel).findByRole('button', { name: t('console.sanctions.ban.button') }),
    ).toBeTruthy();
  });

  it('tells a moderator that a staff member is an admin’s to sanction', async () => {
    setup('in_review', ['moderator'], (call) =>
      call.name === 'admin_get_user' ? ok(member({ staff_roles: ['moderator'] })) : null,
    );
    const panel = await section();
    expect(
      await within(panel).findByText(t('console.sanctions.staffTarget.adminOnly')),
    ).toBeTruthy();
    expect(within(panel).queryByRole('radio')).toBeNull();
  });

  it('shows the server sentence when the member cannot be read, and leaves the rest of the page alone', async () => {
    setup('in_review', ['moderator'], (call) =>
      call.name === 'admin_get_user' ? refused('forbidden', 403) : null,
    );
    const panel = await section();
    expect((await within(panel).findByRole('alert')).textContent).toContain(t('errors.forbidden'));
    expect(screen.getByRole('region', { name: t('console.reports.decide.title') })).toBeTruthy();
  });
});
