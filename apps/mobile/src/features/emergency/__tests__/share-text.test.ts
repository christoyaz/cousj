import en from '@cousj/i18n/en.json';
import { createI18n } from '../../../lib/i18n';
import { shareText } from '../share-text';

let t: Awaited<ReturnType<typeof createI18n>>['t'];
const base = {
  ref: 'A280',
  direction: 'to_campus' as const,
  campusShortName: 'CST Mar Roukoz',
  areaLabel: 'Kaslik',
  departureAt: new Date('2026-12-25T05:30:00Z'),
  latestArrivalAt: new Date('2026-12-25T05:55:00Z'),
  car: null,
};
const passenger = {
  ...base,
  relation: 'passenger' as const,
  driverName: 'Karim Haddad',
  pickupLabel: 'Kaslik',
  dropoffLabel: null,
  pickupAt: new Date('2026-12-25T05:37:00Z'),
};

describe('shareText (05 M50)', () => {
  beforeAll(async () => {
    t = (await createI18n(en)).t;
  });

  it('a passenger to campus, in Beirut time', () => {
    expect(shareText(passenger, t)).toBe(
      "I'm on a CoUSJ carpool. Driver: Karim Haddad. Pickup near Kaslik at 07:37. Arriving at CST Mar Roukoz by 07:55. Trip ref A280.",
    );
  });

  it('a passenger from campus names the drop-off, and no arrival time', () => {
    expect(
      shareText(
        {
          ...passenger,
          direction: 'from_campus',
          pickupLabel: 'CST Mar Roukoz',
          dropoffLabel: 'Zouk',
          latestArrivalAt: null,
        },
        t,
      ),
    ).toBe(
      "I'm on a CoUSJ carpool. Driver: Karim Haddad. Leaving CST Mar Roukoz at 07:37. Drop-off near Zouk. Trip ref A280.",
    );
  });

  it('leaves out a driver who is not named', () => {
    expect(shareText({ ...passenger, driverName: null }, t)).not.toContain('Driver');
  });

  it('a driver lists the passengers', () => {
    expect(
      shareText({ ...base, relation: 'driver', passengerNames: ['Maya Khoury', 'Rami Aoun'] }, t),
    ).toBe(
      "I'm on a CoUSJ carpool. I'm driving. Passengers: Maya Khoury, Rami Aoun. Leaving near Kaslik at 07:30. Arriving at CST Mar Roukoz by 07:55. Trip ref A280.",
    );
  });

  it('a driver from campus with nobody booked', () => {
    expect(
      shareText(
        {
          ...base,
          relation: 'driver',
          passengerNames: [],
          direction: 'from_campus',
          latestArrivalAt: null,
        },
        t,
      ),
    ).toBe(
      "I'm on a CoUSJ carpool. I'm driving. Leaving CST Mar Roukoz at 07:30. Going to Kaslik. Trip ref A280.",
    );
  });

  const car = {
    make: 'Zephyrine',
    model: 'Arc',
    category: 'compact' as const,
    colour: 'grey' as const,
    plate: 'X575000',
  };

  it("names the car and its plate after the driver's name", () => {
    expect(shareText({ ...passenger, car }, t)).toContain(
      'Driver: Karim Haddad. Car: Grey Zephyrine Arc, plate X 575000. Pickup near',
    );
  });

  it("names a driver's own car, and a car with no plate to show", () => {
    const driving = { ...base, relation: 'driver' as const, passengerNames: [], car };
    expect(shareText(driving, t)).toContain(
      "I'm driving. Car: Grey Zephyrine Arc, plate X 575000.",
    );
    expect(shareText({ ...passenger, car: { ...car, plate: null } }, t)).toContain(
      'Car: Grey Zephyrine Arc. ',
    );
  });
});
