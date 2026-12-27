// The preview calculator under C12's cost-share form (design 06 §9.12): a sample trip priced by the server with the
// rules as typed, saved or not. The console computes nothing; an answer is shown only for what was asked.
import { adminPreviewSeatShare } from '@cousj/api-client';
import type { PricingRulesBody, ShareSample } from '@cousj/schemas';
import { useMutation } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ErrorMessage } from '../../components/ErrorMessage';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Field';
import { lbp, usd } from './format';

const CALL_LIMIT_MS = 20_000;
/** The sample's bounds, as the server holds them. */
const MAX_KM = 500;
const MAX_USE = 999.9999;
const SELECT = 'min-h-12 w-full min-w-0 rounded-md border border-input bg-background px-3';
/** 1 January 2024 was a Monday. */
const dayName = (n: number) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2024, 0, n)),
  );

interface Asked {
  body: PricingRulesBody;
  sample: ShareSample;
}

class CallFailed extends Error {}

export function Preview({
  body,
  outside,
}: {
  body: PricingRulesBody | null;
  /** A rule typed above is outside its limits. */
  outside: boolean;
}) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const id = useId();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [km, setKm] = useState('');
  const [energy, setEnergy] = useState<ShareSample['energy']>('fuel');
  const [use, setUse] = useState('');
  const [weekday, setWeekday] = useState('1');
  const [time, setTime] = useState('08:00');
  const [passengers, setPassengers] = useState('1');
  const work = useMutation({
    mutationFn: async ({ body: rules, sample }: Asked) => {
      const signal = AbortSignal.timeout(CALL_LIMIT_MS);
      const result = await adminPreviewSeatShare(client, rules, sample, signal);
      if (result.error !== null) throw new CallFailed(result.error.code);
      return result.data;
    },
  });
  const sample: ShareSample = {
    km: Number(km),
    energy,
    per_100km: Number(use),
    weekday: Number(weekday),
    time,
    passengers: Number(passengers),
  };
  const tooMuch = outside || Number(km) > MAX_KM || Number(use) > MAX_USE;
  const ready = body !== null && !tooMuch && km !== '' && use !== '' && time !== '';
  // An answer belongs to what was sent: after any change it is no longer the answer.
  const current =
    work.variables !== undefined &&
    JSON.stringify(work.variables) === JSON.stringify({ body, sample });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready || work.isPending) return;
    work.mutate({ body, sample });
  };

  const answer = current ? work.data : undefined;
  const why = (unavailable: string) => {
    if (unavailable === 'no_fuel_price') return t('console.pricing.preview.noFuel');
    if (unavailable === 'no_electricity_price') return t('console.pricing.preview.noElectricity');
    if (unavailable === 'no_fx_rate') return t('console.pricing.preview.noRate');
    return t('console.pricing.preview.unavailable');
  };
  const rows: [string, string][] =
    answer === undefined || !('per_seat_minor' in answer)
      ? []
      : [
          [t('console.pricing.preview.energyCost'), lbp(answer.breakdown.energy_cost_lbp)],
          [
            t('console.pricing.preview.peak'),
            answer.peak_applied
              ? t('console.pricing.preview.yes')
              : t('console.pricing.preview.no'),
          ],
          [t('console.pricing.preview.divisor'), String(answer.divisor)],
          [t('console.pricing.preview.raw'), usd(answer.breakdown.raw_minor)],
          [t('console.pricing.preview.rounded'), usd(answer.rounded_minor)],
          [t('console.pricing.preview.floored'), usd(answer.floored_minor)],
          [t('console.pricing.preview.total'), usd(answer.trip_total_minor)],
          [t('console.pricing.preview.ceiling'), usd(answer.ceiling_minor)],
          [t('console.pricing.preview.share'), usd(answer.per_seat_minor)],
          ...(answer.per_seat_lbp === null
            ? []
            : [
                [t('console.pricing.preview.shareLbp'), lbp(answer.per_seat_lbp)] as [
                  string,
                  string,
                ],
              ]),
        ];

  const number = (
    name: string,
    label: string,
    value: string,
    set: (next: string) => void,
    step: number,
    max: number,
  ) => (
    <div className="grid gap-1">
      <label htmlFor={`${id}-${name}`}>{label}</label>
      <Input
        id={`${id}-${name}`}
        type="number"
        min={step}
        max={max}
        step={step}
        value={value}
        onChange={(event) => set(event.target.value)}
      />
    </div>
  );
  return (
    <section aria-labelledby={`${id}-title`} className="grid max-w-md grid-cols-1 gap-3">
      <h2 id={`${id}-title`} className="text-lg font-semibold">
        {t('console.pricing.preview.title')}
      </h2>
      <p className="text-sm text-muted-foreground">{t('console.pricing.preview.hint')}</p>
      <form onSubmit={submit} className="grid grid-cols-1 gap-3">
        {number('km', t('console.pricing.preview.distance'), km, setKm, 0.1, MAX_KM)}
        <label className="grid grid-cols-1 gap-1">
          {t('console.pricing.preview.energy')}
          <select
            className={SELECT}
            value={energy}
            onChange={(event) => {
              setEnergy(event.target.value === 'ev' ? 'ev' : 'fuel');
              // The other energy's figure is in another unit.
              setUse('');
            }}
          >
            <option value="fuel">{t('console.pricing.preview.fuel')}</option>
            <option value="ev">{t('console.pricing.preview.electric')}</option>
          </select>
        </label>
        {number(
          'use',
          energy === 'ev'
            ? t('console.pricing.preview.useElectric')
            : t('console.pricing.preview.useFuel'),
          use,
          setUse,
          0.0001,
          MAX_USE,
        )}
        <label className="grid grid-cols-1 gap-1">
          {t('console.pricing.preview.weekday')}
          <select
            className={SELECT}
            value={weekday}
            onChange={(event) => setWeekday(event.target.value)}
          >
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={String(n)}>
                {dayName(n)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid grid-cols-1 gap-1">
          {t('console.pricing.preview.time')}
          <Input type="time" value={time} onChange={(event) => setTime(event.target.value)} />
        </label>
        <label className="grid grid-cols-1 gap-1">
          {t('console.pricing.preview.passengers')}
          <select
            className={SELECT}
            value={passengers}
            onChange={(event) => setPassengers(event.target.value)}
          >
            {['1', '2', '3', '4'].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {/* Never natively disabled: it keeps the focus while the answer is read. */}
        <Button
          type="submit"
          variant="outline"
          className="justify-self-start aria-disabled:opacity-50"
          aria-disabled={!ready || work.isPending}
        >
          {t('console.pricing.preview.run')}
        </Button>
      </form>
      {tooMuch ? <p role="alert">{t('console.pricing.preview.outside')}</p> : null}
      <div role="status">
        {work.isPending ? <p>{t('console.pricing.preview.working')}</p> : null}
        {answer !== undefined && !('per_seat_minor' in answer) ? (
          <p>{why(answer.breakdown.unavailable)}</p>
        ) : null}
        {rows.length === 0 ? null : (
          <dl className="grid gap-1">
            {rows.map(([name, value]) => (
              <div key={name} className="flex flex-wrap justify-between gap-x-4">
                <dt className="text-muted-foreground">{name}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {current && work.error !== null ? (
        <ErrorMessage
          code={work.error instanceof CallFailed ? work.error.message : 'unknown'}
          reference={reference}
        />
      ) : null}
    </section>
  );
}
