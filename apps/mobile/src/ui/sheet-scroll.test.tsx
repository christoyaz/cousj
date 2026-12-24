// The pop-up sheets at large text (WCAG 1.4.4, 1.4.10; 05 §14): content taller than the window must be
// reachable, so every modal sheet scrolls, keeps clear of the status bar, and still takes the first tap
// with the keyboard up.
import { screen } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { Text } from 'react-native';
import { renderWithI18n } from '../test/render';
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

  it('cannot grow under the status bar', async () => {
    mockModalProps.mockClear();
    await renderWithI18n(sheet);
    const [props] = (mockModalProps.mock.lastCall ?? []) as unknown[];
    expect(props).toHaveProperty('topInset', 0);
  });
});
