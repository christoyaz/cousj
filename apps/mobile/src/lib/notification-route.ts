// Which screen a tap on a notification opens: design 05 §11's table, for the member types of 03 §3.20's
// catalogue, as 05 §3.2's dated amendments leave it (amended in 05 §11, Sat 28 Nov 2026, B25):
// - M32 (the driver's changes) and M40 (the wrap-up) are sheets with no route (S0-111, S0-116): their types
//   open the trip page (M26) with a `sheet` marker beside the route;
// - M33 and M34 are retired (S0-111): the series types open the trip they name, else My trips.
// `type` and `ids` are untrusted (a push's `data`, an inbox row's `type` and `ctx`):
// - a type of the table whose id is missing is `invalid`;
// - an id the table knows that is present but not a lower-case UUID v4 makes any type `invalid`;
// - a type outside the table (a staff event, a type a newer server sends) opens the inbox, where every
//   notification has its row (05 M43);
// - the answer holds a route, its ids and the sheet marker only, never the type or anything else of the input.
// 05 §2 places this table in `packages/domain`; that package does not exist yet, and the app is its only
// reader, so it lives beside `links.ts` for now.
import { isLinkId, type LinkResult, type LinkRoute, type LinkSheet } from './links';

/** A route, and the sheet to present over its screen. */
interface Destination {
  route: LinkRoute;
  sheet?: LinkSheet;
}
/** The destination of one type, from the notification's ids; null when it cannot be told. */
type Target = (id: (name: IdName) => string | null) => Destination | null;

/** Every id name the table reads or 05 §11 names. */
const ID_NAMES = [
  'trip_id',
  'request_id',
  'series_id',
  'series_booking_id',
  'conversation_id',
  'group_id',
  'booking_id',
  'saved_search_id',
] as const;
type IdName = (typeof ID_NAMES)[number];

const fixed =
  (route: LinkRoute): Target =>
  () => ({ route });

const withId =
  (name: IdName, to: (id: string) => LinkRoute, sheet?: LinkSheet): Target =>
  (id) => {
    const value = id(name);
    if (value === null) return null;
    return sheet === undefined ? { route: to(value) } : { route: to(value), sheet };
  };

const tripRoute = (tripId: string): LinkRoute => ({
  pathname: '/trip/[tripId]',
  params: { tripId },
});

const trip = withId('trip_id', tripRoute);
const day = withId('trip_id', (tripId) => ({ pathname: '/trip/[tripId]/day', params: { tripId } }));
// 05 §6.6: "every accepted passenger gets `trip.edited` → M32 Keep my seat / Cancel for free"; M32 is a
// sheet over M26 (S0-111).
const changes = withId('trip_id', tripRoute, 'changes');
// M40 is a sheet over the trip (S0-116). M26 hosts it: M36 closes once the wrap-up is done, while M26 keeps
// "past participant: Wrap-up (→ M40)" and M40 stays "reachable here from Trips → Past".
const wrapUp = withId('trip_id', tripRoute, 'wrapUp');
const request = withId('request_id', (requestId) => ({
  pathname: '/request/[requestId]',
  params: { requestId },
}));
// M33 and M34 are retired (S0-111): a weekly trip or seat is changed from its trip (M26, M30, M31).
const weekly: Target = (id) => {
  const tripId = id('trip_id');
  return { route: tripId === null ? { pathname: '/trips' } : tripRoute(tripId) };
};
const history = fixed({ pathname: '/requests', params: { box: 'history' } });
const inbox = fixed({ pathname: '/notifications' });
const restricted = fixed({ pathname: '/restricted' });
const reports = fixed({ pathname: '/profile/reports' });
// 05 §11 gives `/wallet/…` for every wallet type and no id name: the wallet's own page until X6 is built.
const wallet = fixed({ pathname: '/wallet' });

// 05 §11, row by row.
const TABLE: ReadonlyMap<string, Target> = new Map<string, Target>([
  ['request.created', request],
  ['request.accepted', trip],
  ['request.declined', trip],
  ['request.expired', history],
  ['request.cancelled', history],
  ['request.withdrawn', history],
  ['request.auto_withdrawn', history],
  // Not M29: its readers asked or invited, and M29 is the other side's answer page (B84).
  ['request.needs_funds', trip],
  ['invite.created', request],
  ['invite.accepted', trip],
  ['invite.declined', trip],
  ['invite.expired', trip],
  ['trip.edited', changes],
  ['trip.route_changed', changes],
  ['trip.cancelled', trip],
  ['trip.security_cancelled', trip],
  ['trip.started', day],
  ['driver.at_pickup', day],
  ['trip.materialised', weekly],
  ['trip.holiday_prompt', weekly],
  ['series.holiday_skipped', weekly],
  ['series.conflict_skipped', weekly],
  ['booking.cancelled_by_passenger', trip],
  ['booking.removed_by_driver', trip],
  // B39 part 1 (03 BK-11, DL-9): a system cancellation, neutral, opens the trip.
  ['booking.cancelled_by_system', trip],
  ['booking.renewed', trip],
  ['booking.renewed_price_up', trip],
  ['booking.renewal_needs_funds', trip],
  ['booking.renewal_skipped', trip],
  ['series_booking.ended', weekly],
  ['series_booking.week_skipped', weekly],
  ['reminder.t60', day],
  ['reminder.t15', day],
  // A trip group's push and row name group_id, not conversation_id (B92): the same page, told it is a group.
  [
    'message.new',
    (id) => {
      const group = id('group_id');
      if (group !== null) {
        return {
          route: {
            pathname: '/chat/[conversationId]',
            params: { conversationId: group, kind: 'group' },
          },
        };
      }
      const conversationId = id('conversation_id');
      return conversationId === null
        ? null
        : { route: { pathname: '/chat/[conversationId]', params: { conversationId } } };
    },
  ],
  ['noshow.marked', wrapUp],
  ['driver_no_show.reported', wrapUp],
  ['arrival.recorded', wrapUp],
  ['contest.opened', wrapUp],
  ['contest.resolved', wrapUp],
  // 05 §11 gives `/notifications` / `/restricted` for the four: the two that restrict the account open M09.
  ['moderation.warned', inbox],
  ['moderation.lifted', inbox],
  ['moderation.suspended', restricted],
  ['moderation.banned', restricted],
  ['content.removed', inbox],
  ['report.received', reports],
  ['report.closed', reports],
  ['export.ready', fixed({ pathname: '/privacy/export' })],
  ['live.started', day],
  ['late_arrival.marked', wrapUp],
  ['vehicle.review_decided', fixed({ pathname: '/profile/vehicles' })],
  [
    'rating.requested',
    withId('booking_id', (bookingId) => ({ pathname: '/rate/[bookingId]', params: { bookingId } })),
  ],
  ['rating.revealed', fixed({ pathname: '/profile/ratings' })],
  ['wallet.topup_completed', wallet],
  ['wallet.topup_failed', wallet],
  ['wallet.hold_created', wallet],
  ['wallet.released', wallet],
  ['wallet.refunded', wallet],
  ['wallet.release_blocked', wallet],
  ['wallet.withdrawal_completed', wallet],
  ['wallet.withdrawal_failed', wallet],
  ['wallet.disabled', wallet],
  [
    'saved_search.match',
    withId('saved_search_id', (saved) => ({ pathname: '/find/results', params: { saved } })),
  ],
]);

/** The member types that have a route of their own (03 §3.20, 05 §11). */
export const NOTIFICATION_TYPES: readonly string[] = [...TABLE.keys()];

/** The notification's own ids by name: absent ones left out; null when one is present but malformed. */
function readIds(ids: unknown): Partial<Record<IdName, string>> | null {
  const found: Partial<Record<IdName, string>> = {};
  if (typeof ids !== 'object' || ids === null) return found;
  for (const name of ID_NAMES) {
    if (!Object.hasOwn(ids, name)) continue;
    const value: unknown = (ids as Record<string, unknown>)[name];
    if (!isLinkId(value)) return null;
    found[name] = value;
  }
  return found;
}

/** The server writes a ctx time as UTC to the second (private.trip_notice_ctx). */
const CTX_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** A saved ride's alert also carries the matched trip's departure, so the search it opens is for that day. */
function withDeparture<T extends { route: LinkRoute }>(destination: T, ctx: unknown): T {
  const { route } = destination;
  const at = (ctx as { departure_at?: unknown } | null)?.departure_at;
  if (route.pathname !== '/find/results' || typeof at !== 'string' || !CTX_TIME.test(at)) {
    return destination;
  }
  return { ...destination, route: { ...route, params: { ...route.params, at } } };
}

/** Never throws. `type` is the notification's type; `ids` holds its ids by name (`trip_id`, …). */
export function notificationRoute(type: unknown, ids: unknown): LinkResult {
  if (typeof type !== 'string') return { kind: 'invalid' };
  const found = readIds(ids);
  if (found === null) return { kind: 'invalid' };
  const target = TABLE.get(type);
  if (target === undefined) return { kind: 'route', route: { pathname: '/notifications' } };

  const built = target((name) => found[name] ?? null);
  if (built === null) return { kind: 'invalid' };
  const destination = withDeparture(built, ids);
  return destination.sheet === undefined
    ? { kind: 'route', route: destination.route }
    : { kind: 'route', route: destination.route, sheet: destination.sheet };
}

/**
 * What the app navigates to for a notification's answer. M32 is a sheet over the trip (S0-111): its marker becomes the
 * trip screen's `sheet` parameter, which the trip page reads once (parseLink never yields it; the link listeners come with their step and must drop it too). M40's sheet
 * waits for B39, so it opens the trip alone.
 */
export function openRoute(destination: { route: LinkRoute; sheet?: LinkSheet }): LinkRoute {
  const { route, sheet } = destination;
  return sheet !== undefined && route.pathname === '/trip/[tripId]'
    ? { pathname: route.pathname, params: { tripId: route.params.tripId, sheet } }
    : route;
}
