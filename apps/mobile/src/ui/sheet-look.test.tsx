// Issue 1418 list A (system-9, system-10, find-21, requests-chat-6): the sheets' handle row, title size and
// upward shadow, and no bottom inset under a bar while the keyboard is up.
import { tokens } from '@cousj/design-tokens';
import { act, screen } from '@testing-library/react-native';
import { Keyboard, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { renderWithI18n } from '../test/render';
import { ActionBar } from './ActionBar';
import { SheetHandle } from './SheetHandle';
import { SheetTitle } from './SheetTitle';
import { UP_SHADOW } from './up-shadow';

const os = Platform.OS;
const TITLE = 'Test title'; // test content, not app copy
// eslint-disable-next-line no-restricted-syntax -- the library's own physical inset keys
const safe = { top: 24, left: 0, right: 0, bottom: 48 };
afterEach(() => {
  Platform.OS = os;
  jest.restoreAllMocks();
});

it('draws the handle 32 by 4 in the middle of a 48 dp row, hidden from the screen reader', async () => {
  await renderWithI18n(<SheetHandle testID="handle" />);
  const row = screen.getByTestId('handle', { includeHiddenElements: true });
  expect(row).toHaveStyle({ height: 48, alignItems: 'center', justifyContent: 'center' });
  expect(screen.getByTestId('handle-grabber', { includeHiddenElements: true })).toHaveStyle({
    width: 32,
    height: 4,
  });
  expect(screen.queryByTestId('handle')).toBeNull();
});

it.each([
  ['android', tokens.font.role.screenTitleLarge.android],
  ['ios', tokens.font.role.screenTitle.ios],
] as const)('sets a sheet title in the %s board size', async (platform, role) => {
  Platform.OS = platform;
  await renderWithI18n(<SheetTitle title={TITLE} />);
  expect(screen.getByText(TITLE)).toHaveStyle({
    fontSize: role.fontSize,
    lineHeight: role.lineHeight,
  });
});

it('gives the sheets the upward shadow of the boards', () => {
  expect(UP_SHADOW).toEqual([expect.objectContaining({ offsetY: -tokens.elevation['3'].offsetY })]);
});

it('drops the bottom inset under the bar while the keyboard is up', async () => {
  const heard = new Map<string, () => void>();
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, run: () => void) => {
    heard.set(name, run);
    return { remove: () => heard.delete(name) };
  }) as never);
  Platform.OS = 'android';
  await renderWithI18n(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 360, height: 800 },
        insets: safe,
      }}
    >
      <ActionBar primary={{ label: 'Save', onPress: jest.fn() }} />
    </SafeAreaProvider>,
  );
  const pad = () => screen.getByTestId('action-bar');
  expect(pad()).toHaveStyle({ paddingBottom: 60 });
  await act(() => heard.get('keyboardDidShow')?.());
  expect(pad()).toHaveStyle({ paddingBottom: 12 });
  await act(() => heard.get('keyboardDidHide')?.());
  expect(pad()).toHaveStyle({ paddingBottom: 60 });
});
