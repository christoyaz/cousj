// C12's fuel tab (design 06 §9.12, x3-pricing-impact §2.2): the fuel price in use, how the hourly read is doing, a
// held table with Approve and Reject (each with a reason), and the past weeks, read only. A table is applied whole, so
// one row's id decides it. The server decides again who may read or write (an admin with MFA) and checks every rule.
import {
  adminDecideFuelPrice,
  adminListFuelPrices,
  type FuelPrices,
  type FuelRow,
} from '@cousj/api-client';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { unwrap } from '../../api/read-failure';
import { DateTime } from '../../components/DateTime';
import { DialogRefusal, isSignInRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { StatusBadge, type StatusTone } from '../../components/StatusBadge';
import { Button } from '../../components/ui/Button';

const CALL_LIMIT_MS = 20_000;
const GRADES = ['ron95', 'ron98', 'diesel'] as const;
const NOTES = [
  'single_source',
  'no_decision_number',
  'delta_gt_5pct',
  'diesel_gt_25pct',
  'jump_over_bound',
] as const;
const STATUSES = ['approved', 'rejected', 'superseded'] as const;

/** A value this build knows, or undefined: a newer server's code is worded generically, never shown raw. */
const known = <T extends string>(list: readonly T[], value: string) =>
  list.find((item) => item === value);

type Decision = 'approve' | 'reject';
type Target = { decision: Decision; id: number; date: string };

class CallFailed extends Error {}

const codeOf = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'unknown';

/** A calendar date, not an instant: read and written as UTC, so no time zone moves it. */
const day = (date: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));

const lbp = (amount: number) => `${new Intl.NumberFormat('en-US').format(amount)} L.L.`;
const percent = (value: number | null) =>
  value === null ? '' : `${value > 0 ? '+' : ''}${String(value)}%`;

export function FuelPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [target, setTarget] = useState<Target | null>(null);
  const inFlight = useRef(false);

  const query = useInfiniteQuery({
    queryKey: ['fuel'],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) =>
      unwrap(
        await adminListFuelPrices(client, pageParam === null ? {} : { before: pageParam }, signal),
      ),
    getNextPageParam: (page: FuelPrices) => page.next_before,
  });

  // Released as soon as the write is answered, and never held by the read that follows: that read may take long, and
  // another table can be decided meanwhile.
  const release = () => {
    inFlight.current = false;
  };
  const save = useMutation({
    mutationFn: async ({ decision, id, reason }: Target & { reason: string }) => {
      const result = await adminDecideFuelPrice(
        client,
        { fuelPriceId: id, reason, decision },
        AbortSignal.timeout(CALL_LIMIT_MS),
      );
      if (result.error !== null) throw new CallFailed(result.error.code);
      return result.data;
    },
    onSuccess: () => {
      release();
      setTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['fuel'] });
    },
    onError: (error) => {
      release();
      // Refused for the sign-in: nothing was written, and a read refused the same way would drop the list and the
      // dialog with it.
      if (isSignInRefusal(error.message)) return;
      // Whatever else was refused, the table may have changed under this admin: read it again.
      void queryClient.invalidateQueries({ queryKey: ['fuel'] });
    },
  });

  const open = (next: Target) => {
    save.reset();
    setTarget(next);
  };
  const confirm = (result: ReasonResult) => {
    if (inFlight.current || target === null) return;
    inFlight.current = true;
    save.mutate({ ...target, reason: result.reason });
  };

  const first = query.data?.pages[0];
  const heading = <h1 className="text-2xl font-semibold">{t('console.fuel.title')}</h1>;
  if (first === undefined) {
    return (
      <div className="grid gap-4">
        {heading}
        {query.isError ? (
          <ErrorMessage code={codeOf(query.error)} reference={reference} />
        ) : (
          <p role="status">{t('console.fuel.loading')}</p>
        )}
      </div>
    );
  }

  const rows = query.data?.pages.flatMap((page) => page.rows) ?? [];
  const inUse = GRADES.map((grade) =>
    rows.find((row) => row.grade === grade && row.status === 'approved'),
  ).filter((row) => row !== undefined);
  const heldDates = [...new Set(first.held.map((row) => row.effective_on))];

  return (
    <div className="grid grid-cols-1 gap-6">
      {heading}
      {query.isError ? <ErrorMessage code={codeOf(query.error)} reference={reference} /> : null}
      <Health page={first} />

      <section aria-labelledby="fuel-in-use" className="grid gap-2">
        <h2 id="fuel-in-use" className="text-lg font-semibold">
          {t('console.fuel.inUse')}
        </h2>
        {inUse.length === 0 && !query.hasNextPage ? <p>{t('console.fuel.none')}</p> : null}
        <dl className="flex flex-wrap gap-6">
          {inUse.map((row) => (
            <div key={row.id}>
              <dt className="text-sm text-muted-foreground">
                <Grade value={row.grade} />
              </dt>
              <dd className="text-xl font-semibold">{lbp(row.price_lbp_per_20l)}</dd>
              <dd className="text-sm text-muted-foreground">{day(row.effective_on)}</dd>
            </div>
          ))}
        </dl>
        {inUse.length < GRADES.length && query.hasNextPage ? (
          // Older weeks not loaded yet may hold the price in use.
          <p>{t('console.fuel.olderOnly')}</p>
        ) : null}
      </section>

      {heldDates.map((date) => {
        const table = first.held.filter((row) => row.effective_on === date);
        const id = table[0]?.id ?? 0;
        return (
          <section
            key={date}
            className="grid grid-cols-1 gap-2 rounded-md border border-warning p-4"
          >
            <FuelTable
              caption={t('console.fuel.held.caption', { date: day(date) })}
              rows={table}
              history={false}
            />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => open({ decision: 'approve', id, date })}>
                {t('console.fuel.held.approve', { date: day(date) })}
              </Button>
              <Button variant="outline" onClick={() => open({ decision: 'reject', id, date })}>
                {t('console.fuel.held.reject', { date: day(date) })}
              </Button>
            </div>
          </section>
        );
      })}

      <section className="grid grid-cols-1 gap-2">
        {rows.length === 0 ? (
          <p>{t('console.fuel.none')}</p>
        ) : (
          <FuelTable caption={t('console.fuel.history.caption')} rows={rows} history />
        )}
        {query.hasNextPage ? (
          <Button
            className="justify-self-start"
            variant="outline"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {t('console.fuel.history.older')}
          </Button>
        ) : null}
      </section>

      <ReasonDialog
        open={target !== null}
        onOpenChange={(next) => {
          if (!next) setTarget(null);
        }}
        title={
          target === null
            ? ''
            : t(`console.fuel.${target.decision}.title`, { date: day(target.date) })
        }
        confirmLabel={
          target?.decision === 'reject'
            ? t('console.fuel.reject.confirm')
            : t('console.fuel.approve.confirm')
        }
        templates={target?.decision === 'approve' ? [t('console.fuel.approve.template')] : []}
        pending={save.isPending}
        consequence={
          <div className="grid gap-1">
            {target === null ? null : <p>{t(`console.fuel.${target.decision}.summary`)}</p>}
            {save.error === null ? null : (
              <DialogRefusal
                code={save.error instanceof CallFailed ? save.error.message : 'unknown'}
                reference={reference}
              />
            )}
          </div>
        }
        onConfirm={confirm}
      />
    </div>
  );
}

/** How things stand: a held table and the last read are separate facts, and both are said. */
function Health({ page }: { page: FuelPrices }) {
  const { t } = useTranslation();
  const { health } = page;
  const failedAt =
    health.last_failure_at !== null &&
    (health.last_good_at === null ||
      Date.parse(health.last_failure_at) > Date.parse(health.last_good_at))
      ? health.last_failure_at
      : null;
  const badges: { tone: StatusTone; label: string }[] = [];
  if (page.held.length > 0) badges.push({ tone: 'warning', label: t('console.fuel.health.held') });
  if (failedAt !== null) {
    badges.push({ tone: 'error', label: t('console.fuel.health.failed') });
  }
  if (health.stale) {
    badges.push({ tone: 'warning', label: t('console.fuel.health.stale') });
  }
  if (badges.length === 0) {
    badges.push({ tone: 'success', label: t('console.fuel.health.upToDate') });
  }
  return (
    <p className="flex flex-wrap items-center gap-2">
      {badges.map((badge) => (
        <StatusBadge key={badge.label} tone={badge.tone} label={badge.label} />
      ))}
      {failedAt === null ? null : <DateTime at={failedAt} />}
    </p>
  );
}

function Grade({ value }: { value: string }) {
  const { t } = useTranslation();
  const grade = known(GRADES, value);
  return t(grade === undefined ? 'console.fuel.unknown' : `console.fuel.grade.${grade}`);
}

function FuelTable({
  caption,
  rows,
  history,
}: {
  caption: string;
  rows: FuelRow[];
  history: boolean;
}) {
  const { t } = useTranslation();
  const noteText = (value: string) => {
    const note = known(NOTES, value);
    return t(note === undefined ? 'console.fuel.note.other' : `console.fuel.note.${note}`);
  };
  const statusText = (value: string) => {
    const status = known(STATUSES, value);
    return t(status === undefined ? 'console.fuel.unknown' : `console.fuel.status.${status}`);
  };
  const sourceText = (value: string) => {
    const source = known(['admin', 'ipt'] as const, value);
    return t(source === undefined ? 'console.fuel.unknown' : `console.fuel.source.${source}`);
  };
  const columns = [
    'date',
    'grade',
    'amount',
    'change',
    'source',
    ...(history ? (['status', 'decided'] as const) : (['notes'] as const)),
  ] as const;
  return (
    <div className="overflow-x-auto">
      <table className="w-full max-w-5xl border-collapse text-start">
        <caption className="text-start text-lg font-semibold">{caption}</caption>
        <thead>
          <tr className="border-b border-border">
            {columns.map((column) => (
              <th key={column} scope="col" className="p-2 text-start">
                {t(`console.fuel.col.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-border align-top">
              <th scope="row" className="p-2 text-start font-medium">
                {day(row.effective_on)}
              </th>
              <td className="p-2">
                <Grade value={row.grade} />
              </td>
              <td className="p-2">{lbp(row.price_lbp_per_20l)}</td>
              <td className="p-2">{percent(row.change_pct)}</td>
              <td className="p-2">
                {row.source_url.startsWith('https://') ? (
                  <a
                    className="inline-flex min-h-12 items-center text-primary underline"
                    href={row.source_url}
                    rel="noreferrer noopener"
                    target="_blank"
                  >
                    {sourceText(row.source)}
                  </a>
                ) : (
                  row.source_url
                )}
              </td>
              {history ? (
                <>
                  <td className="p-2">{statusText(row.status)}</td>
                  <td className="grid p-2">
                    {row.decided_by_name === null ? null : <span>{row.decided_by_name}</span>}
                    {row.decided_at === null ? null : <DateTime at={row.decided_at} />}
                    {row.reason === null ? null : (
                      <span className="text-muted-foreground">{row.reason}</span>
                    )}
                  </td>
                </>
              ) : (
                <td className="p-2">{row.notes.map(noteText).join(', ')}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
