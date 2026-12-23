// The trip-day map's time chips (07 §5.3, §6.4): the driver's stops with the rider's short name, and the booked
// passenger's own stop with the campus.
import type { DriverTrip, PassengerTrip } from '@cousj/api-client';
import { formatTime } from '../../../lib/time';
import { driverDayChips, passengerDayChips, shortName } from '../day-chips';

const words = {
  rider: (name: string, time: string) => `${name} · ${time}`,
  you: (time: string) => `You · ${time}`,
  campusBy: (time: string) => `CST by ${time}`,
};
const point = (lat: number) => ({ lat, lng: 35.6 });
const ETA = '2026-12-21T05:44:00Z';
const BY = '2026-12-21T05:55:00Z';
const time = formatTime(new Date(ETA));
const by = formatTime(new Date(BY));
const stop = (seq: number, kind: string, label: string, lat: number) => ({
  seq,
  kind,
  label,
  etaAt: ETA,
  point: point(lat),
});
const stops = [
  stop(0, 'origin', 'Home', 33.98),
  stop(1, 'pickup', 'Zouk', 33.96),
  stop(2, 'pickup', 'Jal el Dib', 33.91),
  stop(3, 'destination', 'CST', 33.86),
];
const trip = { direction: 'to_campus', campus: { code: 'CST' }, latestArrivalAt: BY, stops };
const rider = { id: 'm', firstName: 'Maya', lastName: 'Khoury', verified: true };

describe('shortName', () => {
  it('keeps the first name and the first letter of the last', () => {
    expect(shortName('Maya', 'Khoury')).toBe('Maya K.');
    expect(shortName('Zoë', 'Étienne')).toBe('Zoë É.');
  });
});

describe('driverDayChips', () => {
  it("names the rider on their stop, and gives the time alone where there's no one to name", () => {
    const driver = { ...trip, seats: [{ pickupSeq: 1, rider }] } as unknown as DriverTrip;
    expect(driverDayChips(driver, words).map((c) => c.text)).toEqual([
      `Maya K. · ${time}`,
      time,
      `CST by ${by}`,
    ]);
  });

  it('gives the time alone from a campus, where a seat names its pickup and not its drop-off', () => {
    const home = {
      ...trip,
      direction: 'from_campus',
      latestArrivalAt: null,
      stops: [stop(1, 'dropoff', 'Zouk', 33.96)],
      seats: [{ pickupSeq: 1, rider }],
    } as unknown as DriverTrip;
    expect(driverDayChips(home, words).map((c) => c.text)).toEqual([time]);
  });
});

describe('passengerDayChips', () => {
  const passenger = { ...trip, myBooking: { pickupLabel: 'Zouk' } } as unknown as PassengerTrip;

  it("writes You on my own stop and the campus's time, and no other rider", () => {
    expect(passengerDayChips(passenger, words)).toEqual([
      { at: point(33.96), text: `You · ${time}` },
      { at: point(33.86), text: `CST by ${by}` },
    ]);
  });

  it('writes no chip for a time or a point not known yet', () => {
    const bare = {
      ...passenger,
      latestArrivalAt: null,
      stops: [{ ...stops[1], etaAt: null }],
    } as unknown as PassengerTrip;
    expect(passengerDayChips(bare, words)).toEqual([]);
  });
});
