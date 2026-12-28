// The member of the sanctions page: the account (name, state, end of a suspension) read once, then the Decide controls
// (the ladder hint, the step with what it would do, apply and lift: DecideControls). The server decides who may act and
// checks every rule again (R-3, R-15). Account states the server may add later read as a generic label, never as the
// raw value.
import { adminGetMember } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { DateTime } from '../../components/DateTime';
import { ErrorMessage } from '../../components/ErrorMessage';
import { Button } from '../../components/ui/Button';
import { DecideControls } from './DecideControls';
import { statusLabel } from './labels';
import { CARD } from '../look';

export function MemberPanel({
  userId,
  reportIds,
  onChange,
  onApplied,
}: {
  userId: string;
  reportIds: readonly string[];
  onChange: () => void;
  /** Called once a step is recorded, so the page drops the reports it closed. */
  onApplied: () => void;
}) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));

  // Read once: admin_get_user writes a `user.view` audit row per call, so a refocus must not repeat it. A change
  // of the account invalidates the ['sanction'] keys instead; a member opened again within the cache time
  // (5 minutes) shows the earlier read, and the server checks every rule again on any step.
  const member = useQuery({
    queryKey: ['sanction', 'member', userId],
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: async ({ signal }) => unwrap(await adminGetMember(client, userId, signal)),
  });

  if (member.isError && member.data === undefined) {
    return (
      <div className="grid gap-4">
        {member.error instanceof ReadFailure && member.error.code === 'not_found' ? (
          <p role="alert">{t('console.sanctions.member.notFound')}</p>
        ) : (
          <>
            <ErrorMessage
              code={member.error instanceof ReadFailure ? member.error.code : 'unknown'}
              reference={reference}
            />
            <Button
              variant="outline"
              onClick={() => void member.refetch()}
              disabled={member.isFetching}
            >
              {t('console.table.retry')}
            </Button>
          </>
        )}
        <Button variant="outline" onClick={onChange}>
          {t('console.sanctions.member.change')}
        </Button>
      </div>
    );
  }
  if (member.data === undefined) return <p role="status">{t('console.sanctions.loading')}</p>;

  return (
    <div className="grid gap-4">
      {/* A failed re-read keeps the member shown and says so above them. */}
      {member.isError ? (
        <ErrorMessage
          code={member.error instanceof ReadFailure ? member.error.code : 'unknown'}
          reference={reference}
        />
      ) : null}
      <section aria-label={t('console.sanctions.member.title')} className={`grid gap-2 ${CARD}`}>
        <h2 className="text-lg font-semibold">{member.data.display_name}</h2>
        <p>
          {t('console.sanctions.member.account', {
            status: statusLabel(t, member.data.account_status),
          })}
        </p>
        {member.data.suspended_until === null ? null : (
          <p>
            {t('console.sanctions.member.suspendedUntil')}{' '}
            <DateTime at={member.data.suspended_until} />
          </p>
        )}
        <div>
          <Button variant="outline" onClick={onChange}>
            {t('console.sanctions.member.change')}
          </Button>
        </div>
      </section>
      <div className={`${CARD} has-[>:empty]:hidden`}>
        <DecideControls
          member={{
            userId,
            displayName: member.data.display_name,
            accountStatus: member.data.account_status,
            activeActionId: member.data.active_action_id,
            staffTarget: member.data.staff_roles.length > 0,
          }}
          reportIds={reportIds}
          onApplied={onApplied}
        />
      </div>
    </div>
  );
}
