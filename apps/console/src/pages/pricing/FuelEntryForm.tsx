// The fuel price typed by an admin when the hourly read cannot give it (design 06 §9.12): one grade, its date and the
// page it was read on. It is approved on entry; the server runs the same value checks and records who and why.
import { adminEnterFuelPrice, type FuelEntry } from '@cousj/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { DialogRefusal, isSignInRefusal } from '../../components/DialogRefusal';
import { ReasonDialog } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Field';
import { day, lbp } from './format';

const CALL_LIMIT_MS = 20_000;
const GRADES = ['ron95', 'ron98', 'diesel'] as const;
const AMOUNT = /^\d+$/;
// A date input takes a year of five or six digits, which no later step can print.
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HTTPS = /^https:\/\/\S+$/;
const EMPTY = { amount: '', date: '', source: '', decision: '' };

class CallFailed extends Error {}

export function FuelEntryForm() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const ids = useId();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  // The grade stays for the next entry.
  const [grade, setGrade] = useState<FuelEntry['grade']>('ron95');
  const [typed, setTyped] = useState(EMPTY);
  const [asking, setAsking] = useState(false);
  const inFlight = useRef(false);

  const save = useMutation({
    mutationFn: async (reason: string) => {
      const result = await adminEnterFuelPrice(
        client,
        {
          grade,
          priceLbpPer20l: Number(typed.amount),
          effectiveOn: typed.date,
          sourceUrl: typed.source,
          decisionNo: typed.decision,
          reason,
        },
        AbortSignal.timeout(CALL_LIMIT_MS),
      );
      if (result.error !== null) throw new CallFailed(result.error.code);
    },
    onSuccess: () => {
      inFlight.current = false;
      setAsking(false);
      setTyped(EMPTY);
      void queryClient.invalidateQueries({ queryKey: ['fuel'] });
    },
    onError: (error) => {
      inFlight.current = false;
      // A sign-in refusal wrote nothing, and a read refused the same way would drop the dialog with the page.
      if (isSignInRefusal(error.message)) return;
      void queryClient.invalidateQueries({ queryKey: ['fuel'] });
    },
  });

  const complete = AMOUNT.test(typed.amount) && DATE.test(typed.date) && HTTPS.test(typed.source);
  const ask = (event: FormEvent) => {
    event.preventDefault();
    if (!complete) return;
    save.reset();
    setAsking(true);
  };
  const field = (
    key: keyof typeof EMPTY,
    label: string,
    type: 'number' | 'date' | 'url' | 'text',
    min?: string | number,
    max?: string,
  ) => (
    <div className="grid gap-1">
      <label htmlFor={`${ids}-${key}`}>{label}</label>
      <Input
        id={`${ids}-${key}`}
        type={type}
        min={min}
        max={max}
        value={typed[key]}
        onChange={(event) => setTyped((now) => ({ ...now, [key]: event.target.value }))}
      />
    </div>
  );

  return (
    <section className="grid grid-cols-1 gap-3">
      <h2 id={`${ids}-title`} className="text-lg font-semibold">
        {t('console.fuel.manual.title')}
      </h2>
      <form onSubmit={ask} aria-labelledby={`${ids}-title`} className="grid max-w-md gap-3">
        <label className="grid gap-1">
          {t('console.fuel.col.grade')}
          <select
            className="min-h-12 rounded-md border border-input bg-background px-3"
            value={grade}
            onChange={(event) => setGrade(event.target.value as FuelEntry['grade'])}
          >
            {GRADES.map((option) => (
              <option key={option} value={option}>
                {t(`console.fuel.grade.${option}`)}
              </option>
            ))}
          </select>
        </label>
        {field('amount', t('console.fuel.manual.amount'), 'number', 1)}
        {field('date', t('console.fuel.col.date'), 'date', '2020-01-01', '9999-12-31')}
        {field('source', t('console.fuel.manual.source'), 'url')}
        {field('decision', t('console.fuel.manual.decision'), 'text')}
        {/* Never natively disabled: the dialog gives the focus back to it, and the entry has just been cleared. */}
        <Button
          type="submit"
          className="justify-self-start aria-disabled:opacity-50"
          aria-disabled={!complete}
        >
          {t('console.fuel.manual.submit')}
        </Button>
      </form>
      {save.isSuccess ? <p role="status">{t('console.pricing.recorded')}</p> : null}
      <ReasonDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('console.fuel.manual.submit')}
        confirmLabel={t('console.pricing.confirm')}
        pending={save.isPending}
        consequence={
          <div className="grid gap-1">
            {asking ? (
              <p className="font-medium">
                {t('console.fuel.manual.entry', {
                  grade: t(`console.fuel.grade.${grade}`),
                  date: day(typed.date),
                  amount: lbp(Number(typed.amount)),
                })}
              </p>
            ) : null}
            <p>{t('console.fuel.manual.summary')}</p>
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
    </section>
  );
}
