// The ban (design 06 §9.3, §9.5; B40 ban): an admin's step with no end, behind the typed word BAN. It is its own button,
// not a radio of the ladder, so a click on a step never lands on it. The page does not decide who may ban: a moderator is
// refused (`forbidden`), and a ban without a sign-in under ten minutes old is refused (`reauth_required`, 08 §5.9, the
// server's step-up rule); the server's sentence shows in the dialog, which keeps its text and its request id so that
// signing in and confirming again replays the same request (03 §1.4). What a ban does is read from the preview only
// once the dialog is open (admin_preview_sanction, nothing written).
import {
  adminApplySanction,
  adminPreviewSanction,
  type SanctionApplied,
  type SanctionReasonCode,
} from '@cousj/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { DialogRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import {
  CALL_LIMIT_MS,
  CallFailed,
  Impact,
  refreshMember,
  useReadAfterFailure,
  type DecideMember,
} from './decide-shared';
import { categoryChoice } from './labels';
import { DESTRUCTIVE_OUTLINE } from '../look';

/** The word the staff member types before Confirm (06 §8.2). */
const BAN_WORD = 'BAN';

export function BanControl({
  member,
  reportIds,
  onDone,
}: {
  member: DecideMember;
  reportIds: readonly string[];
  /** Called once the ban is recorded, with the server's answer. */
  onDone: (data: SanctionApplied) => void;
}) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const readAfter = useReadAfterFailure();
  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState(() => crypto.randomUUID().slice(0, 8));
  // True from the click to the answer: the mutation's own pending flag reaches the screen a tick later.
  const inFlight = useRef(false);
  const { userId, displayName } = member;

  const preview = useQuery({
    queryKey: ['sanction', 'preview', userId, 'ban'],
    enabled: open,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: async ({ signal }) =>
      unwrap(await adminPreviewSanction(client, userId, 'ban', signal)),
  });
  // By the mutation itself, as soon as the write is answered: reopening the dialog resets it, which drops
  // mutate()'s callbacks while the member is still being read again.
  const release = () => {
    inFlight.current = false;
  };
  const apply = useMutation({
    onMutate: (result: ReasonResult) => setReference(result.clientRequestId.slice(0, 8)),
    mutationFn: async (result: ReasonResult) => {
      const answer = await adminApplySanction(
        client,
        {
          userId,
          action: 'ban',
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
    onSuccess: async (data) => {
      release();
      readAfter.succeeded();
      setOpen(false);
      onDone(data);
      await refreshMember(queryClient);
    },
    onError: (error) => {
      release();
      readAfter.failed(error);
    },
  });
  const confirm = (result: ReasonResult) => {
    if (inFlight.current) return;
    inFlight.current = true;
    apply.mutate(result);
  };

  const title = t('console.sanctions.ban.title');
  return (
    <div className="grid gap-2">
      <div>
        <Button
          variant="outline"
          className={DESTRUCTIVE_OUTLINE}
          onClick={() => {
            apply.reset();
            setOpen(true);
          }}
        >
          {t('console.sanctions.ban.button')}
        </Button>
      </div>
      <ReasonDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) readAfter.closed();
        }}
        title={title}
        confirmLabel={t('console.sanctions.ban.confirm')}
        confirmWord={BAN_WORD}
        destructive
        allowUserMessage
        category={categoryChoice(t)}
        pending={apply.isPending}
        // Not confirmed blind: if what the ban does could not be read, opening the dialog again reads it (06 §8.2).
        blocked={preview.isError}
        consequence={
          <div className="grid gap-1">
            <p>{t('console.sanctions.dialog.target', { name: displayName })}</p>
            <p>{t('console.sanctions.ban.summary')}</p>
            {preview.data === undefined ? null : (
              <Impact suspension counts={preview.data} reports={reportIds.length} />
            )}
            {preview.isError ? (
              <ErrorMessage
                code={preview.error instanceof ReadFailure ? preview.error.code : 'unknown'}
                reference={reference}
              />
            ) : null}
            <p>{t('console.sanctions.dialog.informed')}</p>
            {apply.error === null ? null : (
              <DialogRefusal
                code={apply.error instanceof CallFailed ? apply.error.message : 'unknown'}
                reference={reference}
              />
            )}
          </div>
        }
        onConfirm={confirm}
      />
    </div>
  );
}
