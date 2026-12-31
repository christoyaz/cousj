// The preview calculator under C12's cost-share form (design 06 §9.12): it sends the form as typed and a sample trip,
// and shows the server's figures. The console computes nothing. Every figure here is invented.
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeClient, ok, refused, renderPage, type Answer, type Call } from '../reports/testing';
import { RulesTab } from './RulesTab';

const version = {
  version: 3,
  effective_from: '2027-03-02T09:00:00+00:00',
  driver_weight: 0.5,
  min_seat_minor: 100,
  rounding_step_minor: 5,
  peak_factor: 1.14,
  peak_windows: [],
  rw_factor_epa: 1,
  rw_factor_wltp: 1.2,
  rw_factor_nedc: 1.4,
  full_cost_usd_per_km: 0.4616,
  full_cost_source: 'An invented cost table',
  frozen_fuel_price_id: null,
  created_by_name: 'Staff Tester',
  reason: 'The rules were agreed',
  created_at: '2027-03-02T09:00:00+00:00',
};
const priced = {
  per_seat_minor: 100,
  per_seat_lbp: 90000,
  currency: 'USD',
  peak_applied: true,
  divisor: 4.5,
  trip_total_minor: 400,
  ceiling_minor: 937,
  rounded_minor: 55,
  floored_minor: 100,
  breakdown: { raw_minor: 57, energy_cost_lbp: 226472, minimum_applied: true },
};

function setup(preview: Answer = ok(priced)) {
  const { client, calls } = fakeClient((call: Call) => {
    if (call.name === 'admin_get_pricing_settings')
      return ok({ current: version, history: [version] });
    if (call.name === 'admin_preview_seat_share') return preview;
    return ok({
      held: [],
      rows: [],
      next_before: null,
      health: { last_good_at: null, last_failure_at: null, last_failure: null, stale: false },
    });
  });
  renderPage(client, [{ path: '/pricing', element: <RulesTab /> }], '/pricing');
  return { calls };
}
const fill = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
const sample = async () => {
  await screen.findByLabelText('Peak factor');
  fill('Distance, km', '20.3');
  fill('Fuel use, L per 100 km', '6.8796');
  fill('Departure, Beirut time', '07:30');
  fill('Paid passengers', '4');
};
const work = () => fireEvent.click(screen.getByRole('button', { name: 'Work out the share' }));
const previews = (calls: Call[]) => calls.filter((c) => c.name === 'admin_preview_seat_share');

afterEach(cleanup);

describe('the cost-share preview', () => {
  it('sits on a card like the rest of the tab (look B)', async () => {
    setup();
    const title = await screen.findByRole('heading', { name: 'Try the rules on a sample trip' });
    expect(title.closest('.shadow-card')).not.toBeNull();
  });

  it('sends the form as typed, unsaved, with the sample', async () => {
    const { calls } = setup();
    await sample();
    fill('Minimum per seat (US cents)', '150');
    work();
    await screen.findByText('Each passenger pays');
    expect(previews(calls)[0]?.args).toMatchObject({
      p_body: { min_seat_minor: 150, peak_factor: 1.14 },
      p_sample: {
        km: 20.3,
        energy: 'fuel',
        per_100km: 6.8796,
        weekday: 1,
        time: '07:30',
        passengers: 4,
      },
    });
  });

  it('shows each figure the server gave', async () => {
    setup();
    await sample();
    work();
    await screen.findByText('Each passenger pays');
    const shown = document.querySelector('dl')?.textContent ?? '';
    for (const text of [
      '226,472 L.L.',
      'Yes',
      '4.5',
      'US$0.57',
      'US$0.55',
      'US$1.00',
      'US$4.00',
      'US$9.37',
      '90,000 L.L.',
    ]) {
      expect(shown).toContain(text);
    }
  });

  it('says why a sample cannot be priced', async () => {
    setup(ok({ breakdown: { unavailable: 'no_fuel_price' } }));
    await sample();
    work();
    expect(await screen.findByText('No approved fuel price yet.')).toBeTruthy();
  });

  it('drops an answer once the form or the sample changes', async () => {
    setup();
    await sample();
    work();
    await screen.findByText('Each passenger pays');
    fill('Peak factor', '1.2');
    await waitFor(() => expect(screen.queryByText('Each passenger pays')).toBeNull());
    fill('Peak factor', '1.14');
    fill('Paid passengers', '2');
    expect(screen.queryByText('Each passenger pays')).toBeNull();
  });

  it('asks for nothing until the sample and the form are whole', async () => {
    const { calls } = setup();
    await screen.findByLabelText('Peak factor');
    const button = screen.getByRole('button', { name: 'Work out the share' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    work();
    await sample();
    fill('Peak factor', '');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    work();
    expect(previews(calls)).toHaveLength(0);
  });

  it('clears the figure when the energy, and so its unit, changes', async () => {
    setup();
    await sample();
    fill('Energy', 'ev');
    expect(screen.getByLabelText('Electricity use, kWh per 100 km')).toHaveProperty('value', '');
  });

  it('asks for nothing when a value is outside its limits', async () => {
    const { calls } = setup();
    await sample();
    fill('Distance, km', '600');
    work();
    expect(screen.getByRole('alert').textContent).toContain('outside its limits');
    fill('Distance, km', '20');
    fill('Peak factor', '2');
    work();
    expect(screen.getByRole('alert').textContent).toContain('outside its limits');
    expect(previews(calls)).toHaveLength(0);
  });

  it('shows a refusal', async () => {
    setup(refused('rate_limited', 429));
    await sample();
    work();
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
