// What the Requests tab (M13) shows, as typed props: the rows of `list_ride_requests` for the boxes
// to_answer, sent and history (05 M13), already mapped by the caller. Every instant is an ISO timestamp from
// the server; the screen writes it in Beirut time. The other member carries only the full name and the
// boolean `verified` (S0-35): no role, no e-mail.
import type { TripDirection } from '../../ui';
import type { Reliability } from '../../ui/ReliabilityCounts';
import { type AvatarPhoto } from '../../ui';

export interface OtherMember {
  /** Their photo, when the read says there is one (X1). */
  photo?: AvatarPhoto;
  /** The full name from the IdP (05 §4.3 Names). */
  name: string;
  verified: boolean;
  /** X4 (05 M29, M13), absent while ratings are off. */
  reliability?: Reliability;
}

export interface TripRef {
  /** The trip's departure, which gives its day. */
  departureAt: string;
  /** The campus code from the campuses table ("CST"). */
  campusCode: string;
  /** The campus's short name ("CST Mar Roukoz"), for the spoken line. */
  campus: string;
  direction: TripDirection;
}

/** A request on my trip (I drive) or an invite to me (I ride): the row opens M29 (S0-107). */
export type ToAnswerItem =
  | {
      kind: 'request';
      id: string;
      otherMember: OtherMember;
      trip: TripRef;
      /** The driver's promise; a to-campus trip's only. */
      promiseAt?: string;
      /** What the trip looked like at the last read; a change means the quoted effect is out of date. */
      tripVersion?: string;
      /**
       * The detour the stop adds, in whole minutes, and the new arrival at the campus with the stop. Both come
       * from the insert quote (B15): the list's rows carry neither, so use-row-effects.ts asks it per request,
       * and the card has no effect line until it answers.
       */
      extraMinutes?: number;
      campusEtaAt?: string;
      /** Set when the stop breaks the driver's promise (`breaks_promise`). */
      lateRisk?: { minutes: number; promiseAt: string };
    }
  | {
      kind: 'invite';
      id: string;
      otherMember: OtherMember;
      trip: TripRef;
      /**
       * The pickup range and the latest arrival, from the passenger's invite quote: the list's rows carry none, so
       * the card has no pickup line until a caller has them (M29 asks for the quote).
       */
      pickupFrom?: string;
      pickupTo?: string;
      arrivesBy?: string;
    };

/** What I sent: my ride request pin (S0-99), a request to a driver (S0-107) or an invite to a passenger. */
export type SentItem =
  | {
      kind: 'rideRequest';
      id: string;
      /** The pin's area label ("Jal el Dib"). */
      area: string;
      /** The campus's short name ("CST Mar Roukoz"). */
      campus: string;
      direction: TripDirection;
      /** Arrive by (to the campus) or leave at (from it). */
      at: string;
    }
  | { kind: 'request' | 'invite'; id: string; otherMember: OtherMember; trip: TripRef };

/** A request or invite of the last 7 days that is closed. */
export interface HistoryItem {
  id: string;
  otherMember: OtherMember;
  /**
   * `acceptedByThem`: the other member accepted my request (the one accepted line the copy has words
   * for); `withdrawnAuto`: my request, withdrawn when another was accepted. What I accepted myself (an
   * invite, a request on my trip) waits for its sentence (decisions log, B33).
   */
  outcome: 'acceptedByThem' | 'expired' | 'withdrawnAuto';
  at: string;
}

/**
 * M29, one request or invite to answer (05 M29 `get_ride_request`), already mapped by the caller: a request
 * on my trip (I drive) shows the requester's stop and what it changes; an invite to me (I ride) shows the
 * pickup. The effect and the late risk are to-campus lines (03: breaks_promise is to_campus only).
 */
export type RequestDetail =
  | {
      kind: 'request';
      id: string;
      otherMember: OtherMember;
      trip: TripRef;
      /** The requester asks for the weekly seat on the trip's weekday (B37). */
      weekly?: true;
      /** The requester's exact point, as the driver sees it ("Jal el Dib, by the bus stop"). */
      stopLabel: string;
      /** Where that point is on the map (M29's map); absent when the read gave none. */
      stopPoint?: { lat: number; lng: number };
      extraMinutes: number;
      /** The new arrival at the campus with the stop. */
      campusEtaAt: string;
      promiseAt: string;
      /** Set when the stop breaks the promise (`breaks_promise`): by how many minutes. */
      lateMinutes?: number;
      note?: string;
    }
  | {
      kind: 'invite';
      id: string;
      otherMember: OtherMember;
      trip: TripRef;
      pickupFrom: string;
      pickupTo: string;
      arrivesBy: string;
      note?: string;
    };

/** A request on my trip as M29 shows it, its stop's effect from the insert quote (B33). */
export type RequestOnMyTrip = Extract<RequestDetail, { kind: 'request' }>;

/**
 * A request on my trip before its insert quote is in (B33): what get_ride_request gives, without the effect
 * that trip-quote works out (the detour, the campus arrival, the late minutes).
 */
export type RequestToQuote = Omit<RequestOnMyTrip, 'extraMinutes' | 'campusEtaAt' | 'lateMinutes'>;

/** An invite to me as M29 shows it, its pickup range from the passenger's own invite quote (B32 part 4). */
export type InviteOnMyRide = Extract<RequestDetail, { kind: 'invite' }>;

/**
 * An invite to me before its invite quote is in: what get_ride_request gives, without the pickup range that
 * trip-quote's invite mode works out. `arrivesBy` is the driver's fixed promise (to the campus; from it the
 * screen reads the trip's departure instead).
 */
export type InviteToQuote = Omit<InviteOnMyRide, 'pickupFrom' | 'pickupTo'>;

export type RequestsState =
  | { status: 'loading' }
  | { status: 'error'; retrying?: boolean }
  | {
      status: 'ready';
      toAnswer: readonly ToAnswerItem[];
      sent: readonly SentItem[];
      history: readonly HistoryItem[];
      /** A later read failed: these rows are from before it (05 §4.1 S-ERR). */
      stale?: { retrying: boolean };
    };
