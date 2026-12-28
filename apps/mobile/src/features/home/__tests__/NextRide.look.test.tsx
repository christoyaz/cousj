// The next ride as M11's boards draw it (issue 1418, list B): a booked seat is one box, not a box in a box; the
// status line is plain grey with a clock; a trip driven says "Driving", with a divider and a group mark. The names,
// places and times are fictitious.
import { screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform, StyleSheet, type ViewStyle } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { NextRide, type NextRideProps } from '../components/NextRide';

const riding: NextRideProps['next'] = {
  side: 'riding',
  tripId: '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e',
  bookingId: '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c',
  departsAt: '2026-12-16T05:20:00+00:00',
  latestArrivalAt: '2026-12-16T05:55:00+00:00',
  direction: 'to_campus',
  campus: { id: '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e', code: 'CST', shortName: 'CST Mar Roukoz' },
  status: 'confirmed',
  tripStatus: 'scheduled',
  passengers: null,
  seatsLeft: null,
  changed: false,
  driver: {
    id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
    firstName: 'Maya',
    lastName: 'Khoury',
    verified: true,
  },
  pickupEtaAt: '2026-12-16T05:41:00+00:00',
  promisedPickupAt: null,
  driverStartedAt: null,
};
const driving = {
  ...riding,
  side: 'driving',
  bookingId: null,
  driver: null,
  status: 'scheduled',
  passengers: 2,
  seatsLeft: 1,
  pickupEtaAt: null,
} as NextRideProps['next'];
const noop = () => undefined;
const draw = (next: NextRideProps['next'], clock: string) =>
  renderWithI18n(
    <NextRide
      next={next}
      now={new Date(clock)}
      clock={new Date(clock)}
      onOpen={noop}
      onDriver={noop}
      onOpenDay={noop}
    />,
  );
const styleOf = (id: string) =>
  StyleSheet.flatten(screen.getByTestId(id).props['style'] as ViewStyle);

describe('a booked seat', () => {
  it('is one box: the card inside draws no outline of its own', async () => {
    await draw(riding, '2026-12-16T05:15:00Z');
    expect(styleOf('home.nextRide')).toMatchObject({ borderWidth: 1 });
    expect(styleOf('home.nextRide.card')).toMatchObject({ borderWidth: 0, borderRadius: 0 });
  });

  it('keeps both press targets', async () => {
    await draw(riding, '2026-12-16T05:15:00Z');
    expect(screen.getByRole('button', { name: /07:/ })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /Maya Khoury/ })).toBeOnTheScreen();
  });

  it('says it has not started as a plain line with a clock, no filled strip', async () => {
    await draw(riding, '2026-12-16T05:15:00Z');
    expect(screen.getByText("Ride hasn't started yet")).toBeOnTheScreen();
    expect(styleOf('home.nextRide.status')).not.toHaveProperty('backgroundColor');
  });
});

describe('a trip driven', () => {
  it('says Driving, and names the passengers on a row of their own under a divider', async () => {
    await draw(driving, '2026-12-15T05:15:00Z');
    expect(screen.getByText('Tomorrow · Driving to CST Mar Roukoz')).toBeOnTheScreen();
    expect(screen.getByText('2 passengers · 1 seat left')).toBeOnTheScreen();
    expect(screen.getByTestId('home.nextRide.divider')).toBeOnTheScreen();
    expect(screen.getByTestId('home.nextRide.group-mark')).toBeOnTheScreen();
  });

  it('says it for a screen reader too, and keeps the rest of the name', async () => {
    await draw(driving, '2026-12-15T05:15:00Z');
    expect(
      screen.getByRole('button', {
        name: /^Tomorrow · Driving to CST Mar Roukoz, leaves at .*, 2 passengers, 1 seat left$/,
      }),
    ).toBeOnTheScreen();
  });

  it('says from for a trip from a campus', async () => {
    await draw(
      { ...driving, direction: 'from_campus', latestArrivalAt: null },
      '2026-12-15T05:15:00Z',
    );
    expect(screen.getByText('Tomorrow · Driving from CST Mar Roukoz')).toBeOnTheScreen();
  });
});

describe('the line of a ride not yet started', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is still said aloud, on both phones', async () => {
    const said: string[] = [];
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation((words) => void said.push(words));
    await draw(riding, '2026-12-16T05:15:00Z');
    expect(said).toEqual(["Ride hasn't started yet"]);
    expect(screen.getByTestId('home.nextRide.status').props['accessibilityLiveRegion']).toBe(
      'polite',
    );
  });
});
