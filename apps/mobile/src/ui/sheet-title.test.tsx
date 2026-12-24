// A pop-up sheet's title takes the screen reader's focus once the sheet is open (05 §14; 07's AppBottomSheet:
// focus moves to the title). Android moves no focus to a new layer by itself.
import { act, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';
import { renderWithI18n } from '../test/render';
import { ModalSheet } from './ModalSheet';
import { SheetTitle } from './SheetTitle';

const mockModalProps = jest.fn<undefined, [{ onChange?: (index: number) => void }]>();
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
    BottomSheetModal: React.forwardRef(function Modal(
      props: { children?: ReactNode; onChange?: (index: number) => void },
      ref: unknown,
    ) {
      mockModalProps(props);
      React.useImperativeHandle(ref as never, () => ({ present: () => {}, dismiss: () => {} }));
      return React.createElement(View, null, props.children);
    }),
    BottomSheetScrollView: View,
  };
});

// Test content, not app copy
const TITLE = 'Report Maya';
const change = (index: number) => act(() => mockModalProps.mock.lastCall?.[0].onChange?.(index));

afterEach(() => jest.clearAllMocks());

it('focuses the title once the sheet is open, not before', async () => {
  const focus = jest.mocked(AccessibilityInfo.sendAccessibilityEvent);
  await renderWithI18n(
    <ModalSheet visible onDismiss={jest.fn()}>
      <SheetTitle title={TITLE} />
    </ModalSheet>,
  );
  expect(screen.getByRole('header', { name: TITLE })).toBeOnTheScreen();
  expect(focus).not.toHaveBeenCalled();
  await change(0);
  expect(focus).toHaveBeenCalledTimes(1);
  expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
});

it('focuses nothing when the sheet closes, or has no title', async () => {
  const focus = jest.mocked(AccessibilityInfo.sendAccessibilityEvent);
  await renderWithI18n(
    <ModalSheet visible onDismiss={jest.fn()}>
      {null}
    </ModalSheet>,
  );
  await change(0);
  await change(-1);
  expect(focus).not.toHaveBeenCalled();
});

it('is a plain header outside a sheet', async () => {
  await renderWithI18n(<SheetTitle title={TITLE} />);
  expect(screen.getByRole('header', { name: TITLE })).toBeOnTheScreen();
});
