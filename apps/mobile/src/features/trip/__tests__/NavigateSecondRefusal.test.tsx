// M37 (B38), an older fault found by the sheet thread (PR 879): a saved app is refused, the chooser opens with the
// sentence, the driver picks a second app, and that one is refused too. Choosing used to close the sheet from code
// (it hid the sheet while the hand-over ran) and the refusal opened it again at once; the library reports a close
// after its animation, so the late report arrived while the sheet was open again, was taken for the driver closing it
// and went back, and the sentence was never seen (the same on main). The stand-in here keeps that report until
// the test lets it go, as the real modal does.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { BackHandler, Linking, Platform } from 'react-native';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { NAV_APP_KEY } from '../nav-preference';
import { NavigateRoute } from '../screens/NavigateRoute';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown>; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
const mockBack = jest.fn();
let mockLateClose: (() => void) | undefined;
interface MockModal {
  props: { onDismiss?: () => void };
  dismiss(): void;
}
jest.mock('@gorhom/bottom-sheet', () => {
  const standIn = jest.requireActual<{ BottomSheetModal: new (props: object) => MockModal }>(
    '../../../../__mocks__/@gorhom/bottom-sheet',
  );
  class BottomSheetModal extends standIn.BottomSheetModal {
    // The close is reported later, not at once.
    override dismiss() {
      mockLateClose = this.props.onDismiss;
    }
  }
  return { __esModule: true, ...standIn, BottomSheetModal };
});
const mockPush = jest.fn();
let mockParams: Record<string, string> = {};

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: (signal: AbortSignal) => {
        const call = { name, args, signal };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
  }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: mockPush, back: mockBack, canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
}));

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const LABEL = 'Maya Khoury, Jounieh Kaslik';

/** A pickup and then the campus: the two stops the driver still has to reach. */
const stopsAnswer = {
  trip_id: TRIP,
  direction: 'to_campus',
  stops: [
    { seq: 1, kind: 'pickup', label: LABEL, lat: 33.98, lng: 35.62 },
    { seq: null, kind: 'campus', label: 'CST Mar Roukoz', lat: 33.8655432, lng: 35.5634561 },
  ],
};

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const raised = (code: string, status: number): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: '{}' },
  status,
});
const reads = (answer: () => Answer) => (call: Call) =>
  Promise.resolve(call.name === 'get_navigation_stops' ? answer() : raised('unexpected', 500));

const google = () => screen.findByRole('button', { name: 'Google Maps, All 2 stops' });
const waze = () => screen.findByRole('button', { name: 'Waze, Next stop only' });

let openURL: jest.SpiedFunction<typeof Linking.openURL>;

beforeEach(async () => {
  mockCalls.length = 0;
  mockBack.mockClear();
  mockLateClose = undefined;
  mockPush.mockClear();
  mockParams = { tripId: TRIP };
  mockRespond = reads(() => ok(stopsAnswer));
  await AsyncStorage.clear();
  openURL = jest.spyOn(Linking, 'openURL');
  openURL.mockReset();
  openURL.mockResolvedValue(true);
  jest.replaceProperty(Platform, 'OS', 'android');
});
afterEach(() => jest.restoreAllMocks());

const SENTENCE = "Couldn't open that app. Choose another one.";

describe('NavigateRoute: a second app refused while the sheet closes', () => {
  it('keeps the sentence and the sheet, and does not go back, when the closing is reported late', async () => {
    await AsyncStorage.setItem(NAV_APP_KEY, 'waze');
    openURL.mockRejectedValue(new Error('no app'));
    await renderWithI18n(<NavigateRoute />);
    expect(await screen.findByText(SENTENCE)).toBeOnTheScreen();
    // The second app takes a moment to be refused: the sheet is hidden while the phone is asked.
    let refuse: (reason: Error) => void = () => undefined;
    openURL.mockImplementationOnce(
      () =>
        new Promise<boolean>((_resolve, reject) => {
          refuse = reject;
        }),
    );
    await fireEvent.press(await google());
    await waitFor(() => expect(openURL).toHaveBeenCalledTimes(2));
    await act(() => {
      refuse(new Error('no app'));
    });
    // The library reports whatever close it was asked for, now (there was one: choosing hid the sheet).
    expect(mockLateClose).toBeDefined();
    await act(() => mockLateClose?.());
    expect(mockBack).not.toHaveBeenCalled();
    expect(await screen.findByText(SENTENCE)).toBeOnTheScreen();
    expect(await google()).toBeOnTheScreen();
  });
});
