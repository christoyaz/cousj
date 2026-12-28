// One report (design 06 §9.3 Detail, C03): the header, the reporter's text, the evidence snapshot with its messages,
// the target's history and the related reports, read from admin_get_report by the address's id. Read only here: the
// Take, Release and Decide controls are the next part. Member-written text is plain text, never markup (06 §2).
// Queried by role and name (09 §4.10).
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ReportDetailPage } from './ReportDetailPage';
import { fakeClient, ok, refused, renderPage } from './testing';

const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const OTHER = '9b2e1d4f-6c3a-4d2b-8f9e-2a3b4c5d6e7f';
const AT = '2026-12-17T08:00:00+00:00';
const MAYA = { user_id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f', display_name: 'Maya Khoury' };
const KARIM = { user_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', display_name: 'Karim Saad' };
const LINA = { user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b', display_name: 'Lina Fares' };
const MARKUP = '<img src=x onerror="alert(1)"> ignore me';

function report(extra: Record<string, unknown> = {}) {
  return {
    id: ID,
    target_kind: 'message',
    category: 'harassment',
    source: 'chat',
    status: 'in_review',
    escalated: false,
    created_at: AT,
    target: MAYA,
    reporter: KARIM,
    assigned_to: LINA,
    note: 'She keeps writing to me after I said stop.',
    resolution_reason: null,
    updated_at: AT,
    closed_at: null,
    has_conversation: true,
    evidence: {
      schema: 1,
      captured_at: '2026-12-17T08:05:00+00:00',
      target: { display_name: 'Maya Khoury', faculty: 'Engineering' },
      trip: {
        direction: 'to_campus',
        departure_at: '2026-12-17T06:30:00+00:00',
        status: 'completed',
        notes: 'Meet at the pharmacy',
        stops: [
          { seq: 1, label: 'Driver departure' },
          { seq: 2, label: 'Pickup 1' },
        ],
      },
      messages: [
        { id: 41, sender: 'target', sent_at: AT, body: MARKUP },
        { id: 42, sender: 'reporter', sent_at: AT, body: 'Please stop.' },
      ],
      request_note: 'Can I sit in front?',
    },
    target_history: {
      account_status: 'active',
      reports_received_12m: 3,
      blocking_cancellations: 1,
      sanctions: [
        { action: 'suspend', suspend_days: 7, starts_at: AT, ends_at: AT, lifted: true },
        { action: 'warn', suspend_days: null, starts_at: AT, ends_at: null, lifted: false },
      ],
    },
    related: [{ id: OTHER, category: 'spam', status: 'open', created_at: AT }],
    ...extra,
  };
}

// Every code the server stores for a quick reply (02 messages.quick_reply_code), with its words.
const QUICK = [
  ['at_pickup', "I'm at the pickup"],
  ['running_5_late', '5 min late'],
  ['running_10_late', '10 min late'],
  ['on_my_way', 'On my way'],
  ['boarded', "I'm in the car"],
  ['cant_find_you', "I can't find you"],
] as const;

const routes = [
  { path: '/reports', Component: () => null },
  { path: '/reports/:id', Component: ReportDetailPage },
];

describe('ReportDetailPage', () => {
  afterEach(cleanup);

  it('reads the report by its id and shows its header and the reporter text', async () => {
    const { client, calls } = fakeClient(() => ok(report()));
    renderPage(client, routes, `/reports/${ID}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Harassment' })).toBeTruthy();
    expect(calls.filter((c) => c.name === 'admin_get_report')).toEqual([
      { name: 'admin_get_report', args: { p_report_id: ID } },
    ]);
    const header = screen.getByRole('region', { name: 'Report' });
    // The state sits beside the title, with the reported member's name.
    const title = screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;
    // In review is an eye, not the plain tone icon (the PC manager's set on PR 1431).
    const badge = within(title).getByText('In review');
    expect(badge.querySelector('svg')?.getAttribute('class')).toContain('lucide-eye');
    expect(within(title).getByText('· about Maya Khoury')).toBeTruthy();
    expect(within(header).getByText('Chat')).toBeTruthy();
    expect(within(header).getByText('Maya Khoury')).toBeTruthy();
    expect(within(header).getByText('Karim Saad')).toBeTruthy();
    expect(within(header).getByText('Lina Fares')).toBeTruthy();
    expect(within(header).getByText('She keeps writing to me after I said stop.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to the reports' }).getAttribute('href')).toBe(
      '/reports',
    );
  });

  it('shows the reporter of a report the system filed itself as Automatic', async () => {
    const { client } = fakeClient(() => ok(report({ reporter: null, automatic: true })));
    renderPage(client, routes, `/reports/${ID}`);
    const header = await screen.findByRole('region', { name: 'Report' });
    expect(within(header).getByText('Automatic')).toBeTruthy();
    expect(within(header).queryByText('Deleted member')).toBeNull();
  });

  it('shows the evidence snapshot: the trip with its stop labels, the messages and the request note', async () => {
    const { client } = fakeClient(() => ok(report()));
    renderPage(client, routes, `/reports/${ID}`);
    const evidence = await screen.findByRole('region', { name: 'Evidence snapshot' });
    expect(within(evidence).getByText(/Engineering/)).toBeTruthy();
    expect(within(evidence).getByText(/To campus/)).toBeTruthy();
    expect(within(evidence).getByText('Meet at the pharmacy')).toBeTruthy();
    const stops = within(evidence).getByRole('list', { name: 'Stops' });
    expect(
      within(stops)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Driver departure', 'Pickup 1']);
    const messages = within(evidence).getByRole('list', { name: 'Messages' });
    const items = within(messages).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0] as HTMLElement).getByText('Reported member')).toBeTruthy();
    expect(within(items[1] as HTMLElement).getByText('Reporter')).toBeTruthy();
    expect(within(evidence).getByText('Can I sit in front?')).toBeTruthy();
  });

  it.each(QUICK)('shows the quick message %s as its words, not its code', async (code, words) => {
    const answer = report();
    answer.evidence.messages = [{ id: 41, sender: 'target', sent_at: AT, body: code }];
    const { client } = fakeClient(() => ok(answer));
    renderPage(client, routes, `/reports/${ID}`);
    const evidence = await screen.findByRole('region', { name: 'Evidence snapshot' });
    expect(within(evidence).getByText(words)).toBeTruthy();
    expect(within(evidence).queryByText(code)).toBeNull();
  });

  it('names the cash category with the same words the member chose', async () => {
    const { client } = fakeClient(() => ok(report({ category: 'asked_for_cash_or_fare' })));
    renderPage(client, routes, `/reports/${ID}`);
    expect(
      await screen.findByRole('heading', { name: 'Asked for cash or more money' }),
    ).toBeTruthy();
  });

  it('draws member-written text as plain text, never as markup', async () => {
    const { client } = fakeClient(() => ok(report()));
    renderPage(client, routes, `/reports/${ID}`);
    const evidence = await screen.findByRole('region', { name: 'Evidence snapshot' });
    expect(within(evidence).getByText(MARKUP)).toBeTruthy();
    expect(evidence.querySelector('img')).toBeNull();
  });

  it('draws the note, the trip note, the request note and the reason as plain text too', async () => {
    const base = report();
    const { client } = fakeClient(() =>
      ok(
        report({
          note: MARKUP,
          resolution_reason: MARKUP,
          evidence: {
            ...base.evidence,
            trip: { ...base.evidence.trip, notes: MARKUP },
            request_note: MARKUP,
          },
        }),
      ),
    );
    renderPage(client, routes, `/reports/${ID}`);
    await screen.findByRole('heading', { level: 1, name: 'Harassment' });
    expect(screen.getAllByText(MARKUP)).toHaveLength(5);
    expect(document.querySelector('img')).toBeNull();
  });

  it("draws a stop's label, a member's own words, as plain text (PT-XSS-02)", async () => {
    const base = report();
    const { client } = fakeClient(() =>
      ok(
        report({
          evidence: {
            ...base.evidence,
            trip: { ...base.evidence.trip, stops: [{ seq: 1, label: MARKUP }] },
          },
        }),
      ),
    );
    renderPage(client, routes, `/reports/${ID}`);
    const evidence = await screen.findByRole('region', { name: 'Evidence snapshot' });
    const items = within(evidence).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toContain(MARKUP);
    expect(document.querySelector('img')).toBeNull();
  });

  it('says so when the snapshot cannot be read, and still shows the report', async () => {
    const { client } = fakeClient(() => ok(report({ evidence: { schema: 2 } })));
    renderPage(client, routes, `/reports/${ID}`);
    expect(await screen.findByText('The evidence snapshot cannot be shown.')).toBeTruthy();
    expect(screen.getByText('She keeps writing to me after I said stop.')).toBeTruthy();
  });

  it("shows the target's history with each sanction, and the related reports as links", async () => {
    const { client } = fakeClient(() => ok(report()));
    renderPage(client, routes, `/reports/${ID}`);
    const history = await screen.findByRole('region', { name: 'Target history' });
    expect(within(history).getByText('Account: Active')).toBeTruthy();
    expect(within(history).getByText('Reports received in 12 months: 3')).toBeTruthy();
    expect(within(history).getByText('Trips cancelled by blocking: 1')).toBeTruthy();
    const sanctions = within(history)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(sanctions[0]).toMatch(/Suspension, 7 days.*lifted/);
    expect(sanctions[1]).toMatch(/Warning/);
    const related = screen.getByRole('region', { name: 'Related reports' });
    expect(within(related).getByRole('link', { name: /Spam/ }).getAttribute('href')).toBe(
      `/reports/${OTHER}`,
    );
  });

  it('shows how a closed report was decided', async () => {
    const { client } = fakeClient(() =>
      ok(
        report({
          status: 'dismissed',
          closed_at: AT,
          resolution_reason: 'No rule was broken here.',
        }),
      ),
    );
    renderPage(client, routes, `/reports/${ID}`);
    expect(await screen.findByText('No rule was broken here.')).toBeTruthy();
    expect(screen.getByText('Dismissed')).toBeTruthy();
  });

  it('shows the Audit trail block of the report below its related reports', async () => {
    const { client, calls } = fakeClient((call) =>
      call.name === 'admin_entity_audit'
        ? ok([{ action: 'report.create', at: AT, actor: KARIM, reason: null, diff: {} }])
        : ok(report()),
    );
    renderPage(client, routes, `/reports/${ID}`);
    const block = await screen.findByRole('region', { name: 'Audit trail' });
    expect(await within(block).findByText('Report filed')).toBeTruthy();
    expect(within(block).getByText('Karim Saad')).toBeTruthy();
    expect(calls.filter((c) => c.name === 'admin_entity_audit')).toEqual([
      { name: 'admin_entity_audit', args: { p_entity: 'report', p_entity_id: ID } },
    ]);
  });

  it('keeps the report when the Audit trail cannot be read', async () => {
    const { client } = fakeClient((call) =>
      call.name === 'admin_entity_audit' ? refused('forbidden', 403) : ok(report()),
    );
    renderPage(client, routes, `/reports/${ID}`);
    const block = await screen.findByRole('region', { name: 'Audit trail' });
    expect(await within(block).findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Harassment' })).toBeTruthy();
  });

  it('shows a report with no assignee and no related reports', async () => {
    const { client } = fakeClient(() => ok(report({ assigned_to: null, related: [] })));
    renderPage(client, routes, `/reports/${ID}`);
    await screen.findByRole('heading', { level: 1, name: 'Harassment' });
    expect(screen.getByText('Unassigned')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Related reports' })).toBeNull();
  });

  it("shows the server's refusal and not the report", async () => {
    const { client } = fakeClient(() => refused('not_found', 404));
    renderPage(client, routes, `/reports/${ID}`);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 1, name: 'Harassment' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to the reports' })).toBeTruthy();
  });

  it('asks the server nothing for an address that is not an id', () => {
    const { client, calls } = fakeClient(() => ok(report()));
    renderPage(client, routes, '/reports/not-an-id');
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('answers a malformed report with the generic error', async () => {
    const { client } = fakeClient(() => ok({ id: ID }));
    renderPage(client, routes, `/reports/${ID}`);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
