// ConfirmSheet (07 §5.10 as amended by S0-67, D2; a11y-annotations P9): a confirmation with a consequence is a
// modal sheet from the bottom over a scrim: the title asking the question (a header), the body, then two
// full-width 56 dp buttons stacked, the action on top and the way out under it (outlined). The scrim, back and
// a swipe down keep (they never confirm); focus moves into the sheet; while the action runs it is busy and
// nothing closes the sheet. The library's sheet is replaced by its own mock, which records its props here.
import { tokens } from '@cousj/design-tokens';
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
import {
  AccessibilityInfo,
  BackHandler,
  Pressable,
  StyleSheet,
  View,
  type AccessibilityRole,
  type ViewProps,
  Keyboard,
} from 'react-native';
import { renderWithI18n, visibleTexts } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { ConfirmSheet, type ConfirmSheetProps } from './ConfirmSheet';

// What the real modal receives and draws, unlike the library's mock (which draws its children only): the
// props are recorded, present and dismiss are spies, and the content is drawn as BottomSheet draws it, in
// the container it was given, after the backdrop and the handle it was given and over its background (the
// library's own unless one is given).
const mockSheet = {
  record: jest.fn<undefined, [MockModalProps]>(),
  present: jest.fn(),
  dismiss: jest.fn(),
};
/** The props the sheet was last drawn with. */
const sheetProps = (): MockModalProps => mockSheet.record.mock.lastCall?.[0] ?? {};
type Part = ComponentType<Record<string, unknown>>;
interface MockModalProps {
  children?: ReactNode;
  containerComponent?: ComponentType<{ children?: ReactNode }>;
  backdropComponent?: Part;
  handleComponent?: Part;
  backgroundComponent?: Part;
  backgroundStyle?: Record<string, unknown>;
  onChange?: (index: number) => void;
  onDismiss?: () => void;
  enablePanDownToClose?: boolean;
  enableContentPanningGesture?: boolean;
  accessible?: boolean | null;
  accessibilityRole?: AccessibilityRole | null;
  accessibilityLabel?: string | null;
}
type LibraryA11y = Pick<MockModalProps, 'accessible' | 'accessibilityRole' | 'accessibilityLabel'>;
function MockBottomSheetModal({ ref, ...props }: MockModalProps & { ref?: Ref<unknown> }) {
  mockSheet.record(props);
  useImperativeHandle(ref, () => ({ present: mockSheet.present, dismiss: mockSheet.dismiss }));
  const parts = { style: {}, animatedIndex: { value: 0 }, animatedPosition: { value: 0 } };
  // BottomSheetBackgroundContainer: the background fills the sheet, with the sheet's backgroundStyle.
  const background = {
    ...parts,
    pointerEvents: 'none',
    style: [StyleSheet.absoluteFill, props.backgroundStyle],
  };
  return createElement(
    props.containerComponent ?? Fragment,
    null,
    props.backdropComponent === undefined ? null : createElement(props.backdropComponent, parts),
    props.handleComponent === undefined ? null : createElement(props.handleComponent, parts),
    createElement(props.backgroundComponent ?? MockLibraryBackground, background),
    createElement(
      View,
      { testID: 'mock-sheet-content', ...mockLibraryA11y(props) },
      props.children,
    ),
  );
}
/**
 * The library's defaults for its sheet content, as BottomSheet applies them: a default only for a prop left
 * out (undefined); a null removes the prop.
 */
function mockLibraryA11y({
  accessible = true,
  accessibilityRole = 'adjustable',
  accessibilityLabel = 'Bottom Sheet',
}: LibraryA11y) {
  return {
    accessible: accessible ?? undefined,
    accessibilityRole: accessibilityRole ?? undefined,
    accessibilityLabel: accessibilityLabel ?? undefined,
  };
}
/** The library's BottomSheetBackground, drawn when no backgroundComponent is given: fixed, not props. */
function MockLibraryBackground({
  pointerEvents,
  style,
}: Pick<ViewProps, 'pointerEvents' | 'style'>) {
  return createElement(View, {
    pointerEvents,
    accessible: true,
    accessibilityRole: 'adjustable',
    accessibilityLabel: 'Bottom Sheet',
    style,
  });
}
/** The handle's own defaults (bottomSheetHandle/constants.ts), unless the caller gives its own. */
function mockHandle(props: LibraryA11y & Record<string, unknown>) {
  return createElement(View, {
    ...props,
    accessible: props.accessible ?? true,
    accessibilityRole: props.accessibilityRole ?? 'adjustable',
    accessibilityLabel: props.accessibilityLabel ?? 'Bottom sheet handle',
    accessibilityHint:
      (props['accessibilityHint'] as string | undefined) ??
      'Drag up or down to extend or minimize the bottom sheet',
  });
}
function mockBackdrop(props: Record<string, unknown>) {
  return createElement(View, { ...props, testID: 'confirm-sheet-backdrop' });
}
jest.mock('@gorhom/bottom-sheet', () => ({
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
  BottomSheetBackdrop: mockBackdrop,
  BottomSheetHandle: mockHandle,
}));

const { sys } = tokens.color;
const TITLE = 'Accept anyway?';
const BODY =
  "With Nour Saliba's stop you'd reach CST Mar Roukoz at about 07:58, 3 min after your promise (07:55). The late-arrival rules still apply.";
const CONFIRM = 'Accept anyway';
const CANCEL = 'Cancel';
/** A control of the screen behind the sheet. */
const DONE = 'Done';

function props(overrides: Partial<ConfirmSheetProps> = {}): ConfirmSheetProps {
  return {
    visible: true,
    title: TITLE,
    body: BODY,
    confirm: { label: CONFIRM, onPress: jest.fn(), icon: 'accept' },
    cancelLabel: CANCEL,
    onCancel: jest.fn(),
    ...overrides,
  };
}
const hidden = { includeHiddenElements: true } as const;
type BackListener = Parameters<typeof BackHandler.addEventListener>[1];
const button = (name: string) => screen.getByRole('button', { name });
const fill = (name: string) => button(name).parent;

describe('ConfirmSheet (07 §5.10, S0-67)', () => {
  beforeEach(() => {
    mockSheet.record.mockClear();
    mockSheet.present.mockClear();
    mockSheet.dismiss.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  it('shows nothing until it is opened', async () => {
    await renderWithI18n(<ConfirmSheet {...props({ visible: false })} />);
    expect(screen.queryByRole('header', { name: TITLE })).toBeNull();
    expect(screen.queryByRole('button', { name: CONFIRM })).toBeNull();
  });

  it('reads the title as a header, then the body, the action and the way out, in that order', async () => {
    await renderWithI18n(<ConfirmSheet {...props()} />);
    expect(screen.getByRole('header', { name: TITLE })).toBeOnTheScreen();
    const words = visibleTexts().filter((text) => !/^\p{Co}+$/u.test(text));
    expect(words).toEqual([TITLE, BODY, CONFIRM, CANCEL]);
  });

  it('draws the action as the 56 dp filled button and the way out as the outlined one', async () => {
    await renderWithI18n(<ConfirmSheet {...props()} />);
    expect(fill(CONFIRM)).toHaveStyle({ backgroundColor: sys.primary });
    expect(screen.getByTestId('confirm-sheet-confirm-box')).toHaveStyle({ alignSelf: 'stretch' });
    expect(fill(CANCEL)).toHaveStyle({ borderWidth: 1, borderColor: sys.outline });
    for (const name of [CONFIRM, CANCEL]) {
      expectTouchTarget(button(name));
      expect(button(name)).toHaveStyle({ minHeight: tokens.size.buttonLg });
    }
  });

  it('draws a destructive action in the error colours', async () => {
    await renderWithI18n(
      <ConfirmSheet
        {...props({ confirm: { label: 'Withdraw', onPress: jest.fn(), destructive: true } })}
      />,
    );
    expect(fill('Withdraw')).toHaveStyle({ backgroundColor: sys.error });
  });

  it('is dragged by its content unless the content scrolls by itself', async () => {
    const plain = await renderWithI18n(<ConfirmSheet {...props()} />);
    expect(sheetProps().enableContentPanningGesture).toBe(true);
    await plain.unmount();
    await renderWithI18n(<ConfirmSheet {...props({ scrollingContent: true })} />);
    expect(sheetProps().enableContentPanningGesture).toBe(false);
  });

  it('confirms only from the action button', async () => {
    const p = props();
    await renderWithI18n(<ConfirmSheet {...p} />);
    await fireEvent.press(button(CONFIRM));
    expect(p.confirm.onPress).toHaveBeenCalledTimes(1);
    expect(p.onCancel).not.toHaveBeenCalled();
  });

  it('keeps on Cancel, on the scrim or a swipe down, and on back (never confirms)', async () => {
    let back: BackListener | undefined;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      back = handler;
      return { remove: jest.fn() };
    });
    const p = props();
    await renderWithI18n(<ConfirmSheet {...p} />);
    await fireEvent.press(button(CANCEL));
    await act(() => sheetProps().onDismiss?.());
    let handled: boolean | null | undefined;
    await act(() => {
      handled = back?.({} as Parameters<BackListener>[0]);
    });
    expect(handled).toBe(true);
    expect(p.onCancel).toHaveBeenCalledTimes(3);
    expect(p.confirm.onPress).not.toHaveBeenCalled();
    expect(sheetProps().enablePanDownToClose).toBe(true);
    expect(screen.getByTestId('confirm-sheet-backdrop', hidden)).toHaveProp(
      'pressBehavior',
      'close',
    );
  });

  it('while the action runs: busy, the way out disabled, and nothing closes the sheet', async () => {
    let back: BackListener | undefined;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      back = handler;
      return { remove: jest.fn() };
    });
    const p = props({ confirm: { label: CONFIRM, onPress: jest.fn(), busy: true } });
    await renderWithI18n(<ConfirmSheet {...p} />);
    expect(button(CONFIRM)).toBeBusy();
    expect(button(CONFIRM)).toBeDisabled();
    expect(button(CANCEL)).toBeDisabled();
    expect(sheetProps().enablePanDownToClose).toBe(false);
    expect(screen.getByTestId('confirm-sheet-backdrop', hidden)).toHaveProp(
      'pressBehavior',
      'none',
    );
    let handled: boolean | null | undefined;
    await act(() => {
      handled = back?.({} as Parameters<BackListener>[0]);
    });
    expect(handled).toBe(true);
    expect(p.onCancel).not.toHaveBeenCalled();
  });

  it('opens with present and closes with dismiss; a close it asked for is not a cancel', async () => {
    const onCancel = jest.fn();
    function Host() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={DONE}
            onPress={() => setOpen(false)}
          />
          <ConfirmSheet {...props({ visible: open, onCancel })} />
        </>
      );
    }
    await renderWithI18n(<Host />);
    expect(mockSheet.present).toHaveBeenCalledTimes(1);
    // Behind the modal layer, so hidden from the reader while the sheet is open.
    await fireEvent.press(screen.getByRole('button', { name: DONE, ...hidden }));
    expect(mockSheet.dismiss).toHaveBeenCalledTimes(1);
    await act(() => sheetProps().onDismiss?.());
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.queryByRole('header', { name: TITLE })).toBeNull();
  });

  it('reports nothing when the library says it closed after the sheet was unmounted', async () => {
    const p = props();
    const view = await renderWithI18n(<ConfirmSheet {...p} />);
    const late = sheetProps().onDismiss;
    await view.unmount();
    await act(() => late?.());
    expect(p.onCancel).not.toHaveBeenCalled();
  });

  it('moves focus to its title once the sheet is open', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent');
    await renderWithI18n(<ConfirmSheet {...props()} />);
    // The library draws the content while the sheet opens: the title is focused once it is open.
    expect(focus).not.toHaveBeenCalled();
    await act(() => sheetProps().onChange?.(0));
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
  });

  it('is modal over the screen: its layer hides what is behind it on iOS', async () => {
    await renderWithI18n(
      <>
        <View testID="the-screen" />
        <ConfirmSheet {...props()} />
      </>,
    );
    expect(isHiddenFromAccessibility(screen.getByTestId('the-screen', hidden))).toBe(true);
    const layer = screen.getByTestId('confirm-sheet-layer');
    expect(layer).toHaveProp('accessibilityViewIsModal', true);
    expect(layer).toHaveStyle({ position: 'absolute', top: 0, bottom: 0 });
    expect(layer).toContainElement(screen.getByRole('header', { name: TITLE }));
  });

  it("reads only its own content: not the library's sheet, handle or scrim (P9)", async () => {
    await renderWithI18n(<ConfirmSheet {...props()} />);
    // Not read, and given neither a role nor a label: on Android a View with a role and no label is named
    // with its children's words (see spokenOnAndroid).
    const content = screen.getByTestId('mock-sheet-content');
    expect(content).toHaveProp('accessible', false);
    expect(content.props).not.toHaveProperty('accessibilityRole', expect.anything());
    expect(content.props).not.toHaveProperty('accessibilityLabel', expect.anything());
    const scrim = screen.getByTestId('confirm-sheet-backdrop', hidden);
    expect(scrim).toHaveProp('accessible', false);
    expect(isHiddenFromAccessibility(scrim)).toBe(true);
    expect(isHiddenFromAccessibility(screen.getByTestId('confirm-sheet-handle', hidden))).toBe(
      true,
    );
    expect(screen.queryByRole('adjustable')).toBeNull();
  });

  // Device (b33-answer-ui, Tue 1 Dec, every size): the library's BottomSheetBackground is a fixed
  // accessible "adjustable" View named "Bottom Sheet" (English, not a key), whatever the sheet's own props;
  // and its content View, given the role "none" and an empty label, was named with the body on Android.
  it('is not one adjustable "Bottom Sheet" element, and its body is read once (device)', async () => {
    await renderWithI18n(<ConfirmSheet {...props()} />);
    expect(screen.queryAllByRole('adjustable')).toEqual([]);
    expect(screen.queryAllByLabelText(/bottom sheet/i)).toEqual([]);
    const spoken = spokenOnAndroid();
    expect(spoken.filter((name) => /bottom sheet/i.test(name))).toEqual([]);
    expect(spoken.filter((name) => name.includes(BODY))).toEqual([BODY]);
    // The surface is still drawn: white, the top corners rounded.
    expect(screen.getByTestId('confirm-sheet-background', hidden)).toHaveStyle({
      backgroundColor: sys.surface,
      borderTopStartRadius: tokens.radius.xl,
      borderTopEndRadius: tokens.radius.xl,
    });
  });

  it('draws its content under the body, and an action that cannot run yet is disabled (M38)', async () => {
    const onPress = jest.fn();
    await renderWithI18n(
      <ConfirmSheet
        {...props({
          content: <View testID="sheet-extra" />,
          confirm: { label: CONFIRM, onPress, disabled: true },
        })}
      />,
    );
    expect(screen.getByTestId('sheet-extra')).toBeOnTheScreen();
    const action = screen.getByRole('button', { name: CONFIRM });
    expect(action).toBeDisabled();
    await fireEvent.press(action);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('names the action with its consequence when one is given (05 M31 A11y; B36)', async () => {
    const onPress = jest.fn();
    const spoken = 'Cancel trip: 2 passengers will be notified and fully refunded.';
    await renderWithI18n(
      <ConfirmSheet
        {...props({
          confirm: { label: 'Cancel trip', accessibilityLabel: spoken, onPress, destructive: true },
        })}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: spoken }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(visibleTexts()).toContain('Cancel trip');
  });
});

interface HostNode {
  type: string;
  props: Record<string, unknown>;
  children: (HostNode | string)[] | null;
}
/**
 * What TalkBack is given, node by node, as react-native's ReactAccessibilityDelegate.kt names a node: a
 * Text says its words; a View says its label, or, with no label but a role, a state, actions or labelledBy,
 * the words of its children that are not focusable themselves (getTalkbackDescription). A hidden subtree
 * says nothing.
 */
function spokenOnAndroid(): string[] {
  const spoken: string[] = [];
  const words = (node: HostNode): string[] =>
    (node.children ?? []).flatMap((child) => {
      if (typeof child === 'string') return [child];
      return child.props.accessible === true ? [] : words(child);
    });
  const visit = (node: HostNode | HostNode[] | string | null): void => {
    if (node === null || typeof node === 'string') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const p = node.props;
    if (
      p.importantForAccessibility === 'no-hide-descendants' ||
      p.accessibilityElementsHidden === true
    )
      return;
    const label = typeof p.accessibilityLabel === 'string' ? p.accessibilityLabel : '';
    const announces = [
      p.accessibilityRole,
      p.accessibilityState,
      p.accessibilityActions,
      p.accessibilityLabelledBy,
    ].some((value) => value !== undefined && value !== null);
    if (label !== '') spoken.push(label);
    else if (node.type === 'Text' || announces) {
      const said = words(node).join(node.type === 'Text' ? '' : ' ');
      if (said !== '') spoken.push(said);
    }
    (node.children ?? []).forEach(visit);
  };
  visit(screen.toJSON());
  return spoken;
}

describe('ConfirmSheet over the keyboard (B06)', () => {
  it('puts the keyboard away before it opens, so it is not drawn under it', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    mockSheet.present.mockClear();
    await renderWithI18n(<ConfirmSheet {...props()} />);
    expect(dismiss.mock.invocationCallOrder[0]).toBeLessThan(
      mockSheet.present.mock.invocationCallOrder[0] ?? 0,
    );
    dismiss.mockRestore();
  });

  // A sheet's field (the reason to interrupt or cancel a trip) goes away with the sheet, so the keyboard is closed
  // by the press, as for the pickup code (run 52040905749).
  it('puts the keyboard away when the action is pressed, before it runs', async () => {
    const calls: string[] = [];
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {
      calls.push('dismiss');
    });
    const given = props();
    await renderWithI18n(
      <ConfirmSheet
        {...given}
        confirm={{ ...given.confirm, onPress: () => calls.push('confirm') }}
      />,
    );
    calls.length = 0;
    await fireEvent.press(screen.getByRole('button', { name: given.confirm.label }));
    expect(calls).toEqual(['dismiss', 'confirm']);
    dismiss.mockRestore();
  });
});
