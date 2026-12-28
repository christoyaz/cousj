// "View full conversation" and "Remove message" (design 06 §9.3). The conversation is read only after a reason, since
// the server audits each read, and it is held in this component's memory only: no query cache, no refetch. A removal
// hides the message from both members and keeps its text for staff, so the list marks it instead of reading again.
// Removal is offered while the server would take it (a report in review, or an escalated one for an admin); the server
// checks every rule again (R-3, R-15), party and staff author included, and its refusal is shown as it came.
import {
  adminGetReportConversation,
  type ConversationMessage,
  type ReportConversation,
  type ReportDetail,
} from '@cousj/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { unwrap } from '../../api/read-failure';
import { DateTime } from '../../components/DateTime';
import { DialogRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { words } from './labels';
import { failureCode, useRemoveMessage } from './remove-message';
import { CALL_LIMIT_MS } from './ReportActions';
import { bubble, bubbleSide } from './bubbles';

export function ReportConversationPanel({
  d,
  removed,
  onRemoved,
  isDone,
  setDone,
}: {
  d: ReportDetail;
  /** Messages removed on this page, here or in the evidence. */
  removed: ReadonlySet<string>;
  onRemoved: (messageId: string) => void;
  isDone: boolean;
  setDone: (done: boolean) => void;
}) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const titleId = useId();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [conversation, setConversation] = useState<ReportConversation | null>(null);
  const [asking, setAsking] = useState(false);
  const inFlight = useRef(false);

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

  const error = (mutationError: unknown) =>
    mutationError === null ? null : (
      <ErrorMessage code={failureCode(mutationError)} reference={reference} />
    );

  const remove = useRemoveMessage(d, {
    textOf: (id) => {
      const m = conversation?.messages.find((x) => x.id === id);
      return m === undefined ? undefined : words(t, m.quickReply, m.body);
    },
    onRemoved,
    onDone: () => setFocusHeading((n) => n + 1),
    isDone,
    setDone,
  });

  // Inside a dialog, with the way on when the refusal is about the sign-in.
  const refusal = (mutationError: unknown) =>
    mutationError === null ? null : (
      <DialogRefusal code={failureCode(mutationError)} reference={reference} />
    );

  return (
    <section aria-labelledby={titleId} className="grid gap-2 border-b border-border pb-4">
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
          {remove.done}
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
                  message={{ ...m, removed: m.removed || removed.has(m.id) }}
                  onRemove={
                    remove.ask !== null && m.sender !== 'system' && !m.removed && !removed.has(m.id)
                      ? () => remove.ask?.(m.id)
                      : null
                  }
                />
              ))}
            </ul>
          )}
          {remove.refused}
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
      {remove.dialog}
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
    <li className={`grid max-w-prose gap-1 ${bubbleSide(m.sender)}`}>
      <span className="text-sm text-muted-foreground">
        {t(`console.reports.sender.${m.sender}`)} <DateTime at={m.sentAt} />
        {m.removed ? ` (${t('console.reports.conversation.removed')})` : ''}
      </span>
      <span id={bodyId} className={bubble(m.sender)}>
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
