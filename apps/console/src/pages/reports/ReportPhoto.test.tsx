// The reported photo on a report (design 06 §9.3, B59): shown on demand, and removed with a reason. Fictitious ids.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ReportDetailPage } from './ReportDetailPage';
import {
  fakeClient,
  ok,
  refused,
  renderPage,
  staffWhoami,
  type Answer,
  type Call,
} from './testing';

const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const AT = '2026-12-17T08:00:00+00:00';
const REASON = 'The photo is not of this member.';
const MAYA = { user_id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f', display_name: 'Maya Khoury' };
const OMAR = { user_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', display_name: 'Omar Haddad' };
const URL_ = 'https://api.test/storage/v1/object/sign/avatars/a/b.jpg?token=abc';
const SHOW = { name: 'Show photo' };
const REMOVE = { name: 'Remove photo' };

interface Setup {
  status?: string;
  roles?: string[];
  flags?: Record<string, boolean>;
  photo?: string | null;
  link?: Response | null;
  remove?: () => Answer;
}

function setup({
  status = 'in_review',
  roles = ['moderator'],
  flags = { photos: true },
  photo = 'a/b.jpg',
  link = null,
  remove = () => ok({ action_id: ID }),
}: Setup = {}) {
  const report = {
    id: ID,
    target_kind: 'member',
    category: 'fake_identity',
    source: 'profile',
    status,
    escalated: status === 'escalated',
    created_at: AT,
    target: MAYA,
    reporter: OMAR,
    assigned_to: null,
    note: null,
    resolution_reason: null,
    updated_at: AT,
    closed_at: status === 'dismissed' ? AT : null,
    has_conversation: false,
    evidence: {
      schema: 1,
      captured_at: AT,
      target: null,
      trip: null,
      messages: [],
      request_note: null,
      photo_path: photo,
    },
    target_history: {
      account_status: 'active',
      reports_received_12m: 0,
      blocking_cancellations: 0,
      sanctions: [],
    },
    related: [],
  };
  const fake = fakeClient((call: Call) => {
    if (call.name === 'admin_whoami') return ok({ ...staffWhoami(roles), flags });
    if (call.name === 'admin_get_report') return ok(report);
    if (call.name === 'admin_remove_content') return remove();
    return refused('not_found', 404);
  });
  const invoked: unknown[] = [];
  Object.assign(fake.client, {
    functions: {
      invoke: (name: string, options: { body: unknown }) => {
        invoked.push([name, options.body]);
        return Promise.resolve(
          link === null
            ? { data: { url: URL_, expires_at: AT, cache_key: 'a/b.jpg' }, error: null }
            : { data: null, error: new Error('non-2xx'), response: link },
        );
      },
    },
  });
  renderPage(
    fake.client,
    [{ path: '/reports/:id', element: <ReportDetailPage /> }],
    `/reports/${ID}`,
  );
  return { calls: fake.calls, invoked };
}

const evidence = () => screen.findByRole('region', { name: 'Evidence snapshot' });

afterEach(cleanup);

describe('the reported photo', () => {
  it('is fetched only when asked for', async () => {
    const { invoked } = setup();
    fireEvent.click(await within(await evidence()).findByRole('button', SHOW));
    const image = await screen.findByRole('img', {
      name: 'Photo of Maya Khoury, as kept with this report',
    });
    expect(image.getAttribute('src')).toBe(URL_);
    expect(image.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(invoked).toEqual([['get-media-url', { kind: 'report_photo', report_id: ID }]]);
    await waitFor(() => expect(document.activeElement).toBe(image));
  });

  it('offers to ask again when the picture does not load', async () => {
    setup();
    fireEvent.click(await within(await evidence()).findByRole('button', SHOW));
    fireEvent.error(await screen.findByRole('img'));
    expect(await within(await evidence()).findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    const again = within(await evidence()).getByRole('button', SHOW);
    await waitFor(() => expect(document.activeElement).toBe(again));
  });

  it('stops offering removal when the member has no photo now', async () => {
    setup({ remove: () => refused('invalid_state', 409) });
    await confirmRemoval();
    expect(await screen.findByText('The member has no photo to remove.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('button', REMOVE)).toBeNull();
  });

  it('says why when there is no link', async () => {
    setup({ link: new Response(JSON.stringify({ code: 'invalid_state' }), { status: 409 }) });
    fireEvent.click(await within(await evidence()).findByRole('button', SHOW));
    expect(await within(await evidence()).findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it.each<[string, Setup]>([
    ['photos are off', { flags: {} }],
    ['the report kept none', { photo: null }],
    ['the report is closed', { status: 'dismissed' }],
  ])('offers nothing when %s', async (_why, given) => {
    setup(given);
    await evidence();
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', SHOW)).toBeNull();
    expect(screen.queryByRole('button', REMOVE)).toBeNull();
  });

  it.each<[string, string[], boolean]>([
    ['open', ['moderator'], false],
    ['in_review', ['moderator'], true],
    ['escalated', ['moderator'], false],
    ['escalated', ['admin'], true],
  ])('on a %s report offers %s to remove it: %s', async (status, roles, offered) => {
    setup({ status, roles });
    const region = await evidence();
    await within(region).findByRole('button', SHOW);
    if (offered) expect(await within(region).findByRole('button', REMOVE)).toBeTruthy();
    else expect(within(region).queryByRole('button', REMOVE)).toBeNull();
  });

  async function confirmRemoval(message?: string) {
    fireEvent.click(await within(await evidence()).findByRole('button', REMOVE));
    const dialog = await screen.findByRole('dialog', { name: 'Remove this member’s photo?' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
      target: { value: REASON },
    });
    if (message !== undefined) {
      fireEvent.change(within(dialog).getByRole('textbox', { name: /Message to the member/ }), {
        target: { value: message },
      });
    }
    expect(within(dialog).getByRole('button', REMOVE).className).toContain('bg-destructive');
    fireEvent.click(within(dialog).getByRole('button', REMOVE));
    return dialog;
  }

  it('removes it with a reason, naming this report', async () => {
    const { calls } = setup();
    await confirmRemoval('Please use your own face.');
    const done = await screen.findByText('Photo removed.');
    await waitFor(() => expect(document.activeElement).toBe(done));
    expect(screen.queryByRole('button', REMOVE)).toBeNull();
    const sent = calls.filter((c) => c.name === 'admin_remove_content');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.args).toMatchObject({
      p_kind: 'profile_photo',
      p_target_id: MAYA.user_id,
      p_reason: REASON,
      p_report_ids: [ID],
      p_user_message: 'Please use your own face.',
    });
  });

  it('shows the server’s refusal and keeps the dialog', async () => {
    setup({ remove: () => refused('involved_party', 403) });
    const dialog = await confirmRemoval();
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('Photo removed.')).toBeNull();
  });
});
