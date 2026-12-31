// The report page's controls (design 06 §9.3 Actions and rules; S0-136): Take and Release in the header, and the
// Decide panel in the right-hand column, a radio list of Dismiss, Escalate or Reopen with the reason in a
// ReasonDialog. The calls are admin_assign_report, admin_dismiss_report, admin_escalate_report and
// admin_reopen_report through @cousj/api-client. The page offers only what the server would take for the report's
// state and the caller's role (read once through admin_whoami); the server checks every rule again (R-3, R-15) and
// its refusal is shown as it came, with the reason kept.
import {
  adminAssignReport,
  adminDismissReport,
  adminEscalateReport,
  adminReopenReport,
  type ReportDetail,
} from '@cousj/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { DialogRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { useStaff } from '../../auth/useStaff';
import { CallFailed, useReadAfterFailure } from '../sanctions/decide-shared';
import { useFocusWhen } from './use-focus-when';
import { CARD, CHOICE, RADIO } from '../look';

// Long enough for a slow link, short enough that a stuck call frees the dialog.
export const CALL_LIMIT_MS = 20_000;

type Action = 'dismiss' | 'escalate' | 'reopen';
const CALLS = {
  dismiss: adminDismissReport,
  escalate: adminEscalateReport,
  reopen: adminReopenReport,
} as const;

/** What the server would take for this state and role: moderators dismiss or escalate in review; admins the rest. */
function actionsFor(status: ReportDetail['status'], admin: boolean): readonly Action[] {
  if (status === 'in_review') return ['dismiss', 'escalate'];
  if (status === 'escalated') return admin ? ['dismiss'] : [];
  if (status === 'actioned' || status === 'dismissed') return admin ? ['reopen'] : [];
  return [];
}

/** Both controls refresh the report and the queue after a change, and the Decide panel after a refused state. */
export function useRefresh(reportId: string) {
  const queryClient = useQueryClient();
  return async () => {
    // The Audit trail (['report', id, 'audit']) is re-read too, but nothing waits for it: a slow trail must not hold a button.
    void queryClient.invalidateQueries({ queryKey: ['report', reportId, 'audit'] });
    // The member's pages list this report: marked stale, so their next visit reads again (no audited read here).
    for (const key of ['user', 'sanction'])
      void queryClient.invalidateQueries({ queryKey: [key], refetchType: 'none' });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['report', reportId], exact: true }),
      queryClient.invalidateQueries({ queryKey: ['reports'] }),
    ]);
  };
}

function failureCode(error: unknown): string {
  return error instanceof ReadFailure ? error.code : 'unknown';
}

export function TakeRelease({ d }: { d: ReportDetail }) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const staff = useStaff();
  const refresh = useRefresh(d.id);
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const inFlight = useRef(false);
  const assign = useMutation({
    mutationFn: async (assignee: string | null) =>
      unwrap(await adminAssignReport(client, d.id, assignee, AbortSignal.timeout(CALL_LIMIT_MS))),
    onSuccess: refresh,
    onError: refresh,
    onSettled: () => {
      inFlight.current = false;
    },
  });
  const run = (assignee: string | null) => {
    if (inFlight.current) return;
    inFlight.current = true;
    assign.mutate(assignee);
  };
  if (staff === undefined || staff === null) return null;
  const mine = d.assignedTo?.id === staff.id;
  return (
    <div className="grid gap-2">
      <div className="flex gap-2">
        {d.status === 'open' ||
        (staff.admin && !mine && ['in_review', 'escalated'].includes(d.status)) ? (
          <Button disabled={assign.isPending} onClick={() => run(staff.id)}>
            {t('console.reports.action.take')}
          </Button>
        ) : null}
        {d.status === 'in_review' && (mine || staff.admin) ? (
          <Button variant="outline" disabled={assign.isPending} onClick={() => run(null)}>
            {t('console.reports.action.release')}
          </Button>
        ) : null}
      </div>
      {assign.error === null ? null : (
        <ErrorMessage code={failureCode(assign.error)} reference={reference} />
      )}
    </div>
  );
}

function Choice({
  value,
  label,
  checked,
  onSelect,
}: {
  value: string;
  label: string;
  checked: boolean;
  onSelect: () => void;
}) {
  return (
    <label className={CHOICE}>
      <input
        className={RADIO}
        type="radio"
        name="report-action"
        value={value}
        checked={checked}
        onChange={onSelect}
      />
      {label}
    </label>
  );
}

export function DecidePanel({ d }: { d: ReportDetail }) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const staff = useStaff();
  const refresh = useRefresh(d.id);
  const [picked, setPicked] = useState<Action | null>(null);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const inFlight = useRef(false);
  // The reference shown with an unknown error: a short random id for this panel's life.
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const heading = useFocusWhen(done);
  const readAfter = useReadAfterFailure();

  const choices = staff === undefined || staff === null ? [] : actionsFor(d.status, staff.admin);
  // A choice the report's new state no longer offers (another moderator acted first) is dropped with its dialog.
  const action = picked !== null && choices.includes(picked) ? picked : null;
  const decide = useMutation({
    mutationFn: async (result: ReasonResult) => {
      if (action === null) throw new ReadFailure('invalid_input');
      const signal = AbortSignal.timeout(CALL_LIMIT_MS);
      return unwrap(await CALLS[action](client, d.id, result.reason, signal));
    },
    // The report changed under the moderator (forbidden: a colleague escalated it): read it again so the choices
    // follow. A choice that is still offered keeps its dialog and text; one that is not closes with it, and the refusal
    // is shown in the panel. With no answer the step may be recorded: it is read again once the dialog is closed.
    onError: (error) => {
      const code = failureCode(error);
      if (code === 'invalid_state' || code === 'forbidden') {
        readAfter.succeeded(); // read now: an earlier lost answer leaves nothing owed
        return refresh();
      }
      readAfter.failed(new CallFailed(code));
      return undefined;
    },
    onSuccess: async () => {
      readAfter.succeeded();
      setDone(true);
      setOpen(false);
      setPicked(null);
      await refresh();
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });

  const label = action === null ? null : t(`console.reports.decide.action.${action}`);
  let body;
  if (staff === undefined) {
    body = <p role="status">{t('console.reports.decide.loading')}</p>;
  } else if (staff === null) {
    body = <p>{t('console.reports.decide.noRole')}</p>;
  } else if (choices.length === 0) {
    body = <p>{t(`console.reports.decide.none.${d.status}`)}</p>;
  } else {
    body = (
      <>
        <fieldset className="grid gap-1">
          <legend className="font-medium">{t('console.reports.decide.choice')}</legend>
          {choices.map((value) => (
            <Choice
              key={value}
              value={value}
              label={t(`console.reports.decide.action.${value}`)}
              checked={action === value}
              onSelect={() => {
                setPicked(value);
                setOpen(false);
              }}
            />
          ))}
        </fieldset>
        <Button
          disabled={action === null}
          onClick={() => {
            decide.reset();
            setDone(false);
            setOpen(true);
          }}
        >
          {label ?? t('console.reports.decide.idle')}
        </Button>
        {(open && action !== null) || decide.error === null ? null : (
          <ErrorMessage code={failureCode(decide.error)} reference={reference} />
        )}
        <ReasonDialog
          open={open && action !== null}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) readAfter.closed();
          }}
          title={t('console.reports.decide.dialogTitle')}
          confirmLabel={label ?? t('console.reports.decide.idle')}
          pending={decide.isPending}
          consequence={
            <div className="grid gap-1">
              {action === null ? null : (
                <p>
                  {action === 'dismiss' && d.reporter === null
                    ? t('console.reports.decide.consequence.dismissNoReporter')
                    : t(`console.reports.decide.consequence.${action}`)}
                </p>
              )}
              {decide.error === null ? null : (
                <DialogRefusal code={failureCode(decide.error)} reference={reference} />
              )}
            </div>
          }
          onConfirm={(result) => {
            if (inFlight.current) return;
            inFlight.current = true;
            decide.mutate(result);
          }}
        />
      </>
    );
  }
  return (
    <section aria-labelledby="decide-title" className={`grid gap-4 ${CARD}`}>
      <h2 id="decide-title" ref={heading} tabIndex={-1} className="text-lg font-semibold">
        {t('console.reports.decide.title')}
      </h2>
      {done ? <p role="status">{t('console.reports.decide.done')}</p> : null}
      {body}
    </section>
  );
}
