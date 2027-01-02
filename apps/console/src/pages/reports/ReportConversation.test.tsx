// "View full conversation" and "Remove message" on the report page (design 06 §9.3): the conversation is read only
// after a reason (each read is audited), and removing a message asks for a reason too. The server decides who may
// (R-3, R-15): its refusal is shown. Queried by role and name (09 §4.10).
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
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

// The last page set up, for a test that leaves it or has the report read again.
let router: ReturnType<typeof renderPage>;
let queries: QueryClient;

const readAgain = () => act(() => queries.invalidateQueries({ queryKey: ['report', ID] }));
/** Everything either React Query cache holds, as text. */
const cached = () =>
  JSON.stringify([
    queries
      .getQueryCache()
      .getAll()
      .map((q) => q.state.data),
    queries
      .getMutationCache()
      .getAll()
      .map((m) => m.state.data),
  ]);

interface Setup {
  status?: string | (() => string);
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
      if (call.name === 'admin_get_report')
        return ok(report(typeof status === 'function' ? status() : status, hasConversation));
      if (call.name === 'admin_get_report_conversation') return conversation();
      if (call.name === 'admin_remove_message') return remove();
      if (call.name === 'admin_entity_audit') return ok({ rows: [] });
      return refused('not_found', 404);
    }),
  );
  queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  router = renderPage(
    client,
    [
      { path: '/reports', Component: () => null },
      { path: '/reports/:id', Component: ReportDetailPage },
    ],
    `/reports/${ID}`,
    queries,
  );
  return calls;
}

const named = (calls: Call[], name: string) => calls.filter((c) => c.name === name);

async function confirmWithReason(confirm: RegExp) {
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox', { name: /reason/i }), {
    target: { value: REASON },
  });
  const button = within(dialog).getByRole('button', { name: confirm });
  // Only a removal is drawn red: reading the conversation is not (look B).
  expect(button.className.includes('bg-destructive')).toBe(confirm.test('Remove message'));
  fireEvent.click(button);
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

  it('shows a quick message as its words, and typed text that looks like a code as typed', async () => {
    const quick = {
      ...message(1, 'reporter', 'on_my_way'),
      kind: 'quick_reply',
      quick_reply_code: 'on_my_way',
    };
    setup({
      conversation: () =>
        ok({ messages: [quick, message(2, 'target', 'at_pickup')], truncated: false }),
    });
    const items = within(await openConversation()).getAllByRole('listitem');
    expect(items[0]?.textContent).toContain('On my way');
    expect(items[0]?.textContent).not.toContain('on_my_way');
    expect(items[1]?.textContent).toContain('at_pickup');
    fireEvent.click(
      within(items[0] as HTMLElement).getByRole('button', { name: 'Remove message' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('On my way')).toBeTruthy();
    expect(within(dialog).queryByText('on_my_way')).toBeNull();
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

  it('keeps no message text in a cache, and none on the page after leaving the report', async () => {
    setup();
    await openConversation();
    // On the page, only this component's own memory: never the query cache.
    expect(
      JSON.stringify(
        queries
          .getQueryCache()
          .getAll()
          .map((q) => q.state.data),
      ),
    ).not.toContain('A rude fictitious line.');
    await act(() => router.navigate('/reports'));
    expect(screen.queryByText('A rude fictitious line.')).toBeNull();
    await waitFor(() => expect(queries.getMutationCache().getAll()).toEqual([]));
    expect(cached()).not.toContain('A rude fictitious line.');
  });

  it('sends one read and one removal for a double confirm', async () => {
    const calls = setup();
    const twice = async (open: HTMLElement, confirm: RegExp) => {
      fireEvent.click(open);
      const dialog = await screen.findByRole('dialog');
      fireEvent.change(within(dialog).getByRole('textbox', { name: /reason/i }), {
        target: { value: REASON },
      });
      const button = within(dialog).getByRole('button', { name: confirm });
      act(() => {
        button.click();
        button.click();
      });
    };
    await twice(
      await screen.findByRole('button', { name: 'View full conversation' }),
      /view full conversation/i,
    );
    const list = await screen.findByRole('list', { name: 'Conversation messages' });
    await twice(within(itemAt(list, 2)).getByRole('button'), /remove message/i);
    await screen.findByText('Message removed.');
    expect(named(calls, 'admin_get_report_conversation')).toHaveLength(1);
    expect(named(calls, 'admin_remove_message')).toHaveLength(1);
  });

  it('marks only the removed message, and reads the audit trail again', async () => {
    const calls = setup();
    await screen.findByRole('button', { name: 'View full conversation' });
    await waitFor(() => expect(named(calls, 'admin_entity_audit')).toHaveLength(1));
    const list = await openConversation();
    await waitFor(() => expect(named(calls, 'admin_entity_audit')).toHaveLength(2));
    fireEvent.click(within(itemAt(list, 2)).getByRole('button', { name: 'Remove message' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('A rude fictitious line.');
    await confirmWithReason(/remove message/i);
    await screen.findByText('Message removed.');
    expect(itemAt(list, 1).textContent).not.toContain('Removed');
    expect(within(itemAt(list, 1)).getByRole('button')).toBeTruthy();
    await waitFor(() => expect(named(calls, 'admin_entity_audit')).toHaveLength(3));
  });

  it('closes a removal the report no longer allows, and does not open it again by itself', async () => {
    let status = 'in_review';
    setup({
      roles: ['admin'],
      status: () => status,
      remove: () => {
        status = 'dismissed';
        return refused('invalid_state', 409);
      },
    });
    const list = await openConversation();
    fireEvent.click(within(itemAt(list, 2)).getByRole('button', { name: 'Remove message' }));
    await confirmWithReason(/remove message/i);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(list).queryByRole('button', { name: 'Remove message' })).toBeNull();
    expect(itemAt(list, 2).textContent).not.toContain('Removed');

    status = 'in_review';
    await readAgain();
    await within(list).findAllByRole('button', { name: 'Remove message' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('marks a message someone else removed first', async () => {
    setup({ remove: () => refused('invalid_state', 409) });
    const list = await openConversation();
    fireEvent.click(within(itemAt(list, 2)).getByRole('button', { name: 'Remove message' }));
    await confirmWithReason(/remove message/i);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(itemAt(list, 2).textContent).toContain('Removed');
  });

  it('reads the report again after a forbidden removal, and marks nothing removed', async () => {
    let status = 'in_review';
    const calls = setup({
      status: () => status,
      remove: () => {
        status = 'escalated'; // a colleague escalated it meanwhile
        return refused('forbidden', 403);
      },
    });
    const list = await openConversation();
    const reads = named(calls, 'admin_get_report').length;
    fireEvent.click(within(itemAt(list, 2)).getByRole('button', { name: 'Remove message' }));
    await confirmWithReason(/remove message/i);
    await waitFor(() => expect(named(calls, 'admin_get_report')).toHaveLength(reads + 1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull()); // the new state has rendered
    expect(itemAt(list, 2).textContent).not.toContain('Removed');
  });

  it('starts a new removal without the last refusal', async () => {
    setup({ remove: () => refused('forbidden', 403) });
    const list = await openConversation();
    fireEvent.click(within(itemAt(list, 2)).getByRole('button', { name: 'Remove message' }));
    await confirmWithReason(/remove message/i);
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('alert');
    fireEvent.click(within(dialog).getByRole('button', { name: /cancel/i }));
    fireEvent.click(within(itemAt(list, 1)).getByRole('button', { name: 'Remove message' }));
    expect(within(await screen.findByRole('dialog')).queryByRole('alert')).toBeNull();
  });

  it('keeps the keyboard on the section after a read and after a removal', async () => {
    setup();
    const list = await openConversation();
    const heading = screen.getByRole('heading', { name: 'Full conversation' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    fireEvent.click(within(itemAt(list, 2)).getByRole('button', { name: 'Remove message' }));
    await confirmWithReason(/remove message/i);
    await screen.findByText('Message removed.');
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });
});
