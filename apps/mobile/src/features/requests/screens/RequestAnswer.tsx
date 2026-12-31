// M29 for the driver, wired to the insert quote (05 M29 Reads, Writes and States; 03 §4.3, §4.5; B15 part 5b;
// B33): a request on my trip is quoted with trip-quote's insert mode when the screen opens, and its stop's
// effect (the detour, the campus arrival, the late minutes) comes only from that quote. Accept sends the shown
// quote's id with accept_ride_request, `ackLateRisk` only after "Accept anyway"; while the quote is not in,
// Accept waits. S-STALE (05 §4.4): accept's route_changed or quote_expired is not shown as an error: a new quote
// is asked for, a line says the trip changed, and the driver answers again on the new numbers. The server alone
// judges a quote's expiry (a phone's clock may be off). Any other refusal of the accept shows as a red line
// above the bar until the next Accept; an accept port that throws is `unknown` (review round 1).
// The accept is a port: get_ride_request and accept_ride_request's client come with their route (decisions
// log, B33), and so does the quoter, which the route gives as @cousj/api-client's quoteInsert on the app's
// client (`(id, signal) => quoteInsert(getSupabase(), id, signal)`), keeping the Supabase client out of this
// feature's pure index.
import type { DriverTrip, PassengerTrip, RequesterTrip } from '@cousj/api-client';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { AppError } from '../../../lib/errors';
import { quotedDetail, useInsertQuote, type InsertQuoter } from '../insert-quote';
import { RequestMap } from '../components/RequestMap';
import { requestMapData } from '../request-map';
import type { RequestToQuote } from '../types';
import { RequestDetailScreen } from './RequestDetailScreen';

export interface AcceptWithQuote {
  routeQuoteId: string;
  ackLateRisk: boolean;
}

export interface RequestAnswerProps {
  request: RequestToQuote;
  /** Sends accept_ride_request; answers null when it went through, else the server's error. */
  accept: (input: AcceptWithQuote) => Promise<AppError | null>;
  onDecline: () => void;
  /** The decline being sent: its button is busy and Accept disabled. */
  declining?: boolean;
  /** Why the last Decline was refused: shown as a refused Accept is, above the bar, until the next answer. */
  declineError?: AppError;
  /** The name opens the other member's person card (M35). */
  onOpenPerson?: () => void;
  /** Leaves the page, from the Back over the map. */
  onBack?: () => void;
  quoter: InsertQuoter;
  /** The trip as the driver reads it, for the map; null while it is not read or cannot be (no map then). */
  trip?: DriverTrip | PassengerTrip | RequesterTrip | null;
  /** The trip changed under the driver (S-STALE): read it again, so the solid route is the new one too. */
  onStale?: () => void;
}

const UNKNOWN: AppError = { code: 'unknown', params: {} };
const STALE_CODES: ReadonlySet<AppError['code']> = new Set(['route_changed', 'quote_expired']);

export function RequestAnswer({
  request,
  accept,
  onDecline,
  declining = false,
  declineError,
  onOpenPerson,
  onBack,
  quoter,
  trip = null,
  onStale,
}: RequestAnswerProps) {
  const { state, retry, requote } = useInsertQuote(quoter, request.id);
  const [accepting, setAccepting] = useState(false);
  const [stale, setStale] = useState(false);
  const [refused, setRefused] = useState<AppError | null>(null);
  const sending = useRef(false);

  const onAccept = useCallback(
    (ackLateRisk: boolean) => {
      if (state.status !== 'ready' || sending.current) return;
      const { quote } = state;
      sending.current = true;
      setAccepting(true);
      setRefused(null);
      void (async () => {
        let error: AppError | null;
        try {
          error = await accept({ routeQuoteId: quote.quoteId, ackLateRisk });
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
    },
    [state, accept, requote, onStale],
  );

  // The dashed route comes from the quote; before it the map shows the current route and the point.
  const quoteRoute = state.status === 'ready' ? state.quote.route : undefined;
  const stopPoint = request.stopPoint ?? null;
  const mapData = useMemo(
    () => requestMapData(trip, quoteRoute, stopPoint),
    [trip, quoteRoute, stopPoint],
  );

  const detail =
    state.status === 'ready'
      ? quotedDetail(request, state.quote)
      : {
          ...request,
          pending:
            state.status === 'loading'
              ? ({ status: 'loading' } as const)
              : ({ status: 'error', error: state.error } as const),
        };

  return (
    <RequestDetailScreen
      detail={detail}
      map={mapData === null ? undefined : <RequestMap data={mapData} />}
      onBack={onBack}
      stale={stale}
      acceptError={refused ?? declineError}
      onRetryQuote={retry}
      busy={accepting ? 'accept' : declining ? 'decline' : undefined}
      onAccept={onAccept}
      onDecline={onDecline}
      onOpenPerson={onOpenPerson}
    />
  );
}
