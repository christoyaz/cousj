// C08 Calendar (design 06 §9.8): the holidays and closures of the academic year (from 1 September), grouped by month,
// narrowed by CampusFilter to one campus's own rows and the all-campus ones (admin_list_holidays; a read). An admin
// adds, edits and deletes dates that are not past: a dry run counts the trips of the day first, then the reason is
// given in the console's ReasonDialog, where booked trips are cancelled too only if the box is ticked (ticked for a
// new closure) and the words CANCEL DAY are typed. useStaff only decides which controls to offer; the server's
// require_staff and its rules decide every call.
import {
  adminDeleteHoliday,
  adminListCampuses,
  adminListHolidays,
  adminPreviewHoliday,
  adminUpsertHoliday,
  type HolidayRow,
  type HolidaySaved,
} from '@cousj/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { unwrap } from '../../api/read-failure';
import { useStaff } from '../../auth/useStaff';
import { CampusFilter } from '../../components/CampusFilter';
import { DialogRefusal, isSignInRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { draftOf, fieldsOf, HolidayForm, type Draft } from './HolidayForm';
import { Plus } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { CARD, CELL, HEAD_ROW, TABLE_CARD, TITLE_ROW } from '../look';

const CALL_LIMIT_MS = 20_000;
// Typed before booked trips are cancelled (06 §9.8); the same in every language, as the design writes it.
const CANCEL_WORD = 'CANCEL DAY';

class CallFailed extends Error {}

/** Today's date in Beirut as YYYY-MM-DD: the server refuses a day before it. */
const beirutToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Beirut' }).format(new Date());

/** The 1 September on or before `today`. */
function academicYearStart(today: string): string {
  const year = Number(today.slice(0, 4));
  return `${String(today.slice(5) >= '09-01' ? year : year - 1)}-09-01`;
}

const codeOf = (error: unknown): string =>
  error instanceof CallFailed
    ? error.message
    : typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string'
      ? error.code
      : 'unknown';

/** A calendar date, not an instant: read as UTC and written as UTC, so no time zone moves it. */
function formatDay(date: string, language: string, options: Intl.DateTimeFormatOptions): string {
  // Without the comma en-GB puts after a long form's weekday.
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, {
    ...options,
    timeZone: 'UTC',
  })
    .format(new Date(`${date}T00:00:00Z`))
    .replace(',', '');
}

type Editing = { row: HolidayRow | null; draft: Draft };
type Review = Editing & { counts: HolidaySaved; cancelBooked: boolean };

export function CalendarPage() {
  const { t, i18n } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const admin = useStaff()?.admin === true;
  const [campusId, setCampusId] = useState<string | null>(null);
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [editing, setEditing] = useState<Editing | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [removing, setRemoving] = useState<HolidayRow | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // True from the click to the answer: a mutation's own pending flag reaches the screen a tick later.
  const inFlight = useRef(false);
  const today = beirutToday();

  const query = useQuery({
    queryKey: ['holidays', campusId],
    queryFn: async ({ signal }) => unwrap(await adminListHolidays(client, campusId, signal)),
  });
  const campusQuery = useQuery({
    queryKey: ['campuses'],
    queryFn: async ({ signal }) => unwrap(await adminListCampuses(client, signal)),
  });
  const campuses = (campusQuery.data ?? []).map((campus) => ({
    id: campus.id,
    shortName: campus.short_name,
    active: campus.active,
    sort: campus.sort,
  }));

  // A write with no clear answer may still be stored: the dates are read again. A refusal for the sign-in wrote nothing,
  // and a read refused the same way would take the page from under the dialog.
  const readAgain = (error: unknown) => {
    if (!isSignInRefusal(codeOf(error))) {
      void queryClient.invalidateQueries({ queryKey: ['holidays'] });
    }
  };

  const preview = useMutation({
    mutationFn: async (input: Editing) => {
      const answer = await adminPreviewHoliday(
        client,
        { holiday: fieldsOf(input.draft, input.row) },
        AbortSignal.timeout(CALL_LIMIT_MS),
      );
      if (answer.error !== null) throw new CallFailed(answer.error.code);
      return answer.data;
    },
    onSuccess: (counts, input) => {
      setReview({
        ...input,
        counts,
        cancelBooked: input.row === null && input.draft.kind === 'closure',
      });
    },
    onError: (error) => {
      if (codeOf(error) === 'not_found') readAgain(error);
    },
  });

  const save = useMutation({
    mutationFn: async ({ target, result }: { target: Review; result: ReasonResult }) => {
      const answer = await adminUpsertHoliday(
        client,
        {
          holiday: fieldsOf(target.draft, target.row),
          cancelBooked: target.cancelBooked,
          reason: result.reason,
        },
        AbortSignal.timeout(CALL_LIMIT_MS),
      );
      if (answer.error !== null) throw new CallFailed(answer.error.code);
      return answer.data;
    },
    onSuccess: (saved) => {
      setDone(t('console.calendar.saved', { name: saved.name }));
      setReview(null);
      setEditing(null);
      // Not awaited, and released here, not per call: opening a form resets the mutation while the list is read again.
      void queryClient.invalidateQueries({ queryKey: ['holidays'] });
    },
    onError: readAgain,
    onSettled: () => {
      inFlight.current = false;
    },
  });

  const remove = useMutation({
    mutationFn: async ({ row, result }: { row: HolidayRow; result: ReasonResult }) => {
      const answer = await adminDeleteHoliday(
        client,
        { holidayId: row.id, reason: result.reason },
        AbortSignal.timeout(CALL_LIMIT_MS),
      );
      if (answer.error !== null) throw new CallFailed(answer.error.code);
      return row;
    },
    onSuccess: (row) => {
      setDone(t('console.calendar.deleted', { name: row.name }));
      setRemoving(null);
      void queryClient.invalidateQueries({ queryKey: ['holidays'] });
    },
    onError: readAgain,
    onSettled: () => {
      inFlight.current = false;
    },
  });

  // The review dialog takes the form's place, so neither can give the focus back by itself: the button that opened the
  // form gets it when both are gone (06 §8.3). After the dialog's own focus return, which finds its opener gone.
  const opener = useRef<HTMLElement | null>(null);
  const formShown = editing !== null || review !== null;
  const wasShown = useRef(false);
  useEffect(() => {
    const closed = wasShown.current && !formShown;
    wasShown.current = formShown;
    if (!closed) return;
    const timer = setTimeout(() => opener.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [formShown]);

  const open = (row: HolidayRow | null, from: HTMLElement) => {
    opener.current = from;
    preview.reset();
    save.reset();
    setDone(null);
    setEditing({ row, draft: draftOf(row) });
  };
  const readFailure = (error: unknown) =>
    error === null ? null : <ErrorMessage code={codeOf(error)} reference={reference} />;
  // On a calendar call, not_found is a date deleted elsewhere: the shared sentence speaks of a trip.
  const refusal = (error: unknown) => {
    if (error === null) return null;
    const code = codeOf(error);
    return code === 'not_found' ? (
      <p role="alert">{t('console.calendar.gone')}</p>
    ) : (
      <DialogRefusal code={code} reference={reference} />
    );
  };

  // An existing row with nothing changed is saved only to cancel the booked trips of its day.
  const unchanged =
    review !== null &&
    review.row !== null &&
    Object.keys(fieldsOf(review.draft, review.row)).length === 1 &&
    !review.cancelBooked;
  const reviewed =
    review === null
      ? ''
      : `${formatDay(review.draft.localDate, i18n.language, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${
          // The dry run's own answer: the campus list may be missing, and a campus must never read as every campus.
          review.counts.campus_short_name ?? t('console.campus.all')
        }`;

  const year = academicYearStart(today);
  const months = new Map<string, HolidayRow[]>();
  for (const row of query.data ?? []) {
    if (row.local_date < year) continue;
    const month = row.local_date.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), row]);
  }

  let body;
  if (query.data === undefined && query.isError) {
    body = null;
  } else if (query.data === undefined) {
    body = <p role="status">{t('console.calendar.loading')}</p>;
  } else if (months.size === 0) {
    body = <p>{t('console.calendar.empty')}</p>;
  } else {
    body = [...months].map(([month, rows]) => (
      <Month
        key={month}
        month={month}
        rows={rows}
        today={today}
        admin={admin}
        onEdit={open}
        onDelete={(row) => {
          remove.reset();
          setDone(null);
          setRemoving(row);
        }}
      />
    ));
  }

  return (
    <div className="grid gap-6">
      <div className={TITLE_ROW}>
        <h1 className="text-2xl font-semibold">{t('console.calendar.title')}</h1>
        {admin ? (
          <Button onClick={(event) => open(null, event.currentTarget)}>
            <Plus aria-hidden="true" className="size-4" />
            {t('console.calendar.add')}
          </Button>
        ) : null}
      </div>
      <CampusFilter campuses={campuses} value={campusId} onChange={setCampusId} />
      {done === null ? null : (
        <p role="status" className={CARD}>
          {done}
        </p>
      )}
      {/* A failed read is said above what was already read (07 §5.11). Without the campuses, only "All
          campuses" is offered, so that is said too. */}
      {readFailure(query.error)}
      {query.error === null ? readFailure(campusQuery.error) : null}
      {body}
      <HolidayForm
        open={editing !== null && review === null}
        onClose={() => setEditing(null)}
        row={editing?.row ?? null}
        draft={editing?.draft ?? draftOf(null)}
        onChange={(draft) => {
          preview.reset();
          setEditing((current) => (current === null ? null : { ...current, draft }));
        }}
        onReview={() => {
          if (editing !== null) preview.mutate(editing);
        }}
        campuses={campuses}
        today={today}
        pending={preview.isPending}
        refusal={refusal(preview.error)}
        campusFailure={readFailure(campusQuery.error)}
      />
      <ReasonDialog
        open={review !== null}
        onOpenChange={(next) => {
          if (!next) {
            setReview(null);
            save.reset();
          }
        }}
        title={t('console.calendar.confirm.title', { name: review?.draft.name.trim() ?? '' })}
        confirmLabel={t('console.calendar.confirm.save')}
        confirmWord={review?.cancelBooked === true ? CANCEL_WORD : undefined}
        destructive={review?.cancelBooked === true}
        pending={save.isPending}
        blocked={unchanged}
        consequence={
          review === null ? null : (
            <div className="grid gap-2">
              <p className="font-medium">{reviewed}</p>
              <p>
                {t('console.calendar.confirm.counts', {
                  trips: review.counts.existing_occurrences,
                  passengers: review.counts.booked_passengers,
                })}
              </p>
              <p>
                {review.cancelBooked
                  ? t('console.calendar.confirm.cancelAll')
                  : review.row === null
                    ? t('console.calendar.confirm.ask')
                    : t('console.calendar.confirm.textOnly')}
              </p>
              {!review.cancelBooked && review.row === null && review.draft.kind !== 'closure' ? (
                <p>{t('console.calendar.confirm.drivesOnHolidays')}</p>
              ) : null}
              {unchanged ? <p>{t('console.calendar.confirm.unchanged')}</p> : null}
              <label className="flex min-h-12 items-center gap-2">
                <input
                  type="checkbox"
                  checked={review.cancelBooked}
                  disabled={save.isPending}
                  onChange={(event) => setReview({ ...review, cancelBooked: event.target.checked })}
                />
                {t('console.calendar.confirm.box')}
              </label>
              {refusal(save.error)}
            </div>
          )
        }
        onConfirm={(result) => {
          if (inFlight.current || review === null) return;
          inFlight.current = true;
          save.mutate({ target: review, result });
        }}
      />
      <ReasonDialog
        open={removing !== null}
        onOpenChange={(next) => {
          if (!next) setRemoving(null);
        }}
        title={t('console.calendar.delete.title', { name: removing?.name ?? '' })}
        confirmLabel={t('console.calendar.delete.confirm')}
        destructive
        pending={remove.isPending}
        consequence={
          <div className="grid gap-2">
            <p>{t('console.calendar.delete.summary')}</p>
            {refusal(remove.error)}
          </div>
        }
        onConfirm={(result) => {
          if (inFlight.current || removing === null) return;
          inFlight.current = true;
          remove.mutate({ row: removing, result });
        }}
      />
    </div>
  );
}

function Month({
  month,
  rows,
  today,
  admin,
  onEdit,
  onDelete,
}: {
  month: string;
  rows: HolidayRow[];
  today: string;
  admin: boolean;
  onEdit: (row: HolidayRow, from: HTMLElement) => void;
  onDelete: (row: HolidayRow) => void;
}) {
  const { t, i18n } = useTranslation();
  const format = (date: string, options: Intl.DateTimeFormatOptions) =>
    formatDay(date, i18n.language, options);
  const title = format(`${month}-01`, { month: 'long', year: 'numeric' });
  return (
    <section className="grid gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className={TABLE_CARD}>
        <table className="w-full border-collapse text-start text-sm">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className={HEAD_ROW}>
              {(['date', 'name', 'kind', 'campus', 'status'] as const).map((column) => (
                <th key={column} scope="col" className={`${CELL} text-start`}>
                  {t(`console.calendar.col.${column}`)}
                </th>
              ))}
              {admin ? (
                <th scope="col" className={`${CELL} text-start`}>
                  {t('console.calendar.col.actions')}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-border align-top">
                <td className={`${CELL} whitespace-nowrap`}>
                  <time dateTime={row.local_date}>
                    {format(row.local_date, { weekday: 'short', day: 'numeric', month: 'short' })}
                  </time>
                </td>
                <th scope="row" className={`${CELL} text-start font-medium`}>
                  {row.name}
                  {row.note === null ? null : (
                    <p className="text-sm font-normal text-muted-foreground">{row.note}</p>
                  )}
                  {row.source_url === null || !/^https:\/\//.test(row.source_url) ? null : (
                    <a
                      className="block text-sm font-normal text-primary underline"
                      href={row.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t('console.calendar.source')}
                    </a>
                  )}
                </th>
                <td className={CELL}>
                  {t(`console.calendar.kind.${row.kind}`, {
                    defaultValue: t('console.calendar.kind.unknown'),
                  })}
                </td>
                <td className={CELL}>{row.campus_short_name ?? t('console.campus.all')}</td>
                <td className={`${CELL} whitespace-nowrap`}>
                  <StatusBadge
                    tone={row.confirmed ? 'neutral' : 'warning'}
                    label={
                      row.confirmed
                        ? t('console.calendar.confirmed')
                        : t('console.calendar.unconfirmed')
                    }
                  />
                </td>
                {admin ? (
                  <td className={CELL}>
                    {row.local_date < today ? null : (
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          aria-label={t('console.calendar.edit', { name: row.name })}
                          onClick={(event) => onEdit(row, event.currentTarget)}
                        >
                          {t('console.calendar.editShort')}
                        </Button>
                        <Button
                          variant="outline"
                          aria-label={t('console.calendar.delete.action', { name: row.name })}
                          onClick={() => onDelete(row)}
                        >
                          {t('console.calendar.delete.confirm')}
                        </Button>
                      </div>
                    )}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
