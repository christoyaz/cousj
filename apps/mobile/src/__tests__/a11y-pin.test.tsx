// B102, the accessibility pass without a phone (07 §9; 05 §14): what a screen reader hears and reaches on the pin
// picker and the publish pages, as far as component tests show it. iOS has no live regions, so words are announced there.
import { fireEvent, screen } from '@testing-library/react-native';
import {
  createElement,
  Fragment,
  useImperativeHandle,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { AccessibilityInfo, Platform, Pressable, Text } from 'react-native';
import type { TestInstance } from 'test-renderer';
import { PinPickerScreen, type PinCheck } from '../features/pin/screens/PinPickerScreen';
import { initialPublishForm } from '../features/publish/form';
import { PublishRouteScreen } from '../features/publish/screens/PublishRouteScreen';
import { renderWithI18n } from '../test/render';
import { SeatStepper } from '../ui';

function MockModal({ ref, children }: { ref?: Ref<unknown>; children?: ReactNode }) {
  useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
  return createElement(Fragment, null, children);
}
jest.mock('@gorhom/bottom-sheet', () => {
  const mock = jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock');
  // The spread alone loses the default export, the sheet the map screens use.
  return { ...mock, __esModule: true, default: mock['default'], BottomSheetModal: MockModal };
});
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../lib/supabase', () => ({ getSupabase: jest.fn() }));
const mockEaseTo = jest.fn<undefined, [{ center: [number, number] }]>();
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { useImperativeHandle: useHandle } = jest.requireActual<typeof import('react')>('react');
  return {
    Map: (props: Record<string, unknown>) => <View testID="maplibre-map" {...props} />,
    Camera: ({ ref }: { ref?: Ref<unknown> }) => {
      useHandle(ref, () => ({ easeTo: mockEaseTo, zoomTo: jest.fn() }));
      return <View />;
    },
    UserLocation: () => <View />,
    LocationManager: { requestPermissions: jest.fn() },
  };
});

const said: string[] = [];
beforeEach(() => {
  said.length = 0;
  jest
    .spyOn(AccessibilityInfo, 'announceForAccessibility')
    .mockImplementation((words) => void said.push(words));
  jest
    .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
    .mockImplementation((words) => void said.push(words));
  mockEaseTo.mockClear();
});
afterEach(() => jest.restoreAllMocks());

const onIos = () => jest.replaceProperty(Platform, 'OS', 'ios');

function inLiveRegion(node: TestInstance): boolean {
  for (let n: TestInstance | null = node; n !== null; n = n.parent) {
    if (n.props['accessibilityLiveRegion'] === 'polite') return true;
  }
  return false;
}
/** The one focus stop that holds this node, if any. */

/** Draws `first`, then `then` after the outside button "change". */
function Change({ first, then }: { first: React.ReactElement; then: React.ReactElement }) {
  const [changed, setChanged] = useState(false);
  const word = 'change';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={word}
        onPress={() => setChanged(true)}
      >
        <Text>{word}</Text>
      </Pressable>
      {changed ? then : first}
    </>
  );
}
const change = () => fireEvent.press(screen.getByRole('button', { name: 'change' }));

const WHY = 'No route was found from this point.';
const NOW = new Date('2026-10-12T06:41:00Z');
const offer = (problem: boolean) => (
  <PublishRouteScreen
    form={{
      ...initialPublishForm(NOW, 'id-CXA'),
      place: { label: 'Zouk Mosbeh', lat: 33.95, lng: 35.62 },
      leaveAt: '17:00',
    }}
    dispatch={jest.fn()}
    campuses={[
      {
        id: 'id-CXA',
        code: 'CXA',
        short_name: 'CXA North Hill',
        name: 'x',
        aliases: [],
        address: 'y',
        sort: 1,
      },
    ]}
    now={NOW}
    rules={{
      minLeadMinutes: 30,
      localTimeWindow: { start: '05:00', end: '22:59' },
      maxPromiseSpanHours: 3,
      publishHorizonDays: 7,
    }}
    onPressPlace={jest.fn()}
    onBack={jest.fn()}
    onNext={jest.fn()}
    quotePending
    quoteProblem={problem ? { text: WHY, onRetry: jest.fn() } : undefined}
  />
);

const READY: PinCheck = { status: 'ready', label: 'Gemmayzeh', driveS: 1320, snapM: 0 };
const onCenter = jest.fn();
const pin = (check: PinCheck) => (
  <PinPickerScreen
    purpose="pickup"
    direction="to_campus"
    campusName="CST"
    center={{ lat: 33.98, lng: 35.62 }}
    mapUrls={{
      tilesUrl: 'https://tiles.example.test/planet',
      glyphsUrl: 'https://tiles.example.test/fonts',
      spriteUrl: 'https://tiles.example.test/sprites/liberty',
    }}
    check={check}
    tip="row"
    onDismissTip={jest.fn()}
    onOpenTip={jest.fn()}
    onCenterChange={onCenter}
    onConfirm={jest.fn()}
    onBack={jest.fn()}
    onUseMyLocation={jest.fn()}
  />
);

describe('words that appear are said', () => {
  it('M16 on iPhone: why a quote was refused', async () => {
    onIos();
    await renderWithI18n(<Change first={offer(false)} then={offer(true)} />);
    said.length = 0;
    await change();
    expect(said.join(' | ')).toContain(WHY);
  });

  it('M17 on iPhone: the new point under the pin', async () => {
    onIos();
    await renderWithI18n(<Change first={pin({ status: 'checking' })} then={pin(READY)} />);
    said.length = 0;
    await change();
    expect(said.join(' | ')).toContain('Gemmayzeh');
  });

  it('M17 on Android: the point is a live region', async () => {
    await renderWithI18n(pin(READY));
    expect(inLiveRegion(screen.getByTestId('pin-peek'))).toBe(true);
  });

  it('M17 on iPhone: a map that cannot be drawn', async () => {
    onIos();
    await renderWithI18n(pin(READY));
    said.length = 0;
    await fireEvent(
      screen.getByTestId('maplibre-map', { includeHiddenElements: true }),
      'didFailLoadingMap',
    );
    expect(said).toContain('Map unavailable');
  });

  it.each(['ios', 'android'] as const)(
    'M19 on %s: the number after a press of +',
    async (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      function Seats() {
        const [seats, setSeats] = useState(2);
        const label = 'Seats';
        return <SeatStepper label={label} value={seats} onChange={setSeats} />;
      }
      await renderWithI18n(<Seats />);
      said.length = 0;
      await fireEvent.press(screen.getByRole('button', { name: 'One seat more' }));
      const value = screen.getByText('3', { includeHiddenElements: true });
      if (platform === 'ios') expect(said).toContain('3 seats');
      else expect(inLiveRegion(value)).toBe(true);
    },
  );
});

describe('controls and names', () => {
  it('M17: the pin is one stop with the four move actions, and each moves the map', async () => {
    onCenter.mockClear();
    await renderWithI18n(pin(READY));
    const placed = screen.getByLabelText('Pickup point, near Gemmayzeh');
    const actions = placed.props['accessibilityActions'] as { name: string; label: string }[];
    expect(actions.map((action) => action.label)).toEqual([
      'Move north',
      'Move south',
      'Move east',
      'Move west',
    ]);
    await fireEvent(placed, 'accessibilityAction', {
      nativeEvent: { actionName: actions.map((action) => action.name)[0] },
    });
    const moved = mockEaseTo.mock.lastCall?.[0];
    expect(moved?.center[0]).toBeCloseTo(35.62, 5);
    expect(moved?.center[1]).toBeGreaterThan(33.98);
  });

  it('M17: a move action starts from where a spot tap has just sent the map', async () => {
    await renderWithI18n(pin(READY));
    const map = screen.getByTestId('maplibre-map', { includeHiddenElements: true });
    await fireEvent(map, 'press', { nativeEvent: { lngLat: [35.5, 33.9] } });
    const placed = screen.getByLabelText('Pickup point, near Gemmayzeh');
    await fireEvent(placed, 'accessibilityAction', { nativeEvent: { actionName: 'north' } });
    const moved = mockEaseTo.mock.lastCall?.[0];
    expect(moved?.center[0]).toBeCloseTo(35.5, 5);
    expect(moved?.center[1]).toBeCloseTo(33.9 + 25 / 111_320, 6);
  });

  it('M17: the pin is read as a button (design a11y-annotations)', async () => {
    await renderWithI18n(pin(READY));
    expect(screen.getByRole('button', { name: 'Pickup point, near Gemmayzeh' })).toBeOnTheScreen();
  });
});
