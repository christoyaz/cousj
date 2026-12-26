// A report about a member whose account is gone (design 06 §9.3): a warning, a suspension or a ban is decided on the
// kept identity, and an admin can lift that ban. The server decides who may; the page offers what it would take and
// shows its refusal.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { consoleI18n } from '../../i18n';
import { ReportDetailPage } from './ReportDetailPage';
import { asStaff, fakeClient, ok, refused, renderPage, type Answer, type Call } from './testing';

const t = (key: string) => consoleI18n.t(key);
const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const AT = '2026-12-17T08:00:00+00:00';
const REASON = 'The evidence is clear enough.';

interface Setup {
  status?: string;
  roles?: string[];
  departed?: { code_waiting: boolean; ban_in_force: boolean } | null;
  answer?: (call: Call) => Answer;
}

function setup({
  status = 'in_review',
  roles = ['moderator'],
  departed = { code_waiting: true, ban_in_force: false },
  answer,
}: Setup = {}) {
  const report = {
    id: ID,
    target_kind: 'member',
    category: 'harassment',
    source: 'trip',
    status,
    escalated: status === 'escalated',
    created_at: AT,
    target: null,
    reporter: null,
    assigned_to: null,
    note: null,
    resolution_reason: null,
    updated_at: AT,
    closed_at: status === 'actioned' ? AT : null,
    has_conversation: false,
    trip_id: null,
    evidence: null,
    target_history: {
      account_status: null,
      reports_received_12m: 0,
      blocking_cancellations: 0,
      sanctions: [],
    },
    related: [],
    ...(departed === null ? {} : { departed }),
  };
  const { client, calls } = fakeClient(
    asStaff(roles, (call) => {
      if (call.name === 'admin_get_report') return ok(report);
      if (call.name === 'admin_entity_audit') return ok({ rows: [] });
      return answer === undefined ? refused('not_found', 404) : answer(call);
    }),
  );
  renderPage(
    client,
    [
      { path: '/reports', Component: () => null },
      { path: '/reports/:id', Component: ReportDetailPage },
    ],
    `/reports/${ID}`,
  );
  return calls;
}

const section = () => screen.findByRole('region', { name: t('console.reports.departed.title') });
const none = async () => {
  await screen.findByRole('heading', { name: t('console.reports.detail.report') });
  await waitFor(() => expect(screen.queryByText(t('console.reports.decide.loading'))).toBeNull());
  expect(screen.queryByRole('region', { name: t('console.reports.departed.title') })).toBeNull();
};
const written = (calls: Call[]) =>
  calls.filter((c) => c.name.includes('departed')).map((c) => [c.name, c.args]);

function confirm(button: string, word?: string) {
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox', { name: /reason/i }), {
    target: { value: REASON },
  });
  if (word !== undefined) {
    fireEvent.change(within(dialog).getByRole('textbox', { name: /type/i }), {
      target: { value: word },
    });
  }
  fireEvent.click(within(dialog).getByRole('button', { name: button }));
}

afterEach(cleanup);

describe('a report about a deleted member', () => {
  it('records the chosen step, and offers a moderator no ban', async () => {
    const calls = setup({
      answer: () => ok({ report_id: ID, action: 'suspend_7d', ends_at: AT }),
    });
    const region = await section();
    expect(
      within(region).queryByRole('button', { name: t('console.reports.departed.ban') }),
    ).toBeNull();
    fireEvent.click(within(region).getByRole('radio', { name: 'Suspend for 7 days' }));
    fireEvent.click(
      within(region).getByRole('button', { name: t('console.reports.departed.record') }),
    );
    confirm(t('console.reports.departed.record'));
    await within(region).findByText(t('console.reports.departed.recorded'));
    expect(written(calls)).toEqual([
      ['admin_sanction_departed', { p_report_id: ID, p_action: 'suspend_7d', p_reason: REASON }],
    ]);
  });

  it('lets an admin ban, only after the typed word', async () => {
    const calls = setup({
      roles: ['admin'],
      answer: () => ok({ report_id: ID, action: 'ban', ends_at: null }),
    });
    const region = await section();
    fireEvent.click(
      within(region).getByRole('button', { name: t('console.reports.departed.ban') }),
    );
    confirm(t('console.reports.departed.ban'));
    expect(written(calls)).toEqual([]);
    confirm(t('console.reports.departed.ban'), 'BAN');
    await within(region).findByText(t('console.reports.departed.recorded'));
    expect(written(calls)).toEqual([
      ['admin_sanction_departed', { p_report_id: ID, p_action: 'ban', p_reason: REASON }],
    ]);
  });

  it('keeps the dialog and shows the refusal', async () => {
    setup({ answer: () => refused('invalid_state', 409) });
    const region = await section();
    fireEvent.click(
      within(region).getByRole('button', { name: t('console.reports.departed.record') }),
    );
    confirm(t('console.reports.departed.record'));
    const dialog = screen.getByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('alert')).toBeTruthy());
    expect(screen.queryByText(t('console.reports.departed.recorded'))).toBeNull();
  });

  it.each([
    [false, 'console.reports.departed.lifted'],
    [true, 'console.reports.departed.stillBanned'],
  ])('lets an admin lift the ban (still banned: %s)', async (still, sentence) => {
    const calls = setup({
      status: 'actioned',
      roles: ['admin'],
      departed: { code_waiting: false, ban_in_force: true },
      answer: () => ok({ report_id: ID, still_banned: still }),
    });
    const region = await section();
    fireEvent.click(
      within(region).getByRole('button', { name: t('console.reports.departed.lift') }),
    );
    confirm(t('console.reports.departed.lift'));
    await within(region).findByText(t(sentence));
    expect(written(calls)).toEqual([
      ['admin_lift_departed_ban', { p_report_id: ID, p_reason: REASON }],
    ]);
  });

  it.each<[string, Setup]>([
    ['a moderator on a ban in force', { departed: { code_waiting: false, ban_in_force: true } }],
    ['a moderator on an escalated report', { status: 'escalated' }],
    ['a closed report with no ban', { status: 'actioned' }],
    ['no identity kept for the report', { departed: { code_waiting: false, ban_in_force: false } }],
    ['a member who is here', { departed: null }],
  ])('offers nothing for %s', async (_name, options) => {
    setup(options);
    await none();
  });
});
