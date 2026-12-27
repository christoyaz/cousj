// C12's Cost-share rules tab (design 06 §9.12): the form holds the version in force, publishing sends that version's
// number, and every version is listed. The server's answers are faked; every figure here is invented.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeClient, ok, refused, renderPage, type Answer, type Call } from '../reports/testing';
import { RulesTab } from './RulesTab';

const version = (more: object = {}) => ({
  version: 3,
  effective_from: '2027-03-02T09:00:00+00:00',
  driver_weight: 0.5,
  min_seat_minor: 100,
  rounding_step_minor: 5,
  peak_factor: 1.14,
  peak_windows: [{ days: [1, 2], start: '07:00', end: '09:00' }],
  rw_factor_epa: 1,
  rw_factor_wltp: 1.2,
  rw_factor_nedc: 1.4,
  full_cost_usd_per_km: 0.4616,
  full_cost_source: 'An invented cost table',
  frozen_fuel_price_id: null,
  created_by_name: 'Staff Tester',
  reason: 'The rules were agreed',
  created_at: '2027-03-02T09:00:00+00:00',
  ...more,
});
const read = (current = version()) => ok({ current, history: [current] });
const fuels = ok({
  held: [],
  rows: [],
  next_before: null,
  health: { last_good_at: null, last_failure_at: null, last_failure: null, stale: false },
});

function setup(answer: (call: Call) => Answer | undefined = () => undefined) {
  const { client, calls } = fakeClient(
    (call) => answer(call) ?? (call.name === 'admin_get_pricing_settings' ? read() : fuels),
  );
  renderPage(client, [{ path: '/pricing', element: <RulesTab /> }], '/pricing');
  return { calls };
}
const field = (name: string) => screen.getByLabelText(name);
const fill = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const publish = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Publish a new version' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
    target: { value: 'As agreed in the test' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
  return dialog;
};
const sent = (calls: Call[]) =>
  calls.find((call) => call.name === 'admin_publish_pricing_settings')?.args;

afterEach(cleanup);

describe('RulesTab', () => {
  it('fills the form from the version in force and lists the versions', async () => {
    setup();
    expect(await screen.findByLabelText('Peak factor')).toHaveProperty('value', '1.14');
    expect(screen.getByRole('checkbox', { name: 'Tuesday', checked: true })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Sunday', checked: false })).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Versions' });
    expect(within(table).getByText('Staff Tester')).toBeTruthy();
    expect(within(table).getByText('The rules were agreed')).toBeTruthy();
  });

  it('publishes exactly the form, from the version it was filled from', async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_publish_pricing_settings' ? ok({ version: 4 }) : undefined,
    );
    await screen.findByLabelText('Peak factor');
    fill('Peak factor', '1.2');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sunday' }));
    await publish();
    expect(await screen.findByText('Published version 4.')).toBeTruthy();
    expect(sent(calls)).toEqual({
      p_body: {
        driver_weight: 0.5,
        min_seat_minor: 100,
        rounding_step_minor: 5,
        peak_factor: 1.2,
        peak_windows: [{ days: [1, 2, 7], start: '07:00', end: '09:00' }],
        rw_factor_epa: 1,
        rw_factor_wltp: 1.2,
        rw_factor_nedc: 1.4,
        full_cost_usd_per_km: 0.4616,
        full_cost_source: 'An invented cost table',
        frozen_fuel_price_id: null,
      },
      p_expected_version: 3,
      p_reason: 'As agreed in the test',
    });
  });

  it('adds and removes a peak window, and needs each one whole', async () => {
    setup();
    await screen.findByLabelText('Peak factor');
    const button = screen.getByRole('button', { name: 'Publish a new version' });
    fireEvent.click(screen.getByRole('button', { name: 'Add a window' }));
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove window 2' }));
    expect(button.getAttribute('aria-disabled')).toBe('false');
  });

  it('keeps what was typed when another version came first, and offers to load it', async () => {
    let newer = false;
    setup((call) => {
      if (call.name === 'admin_publish_pricing_settings') {
        newer = true;
        return refused('version_conflict', 409);
      }
      return call.name === 'admin_get_pricing_settings' && newer
        ? read(version({ version: 5, peak_factor: 1.3 }))
        : undefined;
    });
    await screen.findByLabelText('Peak factor');
    fill('Peak factor', '1.2');
    const dialog = await publish();
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(field('Peak factor')).toHaveProperty('value', '1.2');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Load version 5' }));
    await waitFor(() => expect(field('Peak factor')).toHaveProperty('value', '1.3'));
  });

  it('says why the rules could not be read', async () => {
    setup((call) =>
      call.name === 'admin_get_pricing_settings' ? refused('forbidden', 403) : undefined,
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
