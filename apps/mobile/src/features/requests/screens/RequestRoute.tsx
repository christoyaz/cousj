// M29's route (05 M29, §3.2; B33 Z3): the driver answers a request on their trip. It reads get_ride_request and
// gives RequestAnswer the insert quoter, the accept port and the decline. RequestAnswer re-enables Accept once
// its port answers, so after a successful answer the route leaves (an accept to the trip page, a decline to the
// Requests tab) and shows a blank page in its place: a second Accept cannot be sent (`answered` also refuses a
// late press in the render before). An invite to me (B32 part 4) is answered the same way by its passenger:
// InviteAnswer asks the passenger's own invite quote, and accept's invite_stale outcome (03 DL-13) shows its own
// closed text. Closed states (05 M29 States): a request or invite no longer pending, not_found, accept's expired,
// unavailable and invite_stale outcomes, and invalid_state, trip_full or not_found from either write. route_changed and quote_expired stay S-STALE in RequestAnswer and InviteAnswer. get_ride_request carries no role:
// only To answer cards open this route, and a passenger on a sent request's id gets a refused quote.
import { quoteInsert, quoteInviteForRequest } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import type { RideRequestDetail } from '@cousj/schemas';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useReadAgain } from '../../../lib/app-active';
import { OfflineNoticeAtTop } from '../../connection';
import type { AppError } from '../../../lib/errors';
import { errorText } from '../../../lib/errors';
import { getSupabase } from '../../../lib/supabase';
import { useAppTheme } from '../../../theme/theme';
import { EmptyState, ErrorState, Skeleton } from '../../../ui';
import { useAnnounce } from '../../../ui/useAnnounce';
import { useTrip } from '../../trip/useTrip';
import { useRideRequest } from '../request-query';
import { useAnswerRequest } from '../request-mutations';
import type { InviteToQuote, RequestToQuote } from '../types';
import type { InviteQuoter } from '../insert-quote';
import { LockedShare } from '../../cost-share';
import { InviteAnswer } from './InviteAnswer';
import { RequestAnswer, type AcceptWithQuote } from './RequestAnswer';

const REF = 'M29';
/** The refusals that mean the request is no longer open (05 M29 States). */
const CLOSED_CODES: ReadonlySet<AppError['code']> = new Set([
  'invalid_state',
  'trip_full',
  'not_found',
]);

const quoter = (id: string, signal: AbortSignal) => quoteInsert(getSupabase(), id, signal);
/** The passenger's own quote for an invite (03 §4.3 invite): the accept's DL-13 re-quote. */
const inviteQuoter: InviteQuoter = (id, signal) => quoteInviteForRequest(getSupabase(), id, signal);

/** The request on my trip as RequestAnswer takes it; null for an invite or a request no longer pending. */
export function toRequestToQuote(request: RideRequestDetail): RequestToQuote | null {
  const { otherMember, trip } = request;
  if (request.kind !== 'request' || request.status !== 'pending' || otherMember === null) {
    return null;
  }
  return {
    kind: 'request',
    id: request.id,
    otherMember: {
      name: `${otherMember.firstName} ${otherMember.lastName}`,
      verified: otherMember.verified,
      ...(otherMember.hasPhoto === true ? { photo: { memberId: otherMember.id } } : {}),
      ...(otherMember.reliability === undefined ? {} : { reliability: otherMember.reliability }),
    },
    trip: {
      departureAt: trip.departureAt,
      campusCode: trip.campus.code,
      campus: trip.campus.shortName,
      direction: trip.direction,
    },
    stopLabel: request.pickup.label,
    ...(request.scope === 'weekly' ? { weekly: true as const } : {}),
    ...(request.pickup.point === null ? {} : { stopPoint: request.pickup.point }),
    // The promise is a to-campus line only (03): from a campus the screen never reads it.
    promiseAt: trip.latestArrivalAt ?? trip.departureAt,
    ...(request.note === null ? {} : { note: request.note }),
  };
}

/** The invite to me as InviteAnswer takes it; null for a request or an invite no longer pending. */
export function toInviteToQuote(request: RideRequestDetail): InviteToQuote | null {
  const { otherMember, trip } = request;
  if (request.kind !== 'invite' || request.status !== 'pending' || otherMember === null) {
    return null;
  }
  return {
    kind: 'invite',
    id: request.id,
    otherMember: {
      name: `${otherMember.firstName} ${otherMember.lastName}`,
      verified: otherMember.verified,
      ...(otherMember.hasPhoto === true ? { photo: { memberId: otherMember.id } } : {}),
      ...(otherMember.reliability === undefined ? {} : { reliability: otherMember.reliability }),
    },
    trip: {
      departureAt: trip.departureAt,
      campusCode: trip.campus.code,
      campus: trip.campus.shortName,
      direction: trip.direction,
    },
    // The driver's fixed promise; from a campus there is none and the screen reads the departure.
    arrivesBy: trip.latestArrivalAt ?? trip.departureAt,
    ...(request.note === null ? {} : { note: request.note }),
  };
}

export function RequestRoute() {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ requestId?: string | string[] }>();
  // A list or no value is no id: useRideRequest answers notFound for it without a call.
  const requestId = typeof params.requestId === 'string' ? params.requestId : '';
  const { query, retry, refresh } = useRideRequest(requestId);
  const { accept: sendAccept, decline: sendDecline, declining } = useAnswerRequest(requestId);
  const [outcome, setOutcome] = useState<'left' | 'closed' | 'stale' | null>(null);
  const [declineError, setDeclineError] = useState<AppError | undefined>(undefined);
  /** Set the moment an answer succeeded, before the next render: no second answer can go out from here. */
  const answered = useRef(false);
  /** An accept or a decline is on its way: the other cannot start in the same frame (two taps before a render). */
  const sending = useRef(false);
  /** What this page tried to answer: a later read that finds it answered that way is my own answer arriving. */
  const [tried, setTried] = useState<'accepted' | 'declined' | null>(null);
  // 05 §7.2: ['request', id] is read again on a notification and on the return to the front (a withdrawn request
  // must not keep Accept); never on mount, and not while my own answer is on its way: a read asked for then is
  // made once the answer is in (`sent`).
  const missed = useRef(false);
  const readAgain = useCallback(() => {
    if (sending.current) missed.current = true;
    else refresh();
  }, [refresh]);
  useReadAgain(readAgain);
  const sent = useCallback(() => {
    sending.current = false;
    if (missed.current) refresh();
    missed.current = false;
  }, [refresh]);
  // A page covered by another (the person card) neither speaks nor navigates: a replace would act on that one.
  const focused = useIsFocused();

  const toRequests = useCallback(() => router.replace('/requests'), [router]);
  // A page opened by a notification has nothing under it.
  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else toRequests();
  }, [router, toRequests]);
  const finish = useCallback((next: 'left' | 'closed' | 'stale', to?: () => void) => {
    answered.current = true;
    setOutcome(next);
    to?.();
  }, []);
  const tripId = query.status === 'ready' ? query.request.trip.id : '';
  // The driver's current route for M29's map: read for a request on my trip only. A refused or failed read
  // leaves the map out and the answer as it was.
  const mapTripId =
    query.status === 'ready' &&
    query.request.kind === 'request' &&
    query.request.status === 'pending'
      ? query.request.trip.id
      : '';
  const { query: mapTrip, refetch: refetchTrip } = useTrip(mapTripId);

  const invited = query.status === 'ready' && query.request.kind === 'invite';
  const accept = useCallback(
    async (input: AcceptWithQuote): Promise<AppError | null> => {
      if (answered.current || sending.current) return null;
      sending.current = true;
      setTried('accepted');
      setDeclineError(undefined);
      let result;
      try {
        result = await sendAccept(input);
      } finally {
        sent();
      }
      if (result === null || answered.current) return null;
      // A weekly request whose weekly trip is gone stays pending: the driver can still decline it (B37).
      if (
        !result.ok &&
        (!CLOSED_CODES.has(result.error.code) || result.error.params?.['field'] === 'series')
      ) {
        return result.error;
      }
      if (result.ok && result.outcome === 'accepted') {
        // The page is left for the trip: say what happened (05 §14 4.1.3).
        AccessibilityInfo.announceForAccessibilityWithOptions(
          invited ? t('request.detail.accepted.invite') : t('request.detail.accepted'),
          { queue: true },
        );
        finish('left', () => router.replace(`/trip/${tripId}`));
      } else if (result.ok && result.outcome === 'invite_stale') {
        finish('stale');
      } else {
        finish('closed');
      }
      return null;
    },
    [sendAccept, sent, finish, router, tripId, invited, t],
  );

  const onDecline = useCallback(() => {
    if (answered.current || sending.current) return;
    sending.current = true;
    setTried('declined');
    setDeclineError(undefined);
    void sendDecline().then((result) => {
      sent();
      if (result === null || answered.current) return;
      if (result.ok) finish('left', toRequests);
      else if (CLOSED_CODES.has(result.error.code)) finish('closed');
      else setDeclineError(result.error);
    });
  }, [sendDecline, sent, finish, toRequests]);

  // An answer of mine that got no answer, found made by a later read: it went through, as if it had answered.
  const mine = query.status === 'ready' && tried !== null && query.request.status === tried;
  useEffect(() => {
    if (!mine || !focused || answered.current) return;
    answered.current = true;
    if (tried === 'accepted') {
      // As when the answer arrives at once: the page is left, so say what happened (05 §14 4.1.3).
      AccessibilityInfo.announceForAccessibilityWithOptions(
        invited ? t('request.detail.accepted.invite') : t('request.detail.accepted'),
        { queue: true },
      );
      router.replace(`/trip/${tripId}`);
    } else toRequests();
  }, [mine, focused, tried, tripId, invited, t, router, toRequests]);

  // The closed state takes the page's place without a tap, so it is said (05 §14 4.1.3).
  const noLongerPending =
    query.status === 'ready' &&
    toInviteToQuote(query.request) === null &&
    toRequestToQuote(query.request) === null;
  // Not my own answer arriving late: that one leaves the page.
  const isClosed =
    outcome === 'closed' ||
    outcome === 'stale' ||
    query.status === 'notFound' ||
    (outcome !== 'left' && !mine && noLongerPending);
  const closedText =
    outcome === 'stale' ? t('request.closed.invite.stale') : t('request.closed.text');
  useAnnounce(isClosed && focused ? closedText : null);

  const page = { flex: 1, backgroundColor: theme.colors.surface } as const;
  const closed = (
    <View style={{ ...page, justifyContent: 'center' }}>
      <View accessibilityLiveRegion="polite">
        <EmptyState
          icon="status.info"
          text={closedText}
          primary={{ label: t('request.closed.back'), onPress: toRequests }}
          testID="request.closed"
        />
      </View>
    </View>
  );

  if (mine && outcome !== 'closed' && outcome !== 'stale') return <View style={page} />;
  if (outcome === 'closed' || outcome === 'stale' || query.status === 'notFound') return closed;
  // Answered: the route is leaving, and nothing on this page can send again.
  if (outcome === 'left') return <View style={page} />;
  // The strip goes below the status bar: these pages have no bar of their own.
  if (query.status === 'loading') {
    return (
      <View style={{ ...page }}>
        <OfflineNoticeAtTop loaded={false} />
        <View style={{ padding: tokens.layout.gutter }}>
          <Skeleton screen={t('requests.title')} rows={3} />
        </View>
      </View>
    );
  }
  if (query.status === 'error') {
    const failure = errorText(query.error, REF);
    return (
      <View style={{ ...page }}>
        <OfflineNoticeAtTop loaded={false} />
        <ErrorState
          text={t(failure.key, failure.params)}
          onRetry={retry}
          onHelp={() => router.push('/help')}
          retrying={query.retrying}
          testID="request.error"
        />
      </View>
    );
  }
  const otherId = query.request.otherMember?.id;
  const onOpenPerson =
    otherId === undefined
      ? undefined
      : () => {
          // Not while an answer is on its way or sent: the card would be pushed over this page, and the answer's
          // own navigation (a replace) would then replace the card instead of this page.
          if (answered.current || sending.current) return;
          // The trip goes along, so a driver's card shows that trip's car (05 M35, X1).
          router.push({
            pathname: '/person/[userId]',
            params: { userId: otherId, context: `trip:${query.request.trip.id}` },
          });
        };
  const invite = toInviteToQuote(query.request);
  if (invite !== null) {
    return (
      <InviteAnswer
        invite={invite}
        accept={accept}
        onDecline={onDecline}
        declining={declining}
        declineError={declineError}
        quoter={inviteQuoter}
        onOpenPerson={onOpenPerson}
        cost={<LockedShare tripId={query.request.trip.id} />}
      />
    );
  }
  const request = toRequestToQuote(query.request);
  if (request === null) return closed;
  return (
    <RequestAnswer
      request={request}
      accept={accept}
      onBack={back}
      onDecline={onDecline}
      declining={declining}
      declineError={declineError}
      quoter={quoter}
      trip={mapTrip.status === 'ready' ? mapTrip.trip : null}
      onStale={refetchTrip}
      onOpenPerson={onOpenPerson}
    />
  );
}
