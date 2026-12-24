// C07 Campuses, the "Gates and pickup points" tab (design 06 §9.7, Places): the campus's gates, closed ones too; an
// admin adds, edits, closes and opens them, each with a reason; a gate is never deleted; a moderator reads only.
// Queried by role and name (09 §4.10); the server is faked at the client.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { asStaff, fakeClient, ok, renderPage, type Answer, type Call } from '../reports/testing';
import { GatesPanel } from './GatesPanel';

const AT = '2026-12-17T08:00:00+00:00';
const CAMPUS = '00000000-0000-4000-8000-0000000000c1';
const GATE = '00000000-0000-4000-8000-0000000000d1';
const REASON = 'Checked on the ground today.';

const gate = {
  id: GATE,
  name: 'Main gate',
  kind: 'campus_gate',
  locality: 'Mkalles',
  district: 'Metn',
  location: { type: 'Point', coordinates: [35.56, 33.86] },
  campus_id: CAMPUS,
  campus_code: 'CST',
  active: true,
  updated_at: AT,
};

const refusal = (message: string): Answer => ({
  data: null,
  error: { code: 'PT400', message, details: null, hint: `errors.${message}` },
  status: 400,
});

function setup({
  roles = ['admin'],
  list = [gate],
  write = () => ok(gate),
}: { roles?: string[]; list?: unknown[]; write?: (call: Call) => Answer } = {}) {
  const { client, calls } = fakeClient(
    asStaff(roles, (call) => (call.name === 'admin_list_places' ? ok(list) : write(call))),
  );
  renderPage(client, [{ path: '/', element: <GatesPanel campusId={CAMPUS} /> }], '/');
  const sent = (name: string) => calls.filter((call) => call.name === name);
  return { sent };
}

afterEach(cleanup);

const table = () => screen.findByRole('table', { name: 'Gates of this campus' });
const press = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const type = async (name: string, value: string) =>
  fireEvent.change(await screen.findByRole('textbox', { name }), { target: { value } });

async function confirm(button: string) {
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
    target: { value: REASON },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: button }));
}

async function fillNewGate() {
  await press('Add gate');
  await type('Gate name', 'Car park P2');
  await type('Locality', 'Mkalles');
  fireEvent.change(screen.getByRole('combobox', { name: 'District' }), {
    target: { value: 'Metn' },
  });
  await type('Latitude', '33.861');
  await type('Longitude', '35.561');
}

describe('GatesPanel', () => {
  it('reads this campus’s gates', async () => {
    const { sent } = setup();
    await table();
    expect(sent('admin_list_places')[0]?.args).toEqual({
      p_campus_id: CAMPUS,
      p_kind: 'campus_gate',
    });
  });

  it('shows a malformed answer as a fault, never a half-drawn table', async () => {
    setup({ list: [{ ...gate, id: 'x' }] });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows each gate with its place, point and state', async () => {
    setup();
    const row = within(await table()).getByRole('row', { name: /^Main gate / });
    expect(
      within(row)
        .getAllByRole('cell')
        .slice(0, 4)
        .map((cell) => cell.textContent),
    ).toEqual(['Mkalles', 'Metn', '33.86, 35.56', 'Open']);
  });

  it('says so when the campus has no gate', async () => {
    setup({ list: [] });
    expect(await screen.findByText('This campus has no gate yet.')).toBeTruthy();
  });

  it('adds a gate of this campus with a reason', async () => {
    const { sent } = setup();
    await fillNewGate();
    await press('Save gate');
    await confirm('Save gate');
    await waitFor(() => expect(sent('admin_upsert_place')).toHaveLength(1));
    expect(sent('admin_upsert_place')[0]?.args).toEqual({
      p_place: {
        kind: 'campus_gate',
        campus_id: CAMPUS,
        name: 'Car park P2',
        locality: 'Mkalles',
        district: 'Metn',
        location: { type: 'Point', coordinates: [35.561, 33.861] },
      },
      p_expected_updated_at: null,
      p_reason: REASON,
    });
    expect(await screen.findByText('The gate was saved.')).toBeTruthy();
    await waitFor(() => expect(sent('admin_list_places')).toHaveLength(2));
    expect(screen.queryByRole('textbox', { name: 'Gate name' })).toBeNull();
  });

  it('sends only the changed keys of an edited gate, with the version read', async () => {
    const { sent } = setup();
    await press('Edit Main gate');
    await type('Gate name', 'North gate');
    await press('Save gate');
    await confirm('Save gate');
    await waitFor(() => expect(sent('admin_upsert_place')).toHaveLength(1));
    expect(sent('admin_upsert_place')[0]?.args).toMatchObject({
      p_place: { id: GATE, name: 'North gate' },
      p_expected_updated_at: AT,
    });
    expect(
      Object.keys((sent('admin_upsert_place')[0]?.args as { p_place: object }).p_place),
    ).toEqual(['id', 'name']);
  });

  it('keeps Save focusable and inert until the gate can be saved, and says why', async () => {
    setup();
    await press('Edit Main gate');
    const save = await screen.findByRole('button', { name: 'Save gate' });
    expect(save.getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(save.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'There is nothing to save yet.',
    );
    fireEvent.click(save);
    expect(screen.queryByRole('dialog')).toBeNull();
    await type('Latitude', '48');
    expect(screen.getByText('Fix the marked fields first.')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Latitude' }).getAttribute('aria-invalid')).toBe(
      'true',
    );
  });

  it('says under each wrong field what is wrong, a cleared one and the district too', async () => {
    setup();
    await press('Edit Main gate');
    await type('Gate name', '');
    fireEvent.change(screen.getByRole('combobox', { name: 'District' }), { target: { value: '' } });
    await type('Latitude', '48');
    for (const [role, name, said] of [
      ['textbox', 'Gate name', 'Enter a gate name of 3 to 120 characters.'],
      ['combobox', 'District', 'Choose a district.'],
      ['textbox', 'Latitude', 'Enter a latitude from 33.05 to 34.70.'],
    ] as const) {
      const field = screen.getByRole(role, { name });
      expect(field.getAttribute('aria-invalid'), name).toBe('true');
      const described = field.getAttribute('aria-describedby') ?? '';
      expect(document.getElementById(described)?.textContent, name).toBe(said);
    }
    expect(screen.getByText('Fix the marked fields first.')).toBeTruthy();
  });

  it('asks a new gate to be filled in rather than pointing at marks that are not there', async () => {
    setup();
    await press('Add gate');
    expect(screen.getByText('Fill in every field first.')).toBeTruthy();
    expect(screen.queryByText('Fix the marked fields first.')).toBeNull();
    await type('Latitude', '48');
    expect(screen.getByText('Fix the marked fields first.')).toBeTruthy();
  });

  it('reads the gates again after a save that may or may not have happened', async () => {
    // The answer is lost on the way back: status 0, as supabase-js reports a failed fetch.
    const { sent } = setup({
      write: () => ({
        data: null,
        error: { code: '', message: 'TypeError: Failed to fetch', details: '', hint: '' },
        status: 0,
      }),
    });
    await fillNewGate();
    await press('Save gate');
    await confirm('Save gate');
    await waitFor(() => expect(sent('admin_list_places')).toHaveLength(2));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('closes a gate with a reason, and never offers to delete it', async () => {
    const { sent } = setup();
    await press('Close Main gate');
    await confirm('Close gate');
    await waitFor(() => expect(sent('admin_set_place_active')).toHaveLength(1));
    expect(sent('admin_set_place_active')[0]?.args).toEqual({
      p_place_id: GATE,
      p_active: false,
      p_reason: REASON,
    });
    expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull();
  });

  it('keeps the dialog and says why when a gate is too far', async () => {
    setup({ write: () => refusal('gate_too_far') });
    await fillNewGate();
    await press('Save gate');
    await confirm('Save gate');
    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText('A gate must be within 1 km of its campus point.'),
    ).toBeTruthy();
  });

  it('reads the gates again after someone else saved one first', async () => {
    const { sent } = setup({ write: () => refusal('version_conflict') });
    await press('Edit Main gate');
    await type('Gate name', 'North gate');
    await press('Save gate');
    await confirm('Save gate');
    expect(
      await screen.findByText(
        'Someone else saved this gate first, so your changes were not saved.',
      ),
    ).toBeTruthy();
    await waitFor(() => expect(sent('admin_list_places')).toHaveLength(2));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lets a moderator read but not change', async () => {
    setup({ roles: ['moderator'] });
    await table();
    for (const name of ['Add gate', 'Edit Main gate', 'Close Main gate']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });

  const LATER = '2026-12-18T08:00:00+00:00';
  /** The list answers once, then fails: what a write answered is all the page has. */
  function failingReread(answer: Answer) {
    let reads = 0;
    const { client, calls } = fakeClient(
      asStaff(['admin'], (call) => {
        if (call.name !== 'admin_list_places') return answer;
        reads += 1;
        return reads === 1 ? ok([gate]) : refusal('unavailable');
      }),
    );
    renderPage(client, [{ path: '/', element: <GatesPanel campusId={CAMPUS} /> }], '/');
    return { sent: (name: string) => calls.filter((call) => call.name === name) };
  }

  it('keeps an open edit usable after closing that gate', async () => {
    const { sent } = failingReread(ok({ ...gate, active: false, updated_at: LATER }));
    await press('Edit Main gate');
    await type('Gate name', 'North gate');
    await press('Close Main gate');
    await confirm('Close gate');
    expect(await screen.findByRole('button', { name: 'Open Main gate' })).toBeTruthy();
    await press('Save gate');
    await confirm('Save gate');
    await waitFor(() => expect(sent('admin_upsert_place')).toHaveLength(1));
    expect(sent('admin_upsert_place')[0]?.args).toMatchObject({ p_expected_updated_at: LATER });
  });

  it('shows the saved gate even when the read after it fails', async () => {
    failingReread(ok({ ...gate, name: 'North gate', updated_at: LATER }));
    await press('Edit Main gate');
    await type('Gate name', 'North gate');
    await press('Save gate');
    await confirm('Save gate');
    expect(await screen.findByRole('rowheader', { name: 'North gate' })).toBeTruthy();
  });

  it('moves focus into the form, and back when it goes', async () => {
    setup();
    await press('Add gate');
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Gate name' }));
    await press('Cancel');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add gate' })),
    );
    await press('Edit Main gate');
    await type('Gate name', 'North gate');
    screen.getByRole('button', { name: 'Save gate' }).focus();
    await press('Save gate');
    await confirm('Save gate');
    await screen.findByText('The gate was saved.');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit Main gate' })),
    );
  });

  it('does not carry an open edit over another admin’s change that came with its own close', async () => {
    const { sent } = failingReread(
      ok({ ...gate, locality: 'Theirs', active: false, updated_at: LATER }),
    );
    await press('Edit Main gate');
    await type('Gate name', 'North gate');
    await press('Close Main gate');
    await confirm('Close gate');
    await screen.findByRole('button', { name: 'Open Main gate' });
    await press('Save gate');
    await confirm('Save gate');
    await waitFor(() => expect(sent('admin_upsert_place')).toHaveLength(1));
    // The old version, so the server refuses and nothing of theirs is put back.
    expect(sent('admin_upsert_place')[0]?.args).toMatchObject({ p_expected_updated_at: AT });
  });

  it('draws no table from a write alone when the gates were never read', async () => {
    const { client } = fakeClient(
      asStaff(['admin'], (call) =>
        call.name === 'admin_list_places' ? refusal('unavailable') : ok(gate),
      ),
    );
    renderPage(client, [{ path: '/', element: <GatesPanel campusId={CAMPUS} /> }], '/');
    await fillNewGate();
    await press('Save gate');
    await confirm('Save gate');
    await screen.findByText('The gate was saved.');
    expect(screen.queryByRole('table')).toBeNull();
  });
});

const lost: Answer = {
  data: null,
  error: { code: '', message: 'TypeError: Failed to fetch', details: null, hint: null },
  status: 0,
};

/** A server whose write stores the gate but never answers; `down` then fails that many reads. */
function flaky({ down = 0, store = true } = {}) {
  const stored: unknown[] = [gate];
  let failing = 0;
  const { client, calls } = fakeClient(
    asStaff(['admin'], (call) => {
      if (call.name === 'admin_list_places') return failing-- > 0 ? lost : ok([...stored]);
      const made = { ...gate, id: `${GATE.slice(0, -1)}2`, name: 'Car park P2' };
      if (store) stored.push(made);
      failing = down;
      return lost;
    }),
  );
  renderPage(client, [{ path: '/', element: <GatesPanel campusId={CAMPUS} /> }], '/');
  const sent = (name: string) => calls.filter((call) => call.name === name);
  return { sent };
}

const saved = () => screen.findByText('The gate was saved.');

describe('GatesPanel, a save whose answer is lost', () => {
  it('finds the new gate that was stored, and says saved', async () => {
    const { sent } = flaky();
    await fillNewGate();
    await press('Save gate');
    await confirm('Save gate');
    expect(await saved()).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Gate name' })).toBeNull();
    expect(sent('admin_upsert_place')).toHaveLength(1);
  });

  it('looks for the gate before sending it again, when the list could not be read', async () => {
    const { sent } = flaky({ down: 1 });
    await fillNewGate();
    await press('Save gate');
    await confirm('Save gate');
    await waitFor(() => expect(sent('admin_list_places').length).toBeGreaterThanOrEqual(2));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Save gate' }).hasAttribute('disabled'),
      ).toBe(false),
    );
    await confirm('Save gate');
    expect(await saved()).toBeTruthy();
    expect(sent('admin_upsert_place')).toHaveLength(1);
  });

  it('sends it again when it was not stored', async () => {
    const { sent } = flaky({ store: false });
    await fillNewGate();
    await press('Save gate');
    await confirm('Save gate');
    await waitFor(() => expect(sent('admin_list_places').length).toBeGreaterThanOrEqual(2));
    await screen.findByRole('dialog');
    await waitFor(() =>
      expect(
        within(screen.getByRole('dialog'))
          .getByRole('button', { name: 'Save gate' })
          .hasAttribute('disabled'),
      ).toBe(false),
    );
    await confirm('Save gate');
    await waitFor(() => expect(sent('admin_upsert_place')).toHaveLength(2));
  });

  it.each([
    [true, 'Close Main gate', 'Close gate', 'This gate is already closed.'],
    [false, 'Open Main gate', 'Open gate', 'This gate is already open.'],
  ])(
    'closes the dialog when someone else got there first (active %s)',
    async (active, button, action, said) => {
      let state = active;
      const { client } = fakeClient(
        asStaff(['admin'], (call) => {
          if (call.name === 'admin_list_places') return ok([{ ...gate, active: state }]);
          state = !active;
          return refusal('invalid_input');
        }),
      );
      renderPage(client, [{ path: '/', element: <GatesPanel campusId={CAMPUS} /> }], '/');
      await press(button);
      await confirm(action);
      expect(await screen.findByText(said)).toBeTruthy();
      expect(screen.queryByRole('dialog')).toBeNull();
    },
  );
});
