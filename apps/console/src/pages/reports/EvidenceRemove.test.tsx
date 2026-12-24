// "Remove message" on the frozen evidence (design 06 §9.3: "on a message of the evidence or the conversation"). It is
// the only way to remove a reported message whose reporter did not share the conversation. Queried by role and name.
import { QueryClient } from '@tanstack/react-query';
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
    evidence: {
      schema: 1,
      captured_at: AT,
      target: null,
      trip: null,
      // Without the reporter's yes the snapshot holds the reported message alone (`report_thread_attached`).
      messages: !hasConversation
        ? [{ id: 3, sender: 'target', sent_at: AT, body: 'A rude fictitious line.' }]
        : [
            { id: 1, sender: 'other', sent_at: AT, body: 'Trip accepted.' },
            { id: 2, sender: 'reporter', sent_at: AT, body: 'See you at eight.' },
            { id: 3, sender: 'target', sent_at: AT, body: 'A rude fictitious line.' },
          ],
      request_note: null,
    },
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
  status?: string | (() => string);
  roles?: string[];
  hasConversation?: boolean;
  conversation?: () => Answer;
  remove?: (messageId: unknown) => Answer;
}

function setup({
  status = 'in_review',
  roles = ['moderator'],
  hasConversation = true,
  conversation = () => ok(CONVERSATION),
  remove = (messageId) => ok({ action_id: ID, message_id: messageId }),
}: Setup = {}) {
  const { client, calls } = fakeClient(
    asStaff(roles, (call: Call) => {
      if (call.name === 'admin_get_report')
        return ok(report(typeof status === 'function' ? status() : status, hasConversation));
      if (call.name === 'admin_get_report_conversation') return conversation();
      if (call.name === 'admin_remove_message')
        return remove((call.args as { p_message_id: unknown }).p_message_id);
      if (call.name === 'admin_entity_audit') return ok({ rows: [] });
      return refused('not_found', 404);
    }),
  );
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  renderPage(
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

const evidence = () => screen.findByRole('list', { name: 'Messages' });
const removeButtons = (list: HTMLElement) =>
  within(list).queryAllByRole('button', { name: 'Remove message' });

async function removeFromEvidence(index: number) {
  const list = await evidence();
  const button = await within(itemAt(list, index)).findByRole('button', { name: 'Remove message' });
  // As a browser does on a click: the dialog gives the keyboard back to what had it.
  button.focus();
  fireEvent.click(button);
  await confirmWithReason(/^remove message$/i);
  return list;
}

describe('removing a message from the evidence', () => {
  it('removes the reported message of a report with no shared conversation, and marks it', async () => {
    const calls = setup({ hasConversation: false });
    const list = await removeFromEvidence(0);
    await screen.findByText('Message removed.');
    expect(named(calls, 'admin_remove_message').map((c) => c.args)).toEqual([
      {
        p_report_id: ID,
        p_message_id: 3,
        p_reason: REASON,
        p_client_request_id: expect.any(String) as string,
      },
    ]);
    expect(itemAt(list, 0).textContent).toContain('Removed');
    expect(itemAt(list, 0).textContent).toContain('A rude fictitious line.');
    expect(removeButtons(list)).toHaveLength(0);
  });

  it('shows the chosen words in the dialog', async () => {
    setup();
    const list = await evidence();
    fireEvent.click(await within(itemAt(list, 2)).findByRole('button', { name: 'Remove message' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('A rude fictitious line.');
  });

  it.each([
    ['open', ['moderator'], 0],
    ['dismissed', ['moderator'], 0],
    ['escalated', ['moderator'], 0],
    ['escalated', ['admin'], 2],
    ['in_review', ['moderator'], 2],
  ])('offers it for a report %s to %j on %i messages', async (status, roles, count) => {
    setup({ status, roles });
    const list = await evidence();
    await waitFor(() => expect(removeButtons(list)).toHaveLength(count));
  });

  it('marks the same message in the full conversation', async () => {
    setup();
    const conversation = await openConversation();
    await removeFromEvidence(2);
    await screen.findByText('Message removed.');
    expect(itemAt(conversation, 2).textContent).toContain('Removed');
    expect(within(itemAt(conversation, 2)).queryByRole('button')).toBeNull();
  });

  it('keeps the dialog with the refusal when the server says no', async () => {
    setup({ remove: () => refused('forbidden', 403) });
    const list = await removeFromEvidence(2);
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('alert');
    // The page behind the dialog is hidden from role queries.
    expect(list.textContent).not.toContain('Removed');
  });

  it('marks a message another moderator removed first', async () => {
    setup({ remove: () => refused('invalid_state', 409) });
    const list = await removeFromEvidence(2);
    await waitFor(() => expect(itemAt(list, 2).textContent).toContain('Removed'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers nothing on a system line, which the server refuses', async () => {
    setup();
    const list = await evidence();
    await waitFor(() => expect(removeButtons(list)).toHaveLength(2));
    expect(within(itemAt(list, 0)).queryByRole('button')).toBeNull();
  });

  it('says the removal once, above the list it happened in, and keeps the keyboard there', async () => {
    setup();
    const conversation = await openConversation();
    fireEvent.click(
      within(itemAt(conversation, 1)).getByRole('button', { name: 'Remove message' }),
    );
    await confirmWithReason(/^remove message$/i);
    await screen.findByText('Message removed.');
    const list = await removeFromEvidence(2);
    await waitFor(() => expect(document.activeElement).toBe(list));
    const done = screen.getAllByText('Message removed.');
    expect(done).toHaveLength(1);
    expect(done[0]?.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(itemAt(list, 1).textContent).toContain('Removed');
  });

  it('keeps the keyboard on the list when another moderator removed it first', async () => {
    setup({ remove: () => refused('invalid_state', 409) });
    const list = await removeFromEvidence(2);
    await waitFor(() => expect(document.activeElement).toBe(list));
  });

  it('keeps the keyboard on the conversation after a removal there', async () => {
    setup();
    const conversation = await openConversation();
    const button = within(itemAt(conversation, 2)).getByRole('button', { name: 'Remove message' });
    button.focus();
    fireEvent.click(button);
    await confirmWithReason(/^remove message$/i);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Full conversation' }),
      ),
    );
  });
});
