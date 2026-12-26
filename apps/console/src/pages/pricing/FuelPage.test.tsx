// C12's fuel tab (design 06 §9.12, x3-pricing-impact §2.2): the fuel price in use, a held table with Approve and
// Reject, and the past weeks. The server's answers are faked; every figure is invented.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeClient, ok, refused, renderPage, type Answer, type Call } from '../reports/testing';
import { FuelPage } from './FuelPage';

const row = (more: object) => ({
  id: 1,
  grade: 'ron95',
  price_lbp_per_20l: 2000000,
  effective_on: '2027-03-02',
  decision_no: null,
  source: 'ipt',
  source_url: 'https://prices.example.test/a',
  notes: [],
  status: 'approved',
  decided_by_name: null,
  decided_at: '2027-03-02T09:00:00+00:00',
  reason: null,
  fetched_at: '2027-03-02T09:00:00+00:00',
  change_pct: null,
  ...more,
});
const held = row({
  id: 7,
  price_lbp_per_20l: 2500000,
  effective_on: '2027-03-09',
  status: 'pending',
  decided_at: null,
  change_pct: 25,
});
const health = {
  last_good_at: '2027-03-09T09:00:00+00:00',
  last_failure_at: null,
  last_failure: null,
  stale: false,
};
const body = (more: object = {}) => ({
  held: [],
  rows: [row({})],
  next_before: null,
  health,
  ...more,
});

function setup(answer: (call: Call) => Answer = () => ok(body())) {
  const { client, calls } = fakeClient(answer);
  renderPage(client, [{ path: '/pricing', element: <FuelPage /> }], '/pricing');
  return { calls };
}

afterEach(cleanup);

describe('FuelPage', () => {
  it('shows the fuel price in use and says it is up to date', async () => {
    setup();
    const inUse = await screen.findByRole('region', { name: 'Fuel price in use' });
    expect(within(inUse).getByText('2,000,000 L.L.')).toBeTruthy();
    expect(screen.getByText('Up to date')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Approve/ })).toBeNull();
  });

  it.each([
    ['Older than 7 days', { health: { ...health, stale: true } }],
    [
      'Fetch failed',
      {
        health: {
          ...health,
          last_failure_at: '2027-03-10T09:00:00+00:00',
          last_failure: 'timeout',
        },
      },
    ],
    ['Held for review', { held: [held] }],
  ])('says "%s"', async (badge, more) => {
    setup(() => ok(body(more)));
    expect(await screen.findByText(new RegExp(`^${badge}`))).toBeTruthy();
    expect(screen.queryByText('Up to date')).toBeNull();
  });

  it('shows a held table with its change, and approves it with a reason', async () => {
    let done = false;
    const { calls } = setup((call) => {
      if (call.name === 'admin_approve_fuel_price') {
        done = true;
        return ok({ ids: [7], status: 'approved' });
      }
      return ok(body(done ? {} : { held: [held] }));
    });
    const table = await screen.findByRole('table', { name: 'Fuel prices held for review' });
    expect(within(table).getByText('+25%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Approve the table of 9 Mar 2027' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
      target: { value: 'Matches the published page' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls.find((call) => call.name === 'admin_approve_fuel_price')?.args).toEqual({
      p_fuel_price_id: 7,
      p_reason: 'Matches the published page',
    });
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Approve/ })).toBeNull());
  });

  it('keeps the dialog and says why when the server refuses', async () => {
    setup((call) =>
      call.name === 'admin_reject_fuel_price'
        ? refused('invalid_state', 409)
        : ok(body({ held: [held] })),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Reject the table of 9 Mar 2027' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
      target: { value: 'Not what the page says' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
  });

  it('loads older weeks on request', async () => {
    const { calls } = setup((call) =>
      ok(
        (call.args as { p_before?: string }).p_before === undefined
          ? body({ next_before: '2027-03-02' })
          : body({ rows: [row({ id: 2, effective_on: '2027-02-23', status: 'superseded' })] }),
      ),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Show older weeks' }));
    expect(await screen.findByText('23 Feb 2027')).toBeTruthy();
    expect(calls.map((call) => call.args)).toContainEqual({ p_before: '2027-03-02' });
  });

  it('shows the console sentence when the server refuses the read', async () => {
    setup(() => refused('forbidden', 403));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
