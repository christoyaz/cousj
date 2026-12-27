// The photo a report kept (design 06 §9.3, B59). It is asked for only on a click (each look is audited) and held in
// memory alone. "Remove photo" is offered while the server would take it (a report in review, or an escalated one for
// an admin); the server checks every rule again (R-3, R-15). Behind features.photos.
import { adminGetReportPhoto, adminRemovePhoto, type ReportDetail } from '@cousj/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { unwrap } from '../../api/read-failure';
import { useStaff } from '../../auth/useStaff';
import { DialogRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { failureCode } from './remove-message';
import { CALL_LIMIT_MS } from './ReportActions';

const OPEN = new Set(['open', 'in_review', 'escalated']);

export function ReportPhoto({ d }: { d: ReportDetail }) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const staff = useStaff();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [asking, setAsking] = useState(false);
  const inFlight = useRef(false);

  const show = useMutation({
    gcTime: 0,
    mutationFn: async () =>
      unwrap(await adminGetReportPhoto(client, d.id, AbortSignal.timeout(CALL_LIMIT_MS))),
  });
  const remove = useMutation({
    mutationFn: async (result: ReasonResult & { memberId: string }) =>
      unwrap(
        await adminRemovePhoto(
          client,
          {
            memberId: result.memberId,
            reportId: d.id,
            reason: result.reason,
            userMessage: result.userMessage,
            clientRequestId: result.clientRequestId,
          },
          AbortSignal.timeout(CALL_LIMIT_MS),
        ),
      ),
    onSuccess: () => {
      setAsking(false);
      // The removal writes an audit row, which the trail below the page shows.
      void queryClient.invalidateQueries({ queryKey: ['report', d.id, 'audit'] });
    },
    // Another staff member acted first: the report is read again so the buttons follow.
    onError: (error) => {
      const code = failureCode(error);
      if (code === 'invalid_state' || code === 'forbidden') {
        void queryClient.invalidateQueries({ queryKey: ['report', d.id], exact: true });
      }
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });

  if (staff === undefined || staff === null || staff.flags['photos'] !== true) return null;
  if (!OPEN.has(d.status)) return null;
  const target = d.target;
  const mayRemove =
    target !== null &&
    !remove.isSuccess &&
    (d.status === 'in_review' || (d.status === 'escalated' && staff.admin));
  if (asking && !mayRemove) setAsking(false);

  return (
    <div className="grid justify-items-start gap-2">
      {show.data === undefined ? (
        <Button variant="outline" onClick={() => show.mutate()} disabled={show.isPending}>
          {t('console.reports.photo.show')}
        </Button>
      ) : (
        <img
          src={show.data.url}
          alt={t('console.reports.photo.alt', { name: target?.displayName ?? '' })}
          referrerPolicy="no-referrer"
          className="max-h-80 max-w-full rounded-md border border-border"
        />
      )}
      {show.isPending ? <p role="status">{t('console.reports.photo.loading')}</p> : null}
      {show.error === null ? null : (
        <ErrorMessage code={failureCode(show.error)} reference={reference} />
      )}
      {mayRemove ? (
        <Button
          variant="outline"
          onClick={() => {
            remove.reset();
            setAsking(true);
          }}
        >
          {t('console.reports.photo.remove')}
        </Button>
      ) : null}
      {remove.isSuccess ? <p role="status">{t('console.reports.photo.removed')}</p> : null}
      {asking || remove.error === null ? null : (
        <ErrorMessage code={failureCode(remove.error)} reference={reference} />
      )}
      <ReasonDialog
        open={asking && mayRemove}
        onOpenChange={(open) => {
          if (!open) setAsking(false);
        }}
        title={t('console.reports.photo.removeTitle')}
        confirmLabel={t('console.reports.photo.remove')}
        pending={remove.isPending}
        consequence={
          <div className="grid gap-1">
            <p>{t('console.reports.photo.consequence')}</p>
            {remove.error === null ? null : (
              <DialogRefusal code={failureCode(remove.error)} reference={reference} />
            )}
          </div>
        }
        onConfirm={(result) => {
          if (inFlight.current || target === null) return;
          inFlight.current = true;
          remove.mutate({ ...result, memberId: target.id });
        }}
      />
    </div>
  );
}
