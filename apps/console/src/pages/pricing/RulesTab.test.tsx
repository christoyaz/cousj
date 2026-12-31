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
  it('sets the form and the versions on cards (look B)', async () => {
    setup();
    const versions = await screen.findByRole('table');
    expect(versions.closest('.shadow-card')).not.toBeNull();
    expect(document.querySelector('form')?.className).toContain('shadow-card');
  });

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
    fill('Peak factor', '1.2');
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
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'Someone else published a version first, so yours was not published. Close this and load the newer version.',
    );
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

  const fuelRow = (id: number, grade: string) => ({
    id,
    grade,
    price_lbp_per_20l: 1_234_000 + id,
    effective_on: '2027-03-01',
    decision_no: null,
    source: 'ipt_scrape',
    source_url: 'https://example.test/table',
    notes: [],
    status: 'approved',
    decided_by_name: null,
    decided_at: null,
    reason: null,
    fetched_at: '2027-03-01T06:00:00+00:00',
    change_pct: null,
  });
  const fuelsOf = (...rows: ReturnType<typeof fuelRow>[]) =>
    ok({
      held: [],
      rows,
      next_before: null,
      health: { last_good_at: null, last_failure_at: null, last_failure: null, stale: false },
    });
  const published = () => ok({ version: 4 });
  const publishButton = () => screen.getByRole('button', { name: 'Publish a new version' });
  const off = () => publishButton().getAttribute('aria-disabled');

  it('blocks a cleared number, an unchanged form and overlapping windows', async () => {
    setup();
    await screen.findByLabelText('Peak factor');
    expect(off()).toBe('true');
    fill('Peak factor', '1.2');
    expect(off()).toBe('false');
    fill("Driver's share of the split (0 to 1)", '');
    expect(off()).toBe('true');
    fill("Driver's share of the split (0 to 1)", '0.5');
    fireEvent.click(screen.getByRole('button', { name: 'Add a window' }));
    expect(screen.getByText('Each window needs a day, and a start before its end.')).toBeTruthy();
    const added = within(screen.getByRole('group', { name: 'Peak window 2' }));
    fireEvent.click(added.getByRole('checkbox', { name: 'Monday' }));
    fireEvent.change(added.getByLabelText('Start, Beirut time'), { target: { value: '08:00' } });
    fireEvent.change(added.getByLabelText('End, Beirut time'), { target: { value: '10:00' } });
    expect(screen.getByText('Windows of one day must not overlap.')).toBeTruthy();
    expect(off()).toBe('true');
  });

  it('keeps a held table, offers the grade in use only, and shows old and new', async () => {
    const { calls } = setup((call) => {
      if (call.name === 'admin_publish_pricing_settings') return published();
      if (call.name === 'admin_list_fuel_prices')
        return fuelsOf(fuelRow(1, 'ron95'), fuelRow(2, 'diesel'));
      return call.name === 'admin_get_pricing_settings'
        ? read(version({ frozen_fuel_price_id: 9 }))
        : undefined;
    });
    await screen.findByLabelText('Peak factor');
    const select = field('Fuel table held');
    await waitFor(() => expect(within(select).getAllByRole('option')).toHaveLength(3));
    fireEvent.change(select, { target: { value: '' } });
    expect(within(select).getByRole('option', { name: 'The table held now' })).toBeTruthy();
    fireEvent.change(select, { target: { value: '9' } });
    fill('Peak factor', '1.2');
    const dialog = await publish();
    expect(within(dialog).getByText('Peak factor: 1.14 → 1.2')).toBeTruthy();
    await screen.findByText('Published version 4.');
    expect(sent(calls)).toMatchObject({ p_body: { frozen_fuel_price_id: 9 } });
  });

  it('sends one call for a double confirm, then the new number', async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_publish_pricing_settings' ? published() : undefined,
    );
    await screen.findByLabelText('Peak factor');
    fill('Peak factor', '1.2');
    fireEvent.click(publishButton());
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
      target: { value: 'As agreed in the test' },
    });
    const confirm = within(dialog).getByRole('button', { name: 'Publish' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByText('Published version 4.');
    const writes = () => calls.filter((c) => c.name === 'admin_publish_pricing_settings');
    expect(writes()).toHaveLength(1);
    expect(off()).toBe('true');
    fill('Peak factor', '1.3');
    await publish();
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]?.args).toMatchObject({ p_expected_version: 4 });
  });

  it('sends the loaded number after a conflict, and keeps the focus', async () => {
    let newer = false;
    const { calls } = setup((call) => {
      if (call.name === 'admin_publish_pricing_settings') {
        newer = true;
        return refused('version_conflict', 409);
      }
      return call.name === 'admin_get_pricing_settings' && newer
        ? read(version({ version: 5, peak_factor: 1.3 }))
        : undefined;
    });
    await screen.findByLabelText('Peak factor');
    fireEvent.click(screen.getByRole('button', { name: 'Remove window 1' }));
    expect(document.activeElement?.textContent).toBe('Add a window');
    const dialog = await publish();
    await within(dialog).findByRole('alert');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Load version 5' }));
    expect(document.activeElement).toBe(field("Driver's share of the split (0 to 1)"));
    fill('Peak factor', '1.4');
    await publish();
    const writes = () => calls.filter((c) => c.name === 'admin_publish_pricing_settings');
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]?.args).toMatchObject({ p_expected_version: 5 });
  });

  it('keeps the form and the dialog on a sign-in refusal, without reading again', async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_publish_pricing_settings' ? refused('mfa_required', 403) : undefined,
    );
    await screen.findByLabelText('Peak factor');
    fill('Peak factor', '1.2');
    const dialog = await publish();
    await within(dialog).findByRole('alert');
    expect(calls.filter((c) => c.name === 'admin_get_pricing_settings')).toHaveLength(1);
  });

  it('dates a version in Beirut and says when the fuel tables cannot be read', async () => {
    setup((call) => {
      if (call.name === 'admin_list_fuel_prices') return refused('forbidden', 403);
      return call.name === 'admin_get_pricing_settings'
        ? read(version({ effective_from: '2027-03-02T22:30:00+00:00' }))
        : undefined;
    });
    const table = await screen.findByRole('table', { name: 'Versions' });
    expect(within(table).getByText(/3 Mar 2027/)).toBeTruthy();
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
