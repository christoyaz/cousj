// Warn or suspend the reported member from the report page (design 06 §9.3 Actions; demo scene DS-08). The step is the
// Sanctions page's own (DecideControls: the ladder hint, what the step does, the reason through the ReasonDialog, and
// a ban for an admin), applied with this report as the one it closes: the server records the step and closes the
// report as actioned in one call. The section shows only while the server would take the step (a report in review, or an
// escalated one for an admin); the server checks every rule again, role, state and party (R-3, R-15), and its refusal is
// shown as it came. The member is read once (admin_get_user is audited as user.view), under the key the Sanctions page
// uses, so the two pages share one read.
import { adminGetMember, type ReportDetail } from '@cousj/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { useStaff } from '../../auth/useStaff';
import { ErrorMessage } from '../../components/ErrorMessage';
import { DecideControls } from '../sanctions/DecideControls';
import { useFocusWhen } from './use-focus-when';

export function ReportSanction({ d }: { d: ReportDetail }) {
  const { t } = useTranslation();
  const staff = useStaff();
  // 'sent' until the report reads as closed, 'closed' after: a report reopened since offers the step again.
  const [step, setStep] = useState<'none' | 'sent' | 'closed'>('none');
  if (step === 'sent' && d.status === 'actioned') setStep('closed');
  if (step === 'closed' && d.status !== 'actioned') setStep('none');
  const applied = step !== 'none';
  const heading = useFocusWhen(applied);
  const target = d.target;
  const eligible =
    target !== null &&
    staff !== undefined &&
    staff !== null &&
    (d.status === 'in_review' || (d.status === 'escalated' && staff.admin));
  if (target === null || (!eligible && !applied)) return null;
  return (
    <section
      aria-labelledby="sanction-title"
      className="grid gap-4 rounded-md border border-border p-4"
    >
      <h2 id="sanction-title" ref={heading} tabIndex={-1} className="text-lg font-semibold">
        {t('console.reports.sanction.title')}
      </h2>
      {applied ? (
        <p role="status">{t('console.reports.sanction.done')}</p>
      ) : (
        <Controls reportId={d.id} userId={target.id} onApplied={() => setStep('sent')} />
      )}
    </section>
  );
}

function Controls({
  reportId,
  userId,
  onApplied,
}: {
  reportId: string;
  userId: string;
  onApplied: () => void;
}) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  // Read once: a refocus must not repeat the audited read; a change of the account invalidates ['sanction'].
  const member = useQuery({
    queryKey: ['sanction', 'member', userId],
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: async ({ signal }) => unwrap(await adminGetMember(client, userId, signal)),
  });
  if (member.data === undefined) {
    return member.isError ? (
      <ErrorMessage
        code={member.error instanceof ReadFailure ? member.error.code : 'unknown'}
        reference={reference}
      />
    ) : (
      <p role="status">{t('console.reports.sanction.loading')}</p>
    );
  }
  return (
    <DecideControls
      member={{
        userId,
        displayName: member.data.display_name,
        accountStatus: member.data.account_status,
        activeActionId: member.data.active_action_id,
        staffTarget: member.data.staff_roles.length > 0,
      }}
      reportIds={[reportId]}
      onApplied={() => {
        onApplied();
        // The report closed as actioned: read it and the queue again.
        void queryClient.invalidateQueries({ queryKey: ['report', reportId] });
        void queryClient.invalidateQueries({ queryKey: ['reports'] });
      }}
    />
  );
}
