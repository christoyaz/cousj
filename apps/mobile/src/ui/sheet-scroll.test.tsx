// The pop-up sheets at large text (WCAG 1.4.4, 1.4.10; 05 §14): content taller than the window must be
// reachable, so every modal sheet scrolls, keeps clear of the status bar, and still takes the first tap
// with the keyboard up.
import en from '@cousj/i18n/en.json';
import { render, screen } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Platform, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import safeArea from 'react-native-safe-area-context/jest/mock';
import { createI18n } from '../lib/i18n';
import { renderWithI18n } from '../test/render';
import { AppThemeProvider } from '../theme/AppThemeProvider';
import { ConfirmSheet } from './ConfirmSheet';
import { MandatorySheet } from './MandatorySheet';
import { ModalSheet } from './ModalSheet';

const mockModalProps = jest.fn();
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
    BottomSheetModal: React.forwardRef(function Modal(
      props: { children?: ReactNode },
      ref: unknown,
    ) {
      mockModalProps(props);
      React.useImperativeHandle(ref as never, () => ({ present: () => {}, dismiss: () => {} }));
      return React.createElement(View, null, props.children);
    }),
    BottomSheetScrollView: (props: Record<string, unknown>) =>
      React.createElement(View, { ...props, testID: 'sheet-scroll' }),
  };
});

// Test content, not app copy
const WITH_STATUS_BAR = {
  frame: { x: 0, y: 0, width: 360, height: 800 },
  insets: { ...safeArea.initialWindowMetrics.insets, top: 24 },
};
const CONTENT = 'A long form';
const TITLE = 'Sure?';
const YES = 'Yes';
const NO = 'No';

describe.each<[string, ReactElement]>([
  [
    'ModalSheet',
    <ModalSheet key="modal" visible onDismiss={jest.fn()}>
      <Text>{CONTENT}</Text>
    </ModalSheet>,
  ],
  [
    'MandatorySheet',
    <MandatorySheet key="must" visible>
      <Text>{CONTENT}</Text>
    </MandatorySheet>,
  ],
  [
    'ConfirmSheet',
    <ConfirmSheet
      key="confirm"
      visible
      title={TITLE}
      body={CONTENT}
      confirm={{ label: YES, onPress: jest.fn() }}
      cancelLabel={NO}
      onCancel={jest.fn()}
    />,
  ],
])('%s at large text', (_name, sheet) => {
  it('holds its content in a scroll view that keeps the first tap', async () => {
    await renderWithI18n(sheet);
    const scroll = screen.getByTestId('sheet-scroll');
    expect(scroll).toContainElement(screen.getByText(CONTENT));
    expect(scroll).toHaveProp('keyboardShouldPersistTaps', 'handled');
  });

  it.each([
    ['ios', 'restore'],
    ['android', 'restore'],
  ] as const)('on %s comes back after the keyboard with %s', async (os, behaviour) => {
    const before = Platform.OS;
    Platform.OS = os;
    mockModalProps.mockClear();
    await renderWithI18n(sheet);
    Platform.OS = before;
    const [props] = (mockModalProps.mock.lastCall ?? []) as [{ keyboardBlurBehavior?: string }];
    expect(props.keyboardBlurBehavior).toBe(behaviour);
  });

  it('cannot grow under the status bar', async () => {
    mockModalProps.mockClear();
    const i18n = await createI18n(en);
    await render(
      <SafeAreaProvider initialMetrics={WITH_STATUS_BAR}>
        <AppThemeProvider>
          <I18nextProvider i18n={i18n}>{sheet}</I18nextProvider>
        </AppThemeProvider>
      </SafeAreaProvider>,
    );
    const [props] = (mockModalProps.mock.lastCall ?? []) as unknown[];
    expect(props).toHaveProperty('topInset', 24);
  });
});
