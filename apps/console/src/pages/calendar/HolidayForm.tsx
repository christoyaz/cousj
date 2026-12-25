// The fields of one calendar row (design 06 §9.8): the date and the campus are set when the row is new and fixed after
// it. "Review" sends the dry run; the reason and the saving follow in the page's ReasonDialog. The server checks every
// rule again.
import type { HolidayFields, HolidayKind, HolidayRow } from '@cousj/api-client';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '../../components/ui/Dialog';
import { Input, Textarea } from '../../components/ui/Field';
import { useReturnFocus } from '../../components/ui/useReturnFocus';

export const KINDS: readonly HolidayKind[] = ['public', 'usj', 'closure'];
const SELECT =
  'min-h-12 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring';

export interface Draft {
  localDate: string;
  campusId: string;
  name: string;
  kind: string;
  confirmed: boolean;
  sourceUrl: string;
  note: string;
}

export function draftOf(row: HolidayRow | null): Draft {
  return {
    localDate: row?.local_date ?? '',
    campusId: row?.campus_id ?? '',
    name: row?.name ?? '',
    kind: row?.kind ?? 'public',
    confirmed: row?.confirmed ?? true,
    sourceUrl: row?.source_url ?? '',
    note: row?.note ?? '',
  };
}

/** What admin_upsert_holiday takes: every field of a new row, only the changed ones of an existing row. */
export function fieldsOf(draft: Draft, row: HolidayRow | null): HolidayFields {
  const text = (value: string) => (value.trim() === '' ? null : value.trim());
  const values = {
    name: draft.name.trim(),
    kind: draft.kind as HolidayKind,
    confirmed: draft.confirmed,
    source_url: text(draft.sourceUrl),
    note: text(draft.note),
  };
  if (row === null) {
    return { local_date: draft.localDate, campus_id: text(draft.campusId), ...values };
  }
  const changed = Object.entries(values).filter(
    ([key, value]) => value !== row[key as keyof typeof values],
  );
  return { id: row.id, ...(Object.fromEntries(changed) as HolidayFields) };
}

export interface HolidayFormProps {
  open: boolean;
  onClose: () => void;
  /** The row being edited; null for a new one. */
  row: HolidayRow | null;
  draft: Draft;
  onChange: (draft: Draft) => void;
  onReview: () => void;
  campuses: readonly { id: string; shortName: string; active: boolean }[];
  today: string;
  pending: boolean;
  refusal: ReactNode;
  /** The campus list could not be read. */
  campusFailure: ReactNode;
}

export function HolidayForm(props: HolidayFormProps) {
  const returnFocus = useReturnFocus(props.open);
  return (
    <Dialog
      open={props.open}
      onOpenChange={(next) => {
        if (!next && !props.pending) props.onClose();
      }}
    >
      {props.open ? <Fields {...props} onCloseAutoFocus={returnFocus} /> : null}
    </Dialog>
  );
}

function Fields({
  row,
  draft,
  onChange,
  onReview,
  campuses,
  today,
  pending,
  refusal,
  campusFailure,
  onCloseAutoFocus,
}: HolidayFormProps & { onCloseAutoFocus: (event: Event) => void }) {
  const { t } = useTranslation();
  const [started] = useState(() => row !== null);
  const set = (part: Partial<Draft>) => onChange({ ...draft, ...part });
  // The server takes an https address only (06 R-6); said here, since its refusal does not name the field.
  const source = draft.sourceUrl.trim();
  const badSource = source !== '' && !/^https:\/\/\S+$/.test(source);
  const sourceHint = useId();
  const complete = draft.localDate !== '' && draft.name.trim().length >= 3 && !badSource;

  return (
    <DialogContent onCloseAutoFocus={onCloseAutoFocus} aria-describedby={undefined}>
      <DialogTitle>
        {started ? t('console.calendar.form.edit') : t('console.calendar.form.add')}
      </DialogTitle>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (complete && !pending) onReview();
        }}
      >
        {/* Locked while the dry run is out: the answer must be about what the form shows. */}
        <fieldset className="grid gap-4" disabled={pending}>
          <label className="grid gap-1 text-sm font-medium">
            {t('console.calendar.form.date')}
            <Input
              type="date"
              value={draft.localDate}
              min={today}
              disabled={started}
              onChange={(event) => set({ localDate: event.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            {t('console.calendar.form.campus')}
            <select
              className={SELECT}
              value={draft.campusId}
              disabled={started}
              onChange={(event) => set({ campusId: event.target.value })}
            >
              <option value="">{t('console.campus.all')}</option>
              {campuses.map((campus) => (
                <option key={campus.id} value={campus.id}>
                  {campus.active
                    ? campus.shortName
                    : t('console.campus.closed', { name: campus.shortName })}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            {t('console.calendar.form.name')}
            <Input
              value={draft.name}
              maxLength={120}
              autoComplete="off"
              onChange={(event) => set({ name: event.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            {t('console.calendar.form.kind')}
            <select
              className={SELECT}
              value={draft.kind}
              onChange={(event) => set({ kind: event.target.value })}
            >
              {KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`console.calendar.kind.${kind}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-h-12 items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={draft.confirmed}
              onChange={(event) => set({ confirmed: event.target.checked })}
            />
            {t('console.calendar.form.confirmed')}
          </label>
          <label className="grid gap-1 text-sm font-medium">
            {t('console.calendar.form.source')}
            <Input
              type="url"
              value={draft.sourceUrl}
              maxLength={500}
              autoComplete="off"
              aria-invalid={badSource}
              aria-describedby={badSource ? sourceHint : undefined}
              onChange={(event) => set({ sourceUrl: event.target.value })}
            />
          </label>
          {badSource ? (
            <p id={sourceHint} className="text-sm text-destructive">
              {t('console.calendar.form.sourceHttps')}
            </p>
          ) : null}
          <label className="grid gap-1 text-sm font-medium">
            {t('console.calendar.form.note')}
            <Textarea
              value={draft.note}
              maxLength={300}
              autoComplete="off"
              onChange={(event) => set({ note: event.target.value })}
            />
          </label>
        </fieldset>
        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="outline" disabled={pending}>
              {t('console.reason.cancel')}
            </Button>
          </DialogClose>
          <Button type="submit" disabled={!complete || pending}>
            {t('console.calendar.form.review')}
          </Button>
        </div>
      </form>
      {/* Outside the form: a refusal for an owed code brings its own form. */}
      {campusFailure}
      {refusal}
    </DialogContent>
  );
}
