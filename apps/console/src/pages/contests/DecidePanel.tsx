// The Decide panel of the contest detail (design 06 §9.4 Decision, with S0-136's right-hand panel): the decisions the
// subject allows as a radio list, the booking's end state when the decision leaves a choice, one confirm button named
// after the choice, and the ReasonDialog for the reason and the optional message to the members told (both, or the driver alone for a
// late-arrival contest). The call is
// admin_resolve_dispute through @cousj/api-client, with p_marks built from the contest's pending marks and no amount
// (no money before X6). The dialog keeps one request id for its whole life (a retry replays the request, 03 §1.4) and
// a refused decision keeps the dialog and its text. The server decides who may decide and checks every rule again
// (R-3, R-15); this panel only keeps the moderator from sending what the server would refuse.
import { adminResolveDispute, type DisputeDetail } from '@cousj/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import {
  bookingEndsFor,
  decisionsFor,
  marksFor,
  type BookingEnd,
  type DecisionValue,
} from './decide';
import { contestLabel } from './labels';
import { CARD, CHOICE, RADIO } from '../look';

// Long enough for a slow link, short enough that a stuck call frees the dialog; the request id makes a retry safe.
const CALL_LIMIT_MS = 20_000;

class DecisionFailed extends Error {}

// Answers after which the decision may have been recorded all the same (edge_blocked: a gateway answered).
const UNSURE = ['network', 'timeout', 'unknown', 'edge_blocked'];

function Choice({
  name,
  value,
  label,
  checked,
  onSelect,
}: {
  name: string;
  value: string;
  label: string;
  checked: boolean;
  onSelect: () => void;
}) {
  return (
    <label className={CHOICE}>
      <input
        className={RADIO}
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onSelect}
      />
      {label}
    </label>
  );
}

export function DecidePanel({
  d,
  onDecided,
  onChanged,
}: {
  d: DisputeDetail;
  onDecided: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const [decision, setDecision] = useState<DecisionValue | null>(null);
  const [end, setEnd] = useState<BookingEnd | null>(null);
  const [open, setOpen] = useState(false);
  // True from the click to the answer: the mutation's own pending flag reaches the screen a tick later.
  const inFlight = useRef(false);
  // The reference of an unknown error is the start of the request id the console sent (design 06 ErrorMessage row).
  const [reference, setReference] = useState('');

  const decisions = decisionsFor(d.subject);
  // A trip-level late-arrival contest has no booking: nothing to end, and the call sends a null state.
  const late = d.subject === 'late_arrival';
  const ends = decision === null ? [] : bookingEndsFor(d.subject, decision);
  const chosenEnd =
    ends.length === 1 ? (ends[0] ?? null) : end !== null && ends.includes(end) ? end : null;
  const ready = decision !== null && (late || chosenEnd !== null);

  // Such an answer is owed a fresh read once the dialog is closed, never under it (06 §8.4).
  const owed = useRef(false);
  const closed = (next: boolean) => {
    setOpen(next);
    if (next || !owed.current) return;
    owed.current = false;
    // Nothing waits for the trail: a slow one must not hold the panel.
    void queryClient.invalidateQueries({ queryKey: ['audit', 'dispute', d.id] });
    void queryClient.invalidateQueries({ queryKey: ['contest', d.id] });
    void queryClient.invalidateQueries({ queryKey: ['contests'] });
  };
  const decide = useMutation({
    onMutate: (result: ReasonResult) => setReference(result.clientRequestId.slice(0, 8)),
    mutationFn: async (result: ReasonResult) => {
      if (decision === null || (!late && chosenEnd === null))
        throw new DecisionFailed('invalid_input');
      const answer = await adminResolveDispute(
        client,
        {
          disputeId: d.id,
          decision,
          bookingStatus: late ? null : chosenEnd,
          marks: marksFor(decision, d.pending_marks),
          reason: result.reason,
          userMessage: result.userMessage,
          clientRequestId: result.clientRequestId,
        },
        AbortSignal.timeout(CALL_LIMIT_MS),
      );
      if (answer.error !== null) throw new DecisionFailed(answer.error.code);
      return answer.data;
    },
    // The contest changed under the moderator (another decision, a mark moved): read it again, or every retry
    // would repeat the refusal from the marks it was opened with. The dialog and its text stay.
    onError: async (error) => {
      // A later, definite refusal says nothing about an earlier lost answer: the read stays owed.
      if (!(error instanceof DecisionFailed) || UNSURE.includes(error.message)) owed.current = true;
      if (error instanceof DecisionFailed && error.message === 'invalid_state') onChanged();
      if (
        error instanceof DecisionFailed &&
        (error.message === 'invalid_state' || error.message === 'invalid_input')
      ) {
        void queryClient.invalidateQueries({ queryKey: ['audit', 'dispute', d.id] });
        await queryClient.invalidateQueries({ queryKey: ['contest', d.id] });
      }
    },
    onSuccess: async () => {
      owed.current = false;
      onDecided();
      void queryClient.invalidateQueries({ queryKey: ['audit', 'dispute', d.id] });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['contest', d.id] }),
        queryClient.invalidateQueries({ queryKey: ['contests'] }),
      ]);
    },
  });

  const title = t('console.contests.decide.title');
  let body;
  if (decisions.length === 0 || (d.booking === null && !late)) {
    body = <p>{t('console.contests.decide.unsupported')}</p>;
  } else {
    const chosenLabel = decision === null ? null : contestLabel(t, 'decision', decision);
    body = (
      <>
        <fieldset className="grid gap-1">
          <legend className="font-medium">{t('console.contests.decide.choice')}</legend>
          {decisions.map((value) => (
            <Choice
              key={value}
              name="decision"
              value={value}
              label={contestLabel(t, 'decision', value)}
              checked={decision === value}
              onSelect={() => {
                setDecision(value);
                setEnd(null);
              }}
            />
          ))}
        </fieldset>
        {ends.length < 2 ? null : (
          <fieldset className="grid gap-1">
            <legend className="font-medium">{t('console.contests.decide.bookingEnd')}</legend>
            {ends.map((value) => (
              <Choice
                key={value}
                name="booking-end"
                value={value}
                label={t(`console.contests.bookingEnd.${value}`)}
                checked={end === value}
                onSelect={() => setEnd(value)}
              />
            ))}
          </fieldset>
        )}
        <Button
          disabled={!ready}
          onClick={() => {
            decide.reset();
            setOpen(true);
          }}
        >
          {chosenLabel === null
            ? t('console.contests.decide.button.idle')
            : t('console.contests.decide.button.chosen', { decision: chosenLabel })}
        </Button>
        <ReasonDialog
          open={open}
          onOpenChange={closed}
          title={t('console.contests.decide.dialogTitle')}
          confirmLabel={
            chosenLabel === null
              ? t('console.contests.decide.button.idle')
              : t('console.contests.decide.button.chosen', { decision: chosenLabel })
          }
          allowUserMessage
          pending={decide.isPending}
          consequence={
            <div className="grid gap-1">
              {chosenLabel === null || !ready ? null : (
                <>
                  <p>{t('console.contests.decide.summary', { decision: chosenLabel })}</p>
                  {chosenEnd === null ? null : (
                    <p>
                      {t('console.contests.decide.endsAs', {
                        end: t(`console.contests.bookingEnd.${chosenEnd}`),
                      })}
                    </p>
                  )}
                  <p>{t('console.contests.decide.marks', { count: d.pending_marks.length })}</p>
                </>
              )}
              <p>
                {t(
                  late
                    ? 'console.contests.decide.informedDriver'
                    : 'console.contests.decide.informed',
                )}
              </p>
              {decide.error === null ? null : (
                <ErrorMessage
                  code={decide.error instanceof DecisionFailed ? decide.error.message : 'unknown'}
                  reference={reference}
                />
              )}
            </div>
          }
          onConfirm={(result) => {
            if (inFlight.current) return;
            inFlight.current = true;
            decide.mutate(result, {
              onSettled: () => {
                inFlight.current = false;
              },
            });
          }}
        />
      </>
    );
  }
  return (
    <section aria-labelledby="decide-title" className={`grid gap-4 ${CARD}`}>
      <h2 id="decide-title" className="text-lg font-semibold">
        {title}
      </h2>
      {body}
    </section>
  );
}
