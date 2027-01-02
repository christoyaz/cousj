// M17 Pin picker (05 M17, §4.9; 07 PinPlacer; S0-92, S0-93, S0-100; B27): the map moves under a fixed centre
// pin; a tap recentres it; the sheet shows the place and the drive time, the privacy tip and "Use my location";
// "Confirm this point" stays in the bar below the sheet. The screen draws what its route gives it.
import { AccessibilityInfo, Dimensions } from 'react-native';
import BottomSheet from '@gorhom/bottom-sheet';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Ref } from 'react';
import { type ImageStyle, Keyboard, Platform, StyleSheet, type ViewStyle } from 'react-native';
import type { PinPurpose } from '../../../lib/pin-result';
import { PIN_TIP_OFFSET } from '../../../map/route-layers';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { PinPickerScreen, type PinPickerScreenProps } from '../screens/PinPickerScreen';

const mockEaseTo = jest.fn();
const mockZoomTo = jest.fn();
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  return {
    Map: (props: Record<string, unknown>) => <View testID="maplibre-map" {...props} />,
    Camera: ({ ref }: { ref?: Ref<unknown> }) => {
      useImperativeHandle(ref, () => ({ easeTo: mockEaseTo, zoomTo: mockZoomTo }));
      return <View testID="maplibre-camera" />;
    },
    UserLocation: () => <View testID="maplibre-user-location" />,
    LocationManager: { requestPermissions: jest.fn() },
  };
});

const HIDDEN = { includeHiddenElements: true };
const URLS = {
  tilesUrl: 'https://tiles.example.test/planet',
  glyphsUrl: 'https://tiles.example.test/fonts',
  spriteUrl: 'https://tiles.example.test/sprites/liberty',
};
const DEPARTURE_HINT =
  'Choose a nearby corner or landmark rather than your front door. People searching for your trip see this exact point.';
const PICKUP_HINT =
  'Choose a nearby corner or landmark rather than your front door. Your driver and passengers see this exact point; people searching for this trip see only an approximate area around it.';

function props(over: Partial<PinPickerScreenProps> = {}): PinPickerScreenProps {
  return {
    purpose: 'departure',
    direction: 'to_campus',
    campusName: 'CST',
    center: { lat: 33.98, lng: 35.62 },
    mapUrls: URLS,
    check: { status: 'idle' },
    tip: 'open',
    onDismissTip: jest.fn(),
    onOpenTip: jest.fn(),
    onUseMyLocation: jest.fn(),
    onCenterChange: jest.fn(),
    onConfirm: jest.fn(),
    onBack: jest.fn(),
    ...over,
  };
}

const draw = jest.spyOn(BottomSheet.prototype, 'render');

// useWindowDimensions reads Dimensions.get('window'); Jest's own window has large text (fontScale 2).
const PHONE = { width: 360, height: 800, scale: 2, fontScale: 1 };
const phone = (over: Partial<typeof PHONE> = {}) =>
  Dimensions.set({ window: { ...PHONE, ...over } });
const JEST_WINDOW = Dimensions.get('window');
afterAll(() => Dimensions.set({ window: JEST_WINDOW }));

beforeEach(() => {
  phone();
  draw.mockClear();
  mockEaseTo.mockClear();
  mockZoomTo.mockClear();
});

describe('the pin and the tip', () => {
  it("places a driver's point with the navy car circle and the departure tip, open with Got it", async () => {
    const onDismissTip = jest.fn();
    await renderWithI18n(<PinPickerScreen {...props({ onDismissTip })} />);
    expect(screen.getByTestId('pin-placer-driver', HIDDEN)).toBeOnTheScreen();
    expect(screen.queryByTestId('pin-placer-mine', HIDDEN)).toBeNull();
    expect(screen.getByText(DEPARTURE_HINT)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Got it' }));
    expect(onDismissTip).toHaveBeenCalledTimes(1);
  });

  it("uses the driver's circle and tip for a from-campus destination too", async () => {
    await renderWithI18n(
      <PinPickerScreen {...props({ purpose: 'destination', direction: 'from_campus' })} />,
    );
    expect(screen.getByTestId('pin-placer-driver', HIDDEN)).toBeOnTheScreen();
    expect(screen.getByText(DEPARTURE_HINT)).toBeOnTheScreen();
  });

  it.each(['pickup', 'dropoff'] as const)(
    "places a passenger's %s point with the teal teardrop and the search tip",
    async (purpose) => {
      await renderWithI18n(<PinPickerScreen {...props({ purpose })} />);
      expect(screen.getByTestId('pin-placer-mine', HIDDEN)).toBeOnTheScreen();
      expect(screen.getByText(PICKUP_HINT)).toBeOnTheScreen();
    },
  );

  it('warns, for the home point too, that others see the point of a trip that uses it', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ purpose: 'home' })} />);
    expect(
      screen.getByText(
        'Only you see your home point. It fills in your pickup or start point: choose a nearby corner or landmark rather than your front door, because others see the point of a trip or request that uses it.',
      ),
    ).toBeOnTheScreen();
  });

  it("draws the passenger's pin as the map's teal teardrop, its tip on the centre", async () => {
    await renderWithI18n(<PinPickerScreen {...props({ purpose: 'pickup' })} />);
    const pin = screen.getByTestId('pin-placer-mine', HIDDEN);
    // The marker file the map draws for "my pickup" (30 × 40 dp and a 6 dp shadow margin), at its own size.
    const file = readFileSync(join(__dirname, '../../../../assets/map/markers/mk-pickup.png'));
    const [width, height] = [file.readUInt32BE(16), file.readUInt32BE(20)];
    expect([width, height]).toEqual([42, 52]);
    expect((pin.props.source as { testUri: string }).testUri).toMatch(/mk-pickup\.png$/);
    // Centred on the screen, then lifted so that the tip, PIN_TIP_OFFSET above the file's bottom, is on it.
    expect(StyleSheet.flatten(pin.props.style as ImageStyle)).toEqual({
      width,
      height,
      transform: [{ translateY: -(height / 2 - PIN_TIP_OFFSET) }],
    });
  });

  it('after the first opens, the tip is an "About this point" row that opens it again', async () => {
    const onOpenTip = jest.fn();
    await renderWithI18n(<PinPickerScreen {...props({ tip: 'row', onOpenTip })} />);
    expect(screen.queryByText(DEPARTURE_HINT)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /About this point/ }));
    expect(onOpenTip).toHaveBeenCalledTimes(1);
  });
});

describe("the pin's name for a screen reader", () => {
  // A new purpose does not compile until it is named here.
  const NAMES: Record<PinPurpose, string> = {
    departure: 'Departure point',
    destination: 'Destination',
    pickup: 'Pickup point',
    dropoff: 'Drop-off point',
    home: 'Home point',
  };
  const ready = { status: 'ready', label: 'Kaslik', driveS: 600, snapM: 0 } as const;
  const cases = (Object.keys(NAMES) as PinPurpose[]).flatMap((purpose) =>
    (['to_campus', 'from_campus'] as const).map((direction) => [purpose, direction] as const),
  );

  it.each(cases)('names the %s pin, %s, and shows no key', async (purpose, direction) => {
    await renderWithI18n(<PinPickerScreen {...props({ purpose, direction, check: ready })} />);
    expect(
      screen.getByRole('button', { name: `${NAMES[purpose]}, near Kaslik` }),
    ).toBeOnTheScreen();
    // A key the catalogue lacks is shown as itself, in a text or in an accessible name.
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/"pin\.[a-z_]+\.[\w.]+"/);
  });
});

describe('the first-time tip at the opening height (S0-92, the M17 board)', () => {
  const ready = { status: 'ready', label: 'Kaslik', driveS: 1310, snapM: 12 } as const;
  const measurePeek = (height: number) =>
    fireEvent(screen.getByTestId('app-bottom-sheet-peek').children[0] as never, 'layout', {
      nativeEvent: { layout: { height } },
    });

  it('is in the peek, titled, above the place', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ check: ready })} />);
    const peek = within(screen.getByTestId('app-bottom-sheet-peek'));
    expect(peek.getByText('About this point')).toBeOnTheScreen();
    expect(peek.getByRole('button', { name: 'Got it' })).toBeOnTheScreen();
    const order = visibleTexts().filter(
      (text) => text === DEPARTURE_HINT || text === 'Near Kaslik',
    );
    expect(order).toEqual([DEPARTURE_HINT, 'Near Kaslik']);
  });

  it('leaves the peek once it is the row', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ check: ready, tip: 'row' })} />);
    const peek = within(screen.getByTestId('app-bottom-sheet-peek'));
    expect(peek.queryByText('About this point')).toBeNull();
    expect(within(screen.getByTestId('pin-tools')).getByText('About this point')).toBeOnTheScreen();
  });

  it.each([
    ['a small phone', { width: 320, height: 640 }],
    ['large text', { fontScale: 2 }],
    ['a screen just too short', { height: 739 }],
    ['text one step larger', { fontScale: 1.15 }],
    ['a phone held sideways', { width: 800, height: 360 }],
  ])('stays among the tools on %s, where it would cover the screen', async (_, window) => {
    phone(window);
    await renderWithI18n(<PinPickerScreen {...props({ purpose: 'pickup', check: ready })} />);
    const peek = within(screen.getByTestId('app-bottom-sheet-peek'));
    expect(peek.queryByText(PICKUP_HINT)).toBeNull();
    const order = visibleTexts().filter(
      (text) => text === 'Use my location' || text === PICKUP_HINT,
    );
    expect(order).toEqual(['Use my location', PICKUP_HINT]);
    expect(StyleSheet.flatten(screen.getByTestId('pin-map').props.style as ViewStyle).bottom).toBe(
      0,
    );
    expect(screen.getByRole('button', { name: 'Got it' })).toBeOnTheScreen();
  });

  it('keeps the drive line while a point is checked, so the map is not resized on each move', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ check: { status: 'checking' } })} />);
    const checking = within(screen.getByTestId('pin-peek')).getAllByText(' ', {
      ...HIDDEN,
      normalizer: (text) => text,
    });
    expect(checking).toHaveLength(2);
  });

  it('ends the map at the sheet, so the pin stays in view above it', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ check: ready })} />);
    const bottom = () =>
      StyleSheet.flatten(screen.getByTestId('pin-map').props.style as ViewStyle).bottom;
    const before = bottom() as number;
    await act(async () => {
      await measurePeek(260);
    });
    expect(bottom()).toBeGreaterThan(before);
    // The pin is drawn inside the map's own box, so its centre is the camera's.
    expect(
      within(screen.getByTestId('pin-map')).getByTestId('pin-placer-driver', HIDDEN),
    ).toBeOnTheScreen();
  });

  it('hides the map buttons when a tall sheet leaves them no room', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ check: ready })} />);
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeOnTheScreen();
    await act(async () => {
      await measurePeek(2000);
    });
    expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull();
  });
});

describe('the peek', () => {
  const ready = { status: 'ready', label: 'Kaslik', driveS: 1310, snapM: 12 } as const;

  it('reads nothing at peek before the first check ends', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ check: { status: 'checking' } })} />);
    expect(screen.getByTestId('pin-peek').props.accessible).toBe(false);
  });

  it('opens the sheet at the height the route gives (full with a screen reader)', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ sheetOpensAt: 2 })} />);
    expect(screen.getByRole('button', { name: 'Show less' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull();
  });

  it('names the place and the drive time to the campus, and reads them as one sentence', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ check: ready })} />);
    expect(screen.getByText('Near Kaslik')).toBeOnTheScreen();
    expect(screen.getByText('22 min to CST')).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Selected point: near Kaslik, 22 minutes to CST'),
    ).toBeOnTheScreen();
  });

  it('gives the drive time from the campus on a from-campus trip', async () => {
    await renderWithI18n(
      <PinPickerScreen
        {...props({ purpose: 'dropoff', direction: 'from_campus', check: ready })}
      />,
    );
    expect(screen.getByText('22 min from CST')).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Selected point: near Kaslik, 22 minutes from CST'),
    ).toBeOnTheScreen();
  });

  it('leaves the drive time out when the check had none', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ check: { ...ready, driveS: null } })} />);
    expect(screen.getByText('Near Kaslik')).toBeOnTheScreen();
    expect(screen.queryByText(/min to CST/)).toBeNull();
    expect(screen.getByLabelText('Selected point: near Kaslik')).toBeOnTheScreen();
  });

  it('says when the point moves to the nearest road, past 50 m only', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ check: { ...ready, snapM: 60 } })} />);
    expect(screen.getByText("We'll use the nearest road point (60 m away).")).toBeOnTheScreen();
    await screen.unmount();
    await renderWithI18n(<PinPickerScreen {...props({ check: { ...ready, snapM: 50 } })} />);
    expect(screen.queryByText(/nearest road point/)).toBeNull();
  });

  it('never shows a coordinate', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ check: ready })} />);
    expect(visibleTexts().join(' ')).not.toMatch(/\d+\.\d{3,}/);
  });
});

describe('confirming', () => {
  it('confirms from the bar', async () => {
    const onConfirm = jest.fn();
    await renderWithI18n(
      <PinPickerScreen
        {...props({
          check: { status: 'ready', label: 'Kaslik', driveS: 600, snapM: 0 },
          onConfirm,
        })}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm this point' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('is busy while the point is checked', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ check: { status: 'checking' } })} />);
    expect(screen.getByRole('button', { name: 'Confirm this point' })).toBeBusy();
  });

  it('shows a refused point at the top of the sheet and cannot confirm it', async () => {
    const message = 'This point is outside the area CoUSJ serves for now.';
    await renderWithI18n(<PinPickerScreen {...props({ check: { status: 'error', message } })} />);
    expect(screen.getByText(message)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Confirm this point' })).toBeDisabled();
  });
});

describe('the map', () => {
  it('recentres on a tapped point, and reports where the map rests', async () => {
    const onCenterChange = jest.fn();
    await renderWithI18n(<PinPickerScreen {...props({ onCenterChange })} />);
    const map = screen.getByTestId('maplibre-map', HIDDEN);
    await fireEvent(map, 'press', { nativeEvent: { lngLat: [35.63, 33.99] } });
    expect(mockEaseTo).toHaveBeenCalledWith(expect.objectContaining({ center: [35.63, 33.99] }));
    await fireEvent(map, 'regionDidChange', {
      nativeEvent: { center: [35.63, 33.99], zoom: 15, userInteraction: false },
    });
    expect(onCenterChange).toHaveBeenCalledWith({ lat: 33.99, lng: 35.63 });
  });

  it('centres on a point the route gives (Use my location)', async () => {
    await renderWithI18n(
      <PinPickerScreen {...props({ focus: { lat: 33.9, lng: 35.6, seq: 1 } })} />,
    );
    expect(mockEaseTo).toHaveBeenCalledWith(expect.objectContaining({ center: [35.6, 33.9] }));
  });

  it('zooms with the + and − buttons, hidden at full height', async () => {
    await renderWithI18n(<PinPickerScreen {...props()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Zoom in' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Zoom out' }));
    expect(mockZoomTo.mock.calls.map(([zoom]) => zoom as number)).toEqual([16, 15]);
    const sheet = draw.mock.contexts.at(-1) as { props: { onChange: (index: number) => void } };
    await act(() => sheet.props.onChange(2));
    expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull();
  });

  it('goes back with the round back button', async () => {
    const onBack = jest.fn();
    await renderWithI18n(<PinPickerScreen {...props({ onBack })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('the search bar beside the map controls (B94)', () => {
  const search: PinPickerScreenProps['search'] = () => Promise.resolve({ data: [], error: null });
  const box = () => screen.queryByLabelText('Search for a place');
  const back = () => screen.queryByRole('button', { name: 'Back' });
  const sheetTo = async (index: number) => {
    const sheet = draw.mock.contexts.at(-1) as { props: { onChange: (index: number) => void } };
    await act(() => sheet.props.onChange(index));
  };

  it("takes the back button's room while in use, and gives it back", async () => {
    await renderWithI18n(<PinPickerScreen {...props({ search })} />);
    expect(back()).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Search for a place'), 'zeb');
    expect(back()).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Clear search' }));
    expect(back()).toBeOnTheScreen();
  });

  it('is hidden with the sheet at full, where the back button stays; the words are kept', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ search })} />);
    await fireEvent.changeText(screen.getByLabelText('Search for a place'), 'zeb');
    await sheetTo(2);
    expect(box()).toBeNull();
    expect(back()).toBeOnTheScreen();
    await sheetTo(1);
    expect(screen.getByLabelText('Search for a place').props.value).toBe('zeb');
  });

  it('closes the keyboard when the full sheet hides it', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    await renderWithI18n(<PinPickerScreen {...props({ search })} />);
    await fireEvent.changeText(screen.getByLabelText('Search for a place'), 'zeb');
    expect(dismiss).not.toHaveBeenCalled();
    await sheetTo(2);
    expect(dismiss).toHaveBeenCalled();
    dismiss.mockRestore();
  });

  it('is there with no map, the sheet at full', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ search })} />);
    await fireEvent(screen.getByTestId('maplibre-map', HIDDEN), 'didFailLoadingMap');
    expect(box()).toBeOnTheScreen();
  });

  it('starts clear of the back button', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ search })} />);
    const start = () =>
      StyleSheet.flatten(screen.getByTestId('pin-search').props.style as object) as {
        start: number;
      };
    expect(start().start).toBe(72);
    await fireEvent.changeText(screen.getByLabelText('Search for a place'), 'zeb');
    expect(start().start).toBe(16);
  });
});

describe('Use my location', () => {
  it('asks the route', async () => {
    const onUseMyLocation = jest.fn();
    await renderWithI18n(<PinPickerScreen {...props({ onUseMyLocation })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Use my location' }));
    expect(onUseMyLocation).toHaveBeenCalledTimes(1);
  });

  it('stands first of the tools, under the peek that holds the first-time tip', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ purpose: 'pickup', tip: 'open' })} />);
    const order = visibleTexts().filter(
      (text) => text === 'Use my location' || text === PICKUP_HINT,
    );
    expect(order).toEqual([PICKUP_HINT, 'Use my location']);
    expect(within(screen.getByTestId('pin-tools')).getAllByRole('button')[0]).toBe(
      screen.getByRole('button', { name: 'Use my location' }),
    );
  });

  it('cannot be pressed again while the position is read', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ locating: true })} />);
    expect(screen.getByRole('button', { name: 'Use my location' })).toBeDisabled();
  });

  it('says when the phone gave only an approximate position', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ locationNotice: 'approximate' })} />);
    expect(
      screen.getByText('Approximate location: move the pin to the exact corner.'),
    ).toBeOnTheScreen();
  });

  it('with location off, says the map still works and offers the settings', async () => {
    const onOpenSettings = jest.fn();
    const onCloseNotice = jest.fn();
    await renderWithI18n(
      <PinPickerScreen {...props({ locationNotice: 'off', onOpenSettings, onCloseNotice })} />,
    );
    expect(
      screen.getByText(
        'Location is off for CoUSJ. You can still tap the map or pick a common spot.',
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Open settings' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(onCloseNotice).toHaveBeenCalledTimes(1);
  });

  it('asks to turn on location services when they are off', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ locationNotice: 'servicesOff' })} />);
    expect(screen.getByText('Turn on location services')).toBeOnTheScreen();
  });

  it('on iOS, offers Open settings when services are off (05 §10.1)', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const onOpenSettings = jest.fn();
    await renderWithI18n(
      <PinPickerScreen {...props({ locationNotice: 'servicesOff', onOpenSettings })} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Open settings' }));
    expect(onOpenSettings).toHaveBeenCalled();
    jest.restoreAllMocks();
  });
});

describe('Common spots and Recent (05 M17: the tools at half height)', () => {
  const spots = [
    { key: 'p1', title: 'Zouk Mikael exit', point: { lat: 33.97, lng: 35.6 } },
    { key: 'p2', title: 'Kaslik roundabout', point: { lat: 33.98, lng: 35.61 } },
  ];
  const recent = [{ key: 'r1', title: 'Near Jounieh', point: { lat: 33.99, lng: 35.62 } }];

  it('lists Use my location first, then the Common spots and Recent, each under its header', async () => {
    await renderWithI18n(
      <PinPickerScreen {...props({ commonSpots: spots, recent, tip: 'row' })} />,
    );
    expect(screen.getByRole('header', { name: 'Common spots' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Recent' })).toBeOnTheScreen();
    const order = visibleTexts().filter((text) =>
      [
        'Common spots',
        'Zouk Mikael exit',
        'Kaslik roundabout',
        'Recent',
        'Near Jounieh',
        'Use my location',
      ].includes(text),
    );
    expect(order).toEqual([
      'Use my location',
      'Common spots',
      'Zouk Mikael exit',
      'Kaslik roundabout',
      'Recent',
      'Near Jounieh',
    ]);
  });

  it('hands the point of a pressed row to the route, a spot or a recent one', async () => {
    const onPickSpot = jest.fn();
    await renderWithI18n(
      <PinPickerScreen {...props({ commonSpots: spots, recent, onPickSpot })} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Kaslik roundabout' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Near Jounieh' }));
    expect(onPickSpot.mock.calls).toEqual([[spots[1]?.point], [recent[0]?.point]]);
  });

  it('shows no header for a list with no rows, and no coordinate anywhere', async () => {
    await renderWithI18n(<PinPickerScreen {...props({ commonSpots: [], recent })} />);
    expect(screen.queryByRole('header', { name: 'Common spots' })).toBeNull();
    expect(screen.getByRole('header', { name: 'Recent' })).toBeOnTheScreen();
    expect(visibleTexts().join(' ')).not.toMatch(/33\.9|35\.6/);
  });

  it('shows neither section when the route has no lists yet', async () => {
    await renderWithI18n(<PinPickerScreen {...props()} />);
    expect(screen.queryByRole('header', { name: 'Common spots' })).toBeNull();
    expect(screen.queryByRole('header', { name: 'Recent' })).toBeNull();
  });
});

it('names its sheet as it says the new height (05 §14)', async () => {
  const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  said.mockClear();
  await renderWithI18n(<PinPickerScreen {...props()} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
  expect(said).toHaveBeenCalledWith(expect.stringMatching(/^Your point, (half|full) height$/));
});
