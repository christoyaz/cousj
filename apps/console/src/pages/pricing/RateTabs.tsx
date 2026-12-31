// C12's Electricity and Exchange rate tabs (design 06 §9.12): the history, and one form that records a month's price
// or a day's rate with its source and a reason. An entry is in force at once and replaces the one of the same month
// and tier, or the same day. The server checks every value and who may call.
import {
  adminListElectricityPrices,
  adminListFxRates,
  adminSetElectricityPrice,
  adminSetFxRate,
  type ElectricityEntry,
  type ElectricityPrices,
  type FxRates,
  type RpcResult,
} from '@cousj/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { unwrap } from '../../api/read-failure';
import { DialogRefusal, isSignInRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog } from '../../components/ReasonDialog';
import { StatusBadge } from '../../components/StatusBadge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Field';
import { day, lbp, month } from './format';
import { CARD, SELECT } from '../look';

const CALL_LIMIT_MS = 20_000;
/** 06 §9.12: electricity warns after 45 days without a new month. */
const OLD_MONTH_MS = 45 * 86_400_000;
/** The shapes the form asks for; the server also refuses a month before 2020 or in the future. */
const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
const HTTPS = /^https:\/\/\S+$/;
/** A date input takes a year of five or six digits, which no later step can print. */
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The server's first day. It also refuses a day after today in Beirut, which a page left open cannot judge. */
const FIRST_DAY = '2020-01-01';
const TIERS = ['urban_below_700m', 'rural_above_700m'] as const;
const STATUSES = ['approved', 'rejected', 'superseded'] as const;

class CallFailed extends Error {}

const codeOf = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'unknown';

interface Row {
  id: number;
  status: string;
  source_url: string;
  decided_by_name: string | null;
  reason: string | null;
}

interface Field {
  key: string;
  label: string;
  type: 'text' | 'date' | 'number' | 'url';
  step?: string;
  min?: string | number;
  max?: string | number;
  pattern?: RegExp;
}

interface TabProps<T extends Row> {
  queryKey: string;
  caption: string;
  columns: { heading: string; cell: (row: T) => ReactNode }[];
  fields: Field[];
  submit: string;
  read: (signal: AbortSignal) => Promise<RpcResult<{ rows: T[] }>>;
  write: (
    values: Record<string, string>,
    reason: string,
    signal: AbortSignal,
  ) => Promise<RpcResult<unknown>>;
  /** A choice that always holds a value (the electricity tier). */
  choice?: { key: string; label: string; options: { value: string; label: string }[] };
  notice?: (rows: T[]) => ReactNode;
  /** The entry as it will be recorded, for the confirmation. */
  entry: (values: Record<string, string>) => string;
}

function RateTab<T extends Row>(props: TabProps<T>) {
  const { t } = useTranslation();
  const ids = useId();
  const queryClient = useQueryClient();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [values, setValues] = useState<Record<string, string>>(() =>
    props.choice ? { [props.choice.key]: props.choice.options[0]?.value ?? '' } : {},
  );
  const [asking, setAsking] = useState(false);
  const inFlight = useRef(false);
  const query = useQuery({
    queryKey: [props.queryKey],
    queryFn: async ({ signal }) => unwrap(await props.read(signal)),
  });
  const save = useMutation({
    mutationFn: async (reason: string) => {
      const result = await props.write(values, reason, AbortSignal.timeout(CALL_LIMIT_MS));
      if (result.error !== null) throw new CallFailed(result.error.code);
    },
    onSuccess: () => {
      inFlight.current = false;
      setAsking(false);
      // The tier stays for the next month; the entry itself cannot be sent twice.
      setValues((now) => (props.choice ? { [props.choice.key]: now[props.choice.key] ?? '' } : {}));
      void queryClient.invalidateQueries({ queryKey: [props.queryKey] });
    },
    onError: (error) => {
      inFlight.current = false;
      // A sign-in refusal wrote nothing, and a read refused the same way would drop the dialog with the list.
      if (isSignInRefusal(error.message)) return;
      void queryClient.invalidateQueries({ queryKey: [props.queryKey] });
    },
  });
  const set = (key: string, value: string) => setValues((now) => ({ ...now, [key]: value }));
  const complete = props.fields.every((field) => {
    const typed = values[field.key] ?? '';
    return typed !== '' && (field.pattern?.test(typed) ?? true);
  });
  const ask = (event: FormEvent) => {
    event.preventDefault();
    if (!complete) return;
    save.reset();
    setAsking(true);
  };

  const rows = query.data?.rows;
  const statusText = (value: string) => {
    const status = STATUSES.find((item) => item === value);
    return t(status === undefined ? 'console.fuel.unknown' : `console.fuel.status.${status}`);
  };
  return (
    <div className="grid grid-cols-1 gap-6">
      <h1 className="text-2xl font-semibold">{props.caption}</h1>
      {query.isError ? <ErrorMessage code={codeOf(query.error)} reference={reference} /> : null}
      {rows === undefined && !query.isError ? (
        <p role="status">{t('console.fuel.loading')}</p>
      ) : null}
      {rows === undefined ? null : (
        <>
          {props.notice?.(rows)}
          <form onSubmit={ask} className={`grid max-w-md gap-3 ${CARD}`}>
            {props.choice ? (
              <label className="grid gap-1">
                {props.choice.label}
                <select
                  className={SELECT}
                  value={values[props.choice.key]}
                  onChange={(event) => set(props.choice?.key ?? '', event.target.value)}
                >
                  {props.choice.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {props.fields.map((field) => (
              <div key={field.key} className="grid gap-1">
                <label htmlFor={`${ids}-${field.key}`}>{field.label}</label>
                <Input
                  id={`${ids}-${field.key}`}
                  type={field.type}
                  step={field.step}
                  min={field.min}
                  max={field.max}
                  value={values[field.key] ?? ''}
                  onChange={(event) => set(field.key, event.target.value)}
                />
              </div>
            ))}
            {/* Never natively disabled: the dialog gives the focus back to it, and the entry has just been cleared. */}
            <Button
              type="submit"
              className="justify-self-start aria-disabled:opacity-50"
              aria-disabled={!complete}
            >
              {props.submit}
            </Button>
          </form>
          {save.isSuccess ? <p role="status">{t('console.pricing.recorded')}</p> : null}
          {rows.length === 0 ? (
            <p>{t('console.pricing.empty')}</p>
          ) : (
            <div
              role="region"
              aria-label={props.caption}
              tabIndex={0}
              className={`overflow-x-auto ${CARD}`}
            >
              <table className="w-full max-w-5xl border-collapse text-start">
                <caption className="sr-only">{props.caption}</caption>
                <thead>
                  <tr className="border-b border-border">
                    {[
                      ...props.columns.map((column) => column.heading),
                      t('console.fuel.col.source'),
                      t('console.fuel.col.status'),
                      t('console.fuel.col.decided'),
                    ].map((heading) => (
                      <th key={heading} scope="col" className="p-2 text-start">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-b border-border align-top">
                      {props.columns.map((column) => (
                        <td key={column.heading} className="p-2">
                          {column.cell(row)}
                        </td>
                      ))}
                      <td className="p-2 break-all">{row.source_url}</td>
                      <td className="p-2">{statusText(row.status)}</td>
                      <td className="p-2">
                        {row.decided_by_name}
                        <span className="block text-sm text-muted-foreground">{row.reason}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <ReasonDialog
        open={asking}
        onOpenChange={setAsking}
        title={props.submit}
        confirmLabel={t('console.pricing.confirm')}
        pending={save.isPending}
        consequence={
          <div className="grid gap-1">
            {asking ? <p className="font-medium">{props.entry(values)}</p> : null}
            <p>{t('console.pricing.summary')}</p>
            {save.error === null ? null : (
              <DialogRefusal
                code={save.error instanceof CallFailed ? save.error.message : 'unknown'}
                reference={reference}
              />
            )}
          </div>
        }
        onConfirm={({ reason }) => {
          if (inFlight.current) return;
          inFlight.current = true;
          save.mutate(reason);
        }}
      />
    </div>
  );
}

const value = (values: Record<string, string>, key: string) => values[key] ?? '';

const decimal = (amount: number) => new Intl.NumberFormat('en-US').format(amount);

export function ElectricityTab() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const tierText = (tier: string) => {
    if (tier === 'urban_below_700m') return t('console.pricing.tier.urban_below_700m');
    if (tier === 'rural_above_700m') return t('console.pricing.tier.rural_above_700m');
    return t('console.fuel.unknown');
  };
  // Fixed when the tab opens: a render reads no clock.
  const [openedAt] = useState(() => Date.now());
  return (
    <RateTab<ElectricityPrices['rows'][number]>
      queryKey="electricity"
      caption={t('console.pricing.electricity.caption')}
      submit={t('console.pricing.electricity.submit')}
      choice={{
        key: 'tier',
        label: t('console.pricing.electricity.tier'),
        options: TIERS.map((tier) => ({ value: tier, label: tierText(tier) })),
      }}
      fields={[
        // Text, not a month input: Firefox and Safari give that one no picker.
        {
          key: 'month',
          label: t('console.pricing.electricity.monthField'),
          type: 'text',
          pattern: MONTH,
        },
        {
          key: 'price',
          label: t('console.pricing.electricity.price'),
          type: 'number',
          min: 1000,
          max: 500_000,
        },
        { key: 'source', label: t('console.pricing.source'), type: 'url', pattern: HTTPS },
      ]}
      columns={[
        {
          heading: t('console.pricing.electricity.month'),
          cell: (row) => month(row.period_month),
        },
        { heading: t('console.pricing.electricity.tier'), cell: (row) => tierText(row.tier) },
        {
          heading: t('console.pricing.electricity.price'),
          cell: (row) => lbp(row.price_lbp_per_kwh),
        },
      ]}
      read={(signal) => adminListElectricityPrices(client, signal)}
      write={(values, reason, signal) =>
        adminSetElectricityPrice(
          client,
          {
            periodMonth: `${value(values, 'month')}-01`,
            tier: value(values, 'tier') as ElectricityEntry['tier'],
            priceLbpPerKwh: Number(values['price']),
            sourceUrl: value(values, 'source'),
            reason,
          },
          signal,
        )
      }
      entry={(values) =>
        t('console.pricing.electricity.entry', {
          tier: tierText(value(values, 'tier')),
          month: month(`${value(values, 'month')}-01`),
          amount: lbp(Number(values['price'])),
        })
      }
      notice={(rows) => (
        <ul className="grid gap-2">
          {TIERS.map((tier) => {
            // The seat price reads one altitude only, so each is judged on its own.
            const newest = rows
              .filter((row) => row.tier === tier && row.status === 'approved')
              .map((row) => row.period_month)
              .sort()
              .at(-1);
            const name = tierText(tier);
            return (
              <li key={tier} className="flex flex-wrap items-center gap-2">
                {newest === undefined ? (
                  <StatusBadge
                    tone="warning"
                    label={t('console.pricing.electricity.none', { tier: name })}
                  />
                ) : (
                  <>
                    <span>
                      {t('console.pricing.electricity.current', {
                        tier: name,
                        month: month(newest),
                      })}
                    </span>
                    {openedAt - Date.parse(`${newest}T00:00:00Z`) > OLD_MONTH_MS ? (
                      <StatusBadge
                        tone="warning"
                        label={t('console.pricing.electricity.old', { tier: name })}
                      />
                    ) : null}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    />
  );
}

export function FxTab() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  return (
    <RateTab<FxRates['rows'][number]>
      queryKey="fx"
      caption={t('console.pricing.fx.caption')}
      submit={t('console.pricing.fx.submit')}
      fields={[
        {
          key: 'day',
          label: t('console.pricing.fx.day'),
          type: 'date',
          min: FIRST_DAY,
          max: '9999-12-31',
          pattern: DAY,
        },
        {
          key: 'rate',
          label: t('console.pricing.fx.rate'),
          type: 'number',
          step: '0.01',
          min: 1000,
          max: 1_000_000,
        },
        { key: 'source', label: t('console.pricing.source'), type: 'url', pattern: HTTPS },
      ]}
      columns={[
        { heading: t('console.pricing.fx.day'), cell: (row) => day(row.effective_on) },
        {
          heading: t('console.pricing.fx.rate'),
          cell: (row) => decimal(row.rate_lbp_per_usd),
        },
      ]}
      entry={(values) =>
        t('console.pricing.fx.entry', {
          day: day(value(values, 'day')),
          rate: decimal(Number(values['rate'])),
        })
      }
      read={(signal) => adminListFxRates(client, signal)}
      write={(values, reason, signal) =>
        adminSetFxRate(
          client,
          {
            rate: Number(values['rate']),
            effectiveOn: value(values, 'day'),
            sourceUrl: value(values, 'source'),
            reason,
          },
          signal,
        )
      }
    />
  );
}
