// MandatorySheet (05 M11 S0-88; 07 §5.10's sheet; ADR 0013): a modal sheet from the bottom that only its own
// content closes. The scrim, the Android back button (without onBack) and a swipe down do nothing (S0-88: "only Got
// it closes it"); the library's sheet, handle and background are not read (a11y-annotations P9); onOpen runs once it is
// open, so the screen can move focus into it. The library's sheet is replaced by a mock that records its props.
import { act, fireEvent, isHiddenFromAccessibility, screen } from '@testing-library/react-native';
import {
  createElement,
  Fragment,
  useImperativeHandle,
  useState,
  type ComponentType,
  type ReactNode,
  type Ref,
} from 'react';
import { BackHandler, Pressable, Text, View, Keyboard } from 'react-native';
import { renderWithI18n } from '../test/render';
import { MandatorySheet } from './MandatorySheet';

type Part = ComponentType<Record<string, unknown>>;
interface MockModalProps {
  children?: ReactNode;
  containerComponent?: ComponentType<{ children?: ReactNode }>;
  backdropComponent?: Part;
  handleComponent?: Part;
  backgroundComponent?: Part;
  onChange?: (index: number) => void;
  onDismiss?: () => void;
  enablePanDownToClose?: boolean;
  enableContentPanningGesture?: boolean;
  accessible?: boolean | null;
  accessibilityRole?: string | null;
  accessibilityLabel?: string | null;
}
const mockSheet = {
  record: jest.fn<undefined, [MockModalProps]>(),
  present: jest.fn(),
  dismiss: jest.fn(),
  backdrop: jest.fn<undefined, [Record<string, unknown>]>(),
};
const lastProps = (): MockModalProps => mockSheet.record.mock.lastCall?.[0] ?? {};
function MockBottomSheetModal({ ref, ...props }: MockModalProps & { ref?: Ref<unknown> }) {
  mockSheet.record(props);
  useImperativeHandle(ref, () => ({ present: mockSheet.present, dismiss: mockSheet.dismiss }));
  const parts = { style: {}, animatedIndex: { value: 0 }, animatedPosition: { value: 0 } };
  return createElement(
    props.containerComponent ?? Fragment,
    null,
    props.backdropComponent === undefined ? null : createElement(props.backdropComponent, parts),
    props.handleComponent === undefined ? null : createElement(props.handleComponent, parts),
    props.backgroundComponent === undefined
      ? null
      : createElement(props.backgroundComponent, { ...parts, pointerEvents: 'none' }),
    createElement(View, { testID: 'mock-sheet-content' }, props.children),
  );
}
function mockBackdrop(props: Record<string, unknown>) {
  mockSheet.backdrop(props);
  return createElement(View, { testID: 'mock-backdrop' });
}
function mockHandle() {
  return createElement(View, {
    testID: 'mock-handle',
    accessible: true,
    accessibilityLabel: 'Bottom sheet handle',
  });
}
jest.mock('@gorhom/bottom-sheet', () => ({
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
  BottomSheetBackdrop: mockBackdrop,
  BottomSheetHandle: mockHandle,
}));

const CONTENT = 'The sheet content';

async function show(visible: boolean, onOpen?: () => void) {
  return renderWithI18n(
    <MandatorySheet visible={visible} onOpen={onOpen} testID="mandatory">
      <Text>{CONTENT}</Text>
    </MandatorySheet>,
  );
}

beforeEach(() => {
  mockSheet.record.mockClear();
  mockSheet.present.mockClear();
  mockSheet.dismiss.mockClear();
  mockSheet.backdrop.mockClear();
});

describe('MandatorySheet (05 M11 S0-88)', () => {
  it('draws nothing while it is not visible', async () => {
    await show(false);
    expect(screen.queryByText(CONTENT)).toBeNull();
    expect(mockSheet.present).not.toHaveBeenCalled();
  });

  it('presents its content when visible', async () => {
    await show(true);
    expect(screen.getByText(CONTENT)).toBeOnTheScreen();
    expect(mockSheet.present).toHaveBeenCalled();
  });

  it('a swipe down and the scrim do not close it', async () => {
    await show(true);
    expect(lastProps().enablePanDownToClose).toBe(false);
    expect(mockSheet.backdrop.mock.lastCall?.[0]).toMatchObject({ pressBehavior: 'none' });
  });

  it('does not take a drag on its content, so a scroll view inside it can scroll', async () => {
    await show(true);
    expect(lastProps().enableContentPanningGesture).toBe(false);
  });

  it('the Android back button does nothing while it is up', async () => {
    const add = jest.spyOn(BackHandler, 'addEventListener');
    await show(true);
    const handler = add.mock.lastCall?.[1];
    expect(handler?.({} as Parameters<NonNullable<typeof handler>>[0])).toBe(true);
    expect(mockSheet.dismiss).not.toHaveBeenCalled();
    add.mockRestore();
  });

  it('with onBack, the Android back button runs it, always the newest one, and keeps its place in the order', async () => {
    const add = jest.spyOn(BackHandler, 'addEventListener');
    const first = jest.fn();
    const second = jest.fn();
    let swap = (): void => {};
    function Page() {
      const [onBack, setOnBack] = useState(() => first);
      swap = () => setOnBack(() => second);
      return (
        <MandatorySheet visible onBack={onBack}>
          <Text>Inside</Text>
        </MandatorySheet>
      );
    }
    await renderWithI18n(<Page />);
    const listening = add.mock.calls.length;
    await act(() => Promise.resolve(swap()));
    // listened to once: a second listener would answer before one the content added since (M41 inside M40)
    expect(add.mock.calls).toHaveLength(listening);
    const handler = add.mock.lastCall?.[1];
    expect(handler?.({} as Parameters<NonNullable<typeof handler>>[0])).toBe(true);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(mockSheet.backdrop.mock.lastCall?.[0]).toMatchObject({ pressBehavior: 'none' });
    add.mockRestore();
  });

  it("the library's sheet, handle and background are not read; the content is", async () => {
    await show(true);
    expect(lastProps().accessible).toBe(false);
    expect(lastProps().accessibilityRole).toBeNull();
    expect(lastProps().accessibilityLabel).toBeNull();
    expect(
      isHiddenFromAccessibility(
        screen.getByTestId('mandatory-sheet.handle', { includeHiddenElements: true }),
      ),
    ).toBe(true);
    expect(isHiddenFromAccessibility(screen.getByText(CONTENT))).toBe(false);
  });

  it('calls onOpen once the sheet is open', async () => {
    const onOpen = jest.fn();
    await show(true, onOpen);
    expect(onOpen).not.toHaveBeenCalled();
    await act(async () => {
      lastProps().onChange?.(0);
      await Promise.resolve();
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('shown again while it was closing: the library ending the old close presents it again, not unmounts it', async () => {
    function Harness() {
      const [visible, setVisible] = useState(true);
      return (
        <View>
          <Pressable testID="toggle" onPress={() => setVisible((shown) => !shown)} />
          <MandatorySheet visible={visible} testID="mandatory">
            <Text>{CONTENT}</Text>
          </MandatorySheet>
        </View>
      );
    }
    await renderWithI18n(<Harness />);
    const toggle = () =>
      fireEvent.press(screen.getByTestId('toggle', { includeHiddenElements: true }));
    await toggle(); // hidden: dismiss starts its animation
    await toggle(); // shown again before it ends
    mockSheet.present.mockClear();
    await act(async () => {
      lastProps().onDismiss?.();
      await Promise.resolve();
    });
    expect(screen.getByText(CONTENT)).toBeOnTheScreen();
    expect(mockSheet.present).toHaveBeenCalledTimes(1);
  });

  it('dismisses when it stops being visible', async () => {
    function Harness() {
      const [visible, setVisible] = useState(true);
      return (
        <View>
          <Pressable testID="hide" onPress={() => setVisible(false)} />
          <MandatorySheet visible={visible} testID="mandatory">
            <Text>{CONTENT}</Text>
          </MandatorySheet>
        </View>
      );
    }
    await renderWithI18n(<Harness />);
    // The modal layer hides its siblings from the screen reader, so the control is found by its test ID.
    await fireEvent.press(screen.getByTestId('hide', { includeHiddenElements: true }));
    expect(mockSheet.dismiss).toHaveBeenCalled();
  });
});

describe('MandatorySheet over the keyboard (B06)', () => {
  it('puts the keyboard away before it opens, so it is not drawn under it', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    mockSheet.present.mockClear();
    await show(true);
    expect(dismiss.mock.invocationCallOrder[0]).toBeLessThan(
      mockSheet.present.mock.invocationCallOrder[0] ?? 0,
    );
    dismiss.mockRestore();
  });
});
