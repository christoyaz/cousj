// C08 Calendar (design 06 §9.8): the academic year's holidays and closures grouped by month, a campus filter, and for
// an admin the add, edit and delete flows: a dry run first, then the reason, with the typed word when booked trips are
// cancelled too. Queried by role and name (09 §4.10). The server is faked at the client; the typed calls are tested in
// @cousj/api-client. The clock is fixed, so no test depends on the day it runs.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  asStaff,
  fakeClient,
  ok,
  refused,
  renderPage,
  type Answer,
  type Call,
} from '../reports/testing';
import { AuthContext } from '../../auth/AuthProvider';
import { fakeAuth } from '../../auth/test-auth';
import { consoleI18n } from '../../i18n';
import { CalendarPage } from './CalendarPage';

const CST = '00000000-0000-4000-8000-0000000000c1';
const AT = '2026-12-01T08:00:00+00:00';
const row = (id: string, over: Record<string, unknown>) => ({
  id: `00000000-0000-4000-8000-0000000000${id}`,
  local_date: '2027-01-06',
  campus_id: null,
  campus_code: null,
  campus_short_name: null,
  name: 'Armenian Christmas',
  kind: 'public',
  confirmed: true,
  source_url: null,
  note: null,
  updated_at: AT,
  ...over,
});
const rows = [
  row('a0', { local_date: '2026-06-01', name: 'Last year' }),
  row('a1', { local_date: '2026-11-22', name: 'Independence Day' }),
  row('a2', { local_date: '2027-01-06' }),
  row('a3', {
    local_date: '2027-03-10',
    name: 'Eid al-Fitr',
    confirmed: false,
    source_url: 'https://www.usj.edu.lb/pdf/calendrier27.pdf',
  }),
  row('a4', {
    local_date: '2027-01-12',
    name: 'Campus closed: security',
    kind: 'closure',
    campus_id: CST,
    campus_code: 'CST',
    campus_short_name: 'CST Mar Roukoz',
  }),
];
const campus = {
  id: CST,
  code: 'CST',
  name: 'Science and Technology Campus',
  short_name: 'CST Mar Roukoz',
  aliases: [],
  address: 'Mar Roukoz',
  location: { type: 'Point', coordinates: [35.55, 33.88] },
  geofence: null,
  geofence_kind: 'fallback',
  active: true,
  sort: 1,
  updated_at: AT,
  trips_next_7d: 0,
  active_series: 0,
  open_pins: 0,
  active_gates: 0,
};
const counted = (over: Record<string, unknown>) => ({
  ...row('b0', over),
  existing_occurrences: 3,
  booked_passengers: 2,
});

function answer(call: Call): Answer {
  if (call.name === 'admin_list_holidays') return ok(rows);
  if (call.name === 'admin_list_campuses') return ok([campus]);
  if (call.name === 'admin_delete_holiday') return ok(null);
  const sent = (call.args as { p_holiday?: { name?: string; campus_id?: string } }).p_holiday;
  return ok(
    counted({
      ...(sent?.name === undefined ? {} : { name: sent.name }),
      ...(sent?.campus_id === CST ? { campus_short_name: campus.short_name, campus_id: CST } : {}),
    }),
  );
}

function setup(roles = ['admin'], respond: (call: Call) => Answer = answer) {
  const { client, calls } = fakeClient(asStaff(roles, respond));
  renderPage(client, [{ path: '/calendar', element: <CalendarPage /> }], '/calendar');
  return { calls };
}

const writes = (calls: Call[]) => calls.filter((call) => call.name === 'admin_upsert_holiday');
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const REASON = 'The ministry announced this day.';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-23T08:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('CalendarPage', () => {
  it('lists the academic year by month, with the campus and what is to be confirmed', async () => {
    setup();
    expect(await screen.findByRole('heading', { name: 'November 2026' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'January 2027' })).toBeTruthy();
    expect(screen.queryByText('Last year')).toBeNull();
    const march = screen.getByRole('table', { name: 'March 2027' });
    expect(
      within(march).getByText('To be confirmed').closest('[data-tone]')?.getAttribute('data-tone'),
    ).toBe('warning');
    // The board's Status column: every date says whether it is confirmed.
    expect(within(march).getByRole('columnheader', { name: 'Status' })).toBeTruthy();
    const jan = screen.getByRole('table', { name: 'January 2027' });
    expect(
      within(jan).getAllByText('Confirmed')[0]?.closest('[data-tone]')?.getAttribute('data-tone'),
    ).toBe('neutral');
    expect(within(march).getByText('All campuses')).toBeTruthy();
    expect(within(march).getByRole('link', { name: 'Source' }).getAttribute('href')).toBe(
      'https://www.usj.edu.lb/pdf/calendrier27.pdf',
    );
    expect(within(march).getByRole('link', { name: 'Source' }).getAttribute('rel')).toBe(
      'noopener noreferrer',
    );
    const january = screen.getByRole('table', { name: 'January 2027' });
    expect(within(january).getByText('CST Mar Roukoz')).toBeTruthy();
    expect(within(january).getByText('Campus closure')).toBeTruthy();
  });

  it('links a source only over https (06 R-6)', async () => {
    rows.push(row('a9', { local_date: '2027-04-01', source_url: 'http://example.test/cal.pdf' }));
    try {
      setup();
      const april = await screen.findByRole('table', { name: 'April 2027' });
      expect(within(april).queryByRole('link')).toBeNull();
    } finally {
      rows.pop();
    }
  });

  it('asks the server again for one campus', async () => {
    const { calls } = setup();
    await screen.findByRole('option', { name: 'CST Mar Roukoz' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Campus' }), {
      target: { value: CST },
    });
    await waitFor(() =>
      expect(
        calls.filter((c) => c.name === 'admin_list_holidays').map((c) => c.args),
      ).toContainEqual({
        p_campus_id: CST,
      }),
    );
  });

  it('offers a moderator nothing to change, and no change to a past date to anyone', async () => {
    setup(['moderator']);
    await screen.findByRole('heading', { name: 'January 2027' });
    expect(screen.queryByRole('button', { name: 'Add a date' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
    cleanup();
    setup(['admin']);
    await screen.findByRole('button', { name: 'Edit Armenian Christmas' });
    expect(screen.queryByRole('button', { name: 'Edit Independence Day' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete Independence Day' })).toBeNull();
  });

  it('adds a holiday: a dry run, the counts, then the reason', async () => {
    const { calls } = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Add a date' }));
    type('Date', '2027-02-09');
    type('Name', 'Saint Maron');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(
      await screen.findByText('Trips already on this date: 3. Booked passengers: 2.'),
    ).toBeTruthy();
    const box = screen.getByRole('checkbox', { name: 'Also cancel the booked trips' });
    expect((box as HTMLInputElement).checked).toBe(false);
    type(/^Reason/, REASON);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(writes(calls)).toHaveLength(2));
    const day = {
      local_date: '2027-02-09',
      campus_id: null,
      name: 'Saint Maron',
      kind: 'public',
      confirmed: true,
      source_url: null,
      note: null,
    };
    expect(writes(calls).map((call) => call.args)).toEqual([
      { p_holiday: day, p_cancel_booked: false, p_dry_run: true },
      { p_holiday: day, p_cancel_booked: false, p_reason: REASON, p_dry_run: false },
    ]);
    expect(await screen.findByText('Saved Saint Maron.')).toBeTruthy();
  });

  it('gives the focus back to Add a date after a save (06 §8.3)', async () => {
    setup();
    const add = await screen.findByRole('button', { name: 'Add a date' });
    add.focus();
    fireEvent.click(add);
    type('Date', '2027-02-09');
    type('Name', 'Saint Maron');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    await screen.findByRole('checkbox', { name: 'Also cancel the booked trips' });
    type(/^Reason/, REASON);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved Saint Maron.');
    await waitFor(() => expect(document.activeElement).toBe(add));
  });

  it('gives the focus back to the row button after a cancelled review (06 §8.3)', async () => {
    setup();
    const edit = await screen.findByRole('button', { name: 'Edit Campus closed: security' });
    edit.focus();
    fireEvent.click(edit);
    type('Note (optional)', 'Gate works');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    await screen.findByRole('checkbox', { name: 'Also cancel the booked trips' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(edit));
  });

  it('says an https address is needed and sends nothing', async () => {
    const { calls } = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Add a date' }));
    type('Date', '2027-02-09');
    type('Name', 'Saint Maron');
    type('Source web address (optional)', 'http://example.test/cal.pdf');
    const source = screen.getByLabelText('Source web address (optional)');
    expect(source.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('The source address must start with https://')).toBeTruthy();
    const review = screen.getByRole('button', { name: 'Review' });
    expect((review as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(review.closest('form') as HTMLFormElement);
    expect(writes(calls)).toHaveLength(0);
    type('Source web address (optional)', 'https://example.test/cal.pdf');
    expect((review as HTMLButtonElement).disabled).toBe(false);
  });

  it.each(['the dry run', 'the save', 'the delete'])(
    'says a date deleted elsewhere is gone, on %s, and reads the dates again',
    async (step) => {
      const gone = (call: Call) =>
        (call.name === 'admin_upsert_holiday' &&
          (step === 'the dry run' || !(call.args as { p_dry_run?: boolean }).p_dry_run)) ||
        call.name === 'admin_delete_holiday';
      const { calls } = setup(['admin'], (call) =>
        gone(call) ? refused('not_found', 404) : answer(call),
      );
      const reads = () => calls.filter((c) => c.name === 'admin_list_holidays').length;
      if (step === 'the delete') {
        fireEvent.click(
          await screen.findByRole('button', { name: 'Delete Campus closed: security' }),
        );
      } else {
        fireEvent.click(
          await screen.findByRole('button', { name: 'Edit Campus closed: security' }),
        );
        type('Note (optional)', 'Gate works');
      }
      const before = reads();
      if (step !== 'the delete') fireEvent.click(screen.getByRole('button', { name: 'Review' }));
      if (step !== 'the dry run') {
        if (step === 'the save')
          await screen.findByRole('checkbox', { name: 'Also cancel the booked trips' });
        type(/^Reason/, REASON);
        fireEvent.click(
          screen.getByRole('button', { name: step === 'the save' ? 'Save' : 'Delete' }),
        );
      }
      expect(
        await screen.findByText('This date is no longer in the calendar. Close this window.'),
      ).toBeTruthy();
      expect(screen.queryByText(/This trip/)).toBeNull();
      await waitFor(() => expect(reads()).toBeGreaterThan(before));
    },
  );

  it('ticks the box for a closure and then asks for CANCEL DAY', async () => {
    const { calls } = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Add a date' }));
    type('Date', '2027-02-09');
    type('Name', 'Campus closed');
    type('Kind', 'closure');
    type('Applies to', CST);
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    const box = await screen.findByRole('checkbox', { name: 'Also cancel the booked trips' });
    expect((box as HTMLInputElement).checked).toBe(true);
    type(/^Reason/, REASON);
    const save = screen.getByRole('button', { name: 'Save' });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    type('Type CANCEL DAY to confirm', 'CANCEL DAY');
    expect(save.className).toContain('bg-destructive');
    // With the booked trips kept, the save cancels nothing and is not red.
    fireEvent.click(box);
    expect(save.className).not.toContain('bg-destructive');
    fireEvent.click(box);
    type('Type CANCEL DAY to confirm', 'CANCEL DAY');
    fireEvent.click(save);
    await waitFor(() => expect(writes(calls)).toHaveLength(2));
    expect(writes(calls)[1]?.args).toMatchObject({
      p_cancel_booked: true,
      p_holiday: { campus_id: CST, kind: 'closure' },
    });
  });

  it('edits only what changed, with the box unticked', async () => {
    const { calls } = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Campus closed: security' }));
    expect(screen.getByLabelText<HTMLInputElement>('Date').disabled).toBe(true);
    type('Note (optional)', 'Gate works');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    const box = await screen.findByRole('checkbox', { name: 'Also cancel the booked trips' });
    expect((box as HTMLInputElement).checked).toBe(false);
    expect(writes(calls)[0]?.args).toMatchObject({
      p_holiday: { id: rows[4]?.id, note: 'Gate works' },
    });
    expect(Object.keys((writes(calls)[0]?.args as { p_holiday: object }).p_holiday)).toEqual([
      'id',
      'note',
    ]);
  });

  it('keeps the form and shows the refusal of the dry run', async () => {
    setup(['admin'], (call) =>
      call.name === 'admin_upsert_holiday' ? refused('duplicate_holiday', 409) : answer(call),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Add a date' }));
    type('Date', '2027-01-06');
    type('Name', 'Twice');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'That day already has a calendar entry for this campus.',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Twice');
  });

  it('deletes with a reason, after saying nothing is restored', async () => {
    const { calls } = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Armenian Christmas' }));
    expect(screen.getByText(/Trips already cancelled are not restored/)).toBeTruthy();
    type(/^Reason/, REASON);
    expect(screen.getByRole('button', { name: 'Delete' }).className).toContain('bg-destructive');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(calls.find((c) => c.name === 'admin_delete_holiday')?.args).toEqual({
        p_id: rows[2]?.id,
        p_reason: REASON,
      }),
    );
    expect(await screen.findByText('Deleted Armenian Christmas.')).toBeTruthy();
  });

  it('locks the fields while the dry run is out, and names the day and campus before saving', async () => {
    const { client, calls } = fakeClient(asStaff(['admin'], answer));
    let letGo = () => undefined as void;
    const slow = {
      rpc: (name: string, args?: unknown) => ({
        abortSignal: async (signal: AbortSignal) => {
          const call = client.rpc(name as never, args as never).abortSignal(signal);
          if (name === 'admin_upsert_holiday') {
            await new Promise<void>((resolve) => (letGo = resolve));
          }
          return call;
        },
      }),
    } as unknown as typeof client;
    renderPage(slow, [{ path: '/calendar', element: <CalendarPage /> }], '/calendar');
    fireEvent.click(await screen.findByRole('button', { name: 'Add a date' }));
    type('Date', '2027-02-09');
    type('Name', 'Saint Maron');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(screen.getByLabelText('Date').matches(':disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'Cancel' }).matches(':disabled')).toBe(true);
    letGo();
    expect(await screen.findByText('Tue 9 Feb 2027, All campuses')).toBeTruthy();
  });

  it('can save again after opening a form while the list is being read again', async () => {
    let hold = false;
    const { client, calls } = fakeClient(asStaff(['admin'], answer));
    const slow = {
      rpc: (name: string, args?: unknown) => ({
        abortSignal: (signal: AbortSignal) => {
          if (hold && name === 'admin_list_holidays') return new Promise(() => undefined);
          return client.rpc(name as never, args as never).abortSignal(signal);
        },
      }),
    } as unknown as typeof client;
    renderPage(slow, [{ path: '/calendar', element: <CalendarPage /> }], '/calendar');
    const add = async (name: string) => {
      fireEvent.click(await screen.findByRole('button', { name: 'Add a date' }));
      type('Date', '2027-02-09');
      type('Name', name);
      fireEvent.click(screen.getByRole('button', { name: 'Review' }));
      await screen.findByRole('checkbox', { name: 'Also cancel the booked trips' });
      type(/^Reason/, REASON);
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    };
    await screen.findByRole('heading', { name: 'January 2027' });
    hold = true;
    await add('First day');
    await waitFor(() => expect(writes(calls)).toHaveLength(2));
    await add('Second day');
    await waitFor(() => expect(writes(calls)).toHaveLength(4));
  });

  it('asks for the typed word again after the box is unticked and ticked', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Add a date' }));
    type('Date', '2027-02-09');
    type('Name', 'Campus closed');
    type('Kind', 'closure');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    const box = await screen.findByRole('checkbox', { name: 'Also cancel the booked trips' });
    type(/^Reason/, REASON);
    type('Type CANCEL DAY to confirm', 'CANCEL DAY');
    fireEvent.click(box);
    fireEvent.click(box);
    expect(screen.getByRole('button', { name: 'Save' }).matches(':disabled')).toBe(true);
  });

  it('saves an unchanged row only to cancel its booked trips', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Armenian Christmas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    const box = await screen.findByRole('checkbox', { name: 'Also cancel the booked trips' });
    type(/^Reason/, REASON);
    expect(screen.getByText('Nothing has changed.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' }).matches(':disabled')).toBe(true);
    fireEvent.click(box);
    type('Type CANCEL DAY to confirm', 'CANCEL DAY');
    expect(screen.getByRole('button', { name: 'Save' }).matches(':disabled')).toBe(false);
  });

  it('names the campus the server answers, also when the campus list cannot be read', async () => {
    setup(['admin'], (call) => {
      if (call.name === 'admin_list_campuses') return refused('forbidden', 403);
      if (call.name === 'admin_upsert_holiday') {
        return ok(
          counted({ campus_id: CST, campus_code: 'CST', campus_short_name: 'CST Mar Roukoz' }),
        );
      }
      return answer(call);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Campus closed: security' }));
    type('Note (optional)', 'Gate works');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(await screen.findByText('Tue 12 Jan 2027, CST Mar Roukoz')).toBeTruthy();
  });

  it('holds the box while the save is out', async () => {
    const { client } = fakeClient(asStaff(['admin'], answer));
    const slow = {
      rpc: (name: string, args?: unknown) => ({
        abortSignal: (signal: AbortSignal) =>
          name === 'admin_upsert_holiday' && (args as { p_dry_run: boolean }).p_dry_run === false
            ? new Promise(() => undefined)
            : client.rpc(name as never, args as never).abortSignal(signal),
      }),
    } as unknown as typeof client;
    renderPage(slow, [{ path: '/calendar', element: <CalendarPage /> }], '/calendar');
    fireEvent.click(await screen.findByRole('button', { name: 'Add a date' }));
    type('Date', '2027-02-09');
    type('Name', 'Saint Maron');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    const box = await screen.findByRole('checkbox', { name: 'Also cancel the booked trips' });
    type(/^Reason/, REASON);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(box.matches(':disabled')).toBe(true));
  });
});

describe('CalendarPage when the server cannot be read, or refuses for the sign-in', () => {
  const t = (key: string) => consoleI18n.t(key);
  const codeBox = { name: t('console.stepup.code') };
  const failed = () => refused('internal', 500);

  function signedIn(respond: (call: Call) => Answer) {
    const { client, calls } = fakeClient(asStaff(['admin'], respond));
    const element = (
      <AuthContext.Provider value={fakeAuth()}>
        <CalendarPage />
      </AuthContext.Provider>
    );
    renderPage(client, [{ path: '/calendar', element }], '/calendar');
    return (name: string) => calls.filter((call) => call.name === name).length;
  }
  const deleteDay = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Armenian Christmas' }));
    const dialog = within(await screen.findByRole('dialog'));
    fireEvent.change(dialog.getByRole('textbox', { name: /^Reason/ }), {
      target: { value: REASON },
    });
    fireEvent.click(dialog.getByRole('button', { name: 'Delete' }));
    return dialog;
  };

  it('says a failed re-read above the dates already read', async () => {
    let lists = 0;
    signedIn((call) =>
      call.name === 'admin_list_holidays' && lists++ > 0 ? failed() : answer(call),
    );
    await deleteDay();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('table', { name: 'January 2027' })).toBeTruthy();
  });

  it('says when the campuses cannot be read, on the page and in the form', async () => {
    signedIn((call) => (call.name === 'admin_list_campuses' ? failed() : answer(call)));
    expect(await screen.findByRole('alert')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Add a date' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toBeTruthy();
  });

  it('asks the owed code in the delete dialog, keeping the reason', async () => {
    const sent = signedIn((call) =>
      call.name === 'admin_delete_holiday' ? refused('mfa_required', 401) : answer(call),
    );
    const dialog = await deleteDay();
    expect(await dialog.findByRole('textbox', codeBox)).toBeTruthy();
    expect(dialog.getByRole<HTMLTextAreaElement>('textbox', { name: /^Reason/ }).value).toBe(
      REASON,
    );
    expect(sent('admin_list_holidays')).toBe(1);
  });

  it('asks the owed code in the dry run and in the save dialog', async () => {
    let dryRefused = true;
    signedIn((call) => {
      if (call.name !== 'admin_upsert_holiday') return answer(call);
      const dry = (call.args as { p_dry_run?: boolean }).p_dry_run === true;
      return dry && !dryRefused ? answer(call) : refused('mfa_required', 401);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Add a date' }));
    type('Date', '2027-02-09');
    type('Name', 'Saint Maron');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(await screen.findByRole('textbox', codeBox)).toBeTruthy();
    dryRefused = false;
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    await screen.findByText('Trips already on this date: 3. Booked passengers: 2.');
    type(/^Reason/, REASON);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('textbox', codeBox)).toBeTruthy();
  });

  it('reads the dates again when a save gets no answer', async () => {
    const sent = signedIn((call) =>
      call.name === 'admin_delete_holiday'
        ? { data: null, error: { message: 'Failed to fetch' }, status: 0 }
        : answer(call),
    );
    const dialog = await deleteDay();
    await dialog.findByRole('alert');
    await waitFor(() => expect(sent('admin_list_holidays')).toBe(2));
  });

  it('marks a closed campus in the form', async () => {
    signedIn((call) =>
      call.name === 'admin_list_campuses' ? ok([{ ...campus, active: false }]) : answer(call),
    );
    await screen.findByRole('option', { name: 'CST Mar Roukoz (closed)' });
    fireEvent.click(screen.getByRole('button', { name: 'Add a date' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('option', { name: 'CST Mar Roukoz (closed)' })).toBeTruthy();
  });
});
