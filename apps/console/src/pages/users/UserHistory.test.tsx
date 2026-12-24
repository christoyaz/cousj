// C05 Users, detail: the Sanctions block (the member's moderation rows) and the report links of the Reports block
// (design 06 §9.5). The server decides what is withheld; the page only draws what it is sent, and says "not shown" for
// a reason and a moderator the server left out. Queried by role and name.
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeClient, ok, renderPage, type Answer, type Call } from '../reports/testing';
import { UserDetailPage } from './UserDetailPage';

const ID = '00000000-0000-4000-8000-0000000000a1';
const RIA = '00000000-0000-4000-8000-0000000000d1';
const RIB = '00000000-0000-4000-8000-0000000000d2';
const RIC = '00000000-0000-4000-8000-0000000000d3';
const S_WARN = '00000000-0000-4000-8000-0000000000c1';
const S_SUSPEND = '00000000-0000-4000-8000-0000000000c2';
const S_LIFT = '00000000-0000-4000-8000-0000000000c3';
const S_BAN = '00000000-0000-4000-8000-0000000000c4';
const MOD = '00000000-0000-4000-8000-0000000000e1';

const row = (over: Record<string, unknown>) => ({
  suspend_days: null,
  starts_at: '2026-12-10T09:00:00+00:00',
  ends_at: null,
  created_at: '2026-12-10T09:00:00+00:00',
  lifts_action_id: null,
  lifted: false,
  actor: { user_id: MOD, display_name: 'Rita Nader' },
  reason: 'Rude message in a chat',
  ...over,
});

const detail = {
  user_id: ID,
  display_name: 'Maya Khoury',
  faculty: null,
  account_status: 'active',
  suspended_until: null,
  active_action_id: null,
  member_since: '2026-09-14',
  last_sign_in: '2026-12-17',
  verified: false,
  verified_on: null,
  attestations: { age_18_plus: null, driving: null, charter: null },
  reports: {
    received: 2,
    filed: 1,
    received_recent: [
      { id: RIA, category: 'harassment', status: 'open', created_at: '2026-12-17T08:00:00+00:00' },
      {
        id: RIB,
        category: 'unsafe_driving',
        status: 'actioned',
        created_at: '2026-12-12T08:00:00+00:00',
      },
    ],
    filed_recent: [
      { id: RIC, category: 'spam', status: 'dismissed', created_at: '2026-12-01T08:00:00+00:00' },
    ],
  },
  reliability: { window_months: 12, no_shows: 0, late_cancellations: 0 },
  blocks: { system_cancellations: 0 },
  staff_roles: [],
  sanctions: [
    row({
      id: S_BAN,
      action: 'ban',
      created_at: '2026-12-16T09:00:00+00:00',
      starts_at: '2026-12-16T09:00:00+00:00',
    }),
    row({
      id: S_LIFT,
      action: 'lift',
      lifts_action_id: S_SUSPEND,
      created_at: '2026-12-15T09:00:00+00:00',
      starts_at: '2026-12-15T09:00:00+00:00',
      reason: 'Appeal accepted',
    }),
    row({
      id: S_SUSPEND,
      action: 'suspend',
      suspend_days: 7,
      lifted: true,
      starts_at: '2026-12-11T09:00:00+00:00',
      ends_at: '2026-12-18T09:00:00+00:00',
      created_at: '2026-12-11T09:00:00+00:00',
      reason: 'Repeated harassment',
    }),
    row({ id: S_WARN, action: 'warn' }),
  ],
};

function setup(answer: (call: Call) => Answer = () => ok(detail)) {
  const { client, calls } = fakeClient(answer);
  renderPage(client, [{ path: '/users/:id', element: <UserDetailPage /> }], `/users/${ID}`);
  return { calls };
}

afterEach(cleanup);

function nth<T>(items: T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`no item ${String(index)}`);
  return item;
}

const block = (name: string) => screen.findByRole('region', { name });

describe('the Sanctions block', () => {
  it('lists every row newest first, named after the step, with its date', async () => {
    setup();
    const rows = within(await block('Sanctions')).getAllByRole('listitem');
    expect(rows.map((r) => within(r).getByRole('heading', { level: 3 }).textContent)).toEqual([
      'Ban',
      'Lift',
      'Suspension, 7 days',
      'Warning',
    ]);
    expect(within(nth(rows, 3)).getByText(/10 Dec 2026/)).toBeTruthy();
  });

  it('shows the end of a suspension, and that it was lifted', async () => {
    setup();
    const suspension = nth(within(await block('Sanctions')).getAllByRole('listitem'), 2);
    expect(within(suspension).getByText(/18 Dec 2026/)).toBeTruthy();
    expect(within(suspension).getByText('Lifted')).toBeTruthy();
    const warning = nth(within(await block('Sanctions')).getAllByRole('listitem'), 3);
    expect(within(warning).queryByText('Lifted')).toBeNull();
  });

  it('shows the reason and the moderator of a row, and the moderator opens their member page', async () => {
    setup();
    const warning = nth(within(await block('Sanctions')).getAllByRole('listitem'), 3);
    expect(within(warning).getByText('Rude message in a chat')).toBeTruthy();
    expect(within(warning).getByRole('link', { name: 'Rita Nader' }).getAttribute('href')).toBe(
      `/users/${MOD}`,
    );
  });

  it('says the reason and the moderator are not shown when the server left them out', async () => {
    setup(() =>
      ok({
        ...detail,
        sanctions: [row({ id: S_WARN, action: 'warn', actor: null, reason: null })],
      }),
    );
    const only = within(await block('Sanctions')).getByRole('listitem');
    expect(within(only).getByText('Reason and moderator are not shown.')).toBeTruthy();
    expect(within(only).queryByRole('link')).toBeNull();
  });

  it('says "Deleted member" for a moderator whose profile is gone, with the reason still shown', async () => {
    setup(() => ok({ ...detail, sanctions: [row({ id: S_WARN, action: 'warn', actor: null })] }));
    const only = within(await block('Sanctions')).getByRole('listitem');
    expect(within(only).getByText('Deleted member')).toBeTruthy();
    expect(within(only).getByText('Rude message in a chat')).toBeTruthy();
  });

  it('says there is none for a member who was never sanctioned', async () => {
    setup(() => ok({ ...detail, sanctions: [] }));
    const sanctions = await block('Sanctions');
    expect(within(sanctions).getByText('No sanction on record.')).toBeTruthy();
    expect(within(sanctions).queryByRole('listitem')).toBeNull();
  });

  it('labels a step this build does not know generically, never with the raw value', async () => {
    setup(() => ok({ ...detail, sanctions: [row({ id: S_WARN, action: 'mute' })] }));
    const only = within(await block('Sanctions')).getByRole('listitem');
    expect(within(only).getByRole('heading', { level: 3 }).textContent).toBe('Another step');
  });

  it('names the content-removal and security-cancellation steps, not "Another step"', async () => {
    setup(() =>
      ok({
        ...detail,
        sanctions: [
          row({ id: S_WARN, action: 'remove_content' }),
          row({ id: S_BAN, action: 'security_cancel' }),
        ],
      }),
    );
    const rows = within(await block('Sanctions')).getAllByRole('listitem');
    expect(rows.map((r) => within(r).getByRole('heading', { level: 3 }).textContent)).toEqual([
      'Content removed',
      'Security cancellation',
    ]);
  });

  it('says the list is the newest 50 when it is that long', async () => {
    const many = Array.from({ length: 50 }, (_unused, i) =>
      row({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, action: 'warn' }),
    );
    setup(() => ok({ ...detail, sanctions: many }));
    const sanctions = await block('Sanctions');
    expect(within(sanctions).getAllByRole('listitem')).toHaveLength(50);
    expect(within(sanctions).getByText('The 50 newest are shown.')).toBeTruthy();
  });
});

describe('the report links of the Reports block', () => {
  it('lists the received and the filed reports as links to /reports/:id, with category, state and date', async () => {
    setup();
    const reports = await block('Reports');
    const received = within(within(reports).getByRole('list', { name: 'Received' }));
    const harassment = received.getByRole('link', { name: 'Harassment' });
    expect(harassment.getAttribute('href')).toBe(`/reports/${RIA}`);
    const item = nth(received.getAllByRole('listitem'), 0);
    expect(within(item).getByRole('link', { name: 'Harassment' })).toBe(harassment);
    expect(within(item).getByText('Open')).toBeTruthy();
    expect(within(item).getByText(/17 Dec 2026/)).toBeTruthy();
    expect(received.getByRole('link', { name: 'Unsafe driving' }).getAttribute('href')).toBe(
      `/reports/${RIB}`,
    );
    const filed = within(within(reports).getByRole('list', { name: 'Filed' }));
    expect(filed.getByRole('link', { name: 'Spam' }).getAttribute('href')).toBe(`/reports/${RIC}`);
  });

  it('keeps the counts, and shows no list for a side with no report', async () => {
    setup(() =>
      ok({
        ...detail,
        reports: { received: 0, filed: 0, received_recent: [], filed_recent: [] },
      }),
    );
    const reports = await block('Reports');
    expect(within(reports).getByText('Received')).toBeTruthy();
    expect(within(reports).queryByRole('list')).toBeNull();
    expect(within(reports).queryByRole('link')).toBeNull();
  });

  it('says only the newest are listed when the count is higher than the list', async () => {
    setup(() => ok({ ...detail, reports: { ...detail.reports, received: 25 } }));
    expect(
      within(await block('Reports')).getByText('Only the newest reports are listed.'),
    ).toBeTruthy();
  });

  it('labels a category and a state this build does not know generically', async () => {
    setup(() =>
      ok({
        ...detail,
        reports: {
          ...detail.reports,
          received_recent: [
            {
              id: RIA,
              category: 'teleport',
              status: 'parked',
              created_at: '2026-12-17T08:00:00+00:00',
            },
          ],
        },
      }),
    );
    const reports = await block('Reports');
    expect(within(reports).getByRole('link', { name: 'Another category' })).toBeTruthy();
    expect(within(reports).getByText('Another state')).toBeTruthy();
  });

  it('draws an older answer with no links and no rows without a fault', async () => {
    const older = { ...detail, reports: { received: 2, filed: 1 }, sanctions: undefined };
    setup(() => ok(older));
    expect(await block('Sanctions')).toBeTruthy();
    expect(within(await block('Reports')).queryByRole('link')).toBeNull();
  });
});

describe('the category the member is shown (S0-82)', () => {
  const suspension = (over: Record<string, unknown>) =>
    row({ id: S_SUSPEND, action: 'suspend', suspend_days: 7, ...over });
  const show = async (over: Record<string, unknown>) => {
    setup(() => ok({ ...detail, sanctions: [suspension(over)] }));
    return within(await block('Sanctions'));
  };

  it('names it on the row', async () => {
    const view = await show({ reason_code: 'harassment' });
    expect(view.getByText('Category shown to the member')).toBeTruthy();
    expect(view.getByText('Harassment')).toBeTruthy();
  });

  it('shows none for an older row', async () => {
    const view = await show({ reason_code: null });
    expect(view.queryByText('Category shown to the member')).toBeNull();
  });

  it('never prints a code this build has no words for', async () => {
    const view = await show({ reason_code: 'something_new' });
    expect(view.queryByText('something_new')).toBeNull();
  });
});
