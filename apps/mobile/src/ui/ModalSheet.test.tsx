// ModalSheet: a screen's own content in a modal sheet. Drawn while visible; back closes it, except while busy.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { BackHandler, Pressable, Text, Keyboard } from 'react-native';
import { renderWithI18n } from '../test/render';
import { ModalSheet } from './ModalSheet';

// The repository's stand-in, which also keeps the onDismiss it was last given: the real modal calls it after its
// closing animation, which can be after the sheet was unmounted.
let mockLateClose: (() => void) | undefined;
interface MockModal {
  props: { onDismiss?: () => void };
  render(): unknown;
}
jest.mock('@gorhom/bottom-sheet', () => {
  const standIn = jest.requireActual<{ BottomSheetModal: new (props: object) => MockModal }>(
    '../../__mocks__/@gorhom/bottom-sheet',
  );
  class BottomSheetModal extends standIn.BottomSheetModal {
    override render() {
      mockLateClose = this.props.onDismiss;
      return super.render();
    }
  }
  return { __esModule: true, ...standIn, BottomSheetModal };
});

const OPEN = 'Open';
const BUSY = 'Busy';
const INSIDE = 'Inside';

/** A page that opens the sheet, and makes it busy, from its own buttons. */
function Page({ onDismiss }: { onDismiss: () => void }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={OPEN}
        onPress={() => setVisible(true)}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={BUSY}
        onPress={() => setBusy((b) => !b)}
      />
      <ModalSheet visible={visible} busy={busy} onDismiss={onDismiss}>
        <Text>{INSIDE}</Text>
      </ModalSheet>
    </>
  );
}

describe('ModalSheet', () => {
  afterEach(() => jest.restoreAllMocks());

  it('draws its content once opened, nothing before', async () => {
    await renderWithI18n(<Page onDismiss={jest.fn()} />);
    expect(screen.queryByText('Inside')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByText('Inside')).toBeOnTheScreen();
  });

  it('reports nothing when the library says it closed after the sheet was unmounted', async () => {
    const onDismiss = jest.fn();
    const view = await renderWithI18n(<Page onDismiss={onDismiss} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Open' }));
    const late = mockLateClose;
    expect(late).toBeDefined();
    await view.unmount();
    await act(() => late?.());
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('closes on back, but not while busy', async () => {
    const back: { press: (() => unknown) | null } = { press: null };
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      back.press = () => (handler as () => unknown)();
      return { remove: jest.fn() };
    });
    const onDismiss = jest.fn();
    await renderWithI18n(<Page onDismiss={onDismiss} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Open' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Busy' }));
    await act(() => back.press?.());
    expect(onDismiss).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Busy' }));
    await act(() => back.press?.());
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('ModalSheet over the keyboard (B06)', () => {
  it('puts the keyboard away when it opens, and leaves it alone while closed', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    await renderWithI18n(
      <ModalSheet visible={false} onDismiss={jest.fn()}>
        <Text>{INSIDE}</Text>
      </ModalSheet>,
    );
    expect(dismiss).not.toHaveBeenCalled();
    await renderWithI18n(
      <ModalSheet visible onDismiss={jest.fn()}>
        <Text>{INSIDE}</Text>
      </ModalSheet>,
    );
    expect(dismiss).toHaveBeenCalledTimes(1);
    dismiss.mockRestore();
  });
});
