// The contest detail never carries one contest's decision to another, says when a contest changed under the
// moderator, keeps the outcome and the focus on screen after a decision, and reads a contest (an audited view,
// 06 §5.6) only when it is opened or changed (06 §8.3, §8.4).
import {
  onlineManager,
  QueryClientProvider,
  QueryObserver,
  type QueryClient,
} from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConsoleClient } from '../../api/client';
import { ConsoleClientProvider } from '../../api/client-context';
import { createQueryClient } from '../../api/query-client';
import { consoleI18n } from '../../i18n';
import { ContestDetailPage } from './ContestDetailPage';

const t = consoleI18n.t.bind(consoleI18n);
const A = '00000000-0000-4000-8000-0000000000d1';
const B = '00000000-0000-4000-8000-0000000000d2';
const AT = '2026-12-17T08:00:00+00:00';
const maya = { id: '00000000-0000-4000-8000-0000000000a1', display_name: 'Maya Khoury' };
const karim = { id: '00000000-0000-4000-8000-0000000000b1', display_name: 'Karim Haddad' };
const REASON = 'The driver was at the pickup on time.';

function detail(id: string, extra: Record<string, unknown> = {}) {
  const n = id === A ? '1' : '2';
  return {
    id,
    subject: 'passenger_no_show',
    status: 'open',
    decision: null,
    opened_at: AT,
    window_ends_at: '2026-12-18T08:00:00+00:00',
    opened_role: 'passenger',
    reason_code: 'i_was_there',
    note: `note of contest ${n}`,
    resolved_at: null,
    resolved_by: null,
    resolution_reason: null,
    contester: maya,
    other_party: karim,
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
      id: `00000000-0000-4000-8000-0000000000e${n}`,
      status: 'disputed',
      window_start_at: '2026-12-17T06:30:00+00:00',
      window_end_at: '2026-12-17T06:40:00+00:00',
      confirmed_at: AT,
    },
    reliability_event: null,
    pending_marks: [{ event_id: 40 + Number(n), role: 'passenger' }],
    at_pickup_before_absent: null,
    timeline: [],
    related: [],
    ...extra,
  };
}

type Answer = { data: unknown; error: unknown; status: number };
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const refused = (message: string, status: number): Answer => ({
  data: null,
  error: { code: 'PT409', message, details: null, hint: `errors.${message}` },
  status,
});
const decidedB = () =>
  detail(B, {
    status: 'decided',
    decision: 'void',
    resolved_at: AT,
    resolved_by: karim,
    resolution_reason: 'Decided by another moderator.',
  });
const answerFor = (id: string) =>
  ok({
    id,
    status: 'decided',
    decision: 'uphold',
    resolved_at: AT,
    booking_status: 'no_show',
    marks: [{ event_id: 42, decision: 'confirm' }],
  });

function setup(
  resolve: (store: Record<string, unknown>) => Answer | Promise<Answer> = () =>
    refused('forbidden', 403),
  queries: QueryClient = createQueryClient(),
) {
  const store: Record<string, unknown> = { [A]: detail(A), [B]: detail(B) };
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  let held: Promise<void> = Promise.resolve();
  const client = {
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: () => {
        calls.push({ name, args });
        // The page's Audit trail (B20) reads its own rows.
        if (name === 'admin_entity_audit') return Promise.resolve(ok([]));
        if (name !== 'admin_get_dispute') return Promise.resolve(resolve(store));
        return held.then(() => ok(store[String(args['p_dispute_id'])]));
      },
    }),
  } as unknown as ConsoleClient;
  const router = createMemoryRouter(
    [
      { path: '/contests', element: <p /> },
      { path: '/contests/:id', element: <ContestDetailPage /> },
    ],
    { initialEntries: [`/contests/${B}`] },
  );
  render(
    <QueryClientProvider client={queries}>
      <I18nextProvider i18n={consoleI18n}>
        <ConsoleClientProvider client={client}>
          <RouterProvider router={router} />
        </ConsoleClientProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  const named = (name: string) => calls.filter((c) => c.name === name);
  return {
    router,
    store,
    /** Keeps the reads that follow waiting. */
    hold: (until: Promise<void>) => {
      held = until;
    },
    reads: () => named('admin_get_dispute'),
    decisions: () => named('admin_resolve_dispute'),
  };
}

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)));
const CONFIRM = () =>
  t('console.contests.decide.button.chosen', { decision: t('console.contests.decision.uphold') });

/** Chooses "uphold", opens the dialog and writes the reason; returns the dialog's Confirm button. */
async function write() {
  fireEvent.click(
    await screen.findByRole('radio', { name: t('console.contests.decision.uphold') }),
  );
  const button = screen.getByRole('button', { name: CONFIRM() });
  button.focus();
  fireEvent.click(button);
  fireEvent.change(screen.getByRole('textbox', { name: t('console.reason.label') }), {
    target: { value: REASON },
  });
  return () => within(screen.getByRole('dialog')).getByRole('button', { name: CONFIRM() });
}

/** Contest B, the queue, then contest A: both are cached, and history can jump from A straight back to B. */
async function visitBothThenA(router: ReturnType<typeof setup>['router']) {
  await screen.findByText('note of contest 2');
  await act(() => router.navigate('/contests'));
  await act(() => router.navigate(`/contests/${A}`));
  await screen.findByText('note of contest 1');
}

afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
});

describe('one contest never carries over to another', () => {
  it('closes the dialog written for one contest when history jumps to another', async () => {
    const { router, decisions } = setup();
    await visitBothThenA(router);
    await write();
    await act(() => router.navigate(-2));
    await screen.findByText('note of contest 2');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(decisions()).toHaveLength(0);
  });

  it('never shows "Decision recorded." from one contest on another', async () => {
    let answer: (a: Answer) => void = () => undefined;
    const { router } = setup(() => new Promise<Answer>((resolve) => (answer = resolve)));
    await visitBothThenA(router);
    const confirm = await write();
    fireEvent.click(confirm());
    await act(() => router.navigate(-2));
    await screen.findByText('note of contest 2');
    act(() => answer(answerFor(A)));
    await settle();
    expect(screen.queryByText(t('console.contests.decide.done'))).toBeNull();
  });
});

describe('after a decision', () => {
  it('says the contest changed when someone else decided it first', async () => {
    setup((store) => {
      store[B] = decidedB();
      return refused('invalid_state', 409);
    });
    const confirm = await write();
    fireEvent.click(confirm());
    await screen.findByText('Decided by another moderator.');
    await settle();
    expect(screen.getByRole('alert').textContent).toBe(t('console.contests.decide.changed'));
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('does not offer the decision again when the re-read after it fails', async () => {
    const { store } = setup(() => answerFor(B));
    const confirm = await write();
    delete store[B]; // the next read answers nothing the page can use
    fireEvent.click(confirm());
    await screen.findByText(t('console.contests.decide.done'));
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('radio', { hidden: true })).toBeNull();
  });

  it('does not take the focus back when a slow re-read lands', async () => {
    let land: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => (land = resolve));
    const { store, hold } = setup(() => {
      hold(slow);
      store[B] = detail(B, {
        status: 'decided',
        decision: 'uphold',
        resolved_at: AT,
        resolved_by: karim,
        resolution_reason: REASON,
      });
      return answerFor(B);
    });
    const confirm = await write();
    fireEvent.click(confirm());
    await screen.findByText(t('console.contests.decide.done'));
    await settle();
    const back = screen.getByRole('link', { name: t('console.contests.back') });
    back.focus();
    await act(async () => {
      land();
      await slow;
    });
    await screen.findByRole('heading', { name: t('console.contests.section.decision') });
    await settle();
    expect(document.activeElement).toBe(back);
  });

  it('does not read, and audit, the contest again on reconnect', async () => {
    const { reads } = setup();
    await screen.findByText('note of contest 2');
    act(() => onlineManager.setOnline(false));
    act(() => onlineManager.setOnline(true));
    await settle();
    expect(reads()).toHaveLength(1);
  });

  it('keeps the recorded outcome announced and the focus in the page', async () => {
    setup((store) => {
      store[B] = detail(B, {
        status: 'decided',
        decision: 'uphold',
        resolved_at: AT,
        resolved_by: karim,
        resolution_reason: REASON,
      });
      return answerFor(B);
    });
    const confirm = await write();
    fireEvent.click(confirm());
    await screen.findByText(t('console.contests.section.decision'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await settle();
    expect(screen.getByRole('status').textContent).toBe(t('console.contests.decide.done'));
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('does not read, and audit, the contest again each time the window gets focus', async () => {
    const { reads } = setup();
    await screen.findByText('note of contest 2');
    for (let i = 0; i < 3; i += 1) {
      act(() => {
        window.dispatchEvent(new Event('visibilitychange'));
      });
      await settle();
    }
    expect(reads()).toHaveLength(1);
  });

  it('fails a decision confirmed offline, and never sends it by itself later', async () => {
    const { decisions } = setup(() => ({ data: null, error: { message: 'x' }, status: 0 }));
    const confirm = await write();
    act(() => onlineManager.setOnline(false));
    fireEvent.click(confirm());
    expect((await within(screen.getByRole('dialog')).findByRole('alert')).textContent).toBe(
      t('errors.network'),
    );
    expect(
      within(screen.getByRole('dialog')).getByRole<HTMLButtonElement>('button', {
        name: t('console.reason.cancel'),
      }).disabled,
    ).toBe(false);
    act(() => onlineManager.setOnline(true));
    await settle();
    expect(decisions()).toHaveLength(1);
  });
});

describe('the console query client after a short connection loss', () => {
  it('reads an open list again on reconnect', async () => {
    const queries = createQueryClient();
    queries.mount();
    let reads = 0;
    const stop = new QueryObserver(queries, {
      queryKey: ['a list'],
      queryFn: () => Promise.resolve(++reads),
    }).subscribe(() => undefined);
    await settle();
    act(() => onlineManager.setOnline(false));
    act(() => onlineManager.setOnline(true));
    await settle();
    stop();
    queries.unmount();
    expect(reads).toBe(2);
  });
});
