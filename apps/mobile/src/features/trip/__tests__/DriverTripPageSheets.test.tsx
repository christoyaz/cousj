// M26's two sheets on the driver's page (B36): Cancel trip and Remove passenger are two DriverCancelSheets. The
// removal sheet keeps the passenger it was opened for while it closes (clearing the seat the same render as
// `visible` would turn it into the whole-trip sheet for the length of the slide-out).
import type { DriverTrip } from '@cousj/api-client';
import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import safeArea from 'react-native-safe-area-context/jest/mock';
import { renderWithI18n } from '../../../test/render';
import * as ribbon from '../../../ui/RibbonFrame';
import { DriverTripPage } from '../screens/DriverTripPage';

jest.mock('../screens/DriverCancelSheet', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    DriverCancelSheet: ({
      visible,
      passenger,
      onKeep,
    }: {
      visible: boolean;
      passenger?: string;
      onKeep: () => void;
    }) =>
      createElement(View, {
        testID: 'sheet',
        accessibilityLabel: `${String(visible)}|${passenger ?? 'trip'}`,
        onPointerDown: onKeep,
      }),
  };
});
jest.mock('../trip-writes', () => ({
  useCancelTerms: () => ({ query: { status: 'loading' }, refetch: jest.fn() }),
  useBookingCancelTerms: () => ({ query: { status: 'loading' }, refetch: jest.fn() }),
  useCancelTrip: () => ({ submitting: false, cancel: jest.fn() }),
  useRemovePassenger: () => ({ submitting: false, remove: jest.fn() }),
  useTripSeries: () => null,
  useEndSeries: () => ({ submitting: false, end: jest.fn() }),
}));
jest.mock('../../../map', () => ({ TripRouteMap: () => null, driverTripMap: () => null }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
}));

const trip = {
  id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
  status: 'scheduled',
  direction: 'to_campus',
  campus: { id: 'c', code: 'CST', shortName: 'CST' },
  departureAt: '2026-12-16T05:30:00+00:00',
  latestArrivalAt: null,
  plannedArrivalAt: null,
  seatsTotal: 3,
  seatsLeft: 2,
  editSeq: 1,
  notes: null,
  stops: [],
  seats: [
    {
      bookingId: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
      status: 'confirmed',
      pickupSeq: 1,
      atPickupAt: null,
      boardedAt: null,
      hereOpensAt: '2026-12-16T05:00:00+00:00',
      absentOpensAt: '2026-12-16T05:40:00+00:00',
      codeState: null,
      rider: {
        id: '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a',
        firstName: 'Léa',
        lastName: 'Azar',
        verified: false,
      },
    },
  ],
} as unknown as DriverTrip;

const labels = () =>
  screen.getAllByTestId('sheet').map((s) => s.props.accessibilityLabel as string);

// Three-button navigation: the system's bar lies over the bottom 48 dp of the page.
const UNDER_BAR = {
  ...safeArea.initialWindowMetrics,
  insets: { ...safeArea.initialWindowMetrics.insets, bottom: 48 },
};

describe('DriverTripPage sheets', () => {
  // Android 11 run 52243240956: "Cancel trip", the sheet's last row, was drawn under the system's buttons.
  it('keeps the sheet’s last row above the system bar', async () => {
    await renderWithI18n(
      <SafeAreaProvider initialMetrics={UNDER_BAR}>
        <DriverTripPage
          trip={trip}
          now={new Date('2026-12-16T04:00:00Z')}
          onChanged={jest.fn()}
          onClosed={jest.fn()}
        />
      </SafeAreaProvider>,
    );
    expect(screen.getByTestId('trip.driver.page.sheet')).toHaveStyle({ paddingBottom: 48 });
  });

  it('opens the removal sheet for the passenger, and keeps its wording after Keep passenger', async () => {
    await renderWithI18n(
      <DriverTripPage
        trip={trip}
        now={new Date('2026-12-16T04:00:00Z')}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
      />,
    );
    expect(labels()).toEqual(['false|trip', 'false|trip']);
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Léa Azar' }));
    expect(labels()).toEqual(['false|trip', 'true|Léa Azar']);
    await fireEvent(screen.getAllByTestId('sheet')[1] as never, 'pointerDown');
    expect(labels()).toEqual(['false|trip', 'false|Léa Azar']);
  });

  it('clips what scrolls to the sheet’s rounded corners', async () => {
    await renderWithI18n(
      <DriverTripPage
        trip={trip}
        now={new Date('2026-12-16T04:00:00Z')}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
      />,
    );
    expect(screen.getByTestId('trip.driver.page.sheet')).toHaveStyle({ overflow: 'hidden' });
  });

  it('keeps a tall sheet below the floating Back button', async () => {
    await renderWithI18n(
      <DriverTripPage
        trip={trip}
        now={new Date('2026-12-16T04:00:00Z')}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
      />,
    );
    // The test window is 320 x 640 with no insets; the round Back is 48 dp high (touchMin), so the sheet may not pass 640 - 48.
    const style = StyleSheet.flatten(
      screen.getByTestId('trip.driver.page.sheet').props.style as ViewStyle,
    );
    expect(style.maxHeight).toBeLessThanOrEqual(640 - 48);
    expect(style.maxHeight).toBeGreaterThan(300);
  });

  it('bounds the sheet by the page under the environment ribbon too', async () => {
    const height = async () => {
      await renderWithI18n(
        <DriverTripPage
          trip={trip}
          now={new Date('2026-12-16T04:00:00Z')}
          onChanged={jest.fn()}
          onClosed={jest.fn()}
        />,
      );
      const style = StyleSheet.flatten(
        screen.getByTestId('trip.driver.page.sheet').props.style as ViewStyle,
      );
      await screen.unmount();
      return style.maxHeight as number;
    };
    const without = await height();
    const offset = jest.spyOn(ribbon, 'useTopOffset').mockReturnValue(24);
    const under = await height();
    offset.mockRestore();
    expect(under).toBe(without - 24);
  });

  it('opens the riders person card from their row', async () => {
    mockPush.mockClear();
    await renderWithI18n(
      <DriverTripPage
        trip={trip}
        now={new Date('2026-12-16T04:00:00Z')}
        onChanged={jest.fn()}
        onClosed={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Léa Azar' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/person/[userId]',
      params: { userId: '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a' },
    });
  });
});
