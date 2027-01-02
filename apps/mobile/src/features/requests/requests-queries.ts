// M13's read (05 M13 Reads, §4.4, §7.2; B33 Z2): list_ride_requests through @cousj/api-client for the three
// boxes, To answer, Sent and History, and my own open request pins (list_my_passenger_requests, shown first
// under Sent, S0-99), in parallel under 05 §4.4's 10 s. The rows are mapped to the typed rows
// the screen takes (types.ts). A read left behind (the page gone) is aborted and its answer dropped; refetch()
// reads again, and an error stays, retrying, until the new answer comes (07 ErrorState), as useMyTrips does. The
// tab stays mounted, so it reads again each time it comes back into view (after a request, an accept or a
// withdraw), keeping the shown rows until the new answer (05 §4.4 S-STALE: the screen never keeps an old answer
// over a new one).
import { listMyPassengerRequests, listRideRequests, type RpcResult } from '@cousj/api-client';
import type { MyPassengerRequest, RideRequestBox, RideRequestRow } from '@cousj/schemas';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useReadAgain } from '../../lib/app-active';
import { getSupabase } from '../../lib/supabase';
import { beginTabRead, publishTabCount } from '../../lib/tab-count-store';
import type {
  HistoryItem,
  OtherMember,
  RequestsState,
  SentItem,
  ToAnswerItem,
  TripRef,
} from './types';

export const RIDE_REQUESTS_TIMEOUT_MS = 10_000;
const EXPIRY_MARGIN_MS = 1_000;
/** Longer than the read's own limit, so a second ask never cuts off the first. */
const EXPIRY_AGAIN_MS = 30_000;

export interface RideRequestBoxes {
  toAnswer: readonly RideRequestRow[];
  sent: readonly RideRequestRow[];
  history: readonly RideRequestRow[];
}

type Member = NonNullable<RideRequestRow['otherMember']>;

const member = (from: Member): OtherMember => {
  const { firstName, lastName, verified, reliability } = from;
  return {
    name: `${firstName} ${lastName}`,
    verified,
    ...(reliability === undefined ? {} : { reliability }),
    ...(from.hasPhoto === true ? { photo: { memberId: from.id } } : {}),
  };
};

const tripRef = ({ trip }: RideRequestRow): TripRef => ({
  departureAt: trip.departureAt,
  campusCode: trip.campus.code,
  campus: trip.campus.shortName,
  direction: trip.direction,
});

/** The outcome the copy has words for (decisions log, B33); null for the others, which wait for their sentence. */
function outcomeOf(row: RideRequestRow): HistoryItem['outcome'] | null {
  // An invite (B32) has no words yet either.
  if (row.kind !== 'request') return null;
  if (row.status === 'expired') return 'expired';
  if (row.role !== 'passenger') return null;
  if (row.status === 'accepted') return 'acceptedByThem';
  if (row.status === 'withdrawn' && row.closedReason === 'sibling_accepted') return 'withdrawnAuto';
  return null;
}

/**
 * M13's state from the three boxes. A row whose other member the server hides has no name to show and is left
 * out. A To answer row carries no effect here: use-row-effects.ts asks each one's insert quote.
 */
export function toRequestsState(
  boxes: RideRequestBoxes,
  pins: readonly MyPassengerRequest[] = [],
): Extract<RequestsState, { status: 'ready' }> {
  const toAnswer: ToAnswerItem[] = [];
  for (const row of boxes.toAnswer) {
    if (row.otherMember !== null) {
      toAnswer.push({
        kind: row.kind,
        id: row.id,
        otherMember: member(row.otherMember),
        trip: tripRef(row),
        tripVersion: `${row.trip.routeVersion}:${row.trip.editSeq}:${row.trip.departureAt}`,
        ...(row.trip.latestArrivalAt === null ? {} : { promiseAt: row.trip.latestArrivalAt }),
      });
    }
  }
  const sent: SentItem[] = pins.map((pin) => ({
    kind: 'rideRequest',
    id: pin.id,
    area: pin.pinLabel,
    campus: pin.campus.shortName,
    direction: pin.direction,
    at: pin.neededAt,
  }));
  for (const row of boxes.sent) {
    if (row.otherMember !== null) {
      sent.push({
        kind: row.kind,
        id: row.id,
        otherMember: member(row.otherMember),
        trip: tripRef(row),
      });
    }
  }
  const history: HistoryItem[] = [];
  for (const row of boxes.history) {
    const outcome = outcomeOf(row);
    if (row.otherMember !== null && outcome !== null && row.decidedAt !== null) {
      history.push({
        id: row.id,
        otherMember: member(row.otherMember),
        outcome,
        at: row.decidedAt,
      });
    }
  }
  return { status: 'ready', toAnswer, sent, history };
}

/** The Requests tab's badge (05 §3.3): the cards To answer shows, so a row the server hides is not counted. */
export function toAnswerCount(rows: readonly RideRequestRow[]): number {
  return rows.filter((row) => row.otherMember !== null).length;
}

function settled(
  toAnswer: RpcResult<RideRequestRow[]>,
  sent: RpcResult<RideRequestRow[]>,
  history: RpcResult<RideRequestRow[]>,
  pins: RpcResult<MyPassengerRequest[]>,
): RequestsState {
  if (
    toAnswer.error !== null ||
    sent.error !== null ||
    history.error !== null ||
    pins.error !== null
  ) {
    return { status: 'error' };
  }
  return toRequestsState(
    { toAnswer: toAnswer.data, sent: sent.data, history: history.data },
    pins.data,
  );
}

export function useRideRequests(): { state: RequestsState; refetch: () => void } {
  const [state, setState] = useState<RequestsState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  /** When the pending rows of the last good read expire, in ms. */
  const [expiries, setExpiries] = useState<readonly number[]>([]);
  useEffect(() => {
    let live = true;
    const ticket = beginTabRead();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RIDE_REQUESTS_TIMEOUT_MS);
    const client = getSupabase();
    const read = (box: RideRequestBox) => listRideRequests(client, box, controller.signal);
    void Promise.all([
      read('to_answer'),
      read('sent'),
      read('history'),
      listMyPassengerRequests(client, controller.signal),
    ])
      .then(
        ([toAnswer, sent, history, pins]) => {
          if (
            live &&
            toAnswer.error === null &&
            sent.error === null &&
            history.error === null &&
            pins.error === null
          ) {
            setExpiries(
              [...toAnswer.data, ...sent.data, ...pins.data].map((row) =>
                Date.parse(row.expiresAt),
              ),
            );
          }
          return settled(toAnswer, sent, history, pins);
        },
        (): RequestsState => ({ status: 'error' }),
      )
      .then((next) => {
        if (live) {
          // The Requests badge follows the To answer list on screen; a failed read leaves it as it was.
          if (next.status === 'ready') publishTabCount('requests', next.toAnswer.length, ticket);
          // A failed read leaves rows already shown, under the refresh strip (05 §4.1 S-ERR).
          setState((last) =>
            next.status === 'error' && last.status === 'ready'
              ? { ...last, stale: { retrying: false } }
              : next,
          );
        }
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);
  // 05 M13 Accept: a request leaves at its expiry without a reload. The server judges the expiry, so the boxes
  // are only read again then; a row the phone already counts as expired (a clock ahead, a read that failed) is
  // asked about again after a while.
  useEffect(() => {
    if (expiries.length === 0) return undefined;
    const now = Date.now();
    const waits = expiries.map((at) => (at > now ? at - now + EXPIRY_MARGIN_MS : EXPIRY_AGAIN_MS));
    const timer = setTimeout(() => setAttempt((count) => count + 1), Math.min(...waits));
    return () => clearTimeout(timer);
  }, [expiries, attempt]);
  const refetch = useCallback(() => {
    setState((last) => {
      if (last.status === 'error') return { status: 'error', retrying: true };
      if (last.status === 'ready' && last.stale) return { ...last, stale: { retrying: true } };
      return last;
    });
    setAttempt((count) => count + 1);
  }, []);
  // The first focus is the first read's; each later one reads again.
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focused.current) setAttempt((count) => count + 1);
      focused.current = true;
    }, []),
  );
  useReadAgain(refetch);
  return { state, refetch };
}
