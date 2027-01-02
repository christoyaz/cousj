// A report about a member whose account is gone (design 06 §9.3 "Lift (departed member)"; B43): there is no member to
// sanction, so the decision goes on the identity code kept for the report (admin_sanction_departed), and an admin can
// take a ban back (admin_lift_departed_ban). What shows comes from the report's `departed` flags; the server checks
// role, state, involvement and the sign-in's age again (R-3, R-15) and its refusal is shown in the dialog.
import { adminLiftDepartedBan, adminSanctionDeparted, type ReportDetail } from '@cousj/api-client';
import { useMutation } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { useStaff } from '../../auth/useStaff';
import { DialogRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { CallFailed, useReadAfterFailure } from '../sanctions/decide-shared';
import { CALL_LIMIT_MS, useRefresh } from './ReportActions';
import { useFocusWhen } from './use-focus-when';
import { CARD, CHOICE, RADIO } from '../look';

const STEPS = ['warn', 'suspend_7d', 'suspend_30d'] as const;
type Step = (typeof STEPS)[number];
type Asked = Step | 'ban' | 'lift';

/** The word typed before a ban (06 §8.2), as BanControl asks it. */
const BAN_WORD = 'BAN';

export function ReportDeparted({ d }: { d: ReportDetail }) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const staff = useStaff();
  const refresh = useRefresh(d.id);
  const readAfter = useReadAfterFailure();
  const titleId = useId();
  const [step, setStep] = useState<Step>('warn');
  // What the open dialog will send; null while it is closed.
  const [asked, setAsked] = useState<Asked | null>(null);
  const [outcome, setOutcome] = useState<'recorded' | 'lifted' | 'stillBanned' | null>(null);
  const [reference, setReference] = useState(() => crypto.randomUUID().slice(0, 8));
  const inFlight = useRef(false);
  // The report has read as closed since the decision: a later reopen drops the sentence that says it is closed.
  const [seenClosed, setSeenClosed] = useState(false);
  if (outcome === 'recorded' && !seenClosed && d.status === 'actioned') setSeenClosed(true);
  if (seenClosed && d.status !== 'actioned') {
    setSeenClosed(false);
    if (outcome === 'recorded') setOutcome(null);
  }
  const heading = useFocusWhen(outcome !== null);

  const send = useMutation({
    onMutate: ({ result }: { what: Asked; result: ReasonResult }) =>
      setReference(result.clientRequestId.slice(0, 8)),
    mutationFn: async ({ what, result }: { what: Asked; result: ReasonResult }) => {
      const signal = AbortSignal.timeout(CALL_LIMIT_MS);
      if (what === 'lift') {
        const data = unwrap(await adminLiftDepartedBan(client, d.id, result.reason, signal));
        return data.stillBanned ? ('stillBanned' as const) : ('lifted' as const);
      }
      unwrap(await adminSanctionDeparted(client, d.id, what, result.reason, signal));
      return 'recorded' as const;
    },
    onError: (error) => {
      const code = error instanceof ReadFailure ? error.code : 'unknown';
      // Someone else acted first: read the report again. With no answer, read it once the dialog is closed.
      if (code === 'invalid_state' || code === 'not_found') void refresh();
      else readAfter.failed(new CallFailed(code));
    },
    onSuccess: (done) => {
      readAfter.succeeded();
      setOutcome(done);
      setAsked(null);
      void refresh();
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });

  const departed = d.departed;
  if (departed === null || staff === undefined || staff === null) return null;
  const decide =
    departed.codeWaiting && (d.status === 'in_review' || (d.status === 'escalated' && staff.admin));
  const lift = departed.banInForce && staff.admin;
  // A dialog whose step the report's new state no longer offers closes itself.
  const open = asked !== null && (asked === 'lift' ? lift : decide) ? asked : null;
  // Forgotten, not only hidden: a step that comes back must not open its dialog by itself.
  if (asked !== null && open === null) setAsked(null);
  if (!decide && !lift && outcome === null && send.error === null) return null;

  const ask = (what: Asked) => {
    send.reset();
    setOutcome(null);
    setAsked(what);
  };
  const code = send.error instanceof ReadFailure ? send.error.code : 'unknown';
  // The server refuses a suspension over a ban that already stands; the report does not say there is one.
  const suspensionRefused =
    send.error instanceof ReadFailure &&
    send.error.code === 'invalid_state' &&
    send.variables?.what.startsWith('suspend') === true;
  const label =
    open === 'lift'
      ? t('console.reports.departed.lift')
      : open === 'ban'
        ? t('console.reports.departed.ban')
        : t('console.reports.departed.record');

  return (
    <section aria-labelledby={titleId} className={`grid gap-4 ${CARD}`}>
      <h2 id={titleId} ref={heading} tabIndex={-1} className="text-lg font-semibold">
        {t('console.reports.departed.title')}
      </h2>
      <p>{t('console.reports.departed.lead')}</p>
      {outcome === null ? null : <p role="status">{t(`console.reports.departed.${outcome}`)}</p>}
      {/* The plain sentence: DialogRefusal holds the sign-in, which only its dialog may do. */}
      {open === null && send.error !== null ? (
        <ErrorMessage code={code} reference={reference} />
      ) : null}
      {decide ? (
        <>
          <fieldset className="grid gap-1">
            <legend className="font-medium">{t('console.reports.departed.choice')}</legend>
            {STEPS.map((value) => (
              <label key={value} className={CHOICE}>
                <input
                  className={RADIO}
                  type="radio"
                  name="departed-step"
                  value={value}
                  checked={step === value}
                  onChange={() => setStep(value)}
                />
                {t(`console.reports.departed.step.${value}`)}
              </label>
            ))}
          </fieldset>
          <Button onClick={() => ask(step)}>{t('console.reports.departed.record')}</Button>
          {staff.admin ? (
            <Button variant="outline" onClick={() => ask('ban')}>
              {t('console.reports.departed.ban')}
            </Button>
          ) : null}
        </>
      ) : null}
      {lift ? (
        <Button variant="outline" onClick={() => ask('lift')}>
          {t('console.reports.departed.lift')}
        </Button>
      ) : null}
      <ReasonDialog
        open={open !== null}
        onOpenChange={(next) => {
          if (next) return;
          setAsked(null);
          readAfter.closed();
        }}
        title={label}
        confirmLabel={label}
        {...(open === 'ban' ? { confirmWord: BAN_WORD } : {})}
        destructive={open === 'ban' || open?.startsWith('suspend') === true}
        pending={send.isPending}
        consequence={
          <div className="grid gap-1">
            {open === 'lift' || open === 'ban' || open === null ? null : (
              <p>
                {t('console.reports.departed.chosen', {
                  step: t(`console.reports.departed.step.${open}`),
                })}
              </p>
            )}
            <p>
              {open === 'lift'
                ? t('console.reports.departed.liftConsequence')
                : t('console.reports.departed.consequence')}
            </p>
            {send.error === null ? null : <DialogRefusal code={code} reference={reference} />}
            {suspensionRefused ? <p>{t('console.reports.departed.maybeBanned')}</p> : null}
          </div>
        }
        onConfirm={(result) => {
          if (inFlight.current || open === null) return;
          inFlight.current = true;
          send.mutate({ what: open, result });
        }}
      />
    </section>
  );
}
