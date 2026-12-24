// The messages captured with a report (design 06 §9.3), each with "Remove message" while the server would take it: for
// a report whose reporter did not share the conversation this is the only place to remove the reported message. The
// snapshot keeps the original text and no removed mark, so only a removal made on this page is shown.
import type { ReportDetail } from '@cousj/api-client';
import { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { DateTime } from '../../components/DateTime';
import { Button } from '../../components/ui/Button';
import { words } from './labels';
import { useRemoveMessage } from './remove-message';

export function EvidenceMessages({
  d,
  messages,
  removed,
  onRemoved,
  isDone,
  setDone,
}: {
  d: ReportDetail;
  messages: NonNullable<ReportDetail['evidence']>['messages'];
  removed: ReadonlySet<string>;
  onRemoved: (messageId: string) => void;
  isDone: boolean;
  setDone: (done: boolean) => void;
}) {
  const { t } = useTranslation();
  const baseId = useId();
  const list = useRef<HTMLUListElement>(null);
  // The snapshot keeps no quick-reply code, only the body, which for a quick reply is its code.
  const text = (body: string) => words(t, body, body);
  const remove = useRemoveMessage(d, {
    textOf: (id) => {
      const m = messages.find((x) => x.id === id);
      return m === undefined ? undefined : text(m.body);
    },
    onRemoved,
    isDone,
    setDone,
    // The button that opened the dialog is gone: the keyboard goes to the list, after the dialog's own focus return.
    onDone: () => setTimeout(() => list.current?.focus()),
  });

  return (
    <>
      {remove.done}
      <ul
        ref={list}
        tabIndex={-1}
        aria-label={t('console.reports.detail.messages')}
        className="grid gap-2"
      >
        {messages.map((m) => (
          <li
            key={m.id}
            className={`grid max-w-prose gap-1 rounded-md border border-border p-2 ${
              m.sender === 'target' ? 'justify-self-start' : 'justify-self-end'
            }`}
          >
            <span className="text-sm text-muted-foreground">
              {t(`console.reports.sender.${m.sender}`)} <DateTime at={m.sentAt} />
              {removed.has(m.id) ? ` (${t('console.reports.conversation.removed')})` : ''}
            </span>
            <span id={`${baseId}-${m.id}`} className="whitespace-pre-wrap">
              {text(m.body)}
            </span>
            {remove.ask === null || m.sender === 'other' || removed.has(m.id) ? null : (
              <Button
                variant="outline"
                className="justify-self-start"
                aria-describedby={`${baseId}-${m.id}`}
                onClick={() => remove.ask?.(m.id)}
              >
                {t('console.reports.conversation.remove')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {remove.refused}
      {remove.dialog}
    </>
  );
}
