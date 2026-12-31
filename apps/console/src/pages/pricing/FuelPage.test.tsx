// C12's fuel tab (design 06 §9.12, x3-pricing-impact §2.2): the fuel price in use, a held table with Approve and
// Reject, and the past weeks. The server's answers are faked; every figure is invented.
import type { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createQueryClient } from '../../api/query-client';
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

function setup(answer: (call: Call) => Answer = () => ok(body()), queries?: QueryClient) {
  const { client, calls } = fakeClient(answer);
  renderPage(client, [{ path: '/pricing', element: <FuelPage /> }], '/pricing', queries);
  return { calls };
}

afterEach(cleanup);

describe('FuelPage', () => {
  it('sets the price in use, the history and the manual entry on cards (look B)', async () => {
    setup();
    const inUse = await screen.findByRole('heading', { name: 'Fuel price in use' });
    expect(inUse.closest('.shadow-card')).not.toBeNull();
    const form = screen.getByRole('form', { name: /./ });
    expect(form.closest('.shadow-card')).not.toBeNull();
    for (const table of screen.getAllByRole('table')) {
      expect(table.closest('.shadow-card')).not.toBeNull();
    }
  });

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
      'Last fetch failed',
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
    const table = await screen.findByRole('table', { name: /^Fuel price held for review/ });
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

  const reject = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Reject the table of 9 Mar 2027' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
      target: { value: 'Not what the page says' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    return dialog;
  };

  // With the console's own query client, a read refused for the sign-in drops the list, and the dialog with it.
  it('keeps the dialog and the reason when the decision is refused for the sign-in', async () => {
    let refusing = false;
    const { calls } = setup((call) => {
      if (call.name === 'admin_reject_fuel_price') refusing = true;
      return refusing ? refused('mfa_required', 403) : ok(body({ held: [held] }));
    }, createQueryClient());
    const dialog = await reject();
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(calls.filter((call) => call.name === 'admin_list_fuel_prices')).toHaveLength(1);
  });

  it('says why a decision was refused while the list is still being read again', async () => {
    let decided = false;
    const { client } = fakeClient((call) => {
      if (call.name === 'admin_reject_fuel_price') {
        decided = true;
        return refused('stale_price', 409);
      }
      return decided ? (new Promise(() => {}) as never) : ok(body({ held: [held] }));
    });
    renderPage(client, [{ path: '/pricing', element: <FuelPage /> }], '/pricing');
    const dialog = await reject();
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
  });

  it('can decide a second table while the list is still being read again', async () => {
    const other = { ...held, id: 8, effective_on: '2027-03-16' };
    let decided = false;
    const { client, calls } = fakeClient((call) => {
      if (call.name === 'admin_reject_fuel_price') {
        decided = true;
        return ok({ ids: [7], status: 'rejected' });
      }
      return decided ? (new Promise(() => {}) as never) : ok(body({ held: [held, other] }));
    });
    renderPage(client, [{ path: '/pricing', element: <FuelPage /> }], '/pricing');
    await reject();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Reject the table of 16 Mar 2027' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
      target: { value: 'Not what the page says' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() =>
      expect(calls.filter((call) => call.name === 'admin_reject_fuel_price')).toHaveLength(2),
    );
  });

  it('words the notes of a held table, and names the table by its date', async () => {
    setup(() =>
      ok(body({ held: [{ ...held, notes: ['delta_gt_5pct', 'jump_over_bound', 'new_code'] }] })),
    );
    const table = await screen.findByRole('table', {
      name: 'Fuel price held for review, 9 Mar 2027',
    });
    expect(table.textContent).toContain('Change above 5%, Change above 20%, Other note');
    expect(table.textContent).not.toContain('_');
  });

  it('keeps the failure date beside the failure, also while a table is held', async () => {
    setup(() =>
      ok(
        body({
          held: [held],
          health: { ...health, last_failure_at: '2027-03-10T09:00:00+00:00' },
        }),
      ),
    );
    expect(await screen.findByText('Held for review')).toBeTruthy();
    expect(screen.getByText('Last fetch failed')).toBeTruthy();
  });

  it('finds the price in use on an older page, and does not say there is none before', async () => {
    setup((call) =>
      ok(
        (call.args as { p_before?: string }).p_before === undefined
          ? body({ rows: [row({ id: 3, status: 'rejected' })], next_before: '2027-03-02' })
          : body({ rows: [row({ id: 2, effective_on: '2027-02-23' })] }),
      ),
    );
    const inUse = await screen.findByRole('region', { name: 'Fuel price in use' });
    expect(within(inUse).queryByText('No fuel price yet.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show older weeks' }));
    expect(await within(inUse).findByText('2,000,000 L.L.')).toBeTruthy();
  });

  it('says both that the fetch failed and that the price is old', async () => {
    setup(() =>
      ok(
        body({
          health: { ...health, stale: true, last_failure_at: '2027-03-10T09:00:00+00:00' },
        }),
      ),
    );
    expect(await screen.findByText('Last fetch failed')).toBeTruthy();
    expect(screen.getByText('Older than 7 days')).toBeTruthy();
  });

  it('calls every approved week approved, not only the one in use', async () => {
    setup(() => ok(body({ rows: [row({}), row({ id: 2, effective_on: '2027-02-23' })] })));
    const table = await screen.findByRole('table', { name: 'Past weeks' });
    expect(within(table).getAllByText('Approved')).toHaveLength(2);
  });

  it('points to older weeks for a grade whose price is not among these', async () => {
    setup(() => ok(body({ next_before: '2027-03-02' })));
    const inUse = await screen.findByRole('region', { name: 'Fuel price in use' });
    expect(within(inUse).getByText('2,000,000 L.L.')).toBeTruthy();
    expect(within(inUse).getByText(/^Not among these weeks/)).toBeTruthy();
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

  const fill = async (amount: string) => {
    const form = await screen.findByRole('form', { name: 'Enter a fuel price by hand' });
    const type = (label: string | RegExp, value: string) =>
      fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    type('Grade', 'diesel');
    type('Per 20 L (L.L.)', amount);
    type('Effective date', '2027-03-16');
    type('Fuel price page (https)', 'https://prices.example.test/b');
    return form;
  };
  const record = async (form: HTMLElement) => {
    fireEvent.click(within(form).getByRole('button', { name: 'Record the fuel price' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
      target: { value: 'The hourly read is down' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record' }));
    return dialog;
  };

  it('records a fuel price typed by hand, with its source and a reason', async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_enter_fuel_price' ? ok({ id: 12 }) : ok(body()),
    );
    const form = await fill('1850000');
    const dialog = await record(form);
    expect(within(dialog).getByText('Diesel, 16 Mar 2027: 1,850,000 L.L. per 20 L')).toBeTruthy();
    expect(await screen.findByText('Recorded.')).toBeTruthy();
    expect(calls.find((call) => call.name === 'admin_enter_fuel_price')?.args).toEqual({
      p_grade: 'diesel',
      p_price_lbp_per_20l: 1850000,
      p_effective_on: '2027-03-16',
      p_source_url: 'https://prices.example.test/b',
      p_decision_no: '',
      p_reason: 'The hourly read is down',
    });
    // The entry cannot be sent twice.
    expect(within(form).getByLabelText<HTMLInputElement>('Per 20 L (L.L.)').value).toBe('');
    await waitFor(() =>
      expect(calls.filter((call) => call.name === 'admin_list_fuel_prices')).toHaveLength(2),
    );
  });

  it('does not ask for an amount with a fraction', async () => {
    setup();
    const form = await fill('1850000.5');
    fireEvent.click(within(form).getByRole('button', { name: 'Record the fuel price' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the typed entry and says why when the server refuses it', async () => {
    setup((call) =>
      call.name === 'admin_enter_fuel_price' ? refused('fuel_price_invalid', 400) : ok(body()),
    );
    const form = await fill('1850000');
    const dialog = await record(form);
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(within(form).getByLabelText<HTMLInputElement>('Per 20 L (L.L.)').value).toBe('1850000');
  });

  it.each([
    ['a year of five digits', 'Effective date', '12027-03-16'],
    ['no date', 'Effective date', ''],
    ['an address without https', 'Fuel price page (https)', 'http://prices.example.test/b'],
  ])('does not ask to record with %s', async (_, label, value) => {
    setup();
    const form = await fill('1850000');
    fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    fireEvent.click(within(form).getByRole('button', { name: 'Record the fuel price' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('form', { name: 'Enter a fuel price by hand' })).toBeTruthy();
  });

  it('sends the entry again after a refusal', async () => {
    let refusals = 1;
    const { calls } = setup((call) => {
      if (call.name !== 'admin_enter_fuel_price') return ok(body());
      return refusals-- > 0 ? refused('fuel_price_invalid', 400) : ok({ id: 13 });
    });
    const dialog = await record(await fill('1850000'));
    await within(dialog).findByRole('alert');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record' }));
    expect(await screen.findByText('Recorded.')).toBeTruthy();
    expect(calls.filter((call) => call.name === 'admin_enter_fuel_price')).toHaveLength(2);
  });

  it('does not read the list again when the entry is refused for the sign-in', async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_enter_fuel_price' ? refused('mfa_required', 403) : ok(body()),
    );
    const dialog = await record(await fill('1850000'));
    await within(dialog).findByRole('alert');
    expect(calls.filter((call) => call.name === 'admin_list_fuel_prices')).toHaveLength(1);
  });
});
