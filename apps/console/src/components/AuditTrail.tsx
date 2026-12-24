// AuditTrail (design 06 §8.2, B20): the 20 newest audit rows of one entity as admin_entity_audit sends them, newest
// first, each with what happened, who did it, when (Beirut time) and the reason. The system, and an account with no
// profile any more, have their own words; a member is drawn as plain text (never a link here, the trail is a read of
// the log). A reason is member-independent staff text drawn as plain text, never as markup (06 §2). An action this
// build has no sentence for shows its code. A report's trail is keyed under the report (['report', id, 'audit']); a contest's and a
// member's have their own key (['audit', entity, id]), re-read after a decision without waiting for it. A failed read shows the
// console's sentence in this block only: the page around it stays.
import { adminEntityAudit, type AuditEntry } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../api/client-context';
import { ReadFailure, unwrap } from '../api/read-failure';
import { DateTime } from './DateTime';
import { ErrorMessage } from './ErrorMessage';
import { UserChip } from './UserChip';

export interface AuditTrailProps {
  entity: 'report' | 'dispute' | 'user';
  id: string;
  now?: Date;
}

export function AuditTrail({ entity, id, now }: AuditTrailProps) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const headingId = useId();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const query = useQuery({
    // A report's trail stays under the report's own key, so whatever re-reads the report re-reads it too.
    queryKey: entity === 'report' ? ['report', id, 'audit'] : ['audit', entity, id],
    queryFn: async ({ signal }) => unwrap(await adminEntityAudit(client, entity, id, signal)),
  });

  // A failed re-read is said; the entries read before stay under it, unless the caller was refused.
  const failed = query.isError ? (
    <ErrorMessage
      code={query.error instanceof ReadFailure ? query.error.code : 'unknown'}
      reference={reference}
    />
  ) : null;
  let body;
  if (query.data === undefined) {
    body = failed ?? <p role="status">{t('console.audit.loading')}</p>;
  } else if (query.data.length === 0) {
    body = <p className="text-muted-foreground">{t(`console.audit.empty.${entity}`)}</p>;
  } else {
    body = (
      <ol aria-label={t('console.audit.list')} className="grid gap-2">
        {query.data.map((row, index) => (
          <Entry key={index} row={row} now={now} />
        ))}
      </ol>
    );
  }
  return (
    <section aria-labelledby={headingId} className="grid gap-2 rounded-md border border-border p-4">
      <h2 id={headingId} className="text-lg font-semibold">
        {t('console.audit.title')}
      </h2>
      {query.data !== undefined ? failed : null}
      {body}
    </section>
  );
}

function Entry({ row, now }: { row: AuditEntry; now?: Date }) {
  const { t } = useTranslation();
  return (
    <li className="grid gap-1">
      <span className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-medium">
          {t(`console.audit.action.${row.action}`, { defaultValue: row.action })}
        </span>
        <span>
          {row.actor.kind === 'system' ? (
            t('console.audit.system')
          ) : (
            <UserChip
              member={
                row.actor.kind === 'member'
                  ? { id: row.actor.id, displayName: row.actor.displayName }
                  : null
              }
            />
          )}
        </span>
        <DateTime at={row.at} now={now} />
      </span>
      {row.reason === null ? null : <span className="whitespace-pre-wrap">{row.reason}</span>}
    </li>
  );
}
