// The Decide panel of the contest detail (design 06 §9.4 Decision; S0-136 two columns; 03 §3.12, BK-14): the
// decisions the subject allows as a radio list, the booking's end state when the decision leaves a choice, one
// confirm button named after the choice, and the ReasonDialog for the reason and the optional message. The call
// is admin_resolve_dispute with p_marks built from the pending marks, a fresh request id per dialog, and no
// amount (no money before X6). A refused decision keeps the form. Queried by role and name (09 §4.10).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConsoleClient } from '../../api/client';
import { ConsoleClientProvider } from '../../api/client-context';
import { consoleI18n } from '../../i18n';
import { ContestDetailPage } from './ContestDetailPage';

const t = consoleI18n.t.bind(consoleI18n);
const ID = '00000000-0000-4000-8000-0000000000d1';
const AT = '2026-12-17T08:00:00+00:00';
const A = { id: '00000000-0000-4000-8000-0000000000a1', display_name: 'Maya Khoury' };
const B = { id: '00000000-0000-4000-8000-0000000000b1', display_name: 'Karim Haddad' };
const REASON = 'The driver was at the pickup on time.';

function detail(extra: Record<string, unknown> = {}) {
  return {
    id: ID,
    subject: 'passenger_no_show',
    status: 'open',
    decision: null,
    opened_at: AT,
    window_ends_at: '2026-12-18T08:00:00+00:00',
    opened_role: 'passenger',
    reason_code: 'i_was_there',
    note: null,
    resolved_at: null,
    resolved_by: null,
    resolution_reason: null,
    contester: A,
    other_party: B,
    contester_history: null,
    other_party_history: null,
    trip: {
      id: '00000000-0000-4000-8000-0000000000c1',
      direction: 'to_campus',
      status: 'completed',
      departure_at: '2026-12-17T06:30:00+00:00',
      latest_arrival_at: null,
      campus_code: 'MSH',
    },
    booking: {
      id: '00000000-0000-4000-8000-0000000000e1',
      status: 'disputed',
      window_start_at: '2026-12-17T06:30:00+00:00',
      window_end_at: '2026-12-17T06:40:00+00:00',
      confirmed_at: AT,
    },
    reliability_event: null,
    pending_marks: [{ event_id: 41, role: 'passenger' }],
    at_pickup_before_absent: null,
    timeline: [],
    related: [],
    ...extra,
  };
}

type Answer = { data: unknown; error: unknown; status: number };
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const refused = (message: string, status = 403): Answer => ({
  data: null,
  error: { code: 'PT403', message, details: null, hint: `errors.${message}` },
  status,
});
const decided = (decision: string, bookingStatus: string | null, marks: unknown[]) =>
  ok({
    id: ID,
    status: 'decided',
    decision,
    resolved_at: AT,
    booking_status: bookingStatus,
    marks,
  });

interface Call {
  name: string;
  args: Record<string, unknown>;
}

function setup(
  read: Record<string, unknown>,
  resolve: (call: Call, n: number) => Answer | Promise<Answer> = () => refused('forbidden'),
  failRereads = false,
  trail: (n: number) => Promise<Answer> = () => Promise.resolve(ok([])),
) {
  let reads = 0;
  let trails = 0;
  const calls: Call[] = [];
  let current = read;
  let resolves = 0;
  const client = {
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: () => {
        calls.push({ name, args });
        // The page's audit trail (B20) is not this file's subject.
        if (name === 'admin_entity_audit') return trail(trails++);
        if (name === 'admin_get_dispute')
          return Promise.resolve(
            failRereads && reads++ > 0 ? refused('internal_error', 500) : ok(current),
          );
        const answer = resolve({ name, args }, resolves++);
        void Promise.resolve(answer).then((a) => {
          if (a.error === null)
            current = {
              ...current,
              status: 'decided',
              decision: String(args['p_decision']),
              resolved_at: AT,
              resolved_by: B,
              resolution_reason: String(args['p_reason']),
            };
        });
        return Promise.resolve(answer);
      },
    }),
  } as unknown as ConsoleClient;
  const router = createMemoryRouter([{ path: '/contests/:id', element: <ContestDetailPage /> }], {
    initialEntries: [`/contests/${ID}`],
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nextProvider i18n={consoleI18n}>
        <ConsoleClientProvider client={client}>
          <RouterProvider router={router} />
        </ConsoleClientProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { calls, resolveCalls: () => calls.filter((c) => c.name === 'admin_resolve_dispute') };
}

afterEach(cleanup);

const label = (decision: string) => t(`console.contests.decision.${decision}`);
const radio = (name: string) => screen.getByRole('radio', { name });
const decideButton = (decision?: string) =>
  screen.getByRole('button', {
    name:
      decision === undefined
        ? t('console.contests.decide.button.idle')
        : t('console.contests.decide.button.chosen', { decision: label(decision) }),
  });
const reasonBox = () => screen.getByRole('textbox', { name: t('console.reason.label') });
const dialog = () => screen.getByRole('dialog', { name: t('console.contests.decide.dialogTitle') });
const confirm = () => within(dialog()).getByRole('button', { name: /^Decide/ });

async function panel() {
  return screen.findByRole('region', { name: t('console.contests.decide.title') });
}

describe('the Decide panel', () => {
  it('is a labelled panel offering the two decisions of a no-show contest, with nothing chosen', async () => {
    setup(detail());
    const region = await panel();
    expect(within(region).getAllByRole('radio')).toHaveLength(2);
    expect(radio(label('uphold'))).toHaveProperty('checked', false);
    expect(radio(label('void'))).toHaveProperty('checked', false);
    expect(screen.queryByRole('radio', { name: label('both_void') })).toBeNull();
    expect(decideButton()).toHaveProperty('disabled', true);
  });

  it('names the confirm button after the choice and asks for the booking end only when the decision leaves a choice', async () => {
    setup(detail());
    await panel();
    fireEvent.click(radio(label('uphold')));
    // uphold on a passenger no-show fixes the end: no_show
    expect(decideButton('uphold')).toHaveProperty('disabled', false);
    expect(
      screen.queryByRole('radio', { name: t('console.contests.bookingEnd.completed') }),
    ).toBeNull();
    fireEvent.click(radio(label('void')));
    expect(decideButton('void')).toHaveProperty('disabled', true);
    fireEvent.click(radio(t('console.contests.bookingEnd.completed')));
    expect(radio(t('console.contests.bookingEnd.cancelled_by_system'))).toBeTruthy();
    expect(decideButton('void')).toHaveProperty('disabled', false);
  });

  it('forgets the booking end when the decision changes to one that fixes it', async () => {
    setup(detail());
    await panel();
    fireEvent.click(radio(label('void')));
    fireEvent.click(radio(t('console.contests.bookingEnd.completed')));
    fireEvent.click(radio(label('uphold')));
    fireEvent.click(radio(label('void')));
    expect(radio(t('console.contests.bookingEnd.completed'))).toHaveProperty('checked', false);
    expect(decideButton('void')).toHaveProperty('disabled', true);
  });

  it('sends the decision with the marks, the booking end, the reason and a fresh request id, then shows the decision', async () => {
    const { resolveCalls } = setup(detail(), (call) =>
      decided('void', 'completed', call.args['p_marks'] as unknown[]),
    );
    await panel();
    fireEvent.click(radio(label('void')));
    fireEvent.click(radio(t('console.contests.bookingEnd.completed')));
    fireEvent.click(decideButton('void'));
    expect(resolveCalls()).toHaveLength(0);
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.change(screen.getByRole('textbox', { name: t('console.reason.userMessage') }), {
      target: { value: 'Thank you for telling us.' },
    });
    fireEvent.click(confirm());
    await waitFor(() => expect(resolveCalls()).toHaveLength(1));
    const args = resolveCalls()[0]?.args;
    expect(args).toMatchObject({
      p_dispute_id: ID,
      p_decision: 'void',
      p_booking_status: 'completed',
      p_driver_amount_minor: null,
      p_marks: [{ event_id: 41, decision: 'void' }],
      p_reason: REASON,
      p_user_message: 'Thank you for telling us.',
    });
    expect(String(args?.['p_client_request_id'])).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByText(REASON)).toBeTruthy(); // the decided contest shows its reason
    expect(screen.queryByRole('region', { name: t('console.contests.decide.title') })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sends nothing for a user message that was left empty', async () => {
    const { resolveCalls } = setup(detail(), () => decided('uphold', 'no_show', []));
    await panel();
    fireEvent.click(radio(label('uphold')));
    fireEvent.click(decideButton('uphold'));
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirm());
    await waitFor(() => expect(resolveCalls()).toHaveLength(1));
    expect(resolveCalls()[0]?.args).toMatchObject({
      p_decision: 'uphold',
      p_booking_status: 'no_show',
      p_marks: [{ event_id: 41, decision: 'confirm' }],
      p_user_message: null,
    });
  });

  it('offers the three claims of conflicting no-shows and settles each pending mark by role', async () => {
    const { resolveCalls } = setup(
      detail({
        subject: 'conflicting_no_show',
        pending_marks: [
          { event_id: 41, role: 'passenger' },
          { event_id: 42, role: 'driver' },
        ],
      }),
      () => decided('driver_absent', 'driver_no_show', []),
    );
    await panel();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.queryByRole('radio', { name: label('uphold') })).toBeNull();
    fireEvent.click(radio(label('driver_absent')));
    fireEvent.click(decideButton('driver_absent'));
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirm());
    await waitFor(() => expect(resolveCalls()).toHaveLength(1));
    expect(resolveCalls()[0]?.args).toMatchObject({
      p_decision: 'driver_absent',
      p_booking_status: 'driver_no_show',
      p_marks: [
        { event_id: 41, decision: 'void' },
        { event_id: 42, decision: 'confirm' },
      ],
    });
  });

  it('keeps the form and the reason after a refusal, says why, and replays the same request id on retry', async () => {
    const { resolveCalls } = setup(detail(), (_call, n) =>
      n === 0 ? refused('forbidden') : decided('uphold', 'no_show', []),
    );
    await panel();
    fireEvent.click(radio(label('uphold')));
    fireEvent.click(decideButton('uphold'));
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirm());
    expect(await within(dialog()).findByRole('alert')).toHaveProperty(
      'textContent',
      t('errors.forbidden'),
    );
    expect(reasonBox()).toHaveProperty('value', REASON);
    expect(confirm()).toHaveProperty('disabled', false);
    fireEvent.click(confirm());
    await waitFor(() => expect(resolveCalls()).toHaveLength(2));
    expect(resolveCalls()[1]?.args['p_client_request_id']).toBe(
      resolveCalls()[0]?.args['p_client_request_id'],
    );
  });

  it('reads the contest again after a refusal that says it changed, so a retry sends current marks', async () => {
    const { calls } = setup(detail(), () => refused('invalid_state', 409));
    await panel();
    const reads = () => calls.filter((c) => c.name === 'admin_get_dispute').length;
    expect(reads()).toBe(1);
    fireEvent.click(radio(label('uphold')));
    fireEvent.click(decideButton('uphold'));
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirm());
    await within(dialog()).findByRole('alert');
    await waitFor(() => expect(reads()).toBe(2));
    expect(reasonBox()).toHaveProperty('value', REASON);
  });

  it('keeps the dialog and its text when the re-read after a refusal fails', async () => {
    const { calls } = setup(detail(), () => refused('invalid_state', 409), true);
    await panel();
    fireEvent.click(radio(label('uphold')));
    fireEvent.click(decideButton('uphold'));
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirm());
    await within(dialog()).findByRole('alert');
    await waitFor(() =>
      expect(calls.filter((c) => c.name === 'admin_get_dispute')).toHaveLength(2),
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(reasonBox()).toHaveProperty('value', REASON);
  });

  it('says why a decision was refused while the audit trail is still being read again', async () => {
    setup(
      detail(),
      () => refused('invalid_state', 409),
      false,
      (n) => (n === 0 ? Promise.resolve(ok([])) : new Promise<Answer>(() => {})),
    );
    await panel();
    fireEvent.click(radio(label('uphold')));
    fireEvent.click(decideButton('uphold'));
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirm());
    expect(await within(dialog()).findByRole('alert')).toBeTruthy();
  });

  it('reads the audit trail again after a refusal that says the contest changed', async () => {
    const { calls } = setup(detail(), () => refused('invalid_state', 409));
    await panel();
    const trails = () => calls.filter((c) => c.name === 'admin_entity_audit').length;
    await waitFor(() => expect(trails()).toBe(1));
    fireEvent.click(radio(label('uphold')));
    fireEvent.click(decideButton('uphold'));
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirm());
    await within(dialog()).findByRole('alert');
    await waitFor(() => expect(trails()).toBe(2));
  });

  it('does not read the contest again after a refusal that is not about its state', async () => {
    const { calls } = setup(detail(), () => refused('forbidden'));
    await panel();
    fireEvent.click(radio(label('uphold')));
    fireEvent.click(decideButton('uphold'));
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirm());
    await within(dialog()).findByRole('alert');
    expect(calls.filter((c) => c.name === 'admin_get_dispute')).toHaveLength(1);
  });

  it('shows the start of the request id as the reference of an unknown error', async () => {
    const { resolveCalls } = setup(detail(), () => refused('some_new_code', 500));
    await panel();
    fireEvent.click(radio(label('uphold')));
    fireEvent.click(decideButton('uphold'));
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirm());
    const alert = await within(dialog()).findByRole('alert');
    const id = String(resolveCalls()[0]?.args['p_client_request_id']);
    expect(alert.textContent).toContain(id.slice(0, 8));
  });

  it('keeps the panel and its choice when the dialog is cancelled, and makes a new request id on reopening', async () => {
    const { resolveCalls } = setup(detail(), (_call, n) =>
      n === 0 ? refused('invalid_state', 409) : decided('uphold', 'no_show', []),
    );
    await panel();
    fireEvent.click(radio(label('uphold')));
    fireEvent.click(decideButton('uphold'));
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirm());
    await within(dialog()).findByRole('alert');
    fireEvent.click(within(dialog()).getByRole('button', { name: t('console.reason.cancel') }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(radio(label('uphold'))).toHaveProperty('checked', true);
    fireEvent.click(decideButton('uphold'));
    expect(within(dialog()).queryByRole('alert')).toBeNull();
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirm());
    await waitFor(() => expect(resolveCalls()).toHaveLength(2));
    expect(resolveCalls()[1]?.args['p_client_request_id']).not.toBe(
      resolveCalls()[0]?.args['p_client_request_id'],
    );
  });

  it('sends one request however often Confirm is pressed while it runs', async () => {
    let release: (a: Answer) => void = () => {};
    const pending = new Promise<Answer>((resolve) => {
      release = resolve;
    });
    const { resolveCalls } = setup(detail(), () => pending);
    await panel();
    fireEvent.click(radio(label('uphold')));
    fireEvent.click(decideButton('uphold'));
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirm());
    fireEvent.click(confirm());
    await waitFor(() => expect(resolveCalls()).toHaveLength(1));
    expect(confirm()).toHaveProperty('disabled', true);
    release(decided('uphold', 'no_show', []));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(resolveCalls()).toHaveLength(1);
  });

  it('shows no panel once the contest is decided, only the decision', async () => {
    setup(
      detail({
        status: 'decided',
        decision: 'void',
        resolved_at: AT,
        resolved_by: B,
        resolution_reason: 'Done.',
      }),
    );
    expect(await screen.findByText('Done.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: t('console.contests.decide.title') })).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  describe('a trip-level late-arrival contest (no booking; B38c)', () => {
    const late = (extra: Record<string, unknown> = {}) =>
      detail({
        subject: 'late_arrival',
        opened_role: 'driver',
        reason_code: 'road_closure',
        booking: null,
        pending_marks: [{ event_id: 77, role: 'driver' }],
        ...extra,
      });

    it('offers uphold and void, asks for no booking end, and enables the button once one is chosen', async () => {
      setup(late());
      const region = await panel();
      expect(within(region).getAllByRole('radio')).toHaveLength(2);
      expect(decideButton()).toHaveProperty('disabled', true);
      fireEvent.click(radio(label('void')));
      expect(decideButton('void')).toHaveProperty('disabled', false);
      expect(screen.getAllByRole('radio')).toHaveLength(2);
      expect(screen.queryByText(t('console.contests.decide.bookingEnd'))).toBeNull();
      expect(within(region).queryByText(t('console.contests.decide.unsupported'))).toBeNull();
    });

    it('sends a null booking state and the one disputed mark, and says only the driver is told', async () => {
      const { resolveCalls } = setup(late(), (call) =>
        decided('uphold', null, call.args['p_marks'] as unknown[]),
      );
      await panel();
      fireEvent.click(radio(label('uphold')));
      fireEvent.click(decideButton('uphold'));
      expect(within(dialog()).getByText(t('console.contests.decide.informedDriver'))).toBeTruthy();
      expect(within(dialog()).queryByText(t('console.contests.decide.informed'))).toBeNull();
      expect(within(dialog()).queryByText(/^The booking ends as/)).toBeNull();
      fireEvent.change(reasonBox(), { target: { value: REASON } });
      fireEvent.click(confirm());
      await waitFor(() => expect(resolveCalls()).toHaveLength(1));
      expect(resolveCalls()[0]?.args).toMatchObject({
        p_dispute_id: ID,
        p_decision: 'uphold',
        p_booking_status: null,
        p_marks: [{ event_id: 77, decision: 'confirm' }],
      });
      // the contest is read again as decided: the dialog closes and the panel gives way to the decision
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await waitFor(() =>
        expect(
          screen.queryByRole('region', { name: t('console.contests.decide.title') }),
        ).toBeNull(),
      );
    });

    it('still refuses a no-show contest that has no booking', async () => {
      setup(late({ subject: 'passenger_no_show' }));
      const region = await panel();
      expect(within(region).getByText(t('console.contests.decide.unsupported'))).toBeTruthy();
    });
  });

  it.each([
    ['a payment contest (X6 decides it with the wallet)', { subject: 'payment' }],
    ['a subject this build does not know', { subject: 'something_new' }],
    ['a contest with no booking (a trip-level contest)', { booking: null, pending_marks: [] }],
  ])('says it cannot be decided here for %s', async (_name, extra) => {
    setup(detail(extra));
    const region = await panel();
    expect(within(region).getByText(t('console.contests.decide.unsupported'))).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(
      screen.queryByRole('button', { name: t('console.contests.decide.button.idle') }),
    ).toBeNull();
  });
});
