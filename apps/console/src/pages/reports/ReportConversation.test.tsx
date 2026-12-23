// "View full conversation" and "Remove message" on the report page (design 06 §9.3): the conversation is read only
// after a reason (each read is audited), and removing a message asks for a reason too. The server decides who may
// (R-3, R-15): its refusal is shown. Queried by role and name (09 §4.10).
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ReportDetailPage } from './ReportDetailPage';
import { asStaff, fakeClient, ok, refused, renderPage, type Answer, type Call } from './testing';

const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const AT = '2026-12-17T08:00:00+00:00';
const REASON = 'Checking the complaint about these messages.';
const MAYA = { user_id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f', display_name: 'Maya Khoury' };
const OMAR = { user_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', display_name: 'Omar Haddad' };

function report(status: string, hasConversation = true) {
  return {
    id: ID,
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
    closed_at: status === 'dismissed' ? AT : null,
    has_conversation: hasConversation,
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

function message(id: number, sender: string, body: string, removed = false) {
  return {
    id,
    sender,
    kind: sender === 'system' ? 'system' : 'text',
    body,
    quick_reply_code: null,
    sent_at: AT,
    removed,
  };
}

const CONVERSATION = {
  messages: [
    message(1, 'system', 'Trip accepted.'),
    message(2, 'reporter', 'See you at eight.'),
    message(3, 'target', 'A rude fictitious line.'),
    message(4, 'target', 'An older removed line.', true),
  ],
  truncated: false,
};

interface Setup {
  status?: string;
  roles?: string[];
  hasConversation?: boolean;
  conversation?: () => Answer;
  remove?: () => Answer;
}

function setup({
  status = 'in_review',
  roles = ['moderator'],
  hasConversation = true,
  conversation = () => ok(CONVERSATION),
  remove = () => ok({ action_id: ID, message_id: 3 }),
}: Setup = {}) {
  const { client, calls } = fakeClient(
    asStaff(roles, (call: Call) => {
      if (call.name === 'admin_get_report') return ok(report(status, hasConversation));
      if (call.name === 'admin_get_report_conversation') return conversation();
      if (call.name === 'admin_remove_message') return remove();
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

const named = (calls: Call[], name: string) => calls.filter((c) => c.name === name);

async function confirmWithReason(confirm: RegExp) {
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox', { name: /reason/i }), {
    target: { value: REASON },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: confirm }));
}

/** The list item at `index`, which the test knows to be there. */
function itemAt(list: HTMLElement, index: number): HTMLElement {
  const item = within(list).getAllByRole('listitem')[index];
  if (item === undefined) throw new Error(`no list item ${String(index)}`);
  return item;
}

async function openConversation() {
  fireEvent.click(await screen.findByRole('button', { name: 'View full conversation' }));
  await confirmWithReason(/view full conversation/i);
  return screen.findByRole('list', { name: 'Conversation messages' });
}

afterEach(cleanup);

describe('the full conversation on the report page', () => {
  it('is offered only for a report with a conversation, and read only after a reason', async () => {
    const calls = setup();
    await screen.findByRole('button', { name: 'View full conversation' });
    expect(named(calls, 'admin_get_report_conversation')).toEqual([]);

    const list = await openConversation();
    expect(named(calls, 'admin_get_report_conversation').map((c) => c.args)).toEqual([
      { p_report_id: ID, p_reason: REASON },
    ]);
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Trip accepted.'),
      expect.stringContaining('See you at eight.'),
      expect.stringContaining('A rude fictitious line.'),
      expect.stringContaining('An older removed line.'),
    ]);
    expect(items[0]?.textContent).toContain('System');
    expect(items[3]?.textContent).toContain('Removed');
  });

  it('is not offered when the report has no conversation', async () => {
    setup({ hasConversation: false });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: 'View full conversation' })).toBeNull();
  });

  it('shows the server refusal and no message', async () => {
    setup({ conversation: () => refused('rate_limited', 429) });
    fireEvent.click(await screen.findByRole('button', { name: 'View full conversation' }));
    await confirmWithReason(/view full conversation/i);
    await screen.findByRole('alert');
    expect(screen.queryByRole('list', { name: 'Conversation messages' })).toBeNull();
  });

  it('says when only the newest messages are shown', async () => {
    setup({ conversation: () => ok({ ...CONVERSATION, truncated: true }) });
    await openConversation();
    expect(screen.getByText('Only the newest 500 messages are shown.')).toBeTruthy();
  });

  it('removes a member message with a reason, marks it, and does not read the conversation again', async () => {
    const calls = setup();
    const list = await openConversation();
    // A system line and an already removed one carry no button.
    expect(within(itemAt(list, 0)).queryByRole('button')).toBeNull();
    expect(within(itemAt(list, 3)).queryByRole('button')).toBeNull();

    fireEvent.click(within(itemAt(list, 2)).getByRole('button', { name: 'Remove message' }));
    await confirmWithReason(/remove message/i);
    await screen.findByText('Message removed.');
    const [remove] = named(calls, 'admin_remove_message');
    expect(remove?.args).toMatchObject({ p_report_id: ID, p_message_id: 3, p_reason: REASON });
    expect((remove?.args as { p_client_request_id: string }).p_client_request_id).toBeTruthy();
    expect(itemAt(list, 2).textContent).toContain('Removed');
    expect(within(itemAt(list, 2)).queryByRole('button')).toBeNull();
    expect(named(calls, 'admin_get_report_conversation')).toHaveLength(1);
  });

  it('keeps the dialog and the message when the server refuses the removal', async () => {
    setup({ remove: () => refused('forbidden', 403) });
    const list = await openConversation();
    fireEvent.click(within(itemAt(list, 1)).getByRole('button', { name: 'Remove message' }));
    await confirmWithReason(/remove message/i);
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('alert')).toBeTruthy());
    expect(screen.queryByText('Message removed.')).toBeNull();
  });

  it.each([
    ['escalated', ['moderator']],
    ['open', ['admin']],
    ['dismissed', ['admin']],
  ])('offers no removal for a %s report to %s', async (status, roles) => {
    setup({ status, roles });
    const list = await openConversation();
    expect(within(list).queryByRole('button', { name: 'Remove message' })).toBeNull();
  });

  it('offers removal on an escalated report to an admin', async () => {
    setup({ status: 'escalated', roles: ['admin'] });
    const list = await openConversation();
    expect(within(list).getAllByRole('button', { name: 'Remove message' }).length).toBe(2);
  });
});
