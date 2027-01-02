// M26 for the trip's driver (05 M26, S0-67, S0-110; B28 part 4): the sheet's title (the day and the campus),
// a strip for a cancelled or completed trip, the driver's time line ("Leaves 07:30 · at CST by 08:10", read
// "Leaves at 07:30, promises arrival at CST by 08:10"; from a campus "Leaves CST 17:30"), the passengers'
// header with the seats left, and the requests waiting, a row that opens the Requests tab. No role, no
// coordinate, no price. The edit and cancel rows (B36), Find passengers (B32 M28-P5), the map and the stop list
// (B14b) come with their steps. Fed by props: the trip as @cousj/schemas parsed it, and the clock.
import type { DriverTrip } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { glyphOf } from '../../../test/glyph';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { DriverTripSheet } from '../screens/DriverTripSheet';

type DriverTripSeat = DriverTrip['seats'][number];

const { sys } = tokens.color;

// Mon 14 Dec 2026, 18:00 in Beirut (UTC+2).
const NOW = new Date('2026-12-14T16:00:00Z');
const trip = (patch: Partial<DriverTrip> = {}): DriverTrip => ({
  relation: 'driver',
  id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
  status: 'scheduled',
  isFull: false,
  direction: 'to_campus',
  campus: { id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a', code: 'CST', shortName: 'CST Mar Roukoz' },
  departureAt: '2026-12-15T05:30:00Z', // 07:30 tomorrow
  latestArrivalAt: '2026-12-15T06:10:00Z', // 08:10
  plannedArrivalAt: '2026-12-15T05:52:00Z',
  seatsTotal: 3,
  seatsLeft: 3,
  editSeq: 1,
  routeVersion: 0,
  routeStatus: 'ready',
  notes: null,
  route: null,
  driver: {
    id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
    firstName: 'Maya',
    lastName: 'Khoury',
    verified: false,
  },
  stops: [],
  pendingRequestsCount: 0,
  boardingAt: null,
  startedAt: null,
  driverStartedAt: null,
  arrivedAt: null,
  seats: [],
  ...patch,
});

describe('DriverTripSheet (M26, the driver)', () => {
  it('titles the sheet with the day and the campus', async () => {
    await renderWithI18n(<DriverTripSheet trip={trip()} now={NOW} onRequests={jest.fn()} />);
    expect(screen.getByRole('header', { name: 'Tomorrow · To CST Mar Roukoz' })).toBeOnTheScreen();
  });

  it("shows a trip to the campus as the driver's time line and promise", async () => {
    await renderWithI18n(<DriverTripSheet trip={trip()} now={NOW} onRequests={jest.fn()} />);
    expect(screen.getByText('Leaves 07:30 · at CST by 08:10')).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Leaves at 07:30, promises arrival at CST by 08:10'),
    ).toBeOnTheScreen();
  });

  it('shows a trip from the campus as the time it leaves', async () => {
    await renderWithI18n(
      <DriverTripSheet
        trip={trip({
          direction: 'from_campus',
          departureAt: '2026-12-15T15:30:00Z',
          latestArrivalAt: null,
          plannedArrivalAt: null,
        })}
        now={NOW}
        onRequests={jest.fn()}
      />,
    );
    expect(
      screen.getByRole('header', { name: 'Tomorrow · From CST Mar Roukoz' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('Leaves CST 17:30')).toBeOnTheScreen();
  });

  it('says how many seats are left', async () => {
    await renderWithI18n(
      <DriverTripSheet trip={trip({ seatsLeft: 1 })} now={NOW} onRequests={jest.fn()} />,
    );
    expect(screen.getByRole('header', { name: 'Passengers · 1 seat left' })).toBeOnTheScreen();
  });

  it('says when the car is full', async () => {
    await renderWithI18n(
      <DriverTripSheet
        trip={trip({ seatsLeft: 0, isFull: true })}
        now={NOW}
        onRequests={jest.fn()}
      />,
    );
    expect(screen.getByText('Passengers · Full')).toBeOnTheScreen();
  });

  it('shows the requests waiting as a row that opens them, and none when there are none', async () => {
    const onRequests = jest.fn();
    await renderWithI18n(
      <DriverTripSheet
        trip={trip({ pendingRequestsCount: 2 })}
        now={NOW}
        onRequests={onRequests}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: /2 requests waiting/ }));
    expect(onRequests).toHaveBeenCalledTimes(1);
  });

  it('draws no requests row with no request waiting', async () => {
    await renderWithI18n(<DriverTripSheet trip={trip()} now={NOW} onRequests={jest.fn()} />);
    expect(screen.queryByRole('button', { name: /request/ })).toBeNull();
  });

  it('marks a cancelled trip', async () => {
    await renderWithI18n(
      <DriverTripSheet trip={trip({ status: 'cancelled' })} now={NOW} onRequests={jest.fn()} />,
    );
    expect(screen.getByText('Cancelled')).toBeOnTheScreen();
  });

  it('marks a completed trip', async () => {
    await renderWithI18n(
      <DriverTripSheet trip={trip({ status: 'completed' })} now={NOW} onRequests={jest.fn()} />,
    );
    expect(screen.getByText('Completed')).toBeOnTheScreen();
  });

  it('shows no role, no coordinate and no price', async () => {
    await renderWithI18n(<DriverTripSheet trip={trip()} now={NOW} onRequests={jest.fn()} />);
    const texts = visibleTexts().join(' ');
    expect(texts).not.toMatch(/student|teacher|staff|\$|\d+\.\d{3}/i);
  });

  describe('Find passengers, the row that opens M28 (05 M26: the driver; B32 M28-P5)', () => {
    const find = async (patch: Partial<DriverTrip>, onFindPassengers?: () => void) =>
      renderWithI18n(
        <DriverTripSheet
          trip={trip(patch)}
          now={NOW}
          onRequests={jest.fn()}
          onFindPassengers={onFindPassengers}
        />,
      );

    it('opens Find passengers from its row on a scheduled trip with a seat left', async () => {
      const onFindPassengers = jest.fn();
      await find({ seatsLeft: 1 }, onFindPassengers);
      await fireEvent.press(screen.getByRole('button', { name: 'Find passengers' }));
      expect(onFindPassengers).toHaveBeenCalledTimes(1);
    });

    it('draws no row while the screen gives no action', async () => {
      await find({});
      expect(screen.queryByRole('button', { name: 'Find passengers' })).toBeNull();
    });

    it('draws no row when the car is full', async () => {
      await find({ seatsLeft: 0, isFull: true }, jest.fn());
      expect(screen.queryByRole('button', { name: 'Find passengers' })).toBeNull();
    });

    it.each(['boarding', 'in_progress', 'arrived', 'completed', 'cancelled', 'lapsed'] as const)(
      'draws no row on a trip that is %s (M28 sends such a trip back here)',
      async (status) => {
        await find({ status }, jest.fn());
        expect(screen.queryByRole('button', { name: 'Find passengers' })).toBeNull();
      },
    );
  });

  describe('Edit trip and Cancel trip, rows at the foot of the sheet (S0-110; B36)', () => {
    const rows = (patch: Partial<DriverTrip> = {}) => {
      const onEdit = jest.fn();
      const onCancel = jest.fn();
      return {
        onEdit,
        onCancel,
        element: (
          <DriverTripSheet
            trip={trip(patch)}
            now={NOW}
            onRequests={jest.fn()}
            onEdit={onEdit}
            onCancel={onCancel}
          />
        ),
      };
    };

    it('shows Edit trip then Cancel trip, last and red, on a scheduled trip', async () => {
      const r = rows({ pendingRequestsCount: 1 });
      await renderWithI18n(r.element);
      const buttons = screen
        .getAllByRole('button')
        .map((b) => b.props.accessibilityLabel as string);
      expect(buttons.slice(-2)).toEqual(['Edit trip', 'Cancel trip']);
      expect(screen.getByText('Cancel trip')).toHaveStyle({ color: sys.error });
      await fireEvent.press(screen.getByRole('button', { name: 'Edit trip' }));
      expect(r.onEdit).toHaveBeenCalledTimes(1);
      await fireEvent.press(screen.getByRole('button', { name: 'Cancel trip' }));
      expect(r.onCancel).toHaveBeenCalledTimes(1);
    });

    it('keeps only Cancel trip while boarding, as get_cancel_terms allows', async () => {
      await renderWithI18n(rows({ status: 'boarding' }).element);
      expect(screen.queryByRole('button', { name: 'Edit trip' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Cancel trip' })).toBeOnTheScreen();
    });

    it.each(['in_progress', 'arrived', 'completed', 'cancelled', 'lapsed'] as const)(
      'draws neither row on a trip that is %s',
      async (status) => {
        await renderWithI18n(rows({ status }).element);
        expect(screen.queryByRole('button', { name: 'Edit trip' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Cancel trip' })).toBeNull();
      },
    );
  });

  describe('as the M26 driver board draws it (issue 1418, list H 2)', () => {
    const inScroll = (testID: string) => {
      for (let at = screen.getByTestId(testID).parent; at !== null; at = at.parent)
        if (/ScrollView/.test(String(at.type))) return true;
      return false;
    };

    it('keeps Find passengers as a button under the sheet, always in reach', async () => {
      await renderWithI18n(
        <DriverTripSheet
          trip={trip()}
          now={NOW}
          onRequests={jest.fn()}
          onFindPassengers={jest.fn()}
          onCancel={jest.fn()}
        />,
      );
      expect(screen.getByRole('button', { name: 'Find passengers' })).toBeOnTheScreen();
      expect(inScroll('trip.driver.find')).toBe(false);
      expect(inScroll('trip.driver.cancel')).toBe(true);
    });

    it('leads Edit trip and Cancel trip with their round icons, a divider under each', async () => {
      const marks = [
        ['trip.driver.edit', await glyphOf('edit')],
        ['trip.driver.cancel', await glyphOf('cancel')],
      ] as const;
      await renderWithI18n(
        <DriverTripSheet
          trip={trip()}
          now={NOW}
          onRequests={jest.fn()}
          onEdit={jest.fn()}
          onCancel={jest.fn()}
        />,
      );
      for (const [row, mark] of marks) {
        expect(
          within(screen.getByTestId(row)).getByText(mark, { includeHiddenElements: true }),
        ).toBeOnTheScreen();
        expect(screen.getByTestId(row)).toHaveStyle({ borderBottomWidth: 1 });
      }
    });
  });

  describe('Remove passenger (B36)', () => {
    const seat = (patch: Partial<DriverTripSeat> = {}): DriverTripSeat => ({
      bookingId: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
      status: 'confirmed',
      pickupSeq: 1,
      atPickupAt: null,
      boardedAt: null,
      hereOpensAt: '2026-12-15T05:00:00Z',
      absentOpensAt: '2026-12-15T05:40:00Z',
      codeState: null,
      rider: {
        id: '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a',
        firstName: 'Léa',
        lastName: 'Azar',
        verified: false,
      },
      ...patch,
    });

    it('gives each confirmed passenger a red Remove row, and sends the booking', async () => {
      const onRemove = jest.fn();
      await renderWithI18n(
        <DriverTripSheet
          trip={trip({ seats: [seat()] })}
          now={NOW}
          onRequests={jest.fn()}
          onRemovePassenger={onRemove}
        />,
      );
      await fireEvent.press(screen.getByRole('button', { name: 'Remove Léa Azar' }));
      expect(onRemove).toHaveBeenCalledWith({
        bookingId: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
        name: 'Léa Azar',
      });
    });

    it('offers none for a seat that is not confirmed, one with no rider, a trip under way, or no action', async () => {
      const seats = [
        seat({ status: 'boarded' }),
        seat({ bookingId: 'b0000000-0000-4000-8000-000000000001', rider: null }),
      ];
      await renderWithI18n(
        <DriverTripSheet
          trip={trip({ seats })}
          now={NOW}
          onRequests={jest.fn()}
          onRemovePassenger={jest.fn()}
        />,
      );
      expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
      await renderWithI18n(
        <DriverTripSheet
          trip={trip({ seats: [seat()], status: 'in_progress' })}
          now={NOW}
          onRequests={jest.fn()}
          onRemovePassenger={jest.fn()}
        />,
      );
      expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
      await renderWithI18n(
        <DriverTripSheet trip={trip({ seats: [seat()] })} now={NOW} onRequests={jest.fn()} />,
      );
      expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
    });
  });

  describe('The riders, each a row that opens their person card (S0-110, 05 M35; B36)', () => {
    const rider = (patch: Partial<DriverTripSeat> = {}): DriverTripSeat => ({
      bookingId: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
      status: 'confirmed',
      pickupSeq: 1,
      atPickupAt: null,
      boardedAt: null,
      hereOpensAt: '2026-12-15T05:00:00Z',
      absentOpensAt: '2026-12-15T05:40:00Z',
      codeState: null,
      rider: {
        id: '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a',
        firstName: 'Karim',
        lastName: 'Haddad',
        verified: false,
      },
      ...patch,
    });

    it('names each rider in full, with the Verified mark only when it is true', async () => {
      await renderWithI18n(
        <DriverTripSheet
          trip={trip({
            seats: [
              rider(),
              rider({
                bookingId: 'b0000000-0000-4000-8000-000000000002',
                status: 'boarded',
                rider: {
                  id: '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b99',
                  firstName: 'Léa',
                  lastName: 'Azar',
                  verified: true,
                },
              }),
            ],
          })}
          now={NOW}
          onRequests={jest.fn()}
        />,
      );
      expect(screen.getByText(/Karim\s*Haddad/)).toBeOnTheScreen();
      expect(screen.getByLabelText('Léa Azar, Verified')).toBeOnTheScreen();
      expect(screen.queryByLabelText('Karim Haddad, Verified')).toBeNull();
    });

    const stopAt = (seq: number, label: string, etaAt: string | null) => ({
      seq,
      kind: 'pickup' as const,
      label,
      point: null,
      etaAt,
      promisedAt: null,
      status: 'pending' as const,
    });

    it("tells each rider's pickup: the stop and the time (05 M26 S0-110)", async () => {
      await renderWithI18n(
        <DriverTripSheet
          trip={trip({
            seats: [rider({ pickupSeq: 1 })],
            stops: [stopAt(1, 'Stop one', '2026-12-15T05:41:00Z')],
          })}
          now={NOW}
          onRequests={jest.fn()}
        />,
      );
      expect(screen.getByText('Pickup 07:41 · Stop one')).toBeOnTheScreen();
    });

    it("calls a from-campus rider's stop a drop-off, never a pickup (everyone boards at the campus)", async () => {
      await renderWithI18n(
        <DriverTripSheet
          trip={trip({
            direction: 'from_campus',
            departureAt: '2026-12-15T15:30:00Z',
            latestArrivalAt: null,
            plannedArrivalAt: null,
            seats: [rider({ pickupSeq: 2 })],
            stops: [
              { ...stopAt(1, 'CST Mar Roukoz', '2026-12-15T15:30:00Z'), kind: 'origin' as const },
              { ...stopAt(2, 'Stop two', '2026-12-15T15:52:00Z'), kind: 'dropoff' as const },
            ],
          })}
          now={NOW}
          onRequests={jest.fn()}
        />,
      );
      expect(screen.getByText('Drop-off 17:52 · Stop two')).toBeOnTheScreen();
      expect(visibleTexts().join(' | ')).not.toMatch(/Pickup/);
    });

    it('says nothing of a pickup the trip no longer has (a removed stop, or no time yet)', async () => {
      await renderWithI18n(
        <DriverTripSheet
          trip={trip({
            seats: [
              rider({ pickupSeq: 2 }),
              rider({
                bookingId: 'b0000000-0000-4000-8000-000000000004',
                pickupSeq: 3,
                rider: {
                  id: '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1b',
                  firstName: 'Lea',
                  lastName: 'Sfeir',
                  verified: false,
                },
              }),
            ],
            stops: [stopAt(3, 'Stop three', null)],
          })}
          now={NOW}
          onRequests={jest.fn()}
        />,
      );
      expect(visibleTexts().join(' | ')).not.toMatch(/Pickup/);
    });

    it('numbers each passenger as the map numbers their stop, none without one', async () => {
      const second = 'b0000000-0000-4000-8000-000000000004';
      await renderWithI18n(
        <DriverTripSheet
          trip={trip({
            // The first rider's stop was removed (a no-show), so the map's first stop is the second rider's.
            seats: [rider({ pickupSeq: 1 }), rider({ bookingId: second, pickupSeq: 2 })],
            stops: [stopAt(2, 'Stop two', '2026-12-15T05:41:00Z')],
          })}
          now={NOW}
          onRequests={jest.fn()}
        />,
      );
      expect(
        screen.getByTestId(`trip.driver.rider.${second}-number`, {
          includeHiddenElements: true,
        }),
      ).toHaveTextContent('1');
      expect(
        screen.queryByTestId(`trip.driver.rider.${rider().bookingId}-number`, {
          includeHiddenElements: true,
        }),
      ).toBeNull();
    });

    it('takes nothing of the rider row away with the pickup line under it', async () => {
      await renderWithI18n(
        <DriverTripSheet
          trip={trip({
            seats: [rider({ pickupSeq: 1 })],
            stops: [stopAt(1, 'Stop one', '2026-12-15T05:41:00Z')],
          })}
          now={NOW}
          onRequests={jest.fn()}
        />,
      );
      expect(screen.getByText('Pickup 07:41 · Stop one')).not.toHaveStyle({ marginTop: -8 });
    });

    it('scrolls: a full car with a request waiting does not outgrow a phone in landscape (05 §1.2)', async () => {
      const seat = (n: number) =>
        rider({
          bookingId: `1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5${String(n)}`,
          pickupSeq: n,
          rider: {
            id: `2a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5${String(n)}`,
            firstName: 'Rider',
            lastName: `N${String(n)}`,
            verified: false,
          },
        });
      await renderWithI18n(
        <DriverTripSheet
          trip={trip({
            seatsTotal: 4,
            seatsLeft: 0,
            pendingRequestsCount: 1,
            seats: [1, 2, 3, 4].map(seat),
          })}
          now={NOW}
          onRequests={jest.fn()}
          onEdit={jest.fn()}
          onCancel={jest.fn()}
          onRemovePassenger={jest.fn()}
        />,
      );
      let scrolls = false;
      for (let at = screen.getByTestId('trip.driver.cancel').parent; at !== null; at = at.parent)
        if (/ScrollView/.test(String(at.type))) scrolls = true;
      expect(scrolls).toBe(true);
    });

    it('opens the rider’s card from the row, with the rider’s id', async () => {
      const onOpenRider = jest.fn();
      await renderWithI18n(
        <DriverTripSheet
          trip={trip({ seats: [rider()] })}
          now={NOW}
          onRequests={jest.fn()}
          onOpenRider={onOpenRider}
        />,
      );
      await fireEvent.press(screen.getByRole('button', { name: 'Karim Haddad' }));
      expect(onOpenRider).toHaveBeenCalledWith('5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a');
    });

    it('is plain text while the screen gives no action', async () => {
      await renderWithI18n(
        <DriverTripSheet trip={trip({ seats: [rider()] })} now={NOW} onRequests={jest.fn()} />,
      );
      expect(screen.getByText(/Karim\s*Haddad/)).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Karim Haddad' })).toBeNull();
    });

    it('leaves out a seat with no rider', async () => {
      await renderWithI18n(
        <DriverTripSheet
          trip={trip({
            seats: [rider({ bookingId: 'b0000000-0000-4000-8000-000000000003', rider: null })],
          })}
          now={NOW}
          onRequests={jest.fn()}
          onOpenRider={jest.fn()}
        />,
      );
      expect(screen.queryByText(/Karim/)).toBeNull();
    });

    it('keeps the red Remove row under a confirmed rider', async () => {
      await renderWithI18n(
        <DriverTripSheet
          trip={trip({ seats: [rider()] })}
          now={NOW}
          onRequests={jest.fn()}
          onOpenRider={jest.fn()}
          onRemovePassenger={jest.fn()}
        />,
      );
      expect(screen.getByRole('button', { name: 'Karim Haddad' })).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Remove Karim Haddad' })).toBeOnTheScreen();
    });
  });
});
