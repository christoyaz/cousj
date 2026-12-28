// Which screen a tap on a notification opens (design 05 §11's table, as 05 §3.2's dated amendments leave it;
// the types are 03 §3.20's catalogue). Every id is fictitious.
import type { LinkResult, LinkRoute, LinkSheet } from './links';
import { NOTIFICATION_TYPES, notificationRoute, openRoute } from './notification-route';

const TRIP = '20000000-0000-4000-8000-000000000001';
const REQUEST = '20000000-0000-4000-8000-000000000002';
const SERIES = '20000000-0000-4000-8000-000000000003';
const SEAT = '20000000-0000-4000-8000-000000000004';
const CHAT = '20000000-0000-4000-8000-000000000005';
const BOOKING = '20000000-0000-4000-8000-000000000006';
const SAVED = '20000000-0000-4000-8000-000000000007';

const IDS = {
  trip_id: TRIP,
  request_id: REQUEST,
  series_id: SERIES,
  series_booking_id: SEAT,
  conversation_id: CHAT,
  booking_id: BOOKING,
  saved_search_id: SAVED,
};
const ID_NAMES = Object.keys(IDS);

const trip: LinkRoute = { pathname: '/trip/[tripId]', params: { tripId: TRIP } };
const day: LinkRoute = { pathname: '/trip/[tripId]/day', params: { tripId: TRIP } };
const request: LinkRoute = { pathname: '/request/[requestId]', params: { requestId: REQUEST } };
const history: LinkRoute = { pathname: '/requests', params: { box: 'history' } };
const trips: LinkRoute = { pathname: '/trips' };
const inbox: LinkRoute = { pathname: '/notifications' };
const wallet: LinkRoute = { pathname: '/wallet' };
const reports: LinkRoute = { pathname: '/profile/reports' };

const ok = (route: LinkRoute, sheet?: LinkSheet): LinkResult =>
  sheet === undefined ? { kind: 'route', route } : { kind: 'route', route, sheet };
const INVALID: LinkResult = { kind: 'invalid' };

// The types of a weekly trip or seat: M33 and M34 are retired (S0-111), so the trip itself, else My trips.
const SERIES_TYPES = [
  'trip.materialised',
  'trip.holiday_prompt',
  'series.holiday_skipped',
  'series.conflict_skipped',
  'series_booking.ended',
  'series_booking.week_skipped',
];

const table: [type: string, result: LinkResult][] = [
  ['request.created', ok(request)],
  ['request.accepted', ok(trip)],
  ['request.declined', ok(trip)],
  ['request.expired', ok(history)],
  ['request.cancelled', ok(history)],
  ['request.withdrawn', ok(history)],
  ['request.auto_withdrawn', ok(history)],
  // Its readers are the passenger of a request and the driver of an invite: the trip page serves both (B84).
  ['request.needs_funds', ok(trip)],
  ['invite.created', ok(request)],
  ['invite.accepted', ok(trip)],
  ['invite.declined', ok(trip)],
  ['invite.expired', ok(trip)],
  // M32 is a sheet over M26 with no route (S0-111): 05 §6.6 "trip.edited → M32 Keep my seat / Cancel for free".
  ['trip.edited', ok(trip, 'changes')],
  ['trip.route_changed', ok(trip, 'changes')],
  ['trip.cancelled', ok(trip)],
  ['trip.security_cancelled', ok(trip)],
  ['trip.started', ok(day)],
  ['driver.at_pickup', ok(day)],
  ['trip.materialised', ok(trip)],
  ['trip.holiday_prompt', ok(trip)],
  ['series.holiday_skipped', ok(trip)],
  ['series.conflict_skipped', ok(trip)],
  ['booking.cancelled_by_passenger', ok(trip)],
  ['booking.removed_by_driver', ok(trip)],
  ['booking.cancelled_by_system', ok(trip)],
  ['booking.renewed', ok(trip)],
  ['booking.renewed_price_up', ok(trip)],
  ['booking.renewal_needs_funds', ok(trip)],
  ['booking.renewal_skipped', ok(trip)],
  ['series_booking.ended', ok(trip)],
  ['series_booking.week_skipped', ok(trip)],
  ['reminder.t60', ok(day)],
  ['reminder.t15', ok(day)],
  ['message.new', ok({ pathname: '/chat/[conversationId]', params: { conversationId: CHAT } })],
  // M40 is a sheet over the trip with no route (S0-116); M26 hosts it for a past participant.
  ['noshow.marked', ok(trip, 'wrapUp')],
  ['driver_no_show.reported', ok(trip, 'wrapUp')],
  ['arrival.recorded', ok(trip, 'wrapUp')],
  ['contest.opened', ok(trip, 'wrapUp')],
  ['contest.resolved', ok(trip, 'wrapUp')],
  ['moderation.warned', ok(inbox)],
  ['moderation.lifted', ok(inbox)],
  ['moderation.suspended', ok({ pathname: '/restricted' })],
  ['moderation.banned', ok({ pathname: '/restricted' })],
  ['content.removed', ok(inbox)],
  ['report.received', ok(reports)],
  ['report.closed', ok(reports)],
  ['export.ready', ok({ pathname: '/privacy/export' })],
  ['live.started', ok(day)],
  ['late_arrival.marked', ok(trip, 'wrapUp')],
  ['vehicle.review_decided', ok({ pathname: '/profile/vehicles' })],
  ['rating.requested', ok({ pathname: '/rate/[bookingId]', params: { bookingId: BOOKING } })],
  ['rating.revealed', ok({ pathname: '/profile/ratings' })],
  ['wallet.topup_completed', ok(wallet)],
  ['wallet.topup_failed', ok(wallet)],
  ['wallet.hold_created', ok(wallet)],
  ['wallet.released', ok(wallet)],
  ['wallet.refunded', ok(wallet)],
  ['wallet.release_blocked', ok(wallet)],
  ['wallet.withdrawal_completed', ok(wallet)],
  ['wallet.withdrawal_failed', ok(wallet)],
  ['wallet.disabled', ok(wallet)],
  ['saved_search.match', ok({ pathname: '/find/results', params: { saved: SAVED } })],
];

describe('notificationRoute', () => {
  it('a saved ride’s alert carries the matched trip’s time, when it is one', () => {
    const open = (departure_at: unknown) =>
      notificationRoute('saved_search.match', { ...IDS, departure_at });
    expect(open('2026-12-28T05:00:00Z')).toStrictEqual(
      ok({
        pathname: '/find/results',
        params: { saved: SAVED, at: '2026-12-28T05:00:00Z' },
      }),
    );
    for (const bad of ['soon', 7, '2026-12-28T05:00:00Z&x=1']) {
      expect(open(bad)).toStrictEqual(ok({ pathname: '/find/results', params: { saved: SAVED } }));
    }
  });

  it.each(table)('%s opens its screen', (type, result) => {
    expect(notificationRoute(type, IDS)).toStrictEqual(result);
  });

  it('covers the 62 member types of 03 §3.20 and 05 §11, and no other', () => {
    expect([...NOTIFICATION_TYPES].sort()).toStrictEqual(table.map(([type]) => type).sort());
    expect(NOTIFICATION_TYPES).toHaveLength(62);
  });

  it('a sheet marker sits beside the route, never in its params', () => {
    const result = notificationRoute('trip.edited', IDS);
    expect(result).toStrictEqual({ kind: 'route', route: trip, sheet: 'changes' });
    expect(JSON.stringify(result.kind === 'route' ? result.route : null)).not.toContain('changes');
  });

  it('a route with no sheet has no sheet key', () => {
    expect(Object.keys(notificationRoute('trip.cancelled', IDS))).toStrictEqual(['kind', 'route']);
  });

  it.each(SERIES_TYPES)('%s with no trip id opens My trips', (type) => {
    expect(notificationRoute(type, { series_id: SERIES, series_booking_id: SEAT })).toStrictEqual(
      ok(trips),
    );
    expect(notificationRoute(type, {})).toStrictEqual(ok(trips));
    expect(notificationRoute(type, undefined)).toStrictEqual(ok(trips));
  });

  it.each(SERIES_TYPES)('%s with a malformed trip id is invalid, not My trips', (type) => {
    expect(notificationRoute(type, { trip_id: '../../wallet' })).toStrictEqual(INVALID);
  });

  it('series_booking.ended with a malformed seat id is invalid, whatever else it carries', () => {
    const malformed = '../../wallet';
    expect(
      notificationRoute('series_booking.ended', {
        series_booking_id: malformed,
        series_id: SERIES,
      }),
    ).toStrictEqual(INVALID);
    expect(
      notificationRoute('series_booking.ended', { series_booking_id: malformed, trip_id: TRIP }),
    ).toStrictEqual(INVALID);
    expect(
      notificationRoute('series_booking.ended', { series_id: malformed, trip_id: TRIP }),
    ).toStrictEqual(INVALID);
  });

  it.each(NOTIFICATION_TYPES)('%s is invalid when one of its ids is malformed', (type) => {
    expect(notificationRoute(type, { ...IDS, series_booking_id: '../../wallet' })).toStrictEqual(
      INVALID,
    );
  });

  it.each(ID_NAMES)('a malformed %s makes even a type that reads no id invalid', (name) => {
    expect(notificationRoute('export.ready', { [name]: `${TRIP}/../x` })).toStrictEqual(INVALID);
  });

  it.each([
    'staff.report_new',
    'staff.wallet_invariants_red',
    'trip.renamed_later',
    '',
    'toString',
    '__proto__',
    'constructor',
  ])('the type "%s" is not in the table and opens the inbox', (type) => {
    expect(notificationRoute(type, IDS)).toStrictEqual(ok(inbox));
  });

  it('a type outside the table with a malformed id is invalid, not the inbox', () => {
    expect(notificationRoute('staff.report_new', { trip_id: '1' })).toStrictEqual(INVALID);
  });

  it.each<[string, unknown]>([
    ['no ids', undefined],
    ['null for the ids', null],
    ['a string for the ids', TRIP],
    ['another id only', { request_id: REQUEST }],
    ['an id that is no uuid', { trip_id: '1' }],
    ['an app path for an id', { trip_id: `${TRIP}/../../wallet` }],
    ['an id in capitals', { trip_id: TRIP.replace('2', 'A') }],
    ['a number for an id', { trip_id: 1 }],
    ['an id in a list', { trip_id: [TRIP] }],
    ['null for an id', { trip_id: null }],
  ])('a type that needs the trip id is invalid with %s', (_title, ids) => {
    expect(notificationRoute('trip.cancelled', ids)).toStrictEqual(INVALID);
  });

  it('reads an id only from the object itself, not from its prototype', () => {
    const inherited: unknown = Object.create({ trip_id: TRIP });
    expect(notificationRoute('trip.cancelled', inherited)).toStrictEqual(INVALID);
  });

  it.each<[string, unknown]>([
    ['a number', 7],
    ['null', null],
    ['a list', ['trip.cancelled']],
  ])('a type that is %s is invalid', (_title, type) => {
    expect(notificationRoute(type, IDS)).toStrictEqual(INVALID);
  });

  it('a type that needs no id ignores the ids', () => {
    expect(notificationRoute('export.ready', null)).toStrictEqual(
      ok({ pathname: '/privacy/export' }),
    );
  });
});

describe('openRoute: what the app navigates to for a notification', () => {
  const route = (result: LinkResult) => {
    if (result.kind !== 'route') throw new Error('not a route');
    return result;
  };

  it('puts the changes sheet beside the trip as a screen parameter, the one place a notification sets it', () => {
    expect(openRoute(route(notificationRoute('trip.edited', IDS)))).toStrictEqual({
      pathname: '/trip/[tripId]',
      params: { tripId: TRIP, sheet: 'changes' },
    });
    expect(openRoute(route(notificationRoute('trip.route_changed', IDS)))).toStrictEqual({
      pathname: '/trip/[tripId]',
      params: { tripId: TRIP, sheet: 'changes' },
    });
  });

  it('puts the wrap-up sheet beside the trip too, so a no-show can be contested from its notice (M40)', () => {
    expect(openRoute(route(notificationRoute('noshow.marked', IDS)))).toStrictEqual({
      pathname: '/trip/[tripId]',
      params: { tripId: TRIP, sheet: 'wrapUp' },
    });
  });

  it('leaves a route with no sheet as the route alone', () => {
    expect(openRoute(route(notificationRoute('trip.cancelled', IDS)))).toStrictEqual(trip);
  });
});

describe('message.new of a trip group (B92)', () => {
  it('opens the group from ctx.group_id', () => {
    expect(notificationRoute('message.new', { group_id: CHAT })).toEqual({
      kind: 'route',
      route: {
        pathname: '/chat/[conversationId]',
        params: { conversationId: CHAT, kind: 'group' },
      },
    });
  });
  it('refuses a malformed group id', () => {
    expect(notificationRoute('message.new', { group_id: 'x' })).toEqual({ kind: 'invalid' });
  });
});
