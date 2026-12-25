// "Cancel trip for safety" (design 06 §9.3): for a report that names a trip, while the moderator's decision on it is
// open (in review, or escalated for an admin). The report is named in the call and stays open: it is decided apart.
// The server checks every rule again (R-3, R-15), involvement included, and its refusal is shown as it came.
import { adminSecurityCancel, type ReportDetail } from '@cousj/api-client';
import { useMutation } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { useStaff } from '../../auth/useStaff';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { CALL_LIMIT_MS, useRefresh } from './ReportActions';

const SCOPES = ['occurrence', 'series_future'] as const;
type Scope = (typeof SCOPES)[number];

export function ReportSafetyCancel({ d }: { d: ReportDetail }) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const staff = useStaff();
  const refresh = useRefresh(d.id);
  const titleId = useId();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [scope, setScope] = useState<Scope>('occurrence');
  const [open, setOpen] = useState(false);
  const inFlight = useRef(false);

  const cancel = useMutation({
    mutationFn: async ({ tripId, result }: { tripId: string; result: ReasonResult }) =>
      unwrap(
        await adminSecurityCancel(
          client,
          {
            tripId,
            scope,
            reason: result.reason,
            userMessage: result.userMessage,
            reportIds: [d.id],
            clientRequestId: result.clientRequestId,
          },
          AbortSignal.timeout(CALL_LIMIT_MS),
        ),
      ),
    onSuccess: async () => {
      setOpen(false);
      await refresh();
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });

  const tripId = d.tripId;
  const offered =
    tripId !== null &&
    staff !== undefined &&
    staff !== null &&
    (d.status === 'in_review' || (d.status === 'escalated' && staff.admin));
  const done = cancel.data;
  if (!offered && done === undefined) return null;
  const error =
    cancel.error === null ? null : (
      <ErrorMessage
        code={cancel.error instanceof ReadFailure ? cancel.error.code : 'unknown'}
        reference={reference}
      />
    );
  return (
    <section aria-labelledby={titleId} className="grid gap-4 rounded-md border border-border p-4">
      <h2 id={titleId} className="text-lg font-semibold">
        {t('console.reports.safety.title')}
      </h2>
      {done === undefined ? null : (
        <p role="status">
          {t('console.reports.safety.done', {
            trips: done.tripsCancelled,
            seats: done.bookingsCancelled,
            requests: done.requestsCancelled,
          })}
        </p>
      )}
      {!offered || done !== undefined ? null : (
        <>
          <fieldset className="grid gap-1">
            <legend className="font-medium">{t('console.reports.safety.scope')}</legend>
            {SCOPES.map((value) => (
              <label key={value} className="flex min-h-12 items-center gap-3">
                <input
                  type="radio"
                  name="safety-scope"
                  value={value}
                  checked={scope === value}
                  onChange={() => setScope(value)}
                />
                {t(`console.reports.safety.scopes.${value}`)}
              </label>
            ))}
          </fieldset>
          <Button
            variant="outline"
            // A press while the report is read again would drop the result before it is shown.
            disabled={cancel.isPending}
            onClick={() => {
              cancel.reset();
              setOpen(true);
            }}
          >
            {t('console.reports.safety.button')}
          </Button>
          {open ? null : error}
          <ReasonDialog
            open={open}
            onOpenChange={setOpen}
            title={t('console.reports.safety.button')}
            confirmLabel={t('console.reports.safety.button')}
            allowUserMessage
            userMessageLabel={t('console.reports.safety.userMessage')}
            pending={cancel.isPending}
            consequence={
              <div className="grid gap-1">
                <p>{t(`console.reports.safety.consequence.${scope}`)}</p>
                {error}
              </div>
            }
            onConfirm={(result) => {
              if (inFlight.current) return;
              inFlight.current = true;
              cancel.mutate({ tripId, result });
            }}
          />
        </>
      )}
    </section>
  );
}
