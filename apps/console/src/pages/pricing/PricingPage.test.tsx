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
const rural = power({ id: 3, tier: 'rural_above_700m', price_lbp_per_kwh: 23000 });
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
          ? { rows: [power(), rural] }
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
    expect(within(table).getAllByText('Staff Tester')).toHaveLength(2);
    expect(screen.queryByText(/45 days/)).toBeNull();
  });

  it('moves between tabs with the arrow keys', () => {
    setup();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Fuel' }), { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Cost-share rules', selected: true })).toBeTruthy();
  });

  it('records a month of electricity with its source and a reason', async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_set_electricity_price' ? ok({ id: 9 }) : undefined,
    );
    await openTab('Electricity');
    const record = screen.getByRole('button', { name: 'Record the month' });
    expect(record.getAttribute('aria-disabled')).toBe('true');
    fill('Month (YYYY-MM)', '2027-03');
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
    fill('In force from', '2026-03-09');
    fill('L.L. for 1 US$', '89750.25');
    fill('Source address (https)', 'https://rates.example.test/new');
    fireEvent.click(screen.getByRole('button', { name: 'Record the rate' }));
    const dialog = await confirm();
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(calls.find((call) => call.name === 'admin_set_fx_rate')?.args).toEqual({
      p_rate: 89750.25,
      p_effective_on: '2026-03-09',
      p_source_url: 'https://rates.example.test/new',
      p_reason: 'As the source says',
    });
  });

  it('warns for each altitude whose newest month is over 45 days old, or missing', async () => {
    setup((call) =>
      call.name === 'admin_list_electricity_prices'
        ? ok({ rows: [power({ period_month: '2020-01-01' }), rural] })
        : undefined,
    );
    await openTab('Electricity');
    expect(screen.getByText('Urban, below 700 m: no new month for over 45 days')).toBeTruthy();
    expect(screen.queryByText(/Rural, above 700 m: no new/)).toBeNull();
    expect(screen.getByText('Urban, below 700 m, in force: Jan 2020')).toBeTruthy();
    cleanup();
    setup((call) =>
      call.name === 'admin_list_electricity_prices' ? ok({ rows: [power()] }) : undefined,
    );
    await openTab('Electricity');
    expect(screen.getByText('Rural, above 700 m: no month recorded')).toBeTruthy();
  });

  it('shows what will be recorded, then clears the form and says so', async () => {
    setup((call) => (call.name === 'admin_set_fx_rate' ? ok({ id: 9 }) : undefined));
    await openTab('Exchange rate');
    fill('In force from', '2026-03-09');
    fill('L.L. for 1 US$', '89750.25');
    fill('Source address (https)', 'https://rates.example.test/new');
    fireEvent.click(screen.getByRole('button', { name: 'Record the rate' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('9 Mar 2026: 89,750.25 L.L. for 1 US$')).toBeTruthy();
    await confirm();
    expect(await screen.findByText('Recorded.')).toBeTruthy();
    expect(screen.getByLabelText('L.L. for 1 US$')).toHaveProperty('value', '');
  });

  it('keeps Record off for a month or an address the server would refuse', async () => {
    setup();
    await openTab('Electricity');
    const record = screen.getByRole('button', { name: 'Record the month' });
    fill('L.L. per kWh', '21000');
    fill('Source address (https)', 'https://prices.example.test/march');
    fill('Month (YYYY-MM)', 'March 2027');
    expect(record.getAttribute('aria-disabled')).toBe('true');
    // It stays focusable, so the page itself must ignore the press.
    fireEvent.click(record);
    expect(screen.queryByRole('dialog')).toBeNull();
    fill('Month (YYYY-MM)', '2027-03');
    expect(record.getAttribute('aria-disabled')).toBe('false');
    fill('Source address (https)', 'http://prices.example.test/march');
    expect(record.getAttribute('aria-disabled')).toBe('true');
  });

  it('sends the altitude picked, and leaves the focus on Record after the entry', async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_set_electricity_price' ? ok({ id: 9 }) : undefined,
    );
    await openTab('Electricity');
    fireEvent.change(screen.getByRole('combobox', { name: 'Altitude' }), {
      target: { value: 'rural_above_700m' },
    });
    fill('Month (YYYY-MM)', '2026-03');
    fill('L.L. per kWh', '23000');
    fill('Source address (https)', 'https://prices.example.test/march');
    const record = screen.getByRole('button', { name: 'Record the month' });
    record.focus();
    fireEvent.click(record);
    await confirm();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(record));
    expect(calls.find((call) => call.name === 'admin_set_electricity_price')?.args).toMatchObject({
      p_tier: 'rural_above_700m',
    });
  });

  it('says why a list could not be read', async () => {
    setup((call) => (call.name === 'admin_list_fx_rates' ? refused('forbidden', 403) : undefined));
    fireEvent.click(screen.getByRole('tab', { name: 'Exchange rate' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('keeps Record off for a day with a year of five digits', async () => {
    setup();
    await openTab('Exchange rate');
    fill('In force from', '12027-03-16');
    fill('L.L. for 1 US$', '89750');
    fill('Source address (https)', 'https://rates.example.test/new');
    const record = screen.getByRole('button', { name: 'Record the rate' });
    expect(record.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(record);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
