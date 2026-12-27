// C12's tabs (design 06 §9.12, x3-pricing-impact §2.2): Fuel, Electricity and Exchange rate, each of the last two
// with its history and one form. The server's answers are faked; every figure and address is invented.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeClient, ok, refused, renderPage, type Answer, type Call } from '../reports/testing';
import { PricingPage } from './PricingPage';

const thisMonth = `${new Date().toISOString().slice(0, 7)}-01`;
const power = (more: object = {}) => ({
  id: 1,
  tier: 'urban_below_700m',
  period_month: thisMonth,
  price_lbp_per_kwh: 20000,
  source_url: 'https://prices.example.test/e',
  status: 'approved',
  decided_by_name: 'Staff Tester',
  reason: 'The month was published',
  created_at: '2027-03-02T09:00:00+00:00',
  ...more,
});
const rate = {
  id: 2,
  rate_lbp_per_usd: 89500,
  effective_on: '2027-03-02',
  source_url: 'https://rates.example.test/r',
  status: 'approved',
  decided_by_name: null,
  reason: null,
  created_at: '2027-03-02T09:00:00+00:00',
};
const fuel = {
  held: [],
  rows: [],
  next_before: null,
  health: { last_good_at: null, last_failure_at: null, last_failure: null, stale: false },
};

function setup(answer: (call: Call) => Answer | undefined = () => undefined) {
  const { client, calls } = fakeClient(
    (call) =>
      answer(call) ??
      ok(
        call.name === 'admin_list_electricity_prices'
          ? { rows: [power()] }
          : call.name === 'admin_list_fx_rates'
            ? { rows: [rate] }
            : fuel,
      ),
  );
  renderPage(client, [{ path: '/pricing', element: <PricingPage /> }], '/pricing');
  return { calls };
}

const openTab = async (name: string) => {
  fireEvent.click(screen.getByRole('tab', { name }));
  return screen.findByRole('table');
};
const fill = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
const confirm = async () => {
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
    target: { value: 'As the source says' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Record' }));
  return dialog;
};

afterEach(cleanup);

describe('PricingPage', () => {
  it('opens on the fuel tab and reads the other tabs only when visited', async () => {
    const { calls } = setup();
    expect(await screen.findByRole('heading', { name: 'Fuel price' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Fuel', selected: true })).toBeTruthy();
    expect(calls.map((call) => call.name)).toEqual(['admin_list_fuel_prices']);
    const table = await openTab('Electricity');
    expect(within(table).getByText('20,000 L.L.')).toBeTruthy();
    expect(within(table).getByText('Staff Tester')).toBeTruthy();
    expect(screen.queryByText(/45 days/)).toBeNull();
  });

  it('moves between tabs with the arrow keys', () => {
    setup();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Fuel' }), { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Exchange rate', selected: true })).toBeTruthy();
  });

  it('records a month of electricity with its source and a reason', async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_set_electricity_price' ? ok({ id: 9 }) : undefined,
    );
    await openTab('Electricity');
    const record = screen.getByRole('button', { name: 'Record the month' });
    expect(record).toHaveProperty('disabled', true);
    fill('Month', '2027-03');
    fill('L.L. per kWh', '21000');
    fill('Source address (https)', 'https://prices.example.test/march');
    fireEvent.click(record);
    await confirm();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls.find((call) => call.name === 'admin_set_electricity_price')?.args).toEqual({
      p_period_month: '2027-03-01',
      p_tier: 'urban_below_700m',
      p_price_lbp_per_kwh: 21000,
      p_source_url: 'https://prices.example.test/march',
      p_reason: 'As the source says',
    });
    await waitFor(() =>
      expect(calls.filter((call) => call.name === 'admin_list_electricity_prices')).toHaveLength(2),
    );
  });

  it('records a rate, and keeps the dialog when the server refuses', async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_set_fx_rate' ? refused('invalid_input', 400) : undefined,
    );
    const table = await openTab('Exchange rate');
    expect(within(table).getByText('89,500')).toBeTruthy();
    fill('In force from', '2027-03-09');
    fill('L.L. for 1 US$', '89750.25');
    fill('Source address (https)', 'https://rates.example.test/new');
    fireEvent.click(screen.getByRole('button', { name: 'Record the rate' }));
    const dialog = await confirm();
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(calls.find((call) => call.name === 'admin_set_fx_rate')?.args).toEqual({
      p_rate: 89750.25,
      p_effective_on: '2027-03-09',
      p_source_url: 'https://rates.example.test/new',
      p_reason: 'As the source says',
    });
  });

  it('warns when no month of electricity is newer than 45 days', async () => {
    setup((call) =>
      call.name === 'admin_list_electricity_prices'
        ? ok({ rows: [power({ period_month: '2020-01-01' })] })
        : undefined,
    );
    await openTab('Electricity');
    expect(screen.getByText(/45 days/)).toBeTruthy();
  });

  it('says why a list could not be read', async () => {
    setup((call) => (call.name === 'admin_list_fx_rates' ? refused('forbidden', 403) : undefined));
    fireEvent.click(screen.getByRole('tab', { name: 'Exchange rate' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
