// C07 Campuses, the edit form (design 06 §9.7): a save sends only the changed keys with the `updated_at` read and a
// reason; a move of more than 500 m needs the typed word MOVE; "Use a circle" saves a null outline; a new campus is
// created closed and opened by a second save; closing and opening are their own actions; a moderator reads only; each
// refusal reads in the console's words. Queried by role and name (09 §4.10); the server is faked at the client.
import { focusManager } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { asStaff, fakeClient, ok, renderPage, type Answer, type Call } from '../reports/testing';
import { CampusDetailPage } from './CampusDetailPage';

// The preview has its own tests; here only what the form hands it.
const preview = vi.hoisted(() => vi.fn<(props: Record<string, unknown>) => null>(() => null));
vi.mock('./CampusMapPreview', () => ({ CampusMapPreview: preview }));

const AT = '2026-12-17T08:00:00+00:00';
const ID = '00000000-0000-4000-8000-0000000000c1';
const REASON = 'Checked on the ground today.';
const STALE = 'Someone else saved this campus. Your edits are kept and not saved.';
/** The tab is looked at again, which reads the list again. */
const refocus = () =>
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });

const record = {
  id: ID,
  code: 'CST',
  name: 'Science and Technology Campus',
  short_name: 'CST Mar Roukoz',
  aliases: ['CSTM'],
  address: 'Mar Roukoz',
  location: { type: 'Point', coordinates: [35.56, 33.86] },
  geofence: {
    type: 'Polygon',
    coordinates: [
      [
        [35.55, 33.85],
        [35.57, 33.85],
        [35.57, 33.87],
        [35.55, 33.85],
      ],
    ],
  },
  geofence_kind: 'outline',
  active: true,
  sort: 1,
  updated_at: AT,
};
const row = { ...record, trips_next_7d: 0, active_series: 0, open_pins: 0, active_gates: 0 };

const serverRefusal = (message: string, details: Record<string, unknown> | null): Answer => ({
  data: null,
  error: {
    code: 'PT409',
    message,
    details: details === null ? null : JSON.stringify(details),
    hint: `errors.${message}`,
  },
  status: 409,
});

function setup({
  path = `/campuses/${ID}`,
  roles = ['admin'],
  list = [row],
  save = () => ok(record),
}: {
  path?: string;
  roles?: string[];
  list?: unknown[];
  save?: (call: Call) => Answer;
} = {}) {
  const { client, calls } = fakeClient(
    asStaff(roles, (call) => (call.name === 'admin_list_campuses' ? ok(list) : save(call))),
  );
  const router = renderPage(
    client,
    [{ path: '/campuses/:id', element: <CampusDetailPage /> }],
    path,
  );
  const writes = () => calls.filter((call) => call.name === 'admin_upsert_campus');
  return { calls, writes, router };
}

afterEach(cleanup);

describe('the campus page in the new look', () => {
  it('sets the form on a card and says whether the campus is open', async () => {
    setup();
    const name = await field('Name');
    expect(name.closest('.shadow-card')).not.toBeNull();
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toBe('CST Mar Roukoz');
    expect(within(heading.parentElement as HTMLElement).getByText('Open')).toBeTruthy();
    expect(screen.getAllByText('Open')).toHaveLength(1);
  });

  it('has a way back to the list, fields two by two, and a red Close', async () => {
    setup();
    const grid = (await field('Name')).closest('.shadow-card') as HTMLElement;
    expect(grid.className).toContain('sm:grid-cols-2');
    const cell = (name: string) =>
      screen.getByRole('textbox', { name }).closest('.shadow-card > div')?.className ?? '';
    expect(cell('Name')).toContain('sm:col-span-2');
    expect(cell('Short name')).not.toContain('sm:col-span-2');
    expect(cell('Latitude')).not.toContain('sm:col-span-2');
    const back = screen.getByRole('link', { name: 'Back to campuses' });
    expect(back.getAttribute('href')).toBe('/campuses');
    expect(screen.getByRole('button', { name: 'Close campus' }).className).toContain(
      'border-destructive',
    );
  });
});

const field = (name: string | RegExp) => screen.findByRole('textbox', { name });
const type = async (name: string | RegExp, value: string) =>
  fireEvent.change(await field(name), { target: { value } });
const press = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));

/**
 * A button that only looks off: still focusable, its reason is its description, and a press does nothing. (Enter on
 * a button is a click in a browser, so the click stands for both.)
 */
function expectOff(button: HTMLElement, reason: string) {
  expect(button.getAttribute('aria-disabled')).toBe('true');
  expect((button as HTMLButtonElement).disabled).toBe(false);
  const described = button.getAttribute('aria-describedby') ?? '';
  expect(document.getElementById(described)?.textContent).toBe(reason);
  fireEvent.keyDown(button, { key: 'Enter' });
  fireEvent.click(button);
  expect(screen.queryByRole('dialog')).toBeNull();
}

/** Fills the reason (and the typed word) in the open dialog and confirms. */
async function confirm(button: string, word?: string) {
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
    target: { value: REASON },
  });
  if (word !== undefined) {
    fireEvent.change(within(dialog).getByRole('textbox', { name: `Type ${word} to confirm` }), {
      target: { value: word },
    });
  }
  fireEvent.click(within(dialog).getByRole('button', { name: button }));
}

describe('CampusDetailPage', () => {
  it('hands the preview the point and outline as typed (S0-138)', async () => {
    setup();
    await type('Latitude', '33.9');
    expect(preview.mock.lastCall?.[0]).toEqual({
      point: [35.56, 33.9],
      outline: record.geofence,
    });
    await type('Longitude', 'east');
    expect(preview.mock.lastCall?.[0]).toMatchObject({ point: null });
  });

  it('shows the campus in the form, with the code fixed and a link to OpenStreetMap', async () => {
    setup();
    expect(await screen.findByRole('heading', { level: 1, name: 'CST Mar Roukoz' })).toBeTruthy();
    const code = (await field('Code')) as HTMLInputElement;
    expect(code.value).toBe('CST');
    expect(code.readOnly).toBe(true);
    expect(((await field('Latitude')) as HTMLInputElement).value).toBe('33.86');
    const link = screen.getByRole('link', { name: 'View on OpenStreetMap' });
    expect(link.getAttribute('href')).toBe(
      'https://www.openstreetmap.org/?mlat=33.86&mlon=35.56#map=18/33.86/35.56',
    );
    expect(link.getAttribute('rel')).toContain('noreferrer');
  });

  it('sends only the changed keys, the version read and the reason', async () => {
    const { writes } = setup();
    await type('Name', 'Sciences campus');
    await press('Save changes');
    await confirm('Save campus');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.args).toEqual({
      p_campus: { id: ID, name: 'Sciences campus' },
      p_expected_updated_at: AT,
      p_reason: REASON,
    });
    expect(await screen.findByText('The campus was saved.')).toBeTruthy();
  });

  it('has nothing to save until a value changes, and names a bad field instead of saving', async () => {
    const { writes } = setup();
    const save = await screen.findByRole('button', { name: 'Save changes' });
    expectOff(save, 'There is nothing to save yet.');
    await type('Latitude', '48.8');
    expect((await field('Latitude')).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Enter a latitude from 33.05 to 34.70.')).toBeTruthy();
    expectOff(save, 'Fix the marked fields first.');
    expect(writes()).toEqual([]);
  });

  it('asks for the word MOVE when the point moves more than 500 m', async () => {
    const { writes } = setup();
    await type('Latitude', '33.867');
    await press('Save changes');
    await confirm('Save campus');
    expect(writes()).toEqual([]);
    await confirm('Save campus', 'MOVE');
    await waitFor(() => expect(writes()).toHaveLength(1));
  });

  it('saves a null outline for "Use a circle"', async () => {
    const { writes } = setup();
    await press('Use a circle');
    await press('Save changes');
    await confirm('Save campus');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.args).toMatchObject({ p_campus: { id: ID, geofence: null } });
  });

  it('reads an uploaded GeoJSON file into the outline', async () => {
    setup();
    const upload = await screen.findByLabelText('Upload a GeoJSON file');
    const text = '{"type":"Polygon","coordinates":[]}';
    fireEvent.change(upload, { target: { files: [new File([text], 'outline.geojson')] } });
    await waitFor(async () =>
      expect(((await field('Outline (GeoJSON Polygon)')) as HTMLTextAreaElement).value).toBe(text),
    );
  });

  it('closes an open campus with a reason, as its own save', async () => {
    const { writes } = setup();
    await press('Close campus');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Close campus' }).className).toContain(
      'bg-destructive',
    );
    await confirm('Close campus');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.args).toEqual({
      p_campus: { id: ID, active: false },
      p_expected_updated_at: AT,
      p_reason: REASON,
    });
  });

  it('says what still uses a campus that cannot be closed, and keeps the dialog', async () => {
    setup({
      save: () => serverRefusal('campus_in_use', { count: 6, trips: 3, series: 2, pins: 1 }),
    });
    await press('Close campus');
    await confirm('Close campus');
    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText('Still in use: 3 trips, 2 repeating trips, 1 open pins.'),
    ).toBeTruthy();
  });

  it('reads the campus again after someone else saved it first', async () => {
    const { calls } = setup({
      save: () => serverRefusal('version_conflict', { updated_at: AT }),
    });
    await type('Name', 'Sciences campus');
    await press('Save changes');
    await confirm('Save campus');
    expect(
      await screen.findByText(
        'Someone else saved this campus first, so your changes were not saved.',
      ),
    ).toBeTruthy();
    await waitFor(() =>
      expect(calls.filter((call) => call.name === 'admin_list_campuses')).toHaveLength(2),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lets a moderator read but not change', async () => {
    setup({ roles: ['moderator'] });
    expect(((await field('Name')) as HTMLInputElement).readOnly).toBe(true);
    for (const name of ['Save changes', 'Use a circle', 'Close campus']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.queryByLabelText('Upload a GeoJSON file')).toBeNull();
  });

  it('creates a closed campus and goes to its page', async () => {
    const created = '00000000-0000-4000-8000-0000000000c9';
    const { writes, router } = setup({
      path: '/campuses/new',
      list: [],
      save: () => ok({ ...record, id: created, code: 'NEW', active: false }),
    });
    await type('Code', 'NEW');
    await type('Name', 'A new campus');
    await type('Short name', 'New');
    await type('Address', 'Somewhere');
    await type('Latitude', '33.8');
    await type('Longitude', '35.5');
    expect(screen.queryByRole('button', { name: 'Open campus' })).toBeNull();
    await press('Create campus');
    await confirm('Save campus');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/campuses/${created}`));
    expect(writes()[0]?.args).toMatchObject({
      p_campus: { code: 'NEW', location: { type: 'Point', coordinates: [35.5, 33.8] } },
      p_expected_updated_at: null,
    });
  });

  it('says not found for an id that is no campus', async () => {
    setup({ path: '/campuses/00000000-0000-4000-8000-000000000000' });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('does not open or close while the form holds unsaved edits', async () => {
    setup();
    await type('Name', 'Sciences campus');
    const close = await screen.findByRole('button', { name: 'Close campus' });
    expectOff(close, 'Save or undo your changes before opening or closing.');
  });

  it('keeps the edits, and says so, when a refetch finds a newer version', async () => {
    let list: unknown[] = [row];
    const { client, calls } = fakeClient(
      asStaff(['admin'], (call) => (call.name === 'admin_list_campuses' ? ok(list) : ok(record))),
    );
    renderPage(
      client,
      [{ path: '/campuses/:id', element: <CampusDetailPage /> }],
      `/campuses/${ID}`,
    );
    await type('Name', 'My edit');
    list = [{ ...row, name: 'Their edit', updated_at: '2026-12-18T08:00:00+00:00' }];
    refocus();
    expect(await screen.findByText(STALE)).toBeTruthy();
    expect(((await field('Name')) as HTMLInputElement).value).toBe('My edit');
    // The save still names the version the edit started from, so the server refuses to overwrite theirs.
    await press('Save changes');
    await confirm('Save campus');
    await waitFor(() =>
      expect(calls.find((call) => call.name === 'admin_upsert_campus')?.args).toMatchObject({
        p_expected_updated_at: AT,
      }),
    );
  });

  it('takes the newer version when the form holds no edit', async () => {
    let list: unknown[] = [row];
    const { client } = fakeClient(asStaff(['admin'], () => ok(list)));
    renderPage(
      client,
      [{ path: '/campuses/:id', element: <CampusDetailPage /> }],
      `/campuses/${ID}`,
    );
    await field('Name');
    list = [{ ...row, name: 'Their edit', updated_at: '2026-12-18T08:00:00+00:00' }];
    refocus();
    await waitFor(async () =>
      expect(((await field('Name')) as HTMLInputElement).value).toBe('Their edit'),
    );
    expect(screen.queryByText(STALE)).toBeNull();
  });

  it('says there is no such campus in campus words', async () => {
    setup({ path: '/campuses/00000000-0000-4000-8000-000000000000' });
    expect(await screen.findByText('There is no such campus.')).toBeTruthy();
  });

  it('keeps what was typed while an uploaded file was read', async () => {
    setup();
    let finish: (text: string) => void = () => undefined;
    const file = new File([''], 'outline.geojson');
    Object.defineProperty(file, 'text', {
      value: () => new Promise<string>((resolve) => (finish = resolve)),
    });
    const upload = await screen.findByLabelText('Upload a GeoJSON file');
    fireEvent.change(upload, { target: { files: [file] } });
    await type('Name', 'Typed meanwhile');
    await act(() => {
      finish('{}');
      return Promise.resolve();
    });
    expect(((await field('Name')) as HTMLInputElement).value).toBe('Typed meanwhile');
  });

  it('does not carry "saved" over to another campus page', async () => {
    const created = '00000000-0000-4000-8000-0000000000c9';
    let list: unknown[] = [];
    const { client } = fakeClient(
      asStaff(['admin'], (call) => {
        if (call.name === 'admin_list_campuses') return ok(list);
        list = [{ ...row, id: created }];
        return ok({ ...record, id: created });
      }),
    );
    const router = renderPage(
      client,
      [{ path: '/campuses/:id', element: <CampusDetailPage /> }],
      '/campuses/new',
    );
    await type('Code', 'NEW');
    await type('Name', 'A new campus');
    await type('Short name', 'New');
    await type('Address', 'Somewhere');
    await type('Latitude', '33.8');
    await type('Longitude', '35.5');
    await press('Create campus');
    await confirm('Save campus');
    expect(await screen.findByText('The campus was saved.')).toBeTruthy();
    await act(() => router.navigate('/campuses/new'));
    expect(screen.queryByText('The campus was saved.')).toBeNull();
  });

  /** The list answers once, then every later read fails. */
  function failingReread(save: Answer) {
    let reads = 0;
    const { client } = fakeClient(
      asStaff(['admin'], (call) => {
        if (call.name !== 'admin_list_campuses') return save;
        reads += 1;
        return reads === 1 ? ok([row]) : serverRefusal('unavailable', null);
      }),
    );
    renderPage(
      client,
      [{ path: '/campuses/:id', element: <CampusDetailPage /> }],
      `/campuses/${ID}`,
    );
  }

  it('shows the saved values when the read after a save fails', async () => {
    failingReread(
      ok({ ...record, name: 'Sciences campus', updated_at: '2026-12-18T08:00:00+00:00' }),
    );
    await type('Name', 'Sciences campus');
    await press('Save changes');
    await confirm('Save campus');
    expect(await screen.findByText('The campus was saved.')).toBeTruthy();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(((await field('Name')) as HTMLInputElement).value).toBe('Sciences campus');
  });

  it('offers to open a campus just closed, even when the read after it fails', async () => {
    failingReread(ok({ ...record, active: false, updated_at: '2026-12-18T08:00:00+00:00' }));
    await press('Close campus');
    await confirm('Close campus');
    await press('Open campus');
    const opening = await screen.findByRole('dialog');
    expect(within(opening).getByRole('button', { name: 'Open campus' }).className).not.toContain(
      'bg-destructive',
    );
  });

  it('keeps the edits when the read after a conflict fails', async () => {
    failingReread(serverRefusal('version_conflict', { updated_at: AT }));
    await type('Name', 'My edit');
    await press('Save changes');
    await confirm('Save campus');
    expect(await screen.findAllByRole('alert')).toHaveLength(2);
    expect(((await field('Name')) as HTMLInputElement).value).toBe('My edit');
  });

  it('still says a newer version exists after a refused save was dismissed', async () => {
    let list: unknown[] = [row];
    const { client } = fakeClient(
      asStaff(['admin'], (call) =>
        call.name === 'admin_list_campuses' ? ok(list) : serverRefusal('invalid_input', null),
      ),
    );
    renderPage(
      client,
      [{ path: '/campuses/:id', element: <CampusDetailPage /> }],
      `/campuses/${ID}`,
    );
    await type('Name', 'My edit');
    await press('Save changes');
    await confirm('Save campus');
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('alert');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    list = [{ ...row, updated_at: '2026-12-18T08:00:00+00:00' }];
    refocus();
    expect(await screen.findByText(STALE)).toBeTruthy();
  });

  it('keeps focus on Save through the save, the conflict and the read after it', async () => {
    let reads = 0;
    let finish: (answer: Answer) => void = () => undefined;
    const { client } = fakeClient(
      asStaff(['admin'], (call) => {
        if (call.name !== 'admin_list_campuses') return serverRefusal('version_conflict', null);
        reads += 1;
        return ok([row]);
      }),
    );
    // The second read of the list waits until the test answers it.
    const slow = {
      rpc: (name: string, args?: unknown) =>
        name === 'admin_list_campuses' && reads === 1
          ? { abortSignal: () => new Promise<Answer>((resolve) => (finish = resolve)) }
          : client.rpc(name as never, args as never),
    } as unknown as typeof client;
    renderPage(slow, [{ path: '/campuses/:id', element: <CampusDetailPage /> }], `/campuses/${ID}`);
    await type('Name', 'My edit');
    const save = await screen.findByRole<HTMLButtonElement>('button', { name: 'Save changes' });
    const close = screen.getByRole('button', { name: 'Close campus' });
    save.focus();
    fireEvent.click(save);
    await confirm('Save campus');
    await screen.findByText(
      'Someone else saved this campus first, so your changes were not saved.',
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(save));
    for (const button of [save, close]) {
      expectOff(button, 'Please wait for the save to finish.');
    }
    await act(() => {
      finish(ok([{ ...row, updated_at: '2026-12-18T08:00:00+00:00' }]));
      return Promise.resolve();
    });
    // The read is in: the form holds the latest version, nothing to save, and the focus is still here.
    await waitFor(() => expectOff(save, 'There is nothing to save yet.'));
    expect(document.activeElement).toBe(save);
    expect(save.disabled).toBe(false);
  });

  it('has a tab for the gates, and keeps the form’s edits while it shows', async () => {
    const { calls } = setup({ list: [row] });
    await type('Name', 'My edit');
    expect(screen.getByRole('tablist', { name: 'Campus sections' })).toBeTruthy();
    const details = screen.getByRole('tab', { name: 'Campus details' });
    const gates = screen.getByRole('tab', { name: 'Gates and pickup points' });
    expect(details.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(details, { key: 'ArrowRight' });
    expect(gates.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(gates);
    await waitFor(() => expect(calls.some((call) => call.name === 'admin_list_places')).toBe(true));
    fireEvent.click(details);
    expect(((await field('Name')) as HTMLInputElement).value).toBe('My edit');
  });

  it('has no gates tab for a campus not created yet', async () => {
    setup({ path: '/campuses/new', list: [] });
    await field('Code');
    expect(screen.queryByRole('tab')).toBeNull();
  });
});

describe('CampusDetailPage, a creation whose answer is lost', () => {
  const created = '00000000-0000-4000-8000-0000000000c9';
  const lost: Answer = {
    data: null,
    error: { code: '', message: 'TypeError: Failed to fetch', details: null, hint: null },
    status: 0,
  };

  async function create({ down = 0 } = {}) {
    const stored: unknown[] = [];
    let failing = 0;
    const { client, calls } = fakeClient(
      asStaff(['admin'], (call) => {
        if (call.name === 'admin_list_campuses') return failing-- > 0 ? lost : ok([...stored]);
        const sent = (call.args as { p_campus: Record<string, unknown> }).p_campus;
        const plain = { aliases: [], geofence: null, geofence_kind: 'fallback', active: false };
        stored.push({ ...row, ...plain, ...sent, id: created });
        failing = down;
        return lost;
      }),
    );
    const router = renderPage(
      client,
      [{ path: '/campuses/:id', element: <CampusDetailPage /> }],
      '/campuses/new',
    );
    await type('Code', 'NEW');
    await type('Name', 'A new campus');
    await type('Short name', 'New');
    await type('Address', 'Somewhere');
    await type('Latitude', '33.8');
    await type('Longitude', '35.5');
    await press('Create campus');
    await confirm('Save campus');
    const writes = () => calls.filter((call) => call.name === 'admin_upsert_campus');
    const reads = () => calls.filter((call) => call.name === 'admin_list_campuses');
    return { router, writes, reads };
  }

  it('finds the campus that was created, and opens it', async () => {
    const { router, writes } = await create();
    await waitFor(() => expect(router.state.location.pathname).toBe(`/campuses/${created}`));
    expect(writes()).toHaveLength(1);
  });

  it('looks for it before sending it again, when the list could not be read', async () => {
    const { router, writes, reads } = await create({ down: 1 });
    await waitFor(() => expect(reads().length).toBeGreaterThanOrEqual(2));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Save campus' }).hasAttribute('disabled'),
      ).toBe(false),
    );
    await confirm('Save campus');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/campuses/${created}`));
    expect(writes()).toHaveLength(1);
  });

  it('never calls changed fields saved: it says the campus is there', async () => {
    const { router, writes, reads } = await create({ down: 1 });
    await waitFor(() => expect(reads().length).toBeGreaterThanOrEqual(2));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Save campus' }).hasAttribute('disabled'),
      ).toBe(false),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await type('Address', 'Elsewhere');
    await press('Create campus');
    await confirm('Save campus');
    expect(await screen.findByText(/Your earlier save went through/)).toBeTruthy();
    expect(router.state.location.pathname).toBe('/campuses/new');
    expect(writes()).toHaveLength(1);
  });

  it('never calls a corrected code saved', async () => {
    const { writes, reads } = await create({ down: 1 });
    await waitFor(() => expect(reads().length).toBeGreaterThanOrEqual(2));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Save campus' }).hasAttribute('disabled'),
      ).toBe(false),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await type('Code', 'OTHER');
    await press('Create campus');
    await confirm('Save campus');
    expect(await screen.findByText(/Your earlier save went through/)).toBeTruthy();
    expect(screen.queryByText('The campus was saved.')).toBeNull();
    expect(writes()).toHaveLength(1);
  });
});
