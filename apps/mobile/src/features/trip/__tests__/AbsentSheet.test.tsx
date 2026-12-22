// M39 for the driver (05 M39, S0-115): a confirmation sheet over the trip day, "Mark Maya Khoury as absent?" with one
// line, "Maya Khoury can contest within 24 h.", Mark absent (filled red) over Cancel. Fed by props; the screen sends.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { createElement, Fragment, useImperativeHandle, type ReactNode, type Ref } from 'react';
import { renderWithI18n } from '../../../test/render';
import { AbsentSheet, type AbsentSheetProps } from '../screens/AbsentSheet';

// The library's modal draws its children in place (the ConfirmSheet tests cover the sheet itself).
function MockBottomSheetModal({ ref, children }: { ref?: Ref<unknown>; children?: ReactNode }) {
  useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
  return createElement(Fragment, null, children);
}
jest.mock('@gorhom/bottom-sheet', () => ({
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
}));

function props(patch: Partial<AbsentSheetProps> = {}): AbsentSheetProps {
  return {
    visible: true,
    name: 'Maya Khoury',
    onConfirm: jest.fn(),
    onCancel: jest.fn(),
    ...patch,
  };
}

describe('AbsentSheet (M39, the driver)', () => {
  it('asks "Mark Maya Khoury as absent?" with the one line about the 24 hours', async () => {
    await renderWithI18n(<AbsentSheet {...props()} />);
    expect(screen.getByRole('header', { name: 'Mark Maya Khoury as absent?' })).toBeOnTheScreen();
    expect(screen.getByText('Maya Khoury can contest within 24 h.')).toBeOnTheScreen();
  });

  it('Mark absent confirms and Cancel only closes', async () => {
    const p = props();
    await renderWithI18n(<AbsentSheet {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(p.onCancel).toHaveBeenCalledTimes(1);
    expect(p.onConfirm).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Mark absent' }));
    expect(p.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('draws Mark absent in the error colours', async () => {
    await renderWithI18n(<AbsentSheet {...props()} />);
    expect(screen.getByRole('button', { name: 'Mark absent' }).parent).toHaveStyle({
      backgroundColor: tokens.color.sys.error,
    });
  });

  it('says "this passenger" when the server shows no name', async () => {
    await renderWithI18n(<AbsentSheet {...props({ name: null })} />);
    expect(
      screen.getByRole('header', { name: 'Mark this passenger as absent?' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('They can contest within 24 h.')).toBeOnTheScreen();
  });

  it('shows nothing while closed', async () => {
    await renderWithI18n(<AbsentSheet {...props({ visible: false })} />);
    expect(screen.queryByRole('button', { name: 'Mark absent' })).toBeNull();
  });
});
