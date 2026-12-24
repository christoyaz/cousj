// Take, Release and the Decide panel of the report page (design 06 §9.3 Actions and rules; S0-136's right-hand
// panel): Take and Release in the header, a radio list of Dismiss, Escalate or Reopen by the report's state and the
// caller's role, the reason through the ReasonDialog, and the four RPCs through @cousj/api-client. The server decides
// who may do what (R-3, R-15): the page offers only what the server would take, shows its refusal and keeps the
// reason. Queried by role and name (09 §4.10).
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConsoleClient } from '../../api/client';
import { ReportDetailPage } from './ReportDetailPage';
import { fakeClient, ok, refused, renderPage, type Answer, type Call } from './testing';

const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const AT = '2026-12-17T08:00:00+00:00';
const ME = { user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b', display_name: 'Lina Fares' };
const OTHER = { user_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', display_name: 'Omar Haddad' };
const MAYA = { user_id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f', display_name: 'Maya Khoury' };
const REASON = 'The messages break the community rules.';

function report(status: string, assigned: unknown = null) {
  return {
    id: ID,
    target_kind: 'member',
    category: 'harassment',
    source: 'chat',
    status,
    escalated: status === 'escalated',
    created_at: AT,
    target: MAYA,
    reporter: OTHER,
    assigned_to: assigned,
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
  };
}

const MEMBER = {
  user_id: MAYA.user_id,
  display_name: MAYA.display_name,
  account_status: 'active',
  suspended_until: null,
  staff_roles: [] as string[],
  active_action_id: null,
};
const PREVIEW = {
  trips_cancelled: 0,
  bookings_cancelled: 0,
  passengers_affected: 0,
  series_affected: 0,
  held_amount_returned_minor: 0,
  suggested: 'warn',
};

function whoami(roles: string[]) {
  return {
    user_id: ME.user_id,
    display_name: ME.display_name,
    roles,
    account_status: 'active',
    aal: 'aal2',
    mfa: { required: true, enrolled: true },
    environment: null,
    wallet_provider: null,
    flags: {},
  };
}

const routes = [
  { path: '/reports', Component: () => null },
  { path: '/reports/:id', Component: ReportDetailPage },
];

/** A console whose report moves as the actions answer: `next` is the status after a successful action. */
function setup(
  status: string,
  roles: string[],
  assigned: unknown = null,
  act: (call: Call) => Answer | null = () => null,
  extra: Record<string, unknown> = {},
) {
  let current = { ...report(status, assigned), ...extra };
  const { client, calls } = fakeClient((call) => {
    if (call.name === 'admin_whoami') return ok(whoami(roles));
    if (call.name === 'admin_get_report') return ok(current);
    if (call.name === 'admin_entity_audit') return ok([]);
    // The Warn section (ReportSanction) reads the member for a report in review; these tests are about the Decide panel.
    if (call.name === 'admin_get_user') return ok(MEMBER);
    if (call.name === 'admin_preview_sanction') return ok(PREVIEW);
    const args = call.args as { p_assignee?: string | null };
    const answer = act(call);
    if (answer !== null) return answer;
    const to =
      call.name === 'admin_assign_report'
        ? args.p_assignee === null || args.p_assignee === undefined
          ? 'open'
          : 'in_review'
        : ({
            admin_dismiss_report: 'dismissed',
            admin_escalate_report: 'escalated',
            admin_reopen_report: 'in_review',
          }[call.name] ?? status);
    current = {
      ...current,
      status: to,
      assigned_to: args.p_assignee === null ? null : (current.assigned_to ?? ME),
    };
    return ok({
      id: ID,
      status: to,
      escalated: to === 'escalated',
      closed_at: null,
      updated_at: AT,
      assigned_to: current.assigned_to,
    });
  });
  renderPage(client, routes, `/reports/${ID}`);
  const actions = () =>
    calls.filter((c) => c.name.endsWith('_report') && c.name !== 'admin_get_report');
  return { calls, actions };
}

const button = (name: string) => screen.findByRole('button', { name });
const choose = async (name: string) => fireEvent.click(await screen.findByRole('radio', { name }));
async function confirmWith(label: string, reason = REASON) {
  fireEvent.click(await button(label));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
    target: { value: reason },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: label }));
  return dialog;
}

describe('Take and Release', () => {
  afterEach(cleanup);

  it('takes an open report for the signed-in staff member and reads the report again', async () => {
    const { calls, actions } = setup('open', ['moderator']);
    fireEvent.click(await button('Take'));
    expect(await screen.findByText('In review')).toBeTruthy();
    expect(actions()).toEqual([
      { name: 'admin_assign_report', args: { p_report_id: ID, p_assignee: ME.user_id } },
    ]);
    expect(calls.filter((c) => c.name === 'admin_get_report')).toHaveLength(2);
    // The Audit trail block is read again with the report, so the step shows in it.
    await waitFor(() =>
      expect(calls.filter((c) => c.name === 'admin_entity_audit')).toHaveLength(2),
    );
    expect(await button('Release')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Take' })).toBeNull();
  });

  it('does not hold Release while the Audit trail is read again', async () => {
    let current = report('open', null);
    let auditReads = 0;
    const client = {
      rpc: (name: string) => ({
        abortSignal: () => {
          if (name === 'admin_entity_audit') {
            auditReads += 1;
            // The first read answers; every later one never does, as a slow server would.
            return auditReads === 1
              ? Promise.resolve(ok([]))
              : new Promise<Answer>(() => undefined);
          }
          if (name === 'admin_whoami') return Promise.resolve(ok(whoami(['moderator'])));
          if (name === 'admin_get_report') return Promise.resolve(ok(current));
          current = report('in_review', ME);
          return Promise.resolve(ok({ ...current }));
        },
      }),
    } as unknown as ConsoleClient;
    renderPage(client, routes, `/reports/${ID}`);
    fireEvent.click(await button('Take'));
    const release = await button('Release');
    await waitFor(() => expect((release as HTMLButtonElement).disabled).toBe(false));
    expect(auditReads).toBe(2);
  });

  it('releases a report the moderator holds, with a null assignee', async () => {
    const { actions } = setup('in_review', ['moderator'], ME);
    fireEvent.click(await button('Release'));
    expect(await button('Take')).toBeTruthy();
    expect(actions()).toEqual([
      { name: 'admin_assign_report', args: { p_report_id: ID, p_assignee: null } },
    ]);
  });

  it("offers a moderator no Release on someone else's report, and an admin does get it", async () => {
    setup('in_review', ['moderator'], OTHER);
    await screen.findByRole('heading', { level: 1, name: 'Harassment' });
    await screen.findByRole('region', { name: 'Decide' });
    expect(screen.queryByRole('button', { name: 'Release' })).toBeNull();
    cleanup();
    setup('in_review', ['admin'], OTHER);
    expect(await button('Release')).toBeTruthy();
  });

  it('shows the server refusal and keeps the report on screen', async () => {
    setup('open', ['moderator'], null, () => refused('involved_party', 403));
    fireEvent.click(await button('Take'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(
      screen.getByText('You are part of this report, so someone else has to handle it.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Take' })).toBeTruthy();
  });
});

describe('the Decide panel', () => {
  afterEach(cleanup);

  it('asks the moderator to take an open report first and offers no choice', async () => {
    setup('open', ['moderator']);
    const panel = await screen.findByRole('region', { name: 'Decide' });
    expect(await within(panel).findByText('Take this report to decide it.')).toBeTruthy();
    expect(within(panel).queryAllByRole('radio')).toHaveLength(0);
  });

  it('offers Dismiss and Escalate on an in-review report, never Reopen, with a button that waits for a choice', async () => {
    setup('in_review', ['moderator'], ME);
    const panel = await screen.findByRole('region', { name: 'Decide' });
    await within(panel).findAllByRole('radio');
    expect(
      within(panel)
        .getAllByRole('radio')
        .map((r) => (r as HTMLInputElement).value),
    ).toEqual(['dismiss', 'escalate']);
    expect(
      within(panel).getByRole<HTMLButtonElement>('button', { name: 'Choose an action' }).disabled,
    ).toBe(true);
  });

  it('dismisses with a reason of 10 to 500 characters and tells the moderator it is done', async () => {
    const { actions, calls } = setup('in_review', ['moderator'], ME);
    await choose('Dismiss');
    const dialog = await confirmWith('Dismiss');
    expect(within(dialog).getByText(/The reporter is told it was reviewed/)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(dialog.isConnected).toBe(false);
    expect(actions()).toEqual([
      { name: 'admin_dismiss_report', args: { p_report_id: ID, p_reason: REASON } },
    ]);
    expect(await screen.findByText('The report was updated.')).toBeTruthy();
    expect(calls.filter((c) => c.name === 'admin_get_report')).toHaveLength(2);
    expect(await screen.findByText('Dismissed')).toBeTruthy();
  });

  it('promises no message to a reporter when the report has none', async () => {
    setup('in_review', ['moderator'], ME, () => null, { reporter: null, automatic: true });
    await choose('Dismiss');
    fireEvent.click(await button('Dismiss'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('The report closes as dismissed.')).toBeTruthy();
    expect(within(dialog).queryByText(/reporter is told/)).toBeNull();
  });

  it('escalates through the same dialog', async () => {
    const { actions } = setup('in_review', ['moderator'], ME);
    await choose('Escalate to an admin');
    await confirmWith('Escalate to an admin');
    expect(await screen.findByText('Escalated')).toBeTruthy();
    expect(actions()[0]).toEqual({
      name: 'admin_escalate_report',
      args: { p_report_id: ID, p_reason: REASON },
    });
  });

  it('leaves an escalated report to the admins: a moderator is told so, an admin may dismiss', async () => {
    setup('escalated', ['moderator'], OTHER);
    const panel = await screen.findByRole('region', { name: 'Decide' });
    expect(await within(panel).findByText('An admin decides this report.')).toBeTruthy();
    expect(within(panel).queryAllByRole('radio')).toHaveLength(0);
    cleanup();
    setup('escalated', ['admin'], OTHER);
    expect(await screen.findByRole('radio', { name: 'Dismiss' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Escalate to an admin' })).toBeNull();
  });

  it('offers Reopen on a closed report to an admin only', async () => {
    const { actions } = setup('dismissed', ['admin']);
    await choose('Reopen');
    await confirmWith('Reopen');
    expect(await screen.findByText('In review')).toBeTruthy();
    expect(actions()[0]?.name).toBe('admin_reopen_report');
    cleanup();
    setup('dismissed', ['moderator']);
    const panel = await screen.findByRole('region', { name: 'Decide' });
    expect(
      await within(panel).findByText('Only an admin can reopen a closed report.'),
    ).toBeTruthy();
    expect(within(panel).queryAllByRole('radio')).toHaveLength(0);
  });

  it('keeps the dialog and the reason when the server refuses, and lets the moderator send it again', async () => {
    let tries = 0;
    const { actions } = setup('in_review', ['moderator'], ME, () =>
      tries++ === 0 ? refused('forbidden', 403) : null,
    );
    await choose('Dismiss');
    const dialog = await confirmWith('Dismiss');
    expect(await within(dialog).findByText("You don't have permission to do this.")).toBeTruthy();
    expect(within(dialog).getByRole<HTMLTextAreaElement>('textbox', { name: /Reason/ }).value).toBe(
      REASON,
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(actions()).toHaveLength(2);
  });

  it('sends one call for a double click on the confirm button', async () => {
    const { actions } = setup('in_review', ['moderator'], ME);
    await choose('Dismiss');
    fireEvent.click(await button('Dismiss'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
      target: { value: REASON },
    });
    const confirm = within(dialog).getByRole('button', { name: 'Dismiss' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(actions()).toHaveLength(1);
  });

  it('offers nothing until the sign-in answers who the caller is, and hides admin choices if it never does', async () => {
    const { client } = fakeClient((call) =>
      call.name === 'admin_get_report' ? ok(report('dismissed')) : refused('internal_error', 500),
    );
    renderPage(client, routes, `/reports/${ID}`);
    const panel = await screen.findByRole('region', { name: 'Decide' });
    expect(await within(panel).findByText(/Your role could not be read/)).toBeTruthy();
    expect(within(panel).queryAllByRole('radio')).toHaveLength(0);
  });
});

describe('when the report changes under the page', () => {
  afterEach(cleanup);

  it('drops a choice the new state no longer offers, closes its dialog and shows the refusal', async () => {
    let current = report('in_review', ME);
    const { client, calls } = fakeClient((call) => {
      if (call.name === 'admin_whoami') return ok(whoami(['admin']));
      if (call.name === 'admin_get_report') return ok(current);
      if (call.name === 'admin_entity_audit') return ok([]);
      current = report('escalated', ME); // another moderator escalated it first
      return refused('invalid_state', 409);
    });
    renderPage(client, routes, `/reports/${ID}`);
    await choose('Escalate to an admin');
    await confirmWith('Escalate to an admin');
    expect(
      await screen.findByText("This can't be done any more. Refresh and try again."),
    ).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const panel = await screen.findByRole('region', { name: 'Decide' });
    expect(
      within(panel)
        .getAllByRole<HTMLInputElement>('radio')
        .map((r) => [r.value, r.checked]),
    ).toEqual([['dismiss', false]]);
    expect(
      within(panel).getByRole<HTMLButtonElement>('button', { name: 'Choose an action' }).disabled,
    ).toBe(true);
    expect(calls.filter((c) => c.name === 'admin_escalate_report')).toHaveLength(1);
  });

  it('starts clean for another report: no open dialog, reason or choice carries over', async () => {
    const OTHER_ID = '9b2e1d4f-6c3a-4d2b-8f9e-2a3b4c5d6e7f';
    const { client, calls } = fakeClient((call) => {
      if (call.name === 'admin_whoami') return ok(whoami(['moderator']));
      const args = call.args as { p_report_id?: string };
      if (call.name === 'admin_get_report')
        return ok({
          ...report('in_review', ME),
          id: args.p_report_id ?? ID,
          note: args.p_report_id === OTHER_ID ? 'The second report.' : 'Please look.',
        });
      return ok({});
    });
    const router = renderPage(client, routes, `/reports/${ID}`);
    await screen.findByRole('radio', { name: 'Dismiss' });
    // Both reports are in the cache, so going back renders the first at once, without a loading state in between.
    await router.navigate(`/reports/${OTHER_ID}`);
    await screen.findByText('The second report.');
    await choose('Dismiss');
    fireEvent.click(await button('Dismiss'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
      target: { value: REASON },
    });
    await router.navigate(-1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const panel = await screen.findByRole('region', { name: 'Decide' });
    expect(
      (await within(panel).findAllByRole<HTMLInputElement>('radio')).every((r) => !r.checked),
    ).toBe(true);
    expect(calls.filter((c) => c.name === 'admin_dismiss_report')).toHaveLength(0);
  });

  it('lets an admin take a report a moderator holds, for themself', async () => {
    const { actions } = setup('in_review', ['admin'], OTHER);
    fireEvent.click(await button('Take'));
    await waitFor(() => expect(actions()).toHaveLength(1));
    expect(actions()[0]).toEqual({
      name: 'admin_assign_report',
      args: { p_report_id: ID, p_assignee: ME.user_id },
    });
  });
});
