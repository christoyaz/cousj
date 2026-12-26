// C11 Audit log (design 06 §9.11): admins filter the trail by date, staff member, action and entity, page through it
// by keyset, and open a row to read the full reason and the diff as escaped text. Each read is audited by the
// server, so a focus never repeats one. Queried by role and name (09 §4.10); the server's answers are faked at the
// client, and the typed call is tested in @cousj/api-client. Fictitious people only.
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConsoleClient } from '../../api/client';
import { ConsoleClientProvider } from '../../api/client-context';
import { consoleI18n } from '../../i18n';
import { AuditPage } from './AuditPage';

const t = consoleI18n.t.bind(consoleI18n);
const AT = '2026-12-23T08:00:00+00:00';
const ADMIN = { user_id: '00000000-0000-4000-8000-0000000000a1', display_name: 'Joseph Chahine' };
const REPORT = '00000000-0000-4000-8000-0000000000b1';

function row(id: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    at: AT,
    actor: ADMIN,
    action: 'report.dismiss',
    entity: 'report',
    entity_id: REPORT,
    reason: 'No breach of the charter.',
    diff: { status: ['in_review', 'dismissed'], note: '<img src=x onerror=alert(1)>' },
    withheld: false,
    ...extra,
  };
}

function setup(
  page: (args: Record<string, unknown>) => unknown,
  queries = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const calls: Record<string, unknown>[] = [];
  const client = {
    rpc: (name: string, args: Record<string, unknown> = {}) => ({
      abortSignal: () => {
        if (name === 'admin_list_staff') {
          return Promise.resolve({
            data: [
              {
                ...ADMIN,
                account_status: 'active',
                roles: [{ role: 'admin', granted_at: AT, granted_by: null }],
                last_sign_in_at: null,
                mfa_enrolled: true,
              },
            ],
            error: null,
            status: 200,
          });
        }
        calls.push(args);
        return Promise.resolve({ data: page(args), error: null, status: 200 });
      },
    }),
  } as unknown as ConsoleClient;
  const router = createMemoryRouter([{ path: '/audit', element: <AuditPage /> }], {
    initialEntries: ['/audit'],
  });
  render(
    <QueryClientProvider client={queries}>
      <I18nextProvider i18n={consoleI18n}>
        <ConsoleClientProvider client={client}>
          <RouterProvider router={router} />
        </ConsoleClientProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { calls, router };
}

const answer = (rows: unknown[], next: unknown = null) => ({ rows, next_cursor: next });
const table = () => screen.getByRole('table', { name: t('console.auditLog.title') });
const field = (key: string) => screen.getByLabelText(t(`console.auditLog.filter.${key}`));
const apply = () =>
  fireEvent.click(screen.getByRole('button', { name: t('console.auditLog.filter.apply') }));

afterEach(cleanup);

describe('the audit log page', () => {
  it('lists the rows as the server sends them, with no filter at first', async () => {
    const { calls } = setup(() =>
      answer([row(2), row(1, { actor: null, action: 'role.bootstrap', reason: null })]),
    );
    await waitFor(() => expect(within(table()).getAllByRole('row')).toHaveLength(3));
    const [, first, second] = within(table()).getAllByRole('row');
    expect(first?.textContent).toContain(ADMIN.display_name);
    expect(first?.textContent).toContain('No breach of the charter.');
    expect(second?.textContent).toContain(t('console.auditLog.deployment'));
    expect(calls[0]).toEqual({ p_filter: {}, p_cursor: null, p_limit: 25 });
  });

  it('sends the chosen filters on Apply only', async () => {
    const { calls } = setup(() => answer([]));
    await screen.findByRole('option', { name: ADMIN.display_name });
    fireEvent.change(field('from'), { target: { value: '2026-12-01' } });
    fireEvent.change(field('to'), { target: { value: '2026-12-23' } });
    fireEvent.change(field('actor'), { target: { value: ADMIN.user_id } });
    fireEvent.change(field('action'), { target: { value: 'report.' } });
    fireEvent.change(field('entity'), { target: { value: 'report' } });
    fireEvent.change(field('entityId'), { target: { value: ` ${REPORT} ` } });
    expect(calls).toHaveLength(1);
    apply();
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]?.['p_filter']).toEqual({
      from: '2026-12-01',
      to: '2026-12-23',
      actor_id: ADMIN.user_id,
      action: 'report.',
      entity: 'report',
      entity_id: REPORT,
    });
  });

  it.each([
    ['from', '2026-12-23', 'to', '2026-12-01', 'order'],
    ['from', '2025-01-01', 'to', '2026-01-02', 'tooLong'],
    ['from', '2020-01-01', 'to', '', 'tooLong'],
    ['from', '2999-01-01', 'to', '', 'order'],
    ['entityId', 'a@b.test', 'to', '', 'entityId'],
  ])('refuses %s %s before any call', async (first, a, second, b, problem) => {
    const { calls } = setup(() => answer([]));
    await waitFor(() => expect(calls).toHaveLength(1));
    fireEvent.change(field(first), { target: { value: a } });
    fireEvent.change(field(second), { target: { value: b } });
    apply();
    expect(screen.getByRole('alert').textContent).toBe(t(`console.auditLog.invalid.${problem}`));
    expect(calls).toHaveLength(1);
  });

  it('asks for the next page with the cursor the server gave', async () => {
    const next = { at: AT, id: 2 };
    const { calls } = setup((args) =>
      args['p_cursor'] === null ? answer([row(2)], next) : answer([row(1)]),
    );
    await waitFor(() => expect(within(table()).getAllByRole('row')).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: t('console.table.next') }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]?.['p_cursor']).toEqual(next);
  });

  it('goes back without reading again, and reads anew on Apply', async () => {
    const next = { at: AT, id: 2 };
    const { calls } = setup((args) =>
      args['p_cursor'] === null ? answer([row(2)], next) : answer([row(1)]),
    );
    await waitFor(() => expect(within(table()).getAllByRole('row')).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: t('console.table.next') }));
    await waitFor(() => expect(calls).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: t('console.table.previous') }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toHaveLength(2);
    apply();
    await waitFor(() => expect(calls).toHaveLength(3));
  });

  it('reads anew on Apply after leaving the page and coming back', async () => {
    const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const visit = async () => {
      const { calls } = setup(() => answer([]), queries);
      await waitFor(() => expect(calls).toHaveLength(1));
      fireEvent.change(field('action'), { target: { value: 'role.' } });
      apply();
      await waitFor(() => expect(calls).toHaveLength(2));
    };
    await visit();
    cleanup();
    await visit();
  });

  it('does not read again when the window gets the focus back', async () => {
    const { calls } = setup(() => answer([row(1)]));
    await waitFor(() => expect(within(table()).getAllByRole('row')).toHaveLength(2));
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    focusManager.setFocused(undefined);
    expect(calls).toHaveLength(1);
  });

  it('opens a row: the full reason, the diff as text and a link to the entity', async () => {
    setup(() => answer([row(1)]));
    fireEvent.click(
      await screen.findByRole('button', { name: /report\.dismiss|Report dismissed/ }),
    );
    const sheet = await screen.findByRole('dialog', { name: t('console.auditLog.detail.title') });
    expect(sheet.textContent).toContain('No breach of the charter.');
    expect(sheet.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(sheet.querySelector('img')).toBeNull();
    expect(
      within(sheet).getByRole('link', { name: t('console.auditLog.detail.open') }),
    ).toHaveProperty('pathname', `/reports/${REPORT}`);
  });

  it('names a calendar entry in words, not by its code', async () => {
    setup(() => answer([row(1, { action: 'calendar.cancel_day', entity: 'holiday' })]));
    expect(await screen.findByText('Trips of a day cancelled')).toBeTruthy();
    expect(within(table()).getByText('Calendar date')).toBeTruthy();
    expect(screen.queryByText('calendar.cancel_day')).toBeNull();
  });

  it('links a campus entry to that campus', async () => {
    setup(() => answer([row(1, { action: 'campus.update', entity: 'campus' })]));
    await waitFor(() => expect(within(table()).getAllByRole('row')).toHaveLength(2));
    fireEvent.click(within(table()).getByRole('button'));
    const sheet = await screen.findByRole('dialog');
    expect(
      within(sheet).getByRole('link', { name: t('console.auditLog.detail.open') }),
    ).toHaveProperty('pathname', `/campuses/${REPORT}`);
  });

  it('says a withheld row is withheld and offers no diff', async () => {
    setup(() => answer([row(1, { actor: null, reason: null, diff: null, withheld: true })]));
    await waitFor(() => expect(within(table()).getAllByRole('row')).toHaveLength(2));
    expect(within(table()).getByText(t('console.auditLog.withheld'))).toBeTruthy();
    fireEvent.click(within(table()).getByRole('button'));
    const sheet = await screen.findByRole('dialog');
    expect(sheet.textContent).toContain(t('console.auditLog.detail.withheld'));
    // The same row is withheld from an uninvolved admin once its case is deleted (06 R-11).
    expect(sheet.textContent).toContain('or its case was deleted after 12 months.');
  });
});
