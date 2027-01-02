// "Cancel trip for safety" on the report page (design 06 §9.3): offered for a report that names a trip while the
// moderator's decision on it is open; the reason is required and the message to the members optional. The report is
// named in the call and stays open. The server decides who may (R-3, R-15): its refusal is shown.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ReportDetailPage } from './ReportDetailPage';
import { asStaff, fakeClient, ok, refused, renderPage, type Answer, type Call } from './testing';

const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const TRIP = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const AT = '2026-12-17T08:00:00+00:00';
const REASON = 'The driver should not drive this trip.';
const DONE = { action_id: ID, trips_cancelled: 1, bookings_cancelled: 2, requests_cancelled: 1 };

function report(status: string, trip: string | null) {
  return {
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
    closed_at: status === 'dismissed' ? AT : null,
    has_conversation: false,
    trip_id: trip,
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

interface Setup {
  status?: string;
  roles?: string[];
  trip?: string | null;
  cancel?: () => Answer;
  /** Leaves every read of the report after the first unanswered, as a slow re-read does. */
  slowReread?: boolean;
}

function setup({
  status = 'in_review',
  roles = ['moderator'],
  trip = TRIP,
  cancel = () => ok(DONE),
  slowReread = false,
}: Setup = {}) {
  let reads = 0;
  const { client, calls } = fakeClient(
    asStaff(roles, (call: Call) => {
      if (call.name === 'admin_get_report') {
        reads += 1;
        if (slowReread && reads > 1) return new Promise<never>(() => {}) as unknown as Answer;
        return ok(report(status, trip));
      }
      if (call.name === 'admin_security_cancel') return cancel();
      if (call.name === 'admin_entity_audit') return ok({ rows: [] });
      return refused('not_found', 404);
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

const cancels = (calls: Call[]) => calls.filter((c) => c.name === 'admin_security_cancel');
const BUTTON = 'Cancel trip for safety';

async function confirm(message?: string) {
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox', { name: /reason/i }), {
    target: { value: REASON },
  });
  if (message !== undefined) {
    fireEvent.change(within(dialog).getByRole('textbox', { name: /message/i }), {
      target: { value: message },
    });
  }
  fireEvent.click(within(dialog).getByRole('button', { name: BUTTON }));
}

afterEach(cleanup);

describe('cancel a trip for safety', () => {
  it('cancels this trip with the report named, and says what was cancelled', async () => {
    const calls = setup();
    fireEvent.click(await screen.findByRole('button', { name: BUTTON }));
    await confirm();
    await screen.findByText('Trips cancelled: 1. Seats: 2. Pending requests: 1.');
    expect(cancels(calls).map((c) => c.args)).toEqual([
      expect.objectContaining({
        p_trip_id: TRIP,
        p_scope: 'occurrence',
        p_reason: REASON,
        p_report_ids: [ID],
      }),
    ]);
    expect(cancels(calls)[0]?.args).not.toHaveProperty('p_user_message');
  });

  it('says what was cancelled while the report is still being read again', async () => {
    setup({ slowReread: true });
    fireEvent.click(await screen.findByRole('button', { name: BUTTON }));
    await confirm();
    await screen.findByText(/^Trips cancelled: /);
    expect(screen.queryByRole('button', { name: BUTTON })).toBeNull();
  });

  it('can cancel the whole series, with a message to the members', async () => {
    const calls = setup();
    fireEvent.click(await screen.findByRole('radio', { name: /series/i }));
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));
    await confirm('Fictitious note.');
    await screen.findByText(/^Trips cancelled: /);
    expect(cancels(calls)[0]?.args).toMatchObject({
      p_scope: 'series_future',
      p_user_message: 'Fictitious note.',
    });
  });

  it('says who will read the message before it is written', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: BUTTON }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('textbox', {
        name: /message to everyone on the trip \(driver, passengers and requesters\)/i,
      }),
    ).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: BUTTON }).className).toContain(
      'bg-destructive',
    );
  });

  it('keeps the dialog and shows the refusal', async () => {
    setup({ cancel: () => refused('involved_party', 403) });
    fireEvent.click(await screen.findByRole('button', { name: BUTTON }));
    await confirm();
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('alert')).toBeTruthy());
    expect(screen.queryByText(/^Trips cancelled: /)).toBeNull();
  });

  it.each([
    ['no trip', { trip: null }],
    ['an open report', { status: 'open' }],
    ['a closed report', { status: 'dismissed', roles: ['admin'] }],
    ['an escalated report and a moderator', { status: 'escalated' }],
  ] as const)('is not offered for %s', async (_name, options) => {
    setup(options as Setup);
    await screen.findByRole('heading', { level: 1 });
    await screen.findByRole('region', { name: 'Decide' });
    expect(screen.queryByRole('button', { name: BUTTON })).toBeNull();
  });

  it('is offered to an admin on an escalated report', async () => {
    setup({ status: 'escalated', roles: ['admin'] });
    expect(await screen.findByRole('button', { name: BUTTON })).toBeTruthy();
  });
});
