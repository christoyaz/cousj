// The Decide controls of one member (design 06 §9.3 and §9.5): the step (warn, 7 or 30 days of suspension) with what it
// would do (admin_preview_sanction: nothing is written), and the two writes: apply the step (admin_apply_sanction) and
// lift the suspension or the ban that stands (admin_lift_sanction, the id from the member read; BanControl is the ban's
// button and dialog). The sanctions page and the member page each read the member once and pass what the controls
// need. Every write goes through the console's ReasonDialog:
// one request id for its whole life (a retry replays the request, 03 §1.4), and a refused call keeps the dialog and its
// text. The server decides who may act and checks every rule again (R-3, R-15). Account states and steps the server may
// add later read as a generic label, never as the raw value.
import {
  adminApplySanction,
  adminLiftSanction,
  adminPreviewSanction,
  SANCTION_ACTIONS,
  type SanctionAction,
  type SanctionApplied,
  type SanctionReasonCode,
} from '@cousj/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { DialogRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { useStaff } from '../../auth/useStaff';
import { BanControl } from './BanControl';
import {
  CALL_LIMIT_MS,
  CallFailed,
  Impact,
  refreshMember,
  useReadAfterFailure,
  type DecideMember,
} from './decide-shared';

export type { DecideMember };
import { categoryChoice, statusLabel, stepLabel } from './labels';
import { CHOICE, RADIO } from '../look';

// What a staff member may sanction from here: ban, deleting and unknown states are refused by the server too.
const SANCTIONABLE = ['active', 'suspended'];

function appliedLine(t: TFunction, action: string): string {
  if (action === 'warn') return t('console.sanctions.done.warn');
  return action === 'ban' ? t('console.sanctions.ban.done') : t('console.sanctions.done.suspend');
}
type Outcome =
  { kind: 'applied'; data: SanctionApplied } | { kind: 'lifted'; status: string; ban: boolean };

export function DecideControls({
  member,
  reportIds,
  onApplied,
}: {
  member: DecideMember;
  reportIds: readonly string[];
  /** Called once a step is recorded, so the page drops the reports it closed. */
  onApplied?: () => void;
}) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const [action, setAction] = useState<SanctionAction>('warn');
  const [dialog, setDialog] = useState<'apply' | 'lift' | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [reference, setReference] = useState(() => crypto.randomUUID().slice(0, 8));
  const queryClient = useQueryClient();
  // The caller's role only decides which admin-only controls show (ban, lift of a ban); the server refuses the rest.
  const staff = useStaff();
  const admin = staff?.admin === true;
  // True from the click to the answer: the mutation's own pending flag reaches the screen a tick later.
  const inFlight = useRef(false);
  // Released as soon as the write is answered, by the mutations themselves and not by mutate(): opening the next
  // dialog resets a mutation (dropping mutate()'s callbacks) while it still reads the member again, and Confirm
  // would then send nothing.
  const release = () => {
    inFlight.current = false;
  };

  // Warn, suspend and the lift of a suspension on a staff member are an admin's alone (06 §5.3; the server's
  // sanction_target): they are offered only once the caller is known to be an admin, so they stay hidden while the role
  // loads and when it cannot be read; the server refuses the rest.
  const staffTarget = member.staffTarget === true;
  const stepAllowed = !staffTarget || admin;
  const sanctionable = SANCTIONABLE.includes(member.accountStatus);
  const { userId, displayName } = member;
  const preview = useQuery({
    queryKey: ['sanction', 'preview', userId, action],
    enabled: sanctionable && stepAllowed,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: async ({ signal }) =>
      unwrap(await adminPreviewSanction(client, userId, action, signal)),
  });

  // A change of the account reads the preview again, and the member as either page read it: the Sanctions page's own
  // read (['sanction', 'member']) and the member page's (['user', 'detail']). A page that is not open reads it again on
  // the next visit, so it never shows or acts on the state from before the change.
  const refresh = () => refreshMember(queryClient);
  const readAfter = useReadAfterFailure();
  const apply = useMutation({
    onMutate: (result: ReasonResult) => setReference(result.clientRequestId.slice(0, 8)),
    mutationFn: async (result: ReasonResult) => {
      const answer = await adminApplySanction(
        client,
        {
          userId,
          action,
          reason: result.reason,
          userMessage: result.userMessage,
          ...(result.category === undefined
            ? {}
            : { reasonCode: result.category as SanctionReasonCode }),
          reportIds,
          clientRequestId: result.clientRequestId,
        },
        AbortSignal.timeout(CALL_LIMIT_MS),
      );
      if (answer.error !== null) throw new CallFailed(answer.error.code);
      return answer.data;
    },
    onError: (error) => {
      release();
      readAfter.failed(error);
    },
    onSuccess: async (data) => {
      release();
      readAfter.succeeded();
      setOutcome({ kind: 'applied', data });
      setDialog(null);
      onApplied?.();
      await refresh();
    },
  });
  const standingId = member.activeActionId;
  const isBan = member.accountStatus === 'banned';
  const lift = useMutation({
    onMutate: (result: ReasonResult) => setReference(result.clientRequestId.slice(0, 8)),
    mutationFn: async (result: ReasonResult) => {
      if (standingId === null) throw new CallFailed('invalid_state');
      const answer = await adminLiftSanction(
        client,
        {
          actionId: standingId,
          reason: result.reason,
          clientRequestId: result.clientRequestId,
        },
        AbortSignal.timeout(CALL_LIMIT_MS),
      );
      if (answer.error !== null) throw new CallFailed(answer.error.code);
      return answer.data;
    },
    onError: (error) => {
      release();
      readAfter.failed(error);
    },
    onSuccess: async (data) => {
      release();
      readAfter.succeeded();
      setOutcome({ kind: 'lifted', status: data.status, ban: isBan });
      setDialog(null);
      await refresh();
    },
  });
  const run = (mutation: typeof apply | typeof lift) => (result: ReasonResult) => {
    if (inFlight.current) return;
    inFlight.current = true;
    mutation.mutate(result);
  };
  const failure = (error: unknown) => (error instanceof CallFailed ? error.message : 'unknown');

  const suspension = action !== 'warn';
  const step = t(`console.sanctions.button.${action}`);
  const impact =
    preview.data === undefined ? null : (
      <Impact suspension={suspension} counts={preview.data} reports={reportIds.length} />
    );
  return (
    <div className="grid gap-4">
      {standingId !== null &&
      ((member.accountStatus === 'suspended' && stepAllowed) || (isBan && admin)) ? (
        <div>
          <Button
            variant="outline"
            onClick={() => {
              lift.reset();
              setDialog('lift');
            }}
          >
            {isBan ? t('console.sanctions.ban.lift.button') : t('console.sanctions.lift.button')}
          </Button>
        </div>
      ) : null}
      {isBan && staff !== null && staff !== undefined && !admin ? (
        <p>{t('console.sanctions.ban.lift.adminOnly')}</p>
      ) : null}

      {outcome === null ? null : (
        <section className="grid gap-1 rounded-md border border-border p-4">
          <div role="status" className="grid gap-1">
            {outcome.kind === 'lifted' ? (
              <p>
                {outcome.ban
                  ? t('console.sanctions.ban.lift.done', { status: statusLabel(t, outcome.status) })
                  : t('console.sanctions.lift.done', { status: statusLabel(t, outcome.status) })}
              </p>
            ) : (
              <>
                <p>{appliedLine(t, outcome.data.action)}</p>
                <Impact
                  suspension={outcome.data.action !== 'warn'}
                  counts={outcome.data}
                  reports={outcome.data.reports_actioned}
                />
              </>
            )}
          </div>
        </section>
      )}

      {!sanctionable ? (
        <p>{t('console.sanctions.member.closed')}</p>
      ) : !stepAllowed ? (
        staff === null || staff === undefined ? null : (
          <p>{t('console.sanctions.staffTarget.adminOnly')}</p>
        )
      ) : (
        <section aria-label={t('console.sanctions.step.legend')} className="grid gap-3">
          <fieldset className="grid gap-1">
            <legend className="font-medium">{t('console.sanctions.step.legend')}</legend>
            {SANCTION_ACTIONS.map((value) => (
              <label key={value} className={CHOICE}>
                <input
                  className={RADIO}
                  type="radio"
                  name="sanction-step"
                  value={value}
                  checked={action === value}
                  onChange={() => setAction(value)}
                />
                {stepLabel(t, value)}
              </label>
            ))}
          </fieldset>
          {preview.data === undefined ? null : (
            <p>{t('console.sanctions.hint', { step: stepLabel(t, preview.data.suggested) })}</p>
          )}
          {preview.isError ? (
            <div className="grid justify-items-start gap-2">
              <ErrorMessage
                code={preview.error instanceof ReadFailure ? preview.error.code : 'unknown'}
                reference={reference}
              />
              <Button
                variant="outline"
                onClick={() => void preview.refetch()}
                disabled={preview.isFetching}
              >
                {t('console.table.retry')}
              </Button>
            </div>
          ) : null}
          {impact === null ? null : (
            <div className="grid gap-1">
              <h3 className="font-medium">{t('console.sanctions.impact.title')}</h3>
              {impact}
            </div>
          )}
          <div>
            <Button
              disabled={preview.data === undefined}
              onClick={() => {
                apply.reset();
                setDialog('apply');
              }}
            >
              {step}
            </Button>
          </div>
        </section>
      )}

      {sanctionable && admin ? (
        <BanControl
          member={member}
          reportIds={reportIds}
          onDone={(data) => {
            setOutcome({ kind: 'applied', data });
            onApplied?.();
          }}
        />
      ) : null}

      <ReasonDialog
        open={dialog === 'apply'}
        onOpenChange={(open) => {
          setDialog(open ? 'apply' : null);
          if (!open) readAfter.closed();
        }}
        title={step}
        confirmLabel={
          suspension ? t('console.sanctions.confirm.suspend') : t('console.sanctions.confirm.warn')
        }
        allowUserMessage
        {...(suspension ? { category: categoryChoice(t) } : {})}
        destructive={suspension}
        pending={apply.isPending}
        consequence={
          <div className="grid gap-1">
            <p>{t('console.sanctions.dialog.target', { name: displayName })}</p>
            {impact}
            <p>{t('console.sanctions.dialog.informed')}</p>
            {apply.error === null ? null : (
              <DialogRefusal code={failure(apply.error)} reference={reference} />
            )}
          </div>
        }
        onConfirm={run(apply)}
      />
      <ReasonDialog
        open={dialog === 'lift'}
        onOpenChange={(open) => {
          setDialog(open ? 'lift' : null);
          if (!open) readAfter.closed();
        }}
        title={isBan ? t('console.sanctions.ban.lift.title') : t('console.sanctions.lift.title')}
        confirmLabel={
          isBan ? t('console.sanctions.ban.lift.confirm') : t('console.sanctions.lift.confirm')
        }
        pending={lift.isPending}
        consequence={
          <div className="grid gap-1">
            <p>{t('console.sanctions.dialog.target', { name: displayName })}</p>
            <p>
              {isBan
                ? t('console.sanctions.ban.lift.summary')
                : t('console.sanctions.lift.summary')}
            </p>
            {lift.error === null ? null : (
              <DialogRefusal code={failure(lift.error)} reference={reference} />
            )}
          </div>
        }
        onConfirm={run(lift)}
      />
    </div>
  );
}
