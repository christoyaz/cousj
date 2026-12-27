// A field inside a bottom sheet (B06, the iPhone reading): on iOS the keyboard draws over the window, and
// `@gorhom/bottom-sheet` lifts its sheet only for a field it knows, which its own `BottomSheetTextInput`
// tells it on focus (`useAnimatedKeyboard`: a shown keyboard with no `target` is only cached). Android is the
// same: an Expo app is edge-to-edge there, so the window no longer resizes for the keyboard (Expo's keyboard
// guide, docs.expo.dev/guides/keyboard-handling).
import { fireEvent, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Keyboard, Platform } from 'react-native';
import { renderWithI18n } from '../test/render';
import { AppTextField } from './AppTextField';

let mockInSheet = false;
const mockSheetFocus = jest.fn();

jest.mock('@gorhom/bottom-sheet', () => {
  const { TextInput: Input } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useBottomSheetInternal: () => (mockInSheet ? {} : null),
    BottomSheetTextInput: ({ onFocus, ...props }: { onFocus?: (event: unknown) => void }) => (
      <Input
        {...props}
        onFocus={(event: unknown) => {
          mockSheetFocus();
          onFocus?.(event);
        }}
      />
    ),
  };
});

const LABEL = 'Car model';
const os = Platform.OS;

async function focus(props: { multiline?: boolean } = {}) {
  const onFocus = jest.fn();
  await renderWithI18n(
    <AppTextField
      label={LABEL}
      value=""
      onChangeText={() => undefined}
      onFocus={onFocus}
      {...props}
    />,
  );
  await fireEvent(screen.getByLabelText(LABEL), 'focus');
  return onFocus;
}

afterEach(() => {
  Platform.OS = os;
  mockInSheet = false;
  mockSheetFocus.mockClear();
});

describe('AppTextField in a bottom sheet', () => {
  it('tells the sheet on iOS, so that the sheet rises above the keyboard', async () => {
    Platform.OS = 'ios';
    mockInSheet = true;
    const onFocus = await focus();
    expect(mockSheetFocus).toHaveBeenCalledTimes(1);
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  it('does the same for a note (multiline)', async () => {
    Platform.OS = 'ios';
    mockInSheet = true;
    await focus({ multiline: true });
    expect(mockSheetFocus).toHaveBeenCalledTimes(1);
  });

  it('stays a plain field outside a sheet', async () => {
    Platform.OS = 'ios';
    await focus();
    expect(mockSheetFocus).not.toHaveBeenCalled();
  });

  it('tells the sheet on Android too, whose edge-to-edge window does not resize', async () => {
    Platform.OS = 'android';
    mockInSheet = true;
    await focus();
    expect(mockSheetFocus).toHaveBeenCalledTimes(1);
  });
});

describe('a focused field that goes away (the pickup code, once used)', () => {
  it.each([
    ['ios', 1],
    ['android', 1],
  ] as const)('on %s in a sheet closes the keyboard %d times', async (os, times) => {
    Platform.OS = os;
    mockInSheet = true;
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    dismiss.mockClear();
    await focus();
    await screen.unmount();
    expect(dismiss).toHaveBeenCalledTimes(times);
  });

  // As React removes the field it first runs every layout cleanup, then every passive one. By the passive phase
  // React Native has forgotten the input and the native view's removal is queued, so a dismiss there does nothing.
  it('closes it while the field is still there, not in a later passive cleanup', async () => {
    mockInSheet = true;
    const calls: string[] = [];
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {
      calls.push('dismiss');
    });
    function Earlier() {
      useEffect(() => () => void calls.push('passive cleanup'), []);
      return null;
    }
    await renderWithI18n(
      <>
        <Earlier />
        <AppTextField label={LABEL} value="" onChangeText={() => undefined} />
      </>,
    );
    await fireEvent(screen.getByLabelText(LABEL), 'focus');
    await screen.unmount();
    expect(calls).toEqual(['dismiss', 'passive cleanup']);
    dismiss.mockRestore();
  });

  it('leaves the keyboard alone once the field has lost focus', async () => {
    Platform.OS = 'ios';
    mockInSheet = true;
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    dismiss.mockClear();
    await focus();
    await fireEvent(screen.getByLabelText(LABEL), 'blur');
    await screen.unmount();
    expect(dismiss).not.toHaveBeenCalled();
  });
});
