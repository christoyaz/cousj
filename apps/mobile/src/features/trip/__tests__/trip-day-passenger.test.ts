// The booked passenger's trip day (05 M36 "Passenger actions", §4.3 Pickup range and Ride status; 03 §4.7): the
// pickup comes from the estimate and the promise (the card draws its range), « Driver didn't come » opens at the server's instant,
// « I've arrived » from the departure while the trip runs, the status line from T−60 until the trip ends.
import { passengerDay, type PassengerDayTrip } from '../trip-day-passenger';

const T = (hhmm: string) => `2026-12-18T${hhmm}:00+02:00`;
const at = (hhmm: string) => new Date(T(hhmm));

function trip(
  over: Partial<PassengerDayTrip> = {},
  seat: Partial<PassengerDayTrip['myBooking']> = {},
): PassengerDayTrip {
  return {
    status: 'boarding',
    direction: 'to_campus',
    departureAt: T('07:25'),
    latestArrivalAt: T('08:30'),
    driverStartedAt: null,
    myBooking: {
      id: '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c',
      status: 'confirmed',
      pickupLabel: 'Jdeideh bridge',
      plannedEtaAt: T('07:41'),
      promisedAt: T('07:41'),
      atPickupAt: null,
      boardedAt: null,
      driverReportOpensAt: T('07:56'),
      ...seat,
    },
    ...over,
  };
}

describe('the pickup and the promise (05 §4.3, S0-58)', () => {
  it('gives the estimate and the promised pickup, before my pickup on a trip to the campus', () => {
    const day = passengerDay(
      trip({}, { plannedEtaAt: T('07:41'), promisedAt: T('07:47') }),
      at('07:00'),
    );
    expect(day.pickup).toEqual({ etaAt: at('07:41'), promisedAt: at('07:47') });
    expect(day.arrivesBy).toEqual(at('08:30'));
    expect(day.leaves).toBeNull();
  });

  it('falls back to the promised pickup when there is no estimate, and has none when no time is known', () => {
    expect(passengerDay(trip({}, { plannedEtaAt: null }), at('07:00')).pickup).toEqual({
      etaAt: at('07:41'),
      promisedAt: at('07:41'),
    });
    expect(
      passengerDay(trip({}, { plannedEtaAt: T('07:50'), promisedAt: null }), at('07:00')).pickup,
    ).toEqual({
      etaAt: at('07:50'),
    });
    expect(
      passengerDay(trip({}, { plannedEtaAt: null, promisedAt: null }), at('07:00')).pickup,
    ).toBeNull();
  });

  it('has no pickup after my pickup or from a campus; the promise stays only to a campus', () => {
    const boarded = passengerDay(
      trip({}, { status: 'boarded', boardedAt: T('07:42') }),
      at('07:45'),
    );
    expect(boarded.pickup).toBeNull();
    expect(boarded.arrivesBy).toEqual(at('08:30'));
    const from = passengerDay(
      trip({ direction: 'from_campus', latestArrivalAt: null }),
      at('07:00'),
    );
    expect(from.pickup).toBeNull();
    expect(from.arrivesBy).toBeNull();
    expect(from.leaves).toEqual(at('07:25'));
  });
});

describe('the ride status line (05 §4.3 Ride status)', () => {
  it('is none before T−60, pending from T−60 until Start trip, live once under way', () => {
    expect(passengerDay(trip({ status: 'scheduled' }), at('06:24')).status).toBe('none');
    expect(passengerDay(trip({ status: 'scheduled' }), at('06:25')).status).toBe('pending');
    expect(passengerDay(trip({ status: 'boarding' }), at('07:10')).status).toBe('pending');
    expect(
      passengerDay(trip({ status: 'in_progress', driverStartedAt: T('07:26') }), at('07:30'))
        .status,
    ).toBe('live');
  });

  it("stays pending when only the clock has started the trip: live waits for the driver's own Start trip tap (S0-58, T-START-1)", () => {
    expect(passengerDay(trip({ status: 'in_progress' }), at('07:30')).status).toBe('pending');
    expect(passengerDay(trip({ status: 'in_progress' }), at('06:00')).status).toBe('none');
  });

  it('is over once the trip has ended, whatever the tap', () => {
    const tapped = trip({ status: 'arrived', driverStartedAt: T('07:26') });
    expect(passengerDay(tapped, at('08:00')).status).toBe('over');
  });

  it('is over once the trip has arrived, completed, been cancelled or lapsed', () => {
    for (const status of ['arrived', 'completed', 'cancelled', 'lapsed'] as const) {
      expect(passengerDay(trip({ status }), at('08:00')).status).toBe('over');
    }
  });
});

describe('the quick replies (05 §13.4)', () => {
  it('show from T−60 until the ride is over', () => {
    expect(passengerDay(trip({ status: 'scheduled' }), at('06:24')).quickReplies).toBe(false);
    expect(passengerDay(trip({ status: 'scheduled' }), at('06:25')).quickReplies).toBe(true);
    expect(passengerDay(trip({ status: 'in_progress' }), at('08:00')).quickReplies).toBe(true);
    expect(passengerDay(trip({ status: 'arrived' }), at('08:30')).quickReplies).toBe(false);
    expect(passengerDay(trip({ status: 'cancelled' }), at('07:00')).quickReplies).toBe(false);
  });
});

describe("I'm on board (mark_boarded)", () => {
  it('is ready while the seat waits and the trip is boarding or running, done once boarded', () => {
    expect(passengerDay(trip({ status: 'scheduled' }), at('07:00')).boarded).toBe('none');
    expect(passengerDay(trip({ status: 'boarding' }), at('07:30')).boarded).toBe('ready');
    expect(passengerDay(trip({ status: 'in_progress' }), at('07:30')).boarded).toBe('ready');
    expect(
      passengerDay(trip({}, { status: 'boarded', boardedAt: T('07:42') }), at('07:45')).boarded,
    ).toBe('done');
    expect(passengerDay(trip({ status: 'arrived' }), at('08:30')).boarded).toBe('none');
  });
});

describe("Driver didn't come (report_driver_no_show)", () => {
  it("waits for the server's instant, then is ready, never before it", () => {
    const running = trip({ status: 'in_progress' });
    expect(passengerDay(running, at('07:55')).driverNoShow).toBe('waiting');
    expect(passengerDay(running, at('07:56')).driverNoShow).toBe('ready');
    expect(passengerDay(running, at('07:55')).driverNoShowOpensAt).toEqual(at('07:56'));
  });

  it('is offered only to a seat still waiting, and done once reported', () => {
    expect(
      passengerDay(
        trip({ status: 'in_progress' }, { status: 'boarded', boardedAt: T('07:42') }),
        at('08:00'),
      ).driverNoShow,
    ).toBe('none');
    expect(
      passengerDay(trip({ status: 'in_progress' }, { status: 'driver_no_show' }), at('08:00'))
        .driverNoShow,
    ).toBe('done');
    expect(
      passengerDay(trip({ status: 'in_progress' }, { driverReportOpensAt: null }), at('08:00'))
        .driverNoShow,
    ).toBe('none');
    expect(passengerDay(trip({ status: 'cancelled' }), at('08:00')).driverNoShow).toBe('none');
  });
});

describe("I've arrived (confirm_arrival) and the pinned bar", () => {
  it('is ready from the departure while the trip runs, and the bar offers it', () => {
    const running = trip({ status: 'in_progress' }, { status: 'boarded', boardedAt: T('07:42') });
    expect(passengerDay(running, at('07:24')).arrived).toBe('waiting');
    expect(passengerDay(running, at('07:24')).bar).toBe('message');
    expect(passengerDay(running, at('07:25')).arrived).toBe('ready');
    expect(passengerDay(running, at('07:25')).bar).toBe('arrived');
  });

  it('keeps Message the driver before the trip starts, and closes once it is over', () => {
    expect(passengerDay(trip({ status: 'boarding' }), at('07:30')).arrived).toBe('none');
    expect(passengerDay(trip({ status: 'boarding' }), at('07:30')).bar).toBe('message');
    expect(passengerDay(trip({ status: 'arrived' }, { status: 'boarded' }), at('08:30')).bar).toBe(
      'over',
    );
  });

  it('is done once my seat is completed', () => {
    const day = passengerDay(trip({ status: 'arrived' }, { status: 'completed' }), at('08:30'));
    expect(day.arrived).toBe('done');
    expect(day.bar).toBe('over');
  });
});

describe('what the server accepts while the trip is still boarding or the seat still waits', () => {
  it("offers « Driver didn't come » while the trip is boarding, once the server's instant is reached", () => {
    expect(passengerDay(trip({ status: 'boarding' }), at('07:57')).driverNoShow).toBe('ready');
    expect(passengerDay(trip({ status: 'scheduled' }), at('07:57')).driverNoShow).toBe('none');
  });

  it("offers « I've arrived » to a seat that was never marked on board", () => {
    const day = passengerDay(trip({ status: 'in_progress' }), at('07:40'));
    expect(day.arrived).toBe('ready');
    expect(day.bar).toBe('arrived');
  });
});

describe('the pickup code is read while my seat waits or rides (03 BK-5, get_pickup_code)', () => {
  it('is read for a confirmed or a boarded seat on a trip that has not ended', () => {
    expect(passengerDay(trip(), at('07:30')).code).toBe(true);
    expect(
      passengerDay(trip({ status: 'in_progress' }, { status: 'boarded' }), at('07:50')).code,
    ).toBe(true);
  });

  it('is not read once the ride is over, or for a seat the server closed', () => {
    expect(passengerDay(trip({ status: 'arrived' }), at('08:30')).code).toBe(false);
    expect(passengerDay(trip({}, { status: 'completed' }), at('08:30')).code).toBe(false);
    expect(passengerDay(trip({}, { status: 'no_show' }), at('08:00')).code).toBe(false);
    expect(passengerDay(trip({}, { status: 'driver_no_show' }), at('08:00')).code).toBe(false);
    expect(passengerDay(trip({ status: 'cancelled' }), at('07:30')).code).toBe(false);
  });
});
