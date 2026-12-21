// VersionedSettingsForm (design 06 §8.2, §9.9, §11): the registry's keys by group, edited together: only the changed
// keys go out, each with the version it was read at, after one list of old → new values inside the reason dialog. A
// value outside its bounds holds the review back and says the bound; a key the registry keeps read-only is disabled;
// without `canEdit` the values are plain text. Queried by role and name (09 §4.10).
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { JsonValue, SettingRow } from '@cousj/schemas';
import type { SettingChange } from '@cousj/api-client';
import { consoleI18n } from '../i18n';
import type { ReasonResult } from './ReasonDialog';
import { VersionedSettingsForm, type VersionedSettingsFormProps } from './VersionedSettingsForm';

afterEach(cleanup);

const AT = '2026-12-18T08:00:00+00:00';
const row = (
  key: string,
  value: JsonValue,
  value_schema: SettingRow['value_schema'],
  group: string,
  extra: Partial<SettingRow> = {},
): SettingRow => ({
  key,
  value,
  value_schema,
  editable: true,
  group,
  phase: 'Core',
  description_key: null,
  version: 3,
  updated_at: AT,
  reason: null,
  ...extra,
});
const ROWS: SettingRow[] = [
  row(
    'cancel.passenger_late_before',
    2,
    { type: 'integer', unit: 'hours', minimum: 0, maximum: 8760 },
    'cancel',
  ),
  row('cancel.driver_reason_max_chars', 140, { type: 'integer', minimum: 1 }, 'cancel', {
    editable: false,
  }),
  row('moderation.ban_requires_admin', true, { type: 'boolean' }, 'moderation'),
  row(
    'auth.provider',
    'keycloak',
    { type: 'string', enum: ['keycloak', 'azure'] },
    'public_config',
  ),
  row('support.hours', ['mon', 'tue'], { type: 'array' }, 'support'),
];

function setup(props: Partial<VersionedSettingsFormProps> = {}) {
  const onSave = vi.fn<(changes: SettingChange[], result: ReasonResult) => void>();
  const ui = (rows: SettingRow[], more: Partial<VersionedSettingsFormProps> = {}) => (
    <I18nextProvider i18n={consoleI18n}>
      <VersionedSettingsForm
        rows={rows}
        canEdit
        pending={false}
        onSave={onSave}
        {...props}
        {...more}
      />
    </I18nextProvider>
  );
  const view = render(ui(ROWS));
  return { onSave, show: (rows: SettingRow[]) => view.rerender(ui(rows)) };
}
const FAILURE = 'Another admin saved first.';
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const review = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Review changes' });

describe('VersionedSettingsForm', () => {
  it('shows one labelled field per key under its group, with its unit', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Cancellations' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Moderation' })).toBeTruthy();
    const hours = screen.getByRole<HTMLInputElement>('spinbutton', {
      name: /cancel\.passenger_late_before/,
    });
    expect(hours.value).toBe('2');
    expect(screen.getByText('hours · Core')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /moderation\.ban_requires_admin/ })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: /auth\.provider/ })).toBeTruthy();
  });

  it('edits a list key as JSON text', () => {
    setup();
    const list = screen.getByRole<HTMLTextAreaElement>('textbox', { name: /support\.hours/ });
    expect(JSON.parse(list.value)).toEqual(['mon', 'tue']);
    type(list, '[oops');
    expect(screen.getByText('This is not valid JSON.')).toBeTruthy();
    expect(review().disabled).toBe(true);
  });

  it('shows a key the registry keeps read-only as disabled', () => {
    setup();
    const locked = screen.getByRole<HTMLInputElement>('spinbutton', {
      name: /cancel\.driver_reason_max_chars/,
    });
    expect(locked.disabled).toBe(true);
  });

  it('holds the review back until a value changes, and blocks one outside its bounds', () => {
    setup();
    const field = screen.getByRole('spinbutton', { name: /cancel\.passenger_late_before/ });
    expect(review().disabled).toBe(true);
    type(field, '9000');
    expect(screen.getByText('At most 8760.')).toBeTruthy();
    expect(review().disabled).toBe(true);
    type(field, '-1');
    expect(screen.getByText('At least 0.')).toBeTruthy();
    type(field, '2');
    expect(review().disabled).toBe(true);
  });

  it('sends the changed keys only, each with its read version, after the diff and a reason', () => {
    const { onSave } = setup();
    fireEvent.click(screen.getByRole('checkbox', { name: /moderation\.ban_requires_admin/ }));
    type(screen.getByRole('combobox', { name: /auth\.provider/ }), 'azure');
    fireEvent.click(review());
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('true → false')).toBeTruthy();
    expect(within(dialog).getByText('"keycloak" → "azure"')).toBeTruthy();
    expect(within(dialog).queryByText(/cancel\.passenger_late_before/)).toBeNull();
    type(within(dialog).getByRole('textbox'), 'Open the real sign-in page');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save settings' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    const [changes, result] = onSave.mock.calls[0] ?? [];
    expect(changes).toEqual([
      { key: 'moderation.ban_requires_admin', value: false, expected_version: 3 },
      { key: 'auth.provider', value: 'azure', expected_version: 3 },
    ]);
    expect(result?.reason).toBe('Open the real sign-in page');
  });

  it('shows a refused save inside the dialog', () => {
    setup({ failure: <p>{FAILURE}</p> });
    fireEvent.click(screen.getByRole('checkbox', { name: /moderation\.ban_requires_admin/ }));
    fireEvent.click(review());
    expect(within(screen.getByRole('dialog')).getByText(FAILURE)).toBeTruthy();
  });

  it('gives a reader the values as text and nothing to edit or save', () => {
    setup({ canEdit: false });
    expect(screen.getByText('cancel.passenger_late_before')).toBeTruthy();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Review changes' })).toBeNull();
    expect(
      screen.getByText('You can read these settings. Only admins can change them.'),
    ).toBeTruthy();
  });

  it('drops a draft whose key was saved by someone else, so the old version is never sent', () => {
    const { onSave, show } = setup();
    type(screen.getByRole('spinbutton', { name: /cancel\.passenger_late_before/ }), '5');
    expect(review().disabled).toBe(false);
    show(
      ROWS.map((r) =>
        r.key === 'cancel.passenger_late_before' ? { ...r, value: 4, version: 4 } : r,
      ),
    );
    const field = screen.getByRole<HTMLInputElement>('spinbutton', {
      name: /cancel\.passenger_late_before/,
    });
    expect(field.value).toBe('4');
    expect(review().disabled).toBe(true);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('closes the dialog once the saved values come back, so nothing empty can be confirmed', () => {
    const { show } = setup();
    fireEvent.click(screen.getByRole('checkbox', { name: /moderation\.ban_requires_admin/ }));
    fireEvent.click(review());
    expect(screen.getByRole('dialog')).toBeTruthy();
    show(
      ROWS.map((r) =>
        r.key === 'moderation.ban_requires_admin' ? { ...r, value: false, version: 4 } : r,
      ),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(review().disabled).toBe(true);
  });

  it('counts an object typed in another key order as unchanged', () => {
    setup({
      rows: [row('trip.window', { a: 1, b: 2 }, { type: 'object' }, 'trip')],
    });
    type(screen.getByRole('textbox', { name: /trip\.window/ }), '{"b":2,"a":1}');
    expect(review().disabled).toBe(true);
  });

  it('makes the whole switch row one touch target and links the bound to the field', () => {
    setup();
    const box = screen.getByRole('checkbox', { name: /moderation\.ban_requires_admin/ });
    expect(box.closest('label')?.className).toMatch(/min-h-12/);
    const field = screen.getByRole('spinbutton', { name: /cancel\.passenger_late_before/ });
    type(field, '9000');
    const describedBy = field.getAttribute('aria-describedby') ?? '';
    const text = describedBy
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ');
    expect(text).toContain('At most 8760.');
  });
});
