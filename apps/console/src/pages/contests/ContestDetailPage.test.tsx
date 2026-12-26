// One contest (design 06 §9.4 Detail, C04): the timeline of the booking with each event's source and server time,
// the contester's reason and note, whether « I'm here » came before « Absent », each party's 12-month history, the
// related contests and, once decided, the decision. Read only here; the Decide panel is the next part. The evidence
// shows its three buckets and never a coordinate (02 DM-10, 06 §2). Queried by role and name (09 §4.10).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
const history = { opened: 2, received: 1, decided_for: 1, decided_against: 0 };

function detail(extra: Record<string, unknown> = {}) {
  return {
    id: ID,
    subject: 'passenger_no_show',
    status: 'open',
    decision: null,
    decision_detail: {},
    opened_at: AT,
    window_ends_at: '2026-12-18T08:00:00+00:00',
    opened_role: 'passenger',
    reason_code: 'i_was_there',
    note: 'I was at the gate on time.',
    resolved_at: null,
    resolved_by: null,
    resolution_reason: null,
    contester: A,
    other_party: B,
    contester_history: history,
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
    reliability_event: {
      kind: 'no_show',
      role: 'passenger',
      status: 'disputed',
      created_at: AT,
      contest_until: '2026-12-18T08:00:00+00:00',
    },
    pending_marks: [{ event_id: 41, role: 'passenger' }],
    at_pickup_before_absent: true,
    timeline: [
      { kind: 'accepted', source: 'system', at: '2026-12-16T20:00:00+00:00' },
      {
        kind: 'at_pickup',
        source: 'driver',
        at: '2026-12-17T06:31:00+00:00',
        flags: ['far'],
        evidence: { dist_bucket: 'le150', acc_bucket: 'le20', dwell_s: 40, lat: 33.88, lng: 35.5 },
      },
      { kind: 'absent_marked', source: 'driver', at: '2026-12-17T06:41:00+00:00' },
      { kind: 'driver_no_show_reported', source: 'passenger', at: '2026-12-17T06:42:00+00:00' },
      { kind: 'teleported', source: 'system', at: '2026-12-17T06:43:00+00:00' },
    ],
    related: [
      {
        id: '00000000-0000-4000-8000-0000000000d2',
        subject: 'conflicting_no_show',
        status: 'open',
        decision: null,
        opened_role: 'driver',
      },
    ],
    ...extra,
  };
}

type Answer = { data: unknown; error: unknown; status: number };

function setup(
  answer: Answer | ((args: Record<string, unknown>) => Answer),
  path = `/contests/${ID}`,
  trail: unknown[] = [],
) {
  const calls: Record<string, unknown>[] = [];
  const trails: Record<string, unknown>[] = [];
  const client = {
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: () => {
        // The page's Audit trail reads its own rows; the calls list is the contest's reads.
        if (name === 'admin_entity_audit') {
          trails.push(args);
          return Promise.resolve(ok(trail));
        }
        calls.push({ name, ...args });
        return Promise.resolve(typeof answer === 'function' ? answer(args) : answer);
      },
    }),
  } as unknown as ConsoleClient;
  const router = createMemoryRouter(
    [
      { path: '/contests', element: <p>{LIST}</p> },
      { path: '/contests/:id', element: <ContestDetailPage /> },
    ],
    { initialEntries: [path] },
  );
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
  return { calls, trails };
}

const LIST = 'The contests list';
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });

afterEach(cleanup);

describe('ContestDetailPage', () => {
  it('reads the contest by its id and shows its parties, reason and note', async () => {
    const { calls } = setup(ok(detail()));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: t('console.contests.subject.passenger_no_show'),
      }),
    ).toBeTruthy();
    expect(calls).toEqual([{ name: 'admin_get_dispute', p_dispute_id: ID }]);
    expect(screen.getByText('Maya Khoury')).toBeTruthy();
    expect(screen.getByText('Karim Haddad')).toBeTruthy();
    expect(screen.getByText(t('console.contests.reason.i_was_there'))).toBeTruthy();
    expect(screen.getByText('I was at the gate on time.')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: t('console.contests.back') }).getAttribute('href'),
    ).toBe('/contests');
  });

  it("shows markup in the contester's note as plain text (PT-XSS-02)", async () => {
    const note = '<img src=x onerror="alert(1)"> ignore me';
    setup(ok(detail({ note })));
    expect(await screen.findByText(note)).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
  });

  it('lists the timeline in the server order with each event, its source, its signals and the evidence buckets only', async () => {
    setup(ok(detail()));
    const list = await screen.findByRole('list', { name: t('console.contests.timeline') });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    const at = (n: number) => within(items[n] as HTMLElement);
    expect(at(0).getByText(t('console.contests.event.accepted'))).toBeTruthy();
    expect(at(1).getByText(t('console.contests.event.at_pickup'))).toBeTruthy();
    expect(at(1).getByText(t('console.contests.source.driver'))).toBeTruthy();
    expect(at(1).getByText(t('console.contests.flag.far'))).toBeTruthy();
    expect(
      at(1).getByText(
        t('console.contests.evidence.distance', { value: t('console.contests.distBucket.le150') }),
      ),
    ).toBeTruthy();
    expect(
      at(1).getByText(
        t('console.contests.evidence.accuracy', { value: t('console.contests.accBucket.le20') }),
      ),
    ).toBeTruthy();
    expect(at(1).getByText(t('console.contests.evidence.dwell', { value: 40 }))).toBeTruthy();
    expect(at(1).getByText(t('console.contests.evidence.noCoordinates'))).toBeTruthy();
    expect(at(0).queryByText(t('console.contests.evidence.noCoordinates'))).toBeNull();
    expect(at(3).getByText(t('console.contests.event.driver_no_show_reported'))).toBeTruthy();
    expect(at(4).getByText(t('console.contests.event.unknown'))).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/33\.88|35\.5/);
  });

  it("says whether « I'm here » came before « Absent », and says nothing when no one was marked absent", async () => {
    setup(ok(detail()));
    expect(await screen.findByText(t('console.contests.hereBeforeAbsent.yes'))).toBeTruthy();
    cleanup();
    setup(ok(detail({ at_pickup_before_absent: false })));
    expect(await screen.findByText(t('console.contests.hereBeforeAbsent.no'))).toBeTruthy();
    cleanup();
    setup(ok(detail({ at_pickup_before_absent: null })));
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByText(t('console.contests.hereBeforeAbsent.yes'))).toBeNull();
    expect(screen.queryByText(t('console.contests.hereBeforeAbsent.no'))).toBeNull();
  });

  it('says a late-arrival contest has no other party instead of a deleted member', async () => {
    setup(ok(detail({ subject: 'late_arrival', other_party: null, booking: null })));
    expect(await screen.findByText(t('console.contests.noOtherParty'))).toBeTruthy();
    expect(screen.queryByText(t('console.member.deleted'))).toBeNull();
  });

  it("shows each party's history, the related contests as links and a deleted member as such", async () => {
    setup(ok(detail({ contester: null })));
    expect(await screen.findByText(t('console.member.deleted'))).toBeTruthy();
    const related = screen.getByRole('link', {
      name: t('console.contests.subject.conflicting_no_show'),
    });
    expect(related.getAttribute('href')).toBe('/contests/00000000-0000-4000-8000-0000000000d2');
    expect(
      screen.getByText(
        t('console.contests.history', {
          who: t('console.contests.column.contester'),
          opened: 2,
          received: 1,
          decidedFor: 1,
          decidedAgainst: 0,
        }),
      ),
    ).toBeTruthy();
  });

  it('shows the decision, who took it and the staff reason once decided', async () => {
    setup(
      ok(
        detail({
          status: 'decided',
          decision: 'void',
          resolved_at: AT,
          resolved_by: {
            id: '00000000-0000-4000-8000-0000000000f1',
            display_name: 'Lina Fakhoury',
          },
          resolution_reason: 'The driver left before the window ended.',
        }),
      ),
    );
    expect(await screen.findByText(t('console.contests.decision.void'))).toBeTruthy();
    expect(screen.getByText('Lina Fakhoury')).toBeTruthy();
    expect(screen.getByText('The driver left before the window ended.')).toBeTruthy();
  });

  it("shows the server's refusal as its sentence, and never calls the server for an id that is not one", async () => {
    setup({
      data: null,
      error: { code: 'PT404', message: 'not_found', details: null, hint: 'errors.not_found' },
      status: 404,
    });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(t('errors.not_found'));
    cleanup();
    const { calls } = setup(ok(detail()), '/contests/not-an-id');
    expect((await screen.findByRole('alert')).textContent).toBe(t('errors.not_found'));
    expect(calls).toEqual([]);
  });

  it('shows only the evidence parts that were measured, and hides the related list when empty', async () => {
    setup(
      ok(
        detail({
          related: [],
          timeline: [
            { kind: 'at_pickup', source: 'driver', at: AT, evidence: { dist_bucket: 'gt2000' } },
            { kind: 'arrived', source: 'driver', at: AT, evidence: { acc_bucket: 'weird' } },
          ],
        }),
      ),
    );
    const list = await screen.findByRole('list', { name: t('console.contests.timeline') });
    const [first, second] = within(list).getAllByRole('listitem');
    const distance = t('console.contests.evidence.distance', {
      value: t('console.contests.distBucket.gt2000'),
    });
    const accuracy = t('console.contests.evidence.accuracy', {
      value: t('console.contests.accBucket.unknown'),
    });
    expect(within(first as HTMLElement).getByText(distance)).toBeTruthy();
    expect(within(first as HTMLElement).queryByText(/Accuracy/)).toBeNull();
    expect(within(first as HTMLElement).queryByText(/on site/)).toBeNull();
    expect(within(second as HTMLElement).getByText(accuracy)).toBeTruthy();
    expect(screen.queryByText(t('console.contests.related'))).toBeNull();
  });

  it('reads the other contest when a related link is followed, never the cached first one', async () => {
    const other = '00000000-0000-4000-8000-0000000000d2';
    setup((args) =>
      args['p_dispute_id'] === other
        ? ok(detail({ id: other, subject: 'conflicting_no_show', related: [] }))
        : ok(detail()),
    );
    fireEvent.click(
      await screen.findByRole('link', { name: t('console.contests.subject.conflicting_no_show') }),
    );
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: t('console.contests.subject.conflicting_no_show'),
      }),
    ).toBeTruthy();
  });
});

describe('ContestDetailPage audit trail (B20)', () => {
  it("shows the contest's own trail", async () => {
    const { trails } = setup(ok(detail()), `/contests/${ID}`, [
      {
        action: 'dispute.resolve',
        at: '2026-12-18T08:00:00+00:00',
        actor: { user_id: A.id, display_name: 'Lina Fares' },
        diff: {},
        reason: 'The driver was late at the gate.',
      },
    ]);
    const trail = await screen.findByRole('region', { name: 'Audit trail' });
    expect(await within(trail).findByText('Contest decided')).toBeTruthy();
    expect(within(trail).getByText('The driver was late at the gate.')).toBeTruthy();
    expect(trails).toEqual([{ p_entity: 'dispute', p_entity_id: ID }]);
  });
});
