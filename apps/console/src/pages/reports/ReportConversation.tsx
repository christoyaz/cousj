// "View full conversation" and "Remove message" (design 06 §9.3). The conversation is read only after a reason, since
// the server audits each read, and it is held in this component's memory only: no query cache, no refetch. A removal
// hides the message from both members and keeps its text for staff, so the list marks it instead of reading again.
// Removal is offered while the server would take it (a report in review, or an escalated one for an admin); the server
// checks every rule again (R-3, R-15), party and staff author included, and its refusal is shown as it came.
import {
  adminGetReportConversation,
  adminRemoveMessage,
  type ConversationMessage,
  type ReportConversation,
  type ReportDetail,
} from '@cousj/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { useStaff } from '../../auth/useStaff';
import { DateTime } from '../../components/DateTime';
import { DialogRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { words } from './labels';
import { CALL_LIMIT_MS } from './ReportActions';

function failureCode(error: unknown): string {
  return error instanceof ReadFailure ? error.code : 'unknown';
}

export function ReportConversationPanel({ d }: { d: ReportDetail }) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const staff = useStaff();
  const titleId = useId();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [conversation, setConversation] = useState<ReportConversation | null>(null);
  const [asking, setAsking] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removedDone, setRemovedDone] = useState(false);
  const inFlight = useRef(false);

  const mayRemove =
    staff !== undefined &&
    staff !== null &&
    (d.status === 'in_review' || (d.status === 'escalated' && staff.admin));
  // The report changed under the dialog (another moderator decided it): the chosen message is forgotten, so that the
  // dialog never opens again by itself. The refusal that said so stays in the panel.
  if (removing !== null && !mayRemove) setRemoving(null);
  const target = mayRemove ? removing : null;
  const chosen = conversation?.messages.find((m) => m.id === target);

  // The button that opened a dialog is gone after a read or a removal: the keyboard goes to the section's heading.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [focusHeading, setFocusHeading] = useState(0);
  useEffect(() => {
    if (focusHeading === 0) return;
    // After the dialog's own focus return, which finds its opener gone.
    const timer = setTimeout(() => headingRef.current?.focus());
    return () => clearTimeout(timer);
  }, [focusHeading]);

  // Both calls write an audit row, which the trail below the page shows.
  const rereadTrail = () =>
    void queryClient.invalidateQueries({ queryKey: ['report', d.id, 'audit'] });

  const view = useMutation({
    mutationFn: async (result: ReasonResult) =>
      unwrap(
        await adminGetReportConversation(
          client,
          d.id,
          result.reason,
          AbortSignal.timeout(CALL_LIMIT_MS),
        ),
      ),
    // Not kept after the component goes: message texts live only while the report is on screen.
    gcTime: 0,
    onSuccess: (data) => {
      setConversation(data);
      setAsking(false);
      setFocusHeading((n) => n + 1);
      rereadTrail();
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });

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
      setRemovedDone(true);
      setFocusHeading((n) => n + 1);
      rereadTrail();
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
      }
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });

  function markRemoved(messageId: string) {
    setConversation((shown) =>
      shown === null
        ? shown
        : {
            ...shown,
            messages: shown.messages.map((m) => (m.id === messageId ? { ...m, removed: true } : m)),
          },
    );
  }

  const error = (mutationError: unknown) =>
    mutationError === null ? null : (
      <ErrorMessage code={failureCode(mutationError)} reference={reference} />
    );

  // Inside a dialog, with the way on when the refusal is about the sign-in.
  const refusal = (mutationError: unknown) =>
    mutationError === null ? null : (
      <DialogRefusal code={failureCode(mutationError)} reference={reference} />
    );

  return (
    <section aria-labelledby={titleId} className="grid gap-2 rounded-md border border-border p-4">
      <h2 id={titleId} ref={headingRef} tabIndex={-1} className="text-lg font-semibold">
        {t('console.reports.conversation.title')}
      </h2>
      {conversation === null ? (
        <>
          <Button
            variant="outline"
            className="justify-self-start"
            onClick={() => {
              view.reset();
              setAsking(true);
            }}
          >
            {t('console.reports.conversation.view')}
          </Button>
          {asking ? null : error(view.error)}
        </>
      ) : (
        <>
          {removedDone ? (
            <p role="status">{t('console.reports.conversation.removedDone')}</p>
          ) : null}
          {conversation.truncated ? (
            <p className="text-muted-foreground">{t('console.reports.conversation.truncated')}</p>
          ) : null}
          {conversation.messages.length === 0 ? (
            <p>{t('console.reports.conversation.empty')}</p>
          ) : (
            <ul aria-label={t('console.reports.conversation.list')} className="grid gap-2">
              {conversation.messages.map((m) => (
                <Message
                  key={m.id}
                  message={m}
                  onRemove={
                    mayRemove && m.sender !== 'system' && !m.removed
                      ? () => {
                          remove.reset();
                          setRemovedDone(false);
                          setRemoving(m.id);
                        }
                      : null
                  }
                />
              ))}
            </ul>
          )}
          {target !== null ? null : error(remove.error)}
        </>
      )}
      <ReasonDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('console.reports.conversation.dialogTitle')}
        confirmLabel={t('console.reports.conversation.view')}
        pending={view.isPending}
        consequence={
          <div className="grid gap-1">
            <p>{t('console.reports.conversation.viewConsequence')}</p>
            {refusal(view.error)}
          </div>
        }
        onConfirm={(result) => {
          if (inFlight.current) return;
          inFlight.current = true;
          view.mutate(result);
        }}
      />
      <ReasonDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={t('console.reports.conversation.removeTitle')}
        confirmLabel={t('console.reports.conversation.remove')}
        pending={remove.isPending}
        consequence={
          <div className="grid gap-1">
            <p>{t('console.reports.conversation.removeConsequence')}</p>
            {chosen === undefined ? null : (
              <blockquote className="max-h-40 overflow-y-auto border-s border-border ps-3 whitespace-pre-wrap">
                {words(t, chosen.quickReply, chosen.body)}
              </blockquote>
            )}
            {refusal(remove.error)}
          </div>
        }
        onConfirm={(result) => {
          if (inFlight.current || target === null) return;
          inFlight.current = true;
          remove.mutate({ ...result, messageId: target });
        }}
      />
    </section>
  );
}

function Message({
  message: m,
  onRemove,
}: {
  message: ConversationMessage;
  onRemove: (() => void) | null;
}) {
  const { t } = useTranslation();
  const bodyId = useId();
  return (
    <li className="grid gap-1 rounded-md border border-border p-2">
      <span className="text-sm text-muted-foreground">
        {t(`console.reports.sender.${m.sender}`)} <DateTime at={m.sentAt} />
        {m.removed ? ` (${t('console.reports.conversation.removed')})` : ''}
      </span>
      <span id={bodyId} className="max-w-prose whitespace-pre-wrap">
        {words(t, m.quickReply, m.body)}
      </span>
      {onRemove === null ? null : (
        <Button
          variant="outline"
          className="justify-self-start"
          aria-describedby={bodyId}
          onClick={onRemove}
        >
          {t('console.reports.conversation.remove')}
        </Button>
      )}
    </li>
  );
}
