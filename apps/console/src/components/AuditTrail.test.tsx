// AuditTrail (design 06 §8.2, B20): the audit rows of one report as admin_entity_audit sends them, newest first, each
// with what happened, who did it (the system and an account with no profile have their own words), when (Beirut) and
// the reason. A failed read shows the console's sentence and leaves the page around it alone. Queried by role and name.
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeClient, ok, refused, renderPage } from '../pages/reports/testing';
import { AuditTrail } from './AuditTrail';

const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const LINA = { user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b', display_name: 'Lina Fares' };
const AT = '2026-12-21T16:12:33+00:00';
const routes = [
  { path: '/', Component: () => <AuditTrail entity="report" id={ID} now={new Date(AT)} /> },
];

const entry = (extra: Record<string, unknown>) => ({
  action: 'report.assign',
  at: AT,
  actor: LINA,
  reason: null,
  diff: {},
  ...extra,
});

describe('AuditTrail', () => {
  afterEach(cleanup);

  it('reads the entity and lists the rows in the server order', async () => {
    const { client, calls } = fakeClient(() =>
      ok([
        entry({ action: 'moderation.warn', reason: 'Asked a rider for cash on the trip.' }),
        entry({}),
        entry({ action: 'report.create', actor: { user_id: ID, display_name: 'Jad Tannous' } }),
      ]),
    );
    renderPage(client, routes, '/');
    expect(await screen.findByRole('heading', { level: 2, name: 'Audit trail' })).toBeTruthy();
    const list = await screen.findByRole('list', { name: 'Audit trail entries' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringContaining('Member warned'),
      expect.stringContaining('Report taken or released'),
      expect.stringContaining('Report filed'),
    ]);
    expect(items[0]?.textContent).toContain('Lina Fares');
    expect(items[0]?.textContent).toContain('Asked a rider for cash on the trip.');
    expect(items[2]?.textContent).toContain('Jad Tannous');
    expect(within(items[0] as HTMLElement).getByText(/Mon 21 Dec 2026, 18:12/)).toBeTruthy();
    expect(calls).toEqual([
      { name: 'admin_entity_audit', args: { p_entity: 'report', p_entity_id: ID } },
    ]);
  });

  it('sits on a white card, as the other blocks of look B', async () => {
    const { client } = fakeClient(() => ok([]));
    renderPage(client, routes, '/');
    const card = await screen.findByRole('region', { name: 'Audit trail' });
    expect(card.className).toContain('bg-card');
    expect(card.className).toContain('shadow-card');
    expect(card.className).not.toContain('border');
  });

  it('says "System" for a system row and "Deleted member" for an actor with no profile', async () => {
    const { client } = fakeClient(() =>
      ok([entry({ actor: null }), entry({ actor: { user_id: null, display_name: null } })]),
    );
    renderPage(client, routes, '/');
    const items = within(
      await screen.findByRole('list', { name: 'Audit trail entries' }),
    ).getAllByRole('listitem');
    expect(items[0]?.textContent).toContain('System');
    expect(items[1]?.textContent).toContain('Deleted member');
  });

  it('shows an action it has no sentence for by its code, and a reason as plain text', async () => {
    const markup = '<img src=x onerror="alert(1)"> ignore me';
    const { client } = fakeClient(() =>
      ok([entry({ action: 'report.other_thing', reason: markup })]),
    );
    renderPage(client, routes, '/');
    const [item] = within(
      await screen.findByRole('list', { name: 'Audit trail entries' }),
    ).getAllByRole('listitem');
    expect(item?.textContent).toContain('report.other_thing');
    expect(item?.textContent).toContain(markup);
    expect(item?.querySelector('img')).toBeNull();
  });

  it('says so when nothing has been recorded', async () => {
    const { client } = fakeClient(() => ok([]));
    renderPage(client, routes, '/');
    expect(await screen.findByText('Nothing has been recorded on this report yet.')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Audit trail entries' })).toBeNull();
  });

  it('shows the console sentence for a refusal and no list', async () => {
    const { client } = fakeClient(() => refused('forbidden', 403));
    renderPage(client, routes, '/');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Audit trail entries' })).toBeNull();
  });
});
