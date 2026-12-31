// M11 Home with "How CoUSJ works" (05 M11 S0-88; B24): after M06's Continue, Home opens with the sheet up;
// Got it alone closes it, and it never shows again. While it is up the screen behind is hidden from the screen
// reader (a11y-annotations P9), and focus moves to its title once it is open. The library's sheet is its own
// mock: it draws its children, onChange is called as the library calls it once the sheet is open, and
// dismiss ends with onDismiss.
import {
  act,
  fireEvent,
  isHiddenFromAccessibility,
  renderHook,
  screen,
} from '@testing-library/react-native';
import { createElement, useImperativeHandle, type ReactNode, type Ref } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { HomeScreen } from '../screens/HomeScreen';
import { showHowItWorksOnce, useHowItWorksIntro } from '../how-it-works-intro';

// The sheet's last onChange, as the library got it.
const mockOnChange = jest.fn<undefined, [((index: number) => void) | undefined]>();
function MockBottomSheetModal({
  ref,
  children,
  onChange,
  onDismiss,
}: {
  ref?: Ref<unknown>;
  children?: ReactNode;
  onChange?: (index: number) => void;
  onDismiss?: () => void;
}) {
  mockOnChange(onChange);
  // As the library does, dismiss ends with onDismiss (after its animation).
  useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: () => onDismiss?.() }));
  return createElement(View, null, children);
}
let mockPoints: { status: 'loading' } | { status: 'error' } = { status: 'loading' };
jest.mock('../../campuses', () => ({ useCampusPoints: () => mockPoints }));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useIsFocused: () => true,
}));
jest.mock('@gorhom/bottom-sheet', () => ({
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
}));

// Home's own reads are not under test here (HomeScreen.test.tsx): the card at rest, the bell at 0.
jest.mock('../about-you-required', () => ({ useAboutYouRequired: () => undefined }));
// The live pickup time of the next ride has its own test (useNextPickupAt.test.tsx).
jest.mock('../useNextPickupAt', () => ({ useNextPickupAt: () => undefined }));
jest.mock('../home-queries', () => ({
  useHome: () => ({ status: 'loading' }),
  useHomeBell: () => 0,
}));

const TITLE = 'How CoUSJ works';
const GOT_IT = 'Got it';

// The request is kept in memory for the app's life: each test starts with none.
beforeEach(async () => {
  const { result } = await renderHook(() => useHowItWorksIntro());
  await act(async () => {
    result.current.gotIt();
    await Promise.resolve();
  });
});

describe('Home: How CoUSJ works once, after the first run (05 M11, S0-88)', () => {
  it('a member who did not just finish the first run sees no sheet', async () => {
    await renderWithI18n(<HomeScreen />);
    expect(screen.queryByRole('button', { name: GOT_IT })).toBeNull();
    expect(
      isHiddenFromAccessibility(screen.getByTestId('home-page', { includeHiddenElements: true })),
    ).toBe(false);
  });

  it('after Continue, Home opens with the sheet up and the screen behind hidden from the screen reader', async () => {
    showHowItWorksOnce();
    await renderWithI18n(<HomeScreen />);
    expect(screen.getByText(TITLE)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: GOT_IT })).toBeOnTheScreen();
    expect(
      isHiddenFromAccessibility(screen.getByTestId('home-page', { includeHiddenElements: true })),
    ).toBe(true);
  });

  it('moves focus to the title once the sheet is open', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent');
    showHowItWorksOnce();
    await renderWithI18n(<HomeScreen />);
    await act(async () => {
      mockOnChange.mock.lastCall?.[0]?.(0);
      await Promise.resolve();
    });
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
    focus.mockRestore();
  });

  it('Got it closes it, and it is not shown again', async () => {
    showHowItWorksOnce();
    const view = await renderWithI18n(<HomeScreen />);
    await fireEvent.press(screen.getByRole('button', { name: GOT_IT }));
    expect(screen.queryByRole('button', { name: GOT_IT })).toBeNull();
    expect(
      isHiddenFromAccessibility(screen.getByTestId('home-page', { includeHiddenElements: true })),
    ).toBe(false);
    await view.unmount();
    await renderWithI18n(<HomeScreen />);
    expect(screen.queryByRole('button', { name: GOT_IT })).toBeNull();
  });
});

describe('Home on iOS: "Map unavailable" behind "How CoUSJ works"', () => {
  afterEach(() => {
    mockPoints = { status: 'loading' };
    jest.restoreAllMocks();
  });

  it('is said once the sheet is closed, not while it covers Home', async () => {
    const said: string[] = [];
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation((words) => void said.push(words));
    mockPoints = { status: 'error' };
    showHowItWorksOnce();
    await renderWithI18n(<HomeScreen />);
    expect(said).not.toContain('Map unavailable');
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: GOT_IT }));
    });
    expect(said).toContain('Map unavailable');
  });
});
