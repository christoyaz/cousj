// A seat the driver cancelled (05 M26's state strip "Cancelled by the driver: car problem"; DS-09; B36): who
// cancelled, which trip, the reason when one is shown, and the way back to My trips. The words are true both when
// the trip is cancelled and when the driver only took this passenger off it (remove_passenger leaves the trip
// running). Queried by role and name.
import { fireEvent, screen } from '@testing-library/react-native';
import type { ViewStyle } from 'react-native';
import type { MyTrip } from '@cousj/api-client';
import { renderWithI18n } from '../../../test/render';
import { CancelledSeatPage } from '../screens/CancelledSeatPage';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: mockReplace }),
}));

type Seat = Extract<MyTrip, { side: 'riding' }>;
// A Monday 28 Dec 2026 at 07:25 Beirut (UTC+2).
const seat = (over: Partial<Seat> = {}): Seat => ({
  tripId: '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e',
  departsAt: '2026-12-28T05:25:00Z',
  latestArrivalAt: '2026-12-28T05:55:00Z',
  direction: 'to_campus',
  campus: { id: 'c1c1c1c1-0000-4000-8000-000000000001', code: 'CST', shortName: 'CST Mar Roukoz' },
  tripStatus: 'cancelled',
  weekly: false,
  side: 'riding',
  bookingId: 'b1b1b1b1-0000-4000-8000-000000000001',
  status: 'cancelled_by_driver',
  changed: false,
  driver: {
    id: 'd1d1d1d1-0000-4000-8000-000000000001',
    firstName: 'Karim',
    lastName: 'Haddad',
    verified: true,
  },
  pickupEtaAt: null,
  promisedPickupAt: null,
  cancelReason: 'car_problem',
  ...over,
});

beforeEach(() => mockReplace.mockClear());

describe('CancelledSeatPage', () => {
  it('takes only its own height, so a strip above it is not pushed under the status bar', async () => {
    await renderWithI18n(<CancelledSeatPage seat={seat()} />);
    // The nearest host view above the block that has a background is the page's own root.
    let node = screen.getByTestId('trip.cancelledSeat').parent;
    while (
      node !== null &&
      (node.props.style as ViewStyle | undefined)?.backgroundColor === undefined
    )
      node = node.parent;
    expect(node).not.toBeNull();
    expect((node?.props.style as ViewStyle).flex).toBeUndefined();
  });

  it('says the driver cancelled and why, with the driver, the day and the campus', async () => {
    await renderWithI18n(<CancelledSeatPage seat={seat()} />);
    expect(
      screen.getByText(
        'Cancelled by driver: car problem\nKarim Haddad cancelled your seat on the trip to CST Mar Roukoz on Mon 28 Dec at 07:25.',
      ),
    ).toBeOnTheScreen();
  });

  it('says only "Cancelled by driver" when no reason is shown (Other says nothing)', async () => {
    await renderWithI18n(<CancelledSeatPage seat={seat({ cancelReason: undefined })} />);
    expect(
      screen.getByText(
        'Cancelled by driver\nKarim Haddad cancelled your seat on the trip to CST Mar Roukoz on Mon 28 Dec at 07:25.',
      ),
    ).toBeOnTheScreen();
  });

  it('says "from" for a trip that left a campus', async () => {
    await renderWithI18n(
      <CancelledSeatPage seat={seat({ direction: 'from_campus', latestArrivalAt: null })} />,
    );
    expect(
      screen.getByText(
        'Cancelled by driver: car problem\nKarim Haddad cancelled your seat on the trip from CST Mar Roukoz on Mon 28 Dec at 07:25.',
      ),
    ).toBeOnTheScreen();
  });

  it('says nothing false when only this passenger was taken off a trip that still runs', async () => {
    await renderWithI18n(<CancelledSeatPage seat={seat({ tripStatus: 'scheduled' })} />);
    expect(screen.getByText(/cancelled your seat on the trip to CST Mar Roukoz/)).toBeOnTheScreen();
    expect(screen.queryByText(/cancelled the trip/)).toBeNull();
  });

  it('offers the way back to My trips', async () => {
    await renderWithI18n(<CancelledSeatPage seat={seat()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back to my trips' }));
    expect(mockReplace).toHaveBeenCalledWith('/trips');
  });
});
