// A trip that is live is said on iOS as Android's live region says it (07 §9.2; WCAG 4.1.3). The names,
// places and times are fictitious.
import { AccessibilityInfo, Platform } from 'react-native';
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
  driverStartedAt: '2026-12-16T05:10:00+00:00',
};
const NOW = new Date('2026-12-16T05:15:00Z');
const noop = () => undefined;

describe('NextRide announcements', () => {
  let announce: jest.SpyInstance;
  beforeEach(() => {
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    announce.mockClear();
    jest.replaceProperty(Platform, 'OS', 'ios');
  });
  afterEach(() => jest.restoreAllMocks());
  const draw = (next: NextRideProps['next']) =>
    renderWithI18n(
      <NextRide next={next} now={NOW} clock={NOW} onOpen={noop} onDriver={noop} onOpenDay={noop} />,
    );

  it('says that the trip is live', async () => {
    await draw(riding);
    expect(announce.mock.calls).toEqual([['On the way · live', { queue: true }]]);
  });

  it('says nothing before the driver has started', async () => {
    const view = await draw({ ...riding, driverStartedAt: null });
    expect(view).toBeDefined();
    expect(announce.mock.calls.filter(([words]) => words === 'On the way · live')).toEqual([]);
  });

  it('says nothing for a ride it draws no card for', async () => {
    await draw({ ...riding, driver: null });
    expect(announce.mock.calls.filter(([words]) => words === 'On the way · live')).toEqual([]);
  });
});
