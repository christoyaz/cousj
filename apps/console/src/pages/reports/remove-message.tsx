// "Remove message" (design 06 §9.3), for a message of the evidence or of the full conversation. It is offered while the
// server would take it (a report in review, or an escalated one for an admin); the server checks every rule again
// (R-3, R-15), party and staff author included, and its refusal is shown as it came.
import { adminRemoveMessage, type ReportDetail } from '@cousj/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { useStaff } from '../../auth/useStaff';
import { DialogRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { CALL_LIMIT_MS } from './ReportActions';

export function failureCode(error: unknown): string {
  return error instanceof ReadFailure ? error.code : 'unknown';
}

export interface RemoveMessage {
  /** Opens the reason dialog for a message; null when no removal is offered. */
  ask: ((messageId: string) => void) | null;
  /** The "removed" line, shown above the list it happened in. */
  done: ReactNode;
  /** A refusal whose dialog is closed. */
  refused: ReactNode;
  dialog: ReactNode;
}

export function useRemoveMessage(
  d: ReportDetail,
  {
    textOf,
    onRemoved,
    onDone,
    isDone,
    setDone,
  }: {
    textOf: (messageId: string) => string | undefined;
    onRemoved: (messageId: string) => void;
    onDone: () => void;
    /** Whether the page's last removal was made here: one "removed" line for both lists. */
    isDone: boolean;
    setDone: (done: boolean) => void;
  },
): RemoveMessage {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const staff = useStaff();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [removing, setRemoving] = useState<string | null>(null);
  const inFlight = useRef(false);

  const mayRemove =
    staff !== undefined &&
    staff !== null &&
    (d.status === 'in_review' || (d.status === 'escalated' && staff.admin));
  // The report changed under the dialog (another moderator decided it): the chosen message is forgotten, so that the
  // dialog never opens again by itself. The refusal that said so stays in the panel.
  if (removing !== null && !mayRemove) setRemoving(null);
  const target = mayRemove ? removing : null;
  const chosen = target === null ? undefined : textOf(target);

  function markRemoved(messageId: string) {
    onRemoved(messageId);
  }

  const remove = useMutation({
    mutationFn: async (result: ReasonResult & { messageId: string }) =>
      unwrap(
        await adminRemoveMessage(
          client,
          {
            reportId: d.id,
            messageId: result.messageId,
            reason: result.reason,
            clientRequestId: result.clientRequestId,
          },
          AbortSignal.timeout(CALL_LIMIT_MS),
        ),
      ),
    onSuccess: ({ messageId }) => {
      markRemoved(messageId);
      setRemoving(null);
      setDone(true);
      onDone();
      // The removal writes an audit row, which the trail below the page shows.
      void queryClient.invalidateQueries({ queryKey: ['report', d.id, 'audit'] });
    },
    // Another moderator acted first: the report is read again so the buttons follow. The server refuses the state for
    // the report or for the message; if the report read now still takes a removal, the message is the one already gone.
    onError: async (error, { messageId }) => {
      const code = failureCode(error);
      if (code !== 'invalid_state' && code !== 'forbidden') return;
      try {
        await queryClient.invalidateQueries(
          { queryKey: ['report', d.id], exact: true },
          { throwOnError: true },
        );
      } catch {
        return;
      }
      const status = queryClient.getQueryData<ReportDetail>(['report', d.id])?.status;
      if (code === 'invalid_state' && (status === 'in_review' || status === 'escalated')) {
        markRemoved(messageId);
        setRemoving(null);
        onDone();
      }
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });

  return {
    ask: mayRemove
      ? (messageId) => {
          remove.reset();
          setDone(false);
          setRemoving(messageId);
        }
      : null,
    done: isDone ? <p role="status">{t('console.reports.conversation.removedDone')}</p> : null,
    refused:
      target !== null || remove.error === null ? null : (
        <ErrorMessage code={failureCode(remove.error)} reference={reference} />
      ),
    dialog: (
      <ReasonDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={t('console.reports.conversation.removeTitle')}
        confirmLabel={t('console.reports.conversation.remove')}
        destructive
        pending={remove.isPending}
        consequence={
          <div className="grid gap-1">
            <p>{t('console.reports.conversation.removeConsequence')}</p>
            {chosen === undefined ? null : (
              <blockquote className="max-h-40 overflow-y-auto border-s border-border ps-3 whitespace-pre-wrap">
                {chosen}
              </blockquote>
            )}
            {remove.error === null ? null : (
              <DialogRefusal code={failureCode(remove.error)} reference={reference} />
            )}
          </div>
        }
        onConfirm={(result) => {
          if (inFlight.current || target === null) return;
          inFlight.current = true;
          remove.mutate({ ...result, messageId: target });
        }}
      />
    ),
  };
}
