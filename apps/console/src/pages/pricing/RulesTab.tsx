// C12's Cost-share rules tab (design 06 §9.12): a form filled from the version in force, and every version. A publish
// adds a version, sent with the number the form was filled from; the server checks every value and who may call. The
// preview calculator under the form tries it on a sample first.
import {
  adminGetPricingSettings,
  adminListFuelPrices,
  adminPublishPricingSettings,
  type PricingRules,
  type PricingRulesBody,
} from '@cousj/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { unwrap } from '../../api/read-failure';
import { DateTime } from '../../components/DateTime';
import { DialogRefusal, isSignInRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Field';
import { day, lbp } from './format';
import { Preview } from './Preview';
import { CARD, SELECT } from '../look';

const CALL_LIMIT_MS = 20_000;
const MAX_WINDOWS = 6;
/** The grade a held table must have: `pricing_settings.fuel_grade_default`, which this form does not change. */
const GRADE = 'ron95';
const DAYS = [1, 2, 3, 4, 5, 6, 7];
/** 1 January 2024 was a Monday. */
const dayName = (n: number) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2024, 0, n)),
  );

/** 06 §9.12's numbers and their bounds. */
const NUMBERS = [
  { key: 'driver_weight', min: 0, max: 1, step: 0.05 },
  { key: 'min_seat_minor', min: 50, max: 500, step: 1 },
  { key: 'peak_factor', min: 1, max: 1.5, step: 0.001 },
  { key: 'rw_factor_epa', min: 1, max: 2, step: 0.001 },
  { key: 'rw_factor_wltp', min: 1, max: 2, step: 0.001 },
  { key: 'rw_factor_nedc', min: 1, max: 2, step: 0.001 },
  { key: 'full_cost_usd_per_km', min: 0.05, max: 2, step: 0.0001 },
] as const;
type NumberKey = (typeof NUMBERS)[number]['key'];

type Window = PricingRules['current']['peak_windows'][number];
interface Form {
  numbers: Record<NumberKey, string>;
  rounding: string;
  source: string;
  frozen: string;
  windows: (Window & { id: number })[];
}

const formOf = (rules: PricingRules['current']): Form => ({
  numbers: Object.fromEntries(NUMBERS.map(({ key }) => [key, String(rules[key])])) as Record<
    NumberKey,
    string
  >,
  rounding: String(rules.rounding_step_minor),
  source: rules.full_cost_source,
  frozen: rules.frozen_fuel_price_id === null ? '' : String(rules.frozen_fuel_price_id),
  windows: rules.peak_windows.map((window, id) => ({
    ...window,
    days: [...window.days].sort((a, b) => a - b),
    id,
  })),
});

const bodyOf = (form: Form): PricingRulesBody => ({
  ...(Object.fromEntries(NUMBERS.map(({ key }) => [key, Number(form.numbers[key])])) as Record<
    NumberKey,
    number
  >),
  rounding_step_minor: Number(form.rounding),
  full_cost_source: form.source,
  frozen_fuel_price_id: form.frozen === '' ? null : Number(form.frozen),
  peak_windows: form.windows.map(({ days, start, end }) => ({ days, start, end })),
});

const overlap = (form: Form) =>
  form.windows.some((a, i) =>
    form.windows.some(
      (b, j) =>
        i < j && a.start < b.end && b.start < a.end && a.days.some((n) => b.days.includes(n)),
    ),
  );

const wholeWindow = (w: Window) =>
  w.days.length > 0 && w.start !== '' && w.end !== '' && w.start < w.end;

const complete = (form: Form) =>
  NUMBERS.every(({ key }) => form.numbers[key] !== '') &&
  form.source.trim() !== '' &&
  form.windows.every(wholeWindow) &&
  !overlap(form);

/** Within 06 §9.12's bounds; the server checks each step too. */
const inBounds = (form: Form) =>
  NUMBERS.every(({ key, min, max }) => {
    const value = Number(form.numbers[key]);
    return value >= min && value <= max;
  });

class CallFailed extends Error {}

const codeOf = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'unknown';

export function RulesTab() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const query = useQuery({
    queryKey: ['pricing-rules'],
    queryFn: async ({ signal }) => unwrap(await adminGetPricingSettings(client, signal)),
  });
  return (
    <div className="grid grid-cols-1 gap-6">
      <h1 className="text-2xl font-semibold">{t('console.pricing.rules.caption')}</h1>
      {query.isError ? <ErrorMessage code={codeOf(query.error)} reference={reference} /> : null}
      {query.data === undefined && !query.isError ? (
        <p role="status">{t('console.fuel.loading')}</p>
      ) : null}
      {query.data === undefined ? null : <Rules rules={query.data} />}
    </div>
  );
}

function Rules({ rules }: { rules: PricingRules }) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const ids = useId();
  const queryClient = useQueryClient();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  // Filled once: a newer version never replaces what is typed without being asked for.
  const [{ form, from, base }, setState] = useState(() => ({
    form: formOf(rules.current),
    from: formOf(rules.current),
    base: rules.current.version,
  }));
  const addButton = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const inFlight = useRef(false);
  const fuel = useQuery({
    // Under the Fuel tab's key, so a decision made there is read here too.
    queryKey: ['fuel', 'choices'],
    queryFn: async ({ signal }) => unwrap(await adminListFuelPrices(client, {}, signal)),
  });
  const save = useMutation({
    mutationFn: async (reason: string) => {
      const result = await adminPublishPricingSettings(
        client,
        bodyOf(form),
        base,
        reason,
        AbortSignal.timeout(CALL_LIMIT_MS),
      );
      if (result.error !== null) throw new CallFailed(result.error.code);
      return result.data.version;
    },
    onSuccess: (version) => {
      inFlight.current = false;
      setAsking(false);
      setState((now) => ({ ...now, from: now.form, base: version }));
      void queryClient.invalidateQueries({ queryKey: ['pricing-rules'] });
    },
    onError: (error) => {
      inFlight.current = false;
      // A sign-in refusal wrote nothing, and a read refused the same way would drop the dialog with the form.
      if (isSignInRefusal(error.message)) return;
      void queryClient.invalidateQueries({ queryKey: ['pricing-rules'] });
    },
  });
  const edit = (change: Partial<Form>) => {
    save.reset();
    setState((now) => ({ ...now, form: { ...now.form, ...change } }));
  };
  const editWindow = (id: number, change: Partial<Window>) =>
    edit({ windows: form.windows.map((w) => (w.id === id ? { ...w, ...change } : w)) });
  const changed = (Object.keys(bodyOf(form)) as (keyof PricingRulesBody)[]).filter(
    (key) => JSON.stringify(bodyOf(form)[key]) !== JSON.stringify(bodyOf(from)[key]),
  );
  const ready = complete(form) && changed.length > 0;
  const ask = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    save.reset();
    setAsking(true);
  };
  const newer = rules.current.version > base;

  // The rows an admin may hold: the approved ones listed, and the one held now.
  const keep = [form.frozen, from.frozen];
  const held = (fuel.data?.rows ?? []).filter(
    (row) => (row.status === 'approved' && row.grade === GRADE) || keep.includes(String(row.id)),
  );
  // The table held in the version the form was filled from stays selectable after being deselected.
  const unlisted = [...new Set(keep)].filter(
    (id) => id !== '' && !held.some((row) => String(row.id) === id),
  );
  const gradeText = (grade: string) => {
    if (grade === 'ron95') return t('console.fuel.grade.ron95');
    if (grade === 'ron98') return t('console.fuel.grade.ron98');
    if (grade === 'diesel') return t('console.fuel.grade.diesel');
    return t('console.fuel.unknown');
  };
  const choice = (row: { effective_on: string; grade: string; price_lbp_per_20l: number }) =>
    [day(row.effective_on), gradeText(row.grade), lbp(row.price_lbp_per_20l)].join(', ');
  const labels: Record<NumberKey, string> = {
    driver_weight: t('console.pricing.rules.driverWeight'),
    min_seat_minor: t('console.pricing.rules.minSeat'),
    peak_factor: t('console.pricing.rules.peakFactor'),
    rw_factor_epa: t('console.pricing.rules.epa'),
    rw_factor_wltp: t('console.pricing.rules.wltp'),
    rw_factor_nedc: t('console.pricing.rules.nedc'),
    full_cost_usd_per_km: t('console.pricing.rules.fullCost'),
  };
  const windowText = (w: Window) =>
    t('console.pricing.rules.windowText', {
      days: w.days.map(dayName).join(', '),
      start: w.start,
      end: w.end,
    });
  const frozenText = (id: string) => {
    if (id === '') return t('console.pricing.rules.notFrozen');
    const row = held.find((r) => String(r.id) === id);
    return row ? choice(row) : t('console.pricing.rules.frozenNow');
  };
  const names: Record<keyof PricingRulesBody, string> = {
    ...labels,
    rounding_step_minor: t('console.pricing.rules.rounding'),
    full_cost_source: t('console.pricing.rules.source'),
    frozen_fuel_price_id: t('console.pricing.rules.frozen'),
    peak_windows: t('console.pricing.rules.windows'),
  };
  const shown = (of: Form, key: keyof PricingRulesBody) => {
    if (key === 'peak_windows') {
      return of.windows.length === 0
        ? t('console.pricing.rules.noWindows')
        : of.windows.map(windowText).join('; ');
    }
    if (key === 'frozen_fuel_price_id') return frozenText(of.frozen);
    return String(bodyOf(of)[key]);
  };
  const changes = changed.map((key) => ({
    key,
    text: `${names[key]}: ${shown(from, key)} → ${shown(form, key)}`,
  }));
  const columns = [
    t('console.pricing.rules.version'),
    t('console.pricing.rules.from'),
    t('console.fuel.col.decided'),
  ];
  const select = `${SELECT} w-full min-w-0`;
  return (
    <>
      {newer ? (
        <p role="status" className="flex flex-wrap items-center gap-2">
          {t('console.pricing.rules.newer')}
          <Button
            variant="outline"
            onClick={() => {
              save.reset();
              const next = formOf(rules.current);
              setState({ form: next, from: next, base: rules.current.version });
              document.getElementById(`${ids}-driver_weight`)?.focus();
            }}
          >
            {t('console.pricing.rules.load', { version: rules.current.version })}
          </Button>
        </p>
      ) : null}
      <form onSubmit={ask} className={`grid max-w-md grid-cols-1 gap-3 ${CARD}`}>
        {NUMBERS.map(({ key, min, max, step }) => (
          <div key={key} className="grid gap-1">
            <label htmlFor={`${ids}-${key}`}>{labels[key]}</label>
            <Input
              id={`${ids}-${key}`}
              type="number"
              min={min}
              max={max}
              step={step}
              value={form.numbers[key]}
              onChange={(event) =>
                edit({ numbers: { ...form.numbers, [key]: event.target.value } })
              }
            />
          </div>
        ))}
        <label className="grid grid-cols-1 gap-1">
          {t('console.pricing.rules.rounding')}
          <select
            className={select}
            value={form.rounding}
            onChange={(event) => edit({ rounding: event.target.value })}
          >
            {['1', '5', '10'].map((cents) => (
              <option key={cents} value={cents}>
                {cents}
              </option>
            ))}
          </select>
        </label>
        <div className="grid gap-1">
          <label htmlFor={`${ids}-source`}>{t('console.pricing.rules.source')}</label>
          <Input
            id={`${ids}-source`}
            maxLength={500}
            value={form.source}
            onChange={(event) => edit({ source: event.target.value })}
          />
        </div>
        <label className="grid grid-cols-1 gap-1">
          {t('console.pricing.rules.frozen')}
          <select
            className={select}
            value={form.frozen}
            onChange={(event) => edit({ frozen: event.target.value })}
          >
            <option value="">{t('console.pricing.rules.notFrozen')}</option>
            {unlisted.map((id) => (
              <option key={id} value={id}>
                {t('console.pricing.rules.frozenNow')}
              </option>
            ))}
            {held.map((row) => (
              <option key={row.id} value={String(row.id)}>
                {choice(row)}
              </option>
            ))}
          </select>
        </label>
        {fuel.isError ? <ErrorMessage code={codeOf(fuel.error)} reference={reference} /> : null}
        {fuel.isPending ? <p role="status">{t('console.fuel.loading')}</p> : null}
        {form.windows.map((window, index) => (
          <fieldset
            key={window.id}
            className="grid min-w-0 grid-cols-1 gap-2 rounded-md border border-border p-3"
          >
            <legend className="px-1 font-medium">
              {t('console.pricing.rules.window', { number: index + 1 })}
            </legend>
            <div className="flex flex-wrap gap-x-4">
              {DAYS.map((n) => (
                <label key={n} className="flex min-h-12 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={window.days.includes(n)}
                    onChange={(event) =>
                      editWindow(window.id, {
                        days: event.target.checked
                          ? [...window.days, n].sort((a, b) => a - b)
                          : window.days.filter((other) => other !== n),
                      })
                    }
                  />
                  {dayName(n)}
                </label>
              ))}
            </div>
            {(['start', 'end'] as const).map((edge) => (
              <label key={edge} className="grid gap-1">
                {t(`console.pricing.rules.${edge}`)}
                <Input
                  type="time"
                  value={window[edge]}
                  onChange={(event) => editWindow(window.id, { [edge]: event.target.value })}
                />
              </label>
            ))}
            <Button
              variant="outline"
              className="justify-self-start"
              onClick={() => {
                edit({ windows: form.windows.filter((w) => w.id !== window.id) });
                addButton.current?.focus();
              }}
            >
              {t('console.pricing.rules.remove', { number: index + 1 })}
            </Button>
          </fieldset>
        ))}
        {form.windows.every(wholeWindow) ? null : (
          <p role="status">{t('console.pricing.rules.incomplete')}</p>
        )}
        {overlap(form) ? <p role="status">{t('console.pricing.rules.overlap')}</p> : null}
        <Button
          ref={addButton}
          variant="outline"
          className="justify-self-start aria-disabled:opacity-50"
          aria-disabled={form.windows.length >= MAX_WINDOWS}
          onClick={() => {
            if (form.windows.length >= MAX_WINDOWS) return;
            const id = Math.max(-1, ...form.windows.map((w) => w.id)) + 1;
            edit({ windows: [...form.windows, { id, days: [], start: '', end: '' }] });
          }}
        >
          {t('console.pricing.rules.add')}
        </Button>
        {/* Never natively disabled: the dialog gives the focus back to it. */}
        <Button
          type="submit"
          className="justify-self-start aria-disabled:opacity-50"
          aria-disabled={!ready}
        >
          {t('console.pricing.rules.publish')}
        </Button>
      </form>
      {save.isSuccess ? (
        <p role="status">{t('console.pricing.rules.published', { version: save.data })}</p>
      ) : null}
      <Preview body={complete(form) ? bodyOf(form) : null} outside={!inBounds(form)} />
      <div
        role="region"
        aria-label={t('console.pricing.rules.versions')}
        tabIndex={0}
        className={`overflow-x-auto ${CARD}`}
      >
        <table className="w-full max-w-5xl border-collapse text-start">
          <caption className="sr-only">{t('console.pricing.rules.versions')}</caption>
          <thead>
            <tr className="border-b border-border">
              {columns.map((heading) => (
                <th key={heading} scope="col" className="p-2 text-start">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rules.history.map((row) => (
              <tr key={row.version} className="border-b border-border align-top">
                <td className="p-2">{row.version}</td>
                <td className="p-2">
                  <DateTime at={row.effective_from} />
                </td>
                <td className="p-2">
                  {row.created_by_name}
                  <span className="block text-sm text-muted-foreground">{row.reason}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ReasonDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('console.pricing.rules.publish')}
        confirmLabel={t('console.pricing.rules.confirm')}
        pending={save.isPending}
        consequence={
          <div className="grid gap-1">
            <ul className="grid gap-1 font-medium">
              {asking ? changes.map((change) => <li key={change.key}>{change.text}</li>) : null}
            </ul>
            <p>{t('console.pricing.rules.summary')}</p>
            {save.error?.message === 'version_conflict' ? (
              <p role="alert">{t('console.pricing.rules.conflict')}</p>
            ) : save.error === null ? null : (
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
    </>
  );
}
