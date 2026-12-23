import type { HomeOccurrence } from '@cousj/api-client';
import { OPEN_TRIP_DAY_LEAD_MS, opensTripDay, rideStatusLine } from '../trip-day-entry';

const DEPARTS = '2026-12-21T07:25:00+00:00';
const departs = new Date(DEPARTS).getTime();

type Case = Pick<HomeOccurrence, 'side' | 'status' | 'tripStatus' | 'departsAt'>;
const riding: Case = {
  side: 'riding',
  status: 'confirmed',
  tripStatus: 'scheduled',
  departsAt: DEPARTS,
};
const driving: Case = {
  side: 'driving',
  status: 'scheduled',
  tripStatus: 'scheduled',
  departsAt: DEPARTS,
};

describe('opensTripDay (05 M11, S0-86: from T−60 the card offers Open trip day)', () => {
  it('opens 60 minutes before departure, not one second earlier', () => {
    expect(OPEN_TRIP_DAY_LEAD_MS).toBe(60 * 60_000);
    expect(opensTripDay(riding, new Date(departs - OPEN_TRIP_DAY_LEAD_MS - 1000))).toBe(false);
    expect(opensTripDay(riding, new Date(departs - OPEN_TRIP_DAY_LEAD_MS))).toBe(true);
    expect(opensTripDay(driving, new Date(departs - OPEN_TRIP_DAY_LEAD_MS))).toBe(true);
  });

  it('stays open after the departure time, the trip running', () => {
    expect(opensTripDay(riding, new Date(departs + 15_000))).toBe(true);
    expect(
      opensTripDay({ ...driving, tripStatus: 'in_progress' }, new Date(departs + 600_000)),
    ).toBe(true);
    expect(opensTripDay({ ...riding, tripStatus: 'arrived' }, new Date(departs + 3_600_000))).toBe(
      true,
    );
  });

  it('is closed for a seat that is not live: cancelled, no-show, completed, disputed', () => {
    const at = new Date(departs - 600_000);
    for (const status of [
      'completed',
      'no_show',
      'driver_no_show',
      'disputed',
      'cancelled_by_passenger',
      'cancelled_by_driver',
      'cancelled_by_system',
    ] as const) {
      expect(opensTripDay({ ...riding, status }, at)).toBe(false);
    }
    expect(opensTripDay({ ...riding, status: 'boarded' }, at)).toBe(true);
  });

  it('is closed for a trip that is cancelled, completed or lapsed', () => {
    const at = new Date(departs - 600_000);
    for (const tripStatus of ['cancelled', 'completed', 'lapsed'] as const) {
      expect(opensTripDay({ ...riding, tripStatus }, at)).toBe(false);
      expect(opensTripDay({ ...driving, tripStatus, status: tripStatus }, at)).toBe(false);
    }
  });

  it('is closed on an unreadable departure', () => {
    expect(opensTripDay({ ...riding, departsAt: 'soon' }, new Date(departs))).toBe(false);
  });
});

describe('rideStatusLine (05 M11 S0-86, 05 §4.3: from T−60 "Ride hasn\'t started yet", then "On the way · live")', () => {
  const from = new Date(departs - OPEN_TRIP_DAY_LEAD_MS);
  const seat = { ...riding, driverStartedAt: null as string | null };

  it('is none before T−60, pending from T−60 until the driver taps Start trip, live once the tap is read', () => {
    expect(rideStatusLine(seat, new Date(from.getTime() - 1000))).toBe('none');
    expect(rideStatusLine(seat, from)).toBe('pending');
    expect(rideStatusLine(seat, new Date(departs + 120_000))).toBe('pending');
    const started = { ...seat, driverStartedAt: '2026-12-21T07:24:50+00:00' };
    expect(rideStatusLine(started, from)).toBe('live');
  });

  it('stays pending when the clock started the trip but the driver has not tapped Start trip', () => {
    expect(rideStatusLine({ ...seat, tripStatus: 'in_progress' }, new Date(departs + 60_000))).toBe(
      'pending',
    );
  });

  it('is none for the driver, for a trip that has arrived and for a seat that is not live', () => {
    expect(rideStatusLine({ ...driving, driverStartedAt: null }, from)).toBe('none');
    expect(
      rideStatusLine(
        { ...seat, tripStatus: 'arrived', driverStartedAt: '2026-12-21T07:24:50+00:00' },
        from,
      ),
    ).toBe('none');
    expect(rideStatusLine({ ...seat, status: 'cancelled_by_driver' }, from)).toBe('none');
    expect(rideStatusLine({ ...seat, tripStatus: 'cancelled' }, from)).toBe('none');
  });
});
