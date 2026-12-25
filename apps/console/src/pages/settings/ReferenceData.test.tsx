// The reference data group of C10 (design 06 §9.9, §10): the faculty list and the legal text versions, admin only.
// Queried by role and name (09 §4.10); the server's answers are faked at the client. Fictitious data.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  asStaff,
  fakeClient,
  ok,
  refused,
  renderPage,
  type Answer,
  type Call,
} from '../reports/testing';
import { ReferenceData } from './ReferenceData';

const faculty = {
  code: 'MXFAC',
  name: 'Test faculty',
  kind: 'faculty',
  campus_id: null,
  active: true,
  sort: 2,
};
const versions = [
  {
    kind: 'charter',
    version: 'charter@v1',
    title: 'Test charter',
    requires_reacceptance: true,
    published_at: '2026-12-23T10:00:00+00:00',
  },
];
const reads = (call: Call): Answer =>
  call.name === 'admin_list_faculties' ? ok([faculty]) : ok(versions);

function setup(answer: (call: Call) => Answer = reads, roles = ['admin']) {
  const { client, calls } = fakeClient(asStaff(roles, answer));
  renderPage(client, [{ path: '/', element: <ReferenceData /> }], '/');
  return { calls };
}
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
const sent = (calls: Call[], name: string) => calls.filter((call) => call.name === name);

afterEach(cleanup);

describe('ReferenceData', () => {
  it('shows nothing to a moderator and reads nothing', async () => {
    const { calls } = setup(reads, ['moderator']);
    await waitFor(() => expect(sent(calls, 'admin_whoami')).toHaveLength(1));
    expect(screen.queryByRole('heading')).toBeNull();
    expect(sent(calls, 'admin_list_faculties')).toHaveLength(0);
  });

  it('lists the faculties and the legal versions', async () => {
    setup();
    expect(await screen.findByRole('cell', { name: 'Test faculty' })).toBeTruthy();
    expect(await screen.findByRole('cell', { name: 'charter@v1' })).toBeTruthy();
  });

  it('saves only what changed of a faculty, under a reason', async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_upsert_faculty' ? ok({ ...faculty, active: false }) : reads(call),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Edit MXFAC' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Offered to members' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save faculty' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'Closed for this test' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save faculty' }));
    await waitFor(() => expect(sent(calls, 'admin_upsert_faculty')).toHaveLength(1));
    expect(sent(calls, 'admin_upsert_faculty')[0]?.args).toEqual({
      p_faculty: { code: 'MXFAC', active: false },
      p_reason: 'Closed for this test',
    });
  });

  it('warns that a charter closes the console to the admin, and publishes after the word', async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_publish_legal_document'
        ? ok({ ...versions[0], version: 'charter@v2' })
        : reads(call),
    );
    await screen.findByRole('cell', { name: 'charter@v1' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Text' }), {
      target: { value: 'charter' },
    });
    type('Version', 'charter@v2');
    type('Title', 'Test charter two');
    type(/Text in Markdown/, 'A fictitious text.');
    fireEvent.click(screen.getByRole('button', { name: 'Publish…' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/including you/)).toBeTruthy();
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
      target: { value: 'A new test charter' },
    });
    const confirm = within(dialog).getByRole('button', { name: 'Publish' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByRole('textbox', { name: /PUBLISH/ }), {
      target: { value: 'PUBLISH' },
    });
    fireEvent.click(confirm);
    await waitFor(() => expect(sent(calls, 'admin_publish_legal_document')).toHaveLength(1));
    expect(await screen.findByRole('status')).toBeTruthy();
  });

  it('says why a version was refused', async () => {
    setup((call) =>
      call.name === 'admin_publish_legal_document'
        ? {
            ...refused('invalid_input', 400),
            error: {
              code: 'PT400',
              message: 'invalid_input',
              details: JSON.stringify({ field: 'version', rule: 'duplicate' }),
              hint: 'errors.invalid_input',
            },
          }
        : reads(call),
    );
    await screen.findByRole('cell', { name: 'charter@v1' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Text' }), {
      target: { value: 'licences' },
    });
    type('Version', 'licences@v1');
    type('Title', 'Licences');
    type(/Text in Markdown/, 'A fictitious text.');
    fireEvent.click(screen.getByRole('button', { name: 'Publish…' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText(/including you/)).toBeNull();
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
      target: { value: 'Publishing again' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('That version is already published.')).toBeTruthy();
  });

  it('says a text marked as a draft is not published', async () => {
    setup((call) =>
      call.name === 'admin_publish_legal_document'
        ? {
            ...refused('invalid_input', 400),
            error: {
              code: 'PT400',
              message: 'invalid_input',
              details: JSON.stringify({ field: 'body_md', rule: 'draft' }),
              hint: 'errors.invalid_input',
            },
          }
        : reads(call),
    );
    await screen.findByRole('cell', { name: 'charter@v1' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Text' }), {
      target: { value: 'licences' },
    });
    type('Version', 'licences@v1');
    type('Title', 'Licences');
    type(/Text in Markdown/, 'A fictitious text.');
    fireEvent.click(screen.getByRole('button', { name: 'Publish…' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText(/including you/)).toBeNull();
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
      target: { value: 'Publishing again' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('This text is still marked as a draft.')).toBeTruthy();
  });
});

describe('ReferenceData, review round 1', () => {
  it('never adds over a faculty that exists', async () => {
    setup();
    await screen.findByRole('cell', { name: 'Test faculty' });
    fireEvent.click(screen.getByRole('button', { name: 'Add a faculty' }));
    type('Code', 'MXFAC');
    type('Name', 'Other name');
    expect(screen.getByRole('alert').textContent).toBe('That code is already in the list.');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save faculty' }).disabled).toBe(
      true,
    );
  });

  it('says why a list could not be read', async () => {
    setup((call) =>
      call.name === 'admin_list_faculties' ? refused('forbidden', 403) : reads(call),
    );
    expect((await screen.findByRole('alert')).textContent).not.toMatch(/went wrong/i);
  });

  it('trims a name, and says a faculty was saved', async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_upsert_faculty' ? ok(faculty) : reads(call),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Edit MXFAC' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Edit MXFAC' }).disabled).toBe(
      true,
    );
    type('Name', 'New name ');
    fireEvent.click(screen.getByRole('button', { name: 'Save faculty' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'Renamed for this test' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save faculty' }));
    await waitFor(() => expect(sent(calls, 'admin_upsert_faculty')).toHaveLength(1));
    expect(sent(calls, 'admin_upsert_faculty')[0]?.args).toMatchObject({
      p_faculty: { code: 'MXFAC', name: 'New name' },
    });
    expect((await screen.findByRole('status')).textContent).toBe('Faculty saved.');
  });
});

it('warns what a new live location notice does to drivers (B45)', async () => {
  setup();
  await screen.findByRole('cell', { name: 'Test faculty' });
  fireEvent.change(screen.getByRole('combobox', { name: 'Text' }), {
    target: { value: 'live_location_notice' },
  });
  expect(screen.getByText(/Drivers must accept a new live location notice/)).toBeTruthy();
});

async function publishLicences() {
  await screen.findByRole('cell', { name: 'charter@v1' });
  fireEvent.change(screen.getByRole('combobox', { name: 'Text' }), {
    target: { value: 'licences' },
  });
  type('Version', 'licences@v2');
  type('Title', 'Licences two');
  type(/Text in Markdown/, 'A fictitious text.');
  fireEvent.click(screen.getByRole('button', { name: 'Publish…' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), {
    target: { value: 'A new test text' },
  });
  return { dialog, confirm: within(dialog).getByRole('button', { name: 'Publish' }) };
}
const onPublish = (answer: () => Answer) => (call: Call) =>
  call.name === 'admin_publish_legal_document' ? answer() : reads(call);

describe('ReferenceData, review of the final head', () => {
  it('names what it publishes, and sends exactly that', async () => {
    const { calls } = setup(onPublish(() => ok({ ...versions[0], version: 'licences@v2' })));
    const { dialog, confirm } = await publishLicences();
    expect(within(dialog).getByText(/licences@v2, Licences two/)).toBeTruthy();
    fireEvent.click(confirm);
    await waitFor(() => expect(sent(calls, 'admin_publish_legal_document')).toHaveLength(1));
    expect(sent(calls, 'admin_publish_legal_document')[0]?.args).toEqual({
      p_kind: 'licences',
      p_version: 'licences@v2',
      p_title: 'Licences two',
      p_body_md: 'A fictitious text.',
      p_reason: 'A new test text',
    });
  });

  it('keeps the dialog and the text when the sign-in is refused', async () => {
    setup(onPublish(() => refused('reauth_required', 403)));
    const { dialog, confirm } = await publishLicences();
    fireEvent.click(confirm);
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBe(dialog);
  });

  it('sends one publish for two clicks', async () => {
    const { calls } = setup(onPublish(() => ok({ ...versions[0], version: 'licences@v2' })));
    const { confirm } = await publishLicences();
    act(() => {
      confirm.click();
      confirm.click();
    });
    const done = await screen.findByText(/Published\./);
    await waitFor(() => expect(document.activeElement).toBe(done));
    expect(sent(calls, 'admin_publish_legal_document')).toHaveLength(1);
  });

  it('says a publish with no answer may have landed, and reads the versions again', async () => {
    const { calls } = setup(onPublish(() => refused('network', 0)));
    const { dialog, confirm } = await publishLicences();
    fireEvent.click(confirm);
    expect(await screen.findByText(/may have been published/)).toBeTruthy();
    await waitFor(() => expect(sent(calls, 'admin_list_legal_documents')).toHaveLength(2));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText(/may have been published/)).toBeTruthy();
  });

  it('keeps the rows when a later read fails', async () => {
    let lists = 0;
    setup((call) => {
      if (call.name === 'admin_publish_legal_document') return refused('network', 0);
      if (call.name === 'admin_list_legal_documents' && ++lists > 1) return refused('network', 0);
      return reads(call);
    });
    const { confirm } = await publishLicences();
    fireEvent.click(confirm);
    await waitFor(() => expect(lists).toBeGreaterThan(1));
    await act(() => new Promise((done) => setTimeout(done, 1500)));
    expect(screen.getByRole('cell', { name: 'charter@v1', hidden: true })).toBeTruthy();
  });

  it('adds a faculty, focuses the line that says so, and forgets a refusal on cancel', async () => {
    let fail = true;
    const { calls } = setup((call) =>
      call.name === 'admin_upsert_faculty'
        ? fail
          ? refused('forbidden', 403)
          : ok(faculty)
        : reads(call),
    );
    await screen.findByRole('cell', { name: 'Test faculty' });
    const save = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add a faculty' }));
      type('Code', 'MXNEW');
      type('Name', 'New faculty');
      fireEvent.click(screen.getByRole('button', { name: 'Save faculty' }));
      const dialog = await screen.findByRole('dialog');
      fireEvent.change(within(dialog).getByRole('textbox'), {
        target: { value: 'Added for this test' },
      });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save faculty' }));
      return dialog;
    };
    const dialog = await save();
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    // Asked again after a correction, the dialog opens clean.
    fireEvent.click(screen.getByRole('button', { name: 'Save faculty' }));
    const again = await screen.findByRole('dialog');
    expect(within(again).queryByRole('alert')).toBeNull();
    fireEvent.click(within(again).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alert')).toBeNull();
    fail = false;
    await save();
    const done = await screen.findByText('Faculty saved.');
    await waitFor(() => expect(document.activeElement).toBe(done));
    expect(sent(calls, 'admin_upsert_faculty')[1]?.args).toMatchObject({
      p_faculty: { code: 'MXNEW', name: 'New faculty', kind: 'faculty', active: true, sort: 0 },
    });
  });
});
