// M29 for the passenger, an invite to answer (05 M29; 03 §3.7, §4.5, DL-13; B32 part 4): the pickup range comes
// only from the passenger's own invite quote (trip-quote's invite mode, asked when the screen opens, the same
// 10 s hook as the driver's insert quote, `useRequestQuote`), so until it is in the line says so and Accept waits. Decline needs no
// quote. Accept sends the shown quote's id and never the late-risk acknowledgement: the driver gave it when
// inviting (03 §4.5 step 16), and a fresh quote that newly breaks the promise or grows the detour makes the
// invite stale on the server (DL-13), which the route shows as a closed state. S-STALE (05 §4.4): route_changed
// or quote_expired asks for a new quote and a line says the trip changed. Any other refusal shows above the bar
// until the next answer. The quoter is a port, as RequestAnswer's is: the route gives the api-client's call.
import { type ReactNode, useCallback, useRef, useState } from 'react';
import type { AppError } from '../../../lib/errors';
import { quotedInvite, useRequestQuote, type InviteQuoter } from '../insert-quote';
import type { InviteToQuote } from '../types';
import type { AcceptWithQuote } from './RequestAnswer';
import { RequestDetailScreen } from './RequestDetailScreen';

export interface InviteAnswerProps {
  invite: InviteToQuote;
  /** Sends accept_ride_request; answers null when it went through, else the server's error. */
  accept: (input: AcceptWithQuote) => Promise<AppError | null>;
  onDecline: () => void;
  /** The decline being sent: its button is busy and Accept disabled. */
  declining?: boolean;
  /** Why the last Decline was refused: shown as a refused Accept is, above the bar. */
  declineError?: AppError;
  /** The name opens the other member's person card (M35). */
  onOpenPerson?: () => void;
  quoter: InviteQuoter;
  /** The trip changed under the passenger (S-STALE), for a caller that shows more of it. */
  onStale?: () => void;
  /** The seat's cost share (05 M29). */
  cost?: ReactNode;
}

const UNKNOWN: AppError = { code: 'unknown', params: {} };
const STALE_CODES: ReadonlySet<AppError['code']> = new Set(['route_changed', 'quote_expired']);

export function InviteAnswer({
  invite,
  accept,
  onDecline,
  declining = false,
  declineError,
  onOpenPerson,
  quoter,
  onStale,
  cost,
}: InviteAnswerProps) {
  const { state, retry, requote } = useRequestQuote(quoter, invite.id);
  const [accepting, setAccepting] = useState(false);
  const [stale, setStale] = useState(false);
  const [refused, setRefused] = useState<AppError | null>(null);
  const sending = useRef(false);

  const onAccept = useCallback(() => {
    if (state.status !== 'ready' || sending.current) return;
    const { quote } = state;
    sending.current = true;
    setAccepting(true);
    setRefused(null);
    void (async () => {
      let error: AppError | null;
      try {
        // Never `ackLateRisk: true`: an invite's passenger acknowledges nothing (03 §4.5 step 16).
        error = await accept({ routeQuoteId: quote.quoteId, ackLateRisk: false });
      } catch {
        error = UNKNOWN;
      }
      sending.current = false;
      setAccepting(false);
      if (error !== null && STALE_CODES.has(error.code)) {
        setStale(true);
        requote();
        onStale?.();
      } else if (error !== null) {
        setRefused(error);
      }
    })();
  }, [state, accept, requote, onStale]);

  const detail =
    state.status === 'ready'
      ? quotedInvite(invite, state.quote)
      : {
          ...invite,
          pending:
            state.status === 'loading'
              ? ({ status: 'loading' } as const)
              : ({ status: 'error', error: state.error } as const),
        };

  return (
    <RequestDetailScreen
      detail={detail}
      stale={stale}
      acceptError={refused ?? declineError}
      onRetryQuote={retry}
      busy={accepting ? 'accept' : declining ? 'decline' : undefined}
      onAccept={onAccept}
      onDecline={onDecline}
      onOpenPerson={onOpenPerson}
      cost={cost}
    />
  );
}
