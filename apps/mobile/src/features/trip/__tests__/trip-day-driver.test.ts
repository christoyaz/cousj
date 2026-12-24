// The driver's trip day, as the screen reads it (05 M36, S0-113: the peek is the next stop only; « I'm here » from
// pickup − 15 min, « Absent » from the pickup + 5 min; Start trip with a live seat; Arrived from the departure).
// Pure: the clock is the caller's `now`; the instants come from the server's seats, never computed here.
import type { DriverTrip, TripStop } from '@cousj/api-client';

type DriverTripSeat = DriverTrip['seats'][number];
import { driverDay } from '../trip-day-driver';

const T = (hhmm: string) => `2026-12-18T${hhmm}:00+02:00`;
const at = (hhmm: string) => new Date(T(hhmm));

function stop(
  seq: number,
  kind: TripStop['kind'],
  label: string,
  eta: string,
  over = {},
): TripStop {
  return {
    seq,
    kind,
    label,
    point: { lat: 33.9 + seq / 100, lng: 35.5 },
    etaAt: T(eta),
    promisedAt: null,
    status: 'pending',
    ...over,
  };
}

function seat(pickupSeq: number, over: Partial<DriverTripSeat> = {}): DriverTripSeat {
  return {
    bookingId: `00000000-0000-4000-8000-00000000000${String(pickupSeq)}`,
    status: 'confirmed',
    pickupSeq,
    atPickupAt: null,
    boardedAt: null,
    hereOpensAt: T('07:30'),
    absentOpensAt: T('07:50'),
    codeState: null,
    rider: null,
    ...over,
  };
}

function trip(over: Partial<DriverTrip> = {}): DriverTrip {
  return {
    relation: 'driver',
    id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
    status: 'boarding',
    isFull: false,
    direction: 'to_campus',
    campus: { id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a', code: 'CST', shortName: 'CST' },
    departureAt: T('07:25'),
    latestArrivalAt: T('08:30'),
    plannedArrivalAt: T('08:20'),
    seatsTotal: 3,
    seatsLeft: 1,
    editSeq: 1,
    routeVersion: 1,
    routeStatus: 'ready',
    notes: null,
    route: null,
    driver: { id: 'd', firstName: 'Rami', lastName: 'K', verified: true },
    stops: [
      stop(0, 'origin', 'Home', '07:25'),
      stop(1, 'pickup', 'Jdeideh bridge', '07:40'),
      stop(2, 'pickup', 'Antelias church', '07:55'),
      stop(3, 'destination', 'CST', '08:20'),
    ],
    pendingRequestsCount: 0,
    boardingAt: null,
    startedAt: null,
    driverStartedAt: null,
    arrivedAt: null,
    seats: [seat(1), seat(2, { hereOpensAt: T('07:40'), absentOpensAt: T('08:00') })],
    ...over,
  };
}

describe('driverDay: the stops', () => {
  it('the next stop is the first pickup still pending, numbered among the pickups', () => {
    const day = driverDay(trip({ status: 'in_progress' }), at('07:35'));
    expect(day.next?.stop).toMatchObject({
      seq: 1,
      n: 1,
      label: 'Jdeideh bridge',
      at: at('07:40'),
    });
    expect(day.later.map((s) => [s.n, s.label])).toEqual([[2, 'Antelias church']]);
    expect(day.campus).toMatchObject({ label: 'CST', at: at('08:20') });
  });

  it('a stop already done is passed over', () => {
    const stops = trip().stops.map((s) => (s.seq === 1 ? { ...s, status: 'done' as const } : s));
    const day = driverDay(trip({ stops, status: 'in_progress' }), at('07:35'));
    expect(day.next?.stop.n).toBe(2);
    expect(day.later).toEqual([]);
  });

  it('no pending stop leaves no next stop', () => {
    const stops = trip().stops.map((s) => ({ ...s, status: 'done' as const }));
    expect(driverDay(trip({ stops }), at('07:35')).next).toBeNull();
  });

  it('a trip from the campus has the campus first, never among the stops', () => {
    const from = trip({
      direction: 'from_campus',
      latestArrivalAt: null,
      stops: [
        stop(0, 'origin', 'CST', '17:30'),
        stop(1, 'dropoff', 'Dbayeh', '17:50'),
        stop(2, 'destination', 'Home', '18:10'),
      ],
      seats: [],
    });
    const day = driverDay(from, at('17:00'));
    expect(day.next?.stop.label).toBe('Dbayeh');
    expect(day.later).toEqual([]);
    expect(day.campus).toMatchObject({ label: 'CST' });
  });
});

describe('driverDay: who the next stop is for', () => {
  const jad = {
    id: '5b000000-0000-4000-8000-000000000003',
    firstName: 'Jad',
    lastName: 'Tannous',
    verified: true,
  };
  it("names the waiting seat's rider in full, with the mark", () => {
    const seats = [seat(1, { rider: jad }), seat(2)];
    expect(driverDay(trip({ seats }), at('07:35')).next?.rider).toEqual({
      name: 'Jad Tannous',
      verified: true,
    });
  });

  it('at a stop shared by two seats, names the one the buttons act on', () => {
    const rana = { ...jad, firstName: 'Rana', lastName: 'Nassar', verified: false };
    const seats = [
      seat(1, { bookingId: '00000000-0000-4000-8000-0000000000a1', status: 'boarded', rider: jad }),
      seat(1, { bookingId: '00000000-0000-4000-8000-0000000000a2', rider: rana }),
    ];
    const next = driverDay(trip({ seats }), at('07:35')).next;
    expect(next?.bookingId).toBe('00000000-0000-4000-8000-0000000000a2');
    expect(next?.rider).toEqual({ name: 'Rana Nassar', verified: false });
  });

  it('has no rider when the server shows none (a block, an older server) or the stop has no seat', () => {
    expect(driverDay(trip({ seats: [seat(1), seat(2)] }), at('07:35')).next?.rider).toBeNull();
    expect(driverDay(trip({ seats: [] }), at('07:35')).next?.rider).toBeNull();
  });
});

describe('driverDay: the two buttons of the next stop', () => {
  it("« I'm here » opens at the server's instant, « Absent » at its own", () => {
    const early = driverDay(trip(), at('07:29')).next;
    expect(early?.here).toBe('waiting');
    expect(early?.absent).toBe('waiting');
    expect(early?.absentOpensAt).toEqual(at('07:50'));
    const open = driverDay(trip(), at('07:30')).next;
    expect(open?.here).toBe('ready');
    expect(open?.absent).toBe('waiting');
    expect(driverDay(trip(), at('07:50')).next?.absent).toBe('ready');
  });

  it("« I'm here » signalled: the stop stays next, « Absent » still follows its time (DL-1)", () => {
    const signalled = trip({ seats: [seat(1, { atPickupAt: T('07:31') }), seat(2)] });
    const early = driverDay(signalled, at('07:35'));
    expect(early.next).toMatchObject({ here: 'done', absent: 'waiting', stop: { n: 1 } });
    expect(early.later.map((s) => s.n)).toEqual([2]);
    // Five minutes after the pickup the passenger has not boarded: « Absent » opens on the same stop.
    expect(driverDay(signalled, at('07:51')).next).toMatchObject({ here: 'done', absent: 'ready' });
  });

  it('two seats at one stop: the one not reached yet comes first', () => {
    const second = { ...seat(1, { bookingId: 'b-second' }) };
    const both = trip({ seats: [seat(1, { atPickupAt: T('07:31') }), second, seat(2)] });
    const next = driverDay(both, at('07:35')).next;
    expect(next).toMatchObject({ bookingId: 'b-second', here: 'ready', stop: { n: 1 } });
  });

  it('a seat no longer waiting is passed over, with its stop', () => {
    for (const status of ['no_show', 'boarded', 'completed', 'disputed'] as const) {
      const gone = trip({ seats: [seat(1, { status }), seat(2)] });
      const day = driverDay(gone, at('07:55'));
      expect(day.next?.stop.n).toBe(2);
      expect(day.next?.bookingId).toBe(seat(2).bookingId);
      expect(day.later).toEqual([]);
    }
  });

  it('a seat the passenger says the driver missed still offers « Absent » (the counter-claim)', () => {
    const missed = trip({ seats: [seat(1, { status: 'driver_no_show' }), seat(2)] });
    const next = driverDay(missed, at('07:55')).next;
    expect(next?.stop.n).toBe(1);
    expect(next?.here).toBe('none');
    expect(next?.absent).toBe('ready');
  });

  it('neither opens before the trip is boarding or running', () => {
    const next = driverDay(trip({ status: 'scheduled' }), at('08:00')).next;
    expect(next?.here).toBe('waiting');
    expect(next?.absent).toBe('waiting');
  });

  // A trip from the campus: everyone boards at the campus (03 line 487), so the campus is the pickup point of every
  // seat; the server stores a seat's stop on its DROP-OFF (b33_accept), so the seat is read at the campus.
  const fromCampus = (seats: DriverTripSeat[]) =>
    trip({
      direction: 'from_campus',
      latestArrivalAt: null,
      departureAt: T('17:30'),
      stops: [
        stop(0, 'origin', 'CST', '17:30'),
        stop(1, 'dropoff', 'Dbayeh', '17:50'),
        stop(2, 'dropoff', 'Jounieh', '18:00'),
      ],
      seats,
    });

  it('a stop to drop off has no button, the campus is where the seat is picked up', () => {
    const day = driverDay(fromCampus([seat(1, { rider: null })]), at('17:40'));
    expect(day.next?.stop.label).toBe('CST');
    expect(day.next?.here).toBe('ready');
    expect(day.next?.absent).toBe('ready');
    expect(day.next?.code).toBe(true);
    expect(day.later.map((s) => s.label)).toEqual(['Dbayeh', 'Jounieh']);
  });

  it('from the campus, every confirmed seat is waited for there, the one not reached first', () => {
    const a = seat(1, { atPickupAt: T('17:28') });
    const b = seat(2);
    const day = driverDay(fromCampus([a, b]), at('17:40'));
    expect(day.next?.stop.label).toBe('CST');
    expect(day.next?.bookingId).toBe(b.bookingId);
  });

  it('from the campus, a seat that boarded leaves the campus: the next stop is a drop-off with no button', () => {
    const boarded = seat(1, { status: 'boarded', codeState: 'used', boardedAt: T('17:31') });
    const day = driverDay(fromCampus([boarded]), at('17:40'));
    expect(day.next?.stop.label).toBe('Dbayeh');
    expect(day.next?.here).toBe('none');
    expect(day.next?.absent).toBe('none');
    expect(day.next?.code).toBe(false);
  });

  it('from the campus, a seat the passenger boarded with its code open still holds the campus', () => {
    const boarded = seat(1, { status: 'boarded', codeState: 'open', boardedAt: T('17:31') });
    const day = driverDay(fromCampus([boarded]), at('17:40'));
    expect(day.next?.stop.label).toBe('CST');
    expect(day.next?.absent).toBe('none');
    expect(day.next?.code).toBe(true);
  });

  it('from the campus, a seat that reported the driver does not hold the campus for the others', () => {
    // report_driver_no_show releases the booking: to a campus the seat leaves with its stop, from one its seat stays
    const gone = seat(1, { status: 'driver_no_show' });
    const there = seat(2, { atPickupAt: T('17:28') });
    const day = driverDay(fromCampus([gone, there]), at('17:40'));
    expect(day.next?.bookingId).toBe(there.bookingId);
    expect(day.next?.code).toBe(true);
    expect(driverDay(fromCampus([gone]), at('17:40')).next?.stop.label).toBe('Dbayeh');
  });

  it('from the campus, an absent seat is left behind', () => {
    const day = driverDay(fromCampus([seat(1, { status: 'no_show' })]), at('17:40'));
    expect(day.next?.stop.label).toBe('Dbayeh');
  });
});

describe('driverDay: the bar', () => {
  it('Start trip while the trip has not started and a seat is live', () => {
    expect(driverDay(trip(), at('07:00')).bar).toBe('start');
    expect(driverDay(trip({ status: 'scheduled' }), at('07:00')).bar).toBe('start');
  });

  it('no live seat: Start trip cannot be tapped yet', () => {
    expect(driverDay(trip({ seats: [] }), at('07:00')).bar).toBe('start_blocked');
  });

  it('Navigate once started, with Arrived from the departure time', () => {
    const running = trip({
      status: 'in_progress',
      startedAt: T('07:25'),
      driverStartedAt: T('07:25'),
    });
    expect(driverDay(running, at('07:20')).bar).toBe('navigate');
    expect(driverDay(running, at('07:20')).arrived).toBe(false);
    expect(driverDay(running, at('07:25')).arrived).toBe(true);
  });

  // TR-3, T-START-1: the clock starts a trip at its departure; start_trip still takes the driver's tap after that.
  it('Start trip stays on a trip the clock started until the driver has tapped it', () => {
    const byClock = trip({ status: 'in_progress', startedAt: T('07:25') });
    expect(driverDay(byClock, at('07:26')).bar).toBe('start_running');
    expect(driverDay(byClock, at('07:26')).arrived).toBe(true);
    // The server asks for no live seat then (every passenger may already be on board or gone).
    expect(driverDay({ ...byClock, seats: [] }, at('07:26')).bar).toBe('start_running');
  });

  it('nothing to do on a trip that is over', () => {
    for (const status of ['arrived', 'completed', 'cancelled'] as const) {
      expect(driverDay(trip({ status }), at('09:00')).bar).toBe('over');
    }
  });
});

describe('driverDay: the pickup code of the next stop (03 BK-5; DS-07)', () => {
  it("opens with « I'm here »: at the server's instant, and stays while the seat waits", () => {
    expect(driverDay(trip(), at('07:29')).next?.code).toBe(false);
    expect(driverDay(trip(), at('07:30')).next?.code).toBe(true);
    const signalled = trip({ seats: [seat(1, { atPickupAt: T('07:31') }), seat(2)] });
    expect(driverDay(signalled, at('07:35')).next?.code).toBe(true);
  });

  it('is closed with no seat to board, before the boarding window and once the trip is over', () => {
    expect(driverDay(trip({ seats: [] }), at('07:35')).next?.code).toBe(false);
    expect(driverDay(trip({ status: 'scheduled' }), at('07:35')).next?.code).toBe(false);
    expect(driverDay(trip({ status: 'arrived' }), at('07:35')).next?.code).toBe(false);
  });

  it('is closed for a seat the passenger says the driver missed (it can only be reported, not boarded)', () => {
    const missed = trip({ seats: [seat(1, { status: 'driver_no_show' }), seat(2)] });
    expect(driverDay(missed, at('07:35')).next?.code).toBe(false);
  });
});

describe('driverDay: a seat the passenger boarded keeps its code open (DS-07, 03 BK-5, DL-19)', () => {
  const taps = (over: Partial<DriverTripSeat> = {}) =>
    trip({
      status: 'in_progress',
      seats: [
        seat(1, { status: 'boarded', boardedAt: T('07:31'), codeState: 'open', ...over }),
        seat(2),
      ],
    });

  it('stays in the peek with the code field and nothing else, while the server says the code is open', () => {
    const next = driverDay(taps(), at('07:35')).next;
    expect(next?.stop.seq).toBe(1);
    expect(next?.bookingId).toBe('00000000-0000-4000-8000-000000000001');
    expect(next).toMatchObject({
      code: true,
      codeLocked: false,
      codeSkippable: true,
      here: 'none',
      absent: 'none',
    });
  });

  it('leaves the peek once its code boarded it, or is closed, or the server does not say (an older server)', () => {
    for (const codeState of ['used', 'locked', null] as const) {
      expect(driverDay(taps({ codeState }), at('07:35')).next?.stop.seq).toBe(2);
    }
  });

  it('moves on to the next stop when the driver chooses « Not now », for that seat only', () => {
    const left = new Set(['00000000-0000-4000-8000-000000000001']);
    expect(driverDay(taps(), at('07:35'), left).next?.stop.seq).toBe(2);
    expect(driverDay(taps(), at('07:35'), new Set(['someone else'])).next?.stop.seq).toBe(1);
  });

  it('gives the seat that is not boarded yet its stop first, and the other seat the next', () => {
    const both = trip({
      status: 'in_progress',
      seats: [
        seat(1, { status: 'boarded', boardedAt: T('07:31'), codeState: 'open' }),
        seat(1, { bookingId: 'b-second', hereOpensAt: T('07:30') }),
      ],
    });
    expect(driverDay(both, at('07:35')).next?.bookingId).toBe('b-second');
  });

  it("is closed while the trip is not boarding or running, and a waiting seat's code is not skippable", () => {
    expect(driverDay({ ...taps(), status: 'arrived' }, at('07:35')).next?.code).toBe(false);
    expect(driverDay(trip(), at('07:35')).next?.codeSkippable).toBe(false);
  });

  it('shows a waiting seat the closed code as locked, so « Picked up without code » survives a restart', () => {
    const locked = trip({ seats: [seat(1, { codeState: 'locked' }), seat(2)] });
    expect(driverDay(locked, at('07:35')).next).toMatchObject({ code: true, codeLocked: true });
  });
});
