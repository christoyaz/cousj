// SheetContent: the content View of the three modal sheets. On Android it changes one host prop (nativeID) 250 ms after
// the library reports the sheet open, which makes one React commit (the workaround for a sheet that vanished behind its
// scrim). The library's sheet is replaced by a mock that keeps the onChange it was given.
import { act, screen } from '@testing-library/react-native';
import {
  createElement,
  useImperativeHandle,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import { AccessibilityInfo, Platform, Text, View } from 'react-native';
import { renderWithI18n } from '../test/render';
import { ConfirmSheet } from './ConfirmSheet';
import { MandatorySheet } from './MandatorySheet';
import { ModalSheet } from './ModalSheet';
import { SheetTitle } from './SheetTitle';

interface MockModalProps {
  children?: ReactNode;
  onChange?: (index: number) => void;
}
const mockSheet = { record: jest.fn<undefined, [MockModalProps]>() };
function MockBottomSheetModal({ ref, ...props }: MockModalProps & { ref?: Ref<unknown> }) {
  mockSheet.record(props);
  useImperativeHandle(ref, () => ({ present: () => undefined, dismiss: () => undefined }));
  return createElement(View, null, props.children);
}
jest.mock('@gorhom/bottom-sheet', () => ({
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
}));

const CONTENT = 'Inside';
const onOpen = jest.fn();
const noop = () => undefined;
const confirm = { label: 'Cancel it', onPress: noop };
/** Each sheet, and what it does at once when it is open: moves the focus, or runs onOpen. */
const SHEETS: [string, ReactElement][] = [
  [
    'ModalSheet',
    <ModalSheet key="m" visible testID="content" onDismiss={noop}>
      <SheetTitle title={CONTENT} />
    </ModalSheet>,
  ],
  [
    'ConfirmSheet',
    <ConfirmSheet
      key="c"
      visible
      testID="content"
      title={CONTENT}
      confirm={confirm}
      cancelLabel="Keep"
      onCancel={noop}
    />,
  ],
  [
    'MandatorySheet',
    <MandatorySheet key="n" visible testID="content" onOpen={onOpen}>
      <Text>{CONTENT}</Text>
    </MandatorySheet>,
  ],
];

const os = Platform.OS;
const paint = () => screen.getByTestId('content').props.nativeID as unknown;
const change = (index: number) => act(() => mockSheet.record.mock.lastCall?.[0].onChange?.(index));
/** The 250 ms timers that were started and neither ran nor were cleared (React has timers of its own). */
const waiting = new Set<unknown>();
function watchTimers() {
  waiting.clear();
  const set = globalThis.setTimeout;
  const clear = globalThis.clearTimeout;
  jest.spyOn(globalThis, 'setTimeout').mockImplementation((run: () => void, ms?: number) => {
    const id = set(() => {
      waiting.delete(id);
      run();
    }, ms);
    if (ms === 250) waiting.add(id);
    return id;
  });
  jest.spyOn(globalThis, 'clearTimeout').mockImplementation((id) => {
    waiting.delete(id);
    clear(id);
  });
}
const pass = (ms: number) => act(() => jest.advanceTimersByTime(ms));

describe.each(SHEETS)('%s: one more paint after it opens (Android)', (_name, sheet) => {
  let focus: jest.SpyInstance;
  const immediate = () => focus.mock.calls.length + onOpen.mock.calls.length;
  beforeEach(() => {
    jest.useFakeTimers();
    watchTimers();
    Platform.OS = 'android';
    onOpen.mockClear();
    focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(noop);
    focus.mockClear();
  });
  afterEach(() => {
    Platform.OS = os;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('has its host prop from the first draw', async () => {
    await renderWithI18n(sheet);
    expect(paint()).toBe('sheet-paint-0');
  });

  it('changes it once, 250 ms after it opened, without drawing the library sheet again', async () => {
    await renderWithI18n(sheet);
    await change(0);
    const draws = mockSheet.record.mock.calls.length;
    await pass(249);
    expect(paint()).toBe('sheet-paint-0');
    await pass(1);
    expect(paint()).toBe('sheet-paint-1');
    await pass(5000);
    expect(paint()).toBe('sheet-paint-1');
    expect(mockSheet.record.mock.calls.length).toBe(draws);
    expect(waiting.size).toBe(0);
  });

  it('closed before that: no change and no timer left', async () => {
    await renderWithI18n(sheet);
    await change(0);
    expect(waiting.size).toBe(1);
    await pass(100);
    await change(-1);
    expect(waiting.size).toBe(0);
    await pass(5000);
    expect(paint()).toBe('sheet-paint-0');
  });

  it('unmounted before that: no timer left', async () => {
    const view = await renderWithI18n(sheet);
    await change(0);
    expect(waiting.size).toBe(1);
    await pass(100);
    await view.unmount();
    expect(waiting.size).toBe(0);
  });

  it('two changes make one, 250 ms after the second', async () => {
    await renderWithI18n(sheet);
    await change(0);
    await pass(100);
    await change(0);
    await pass(249);
    expect(paint()).toBe('sheet-paint-0');
    await pass(1);
    expect(paint()).toBe('sheet-paint-1');
    await pass(5000);
    expect(paint()).toBe('sheet-paint-1');
  });

  it('starts no timer on iOS', async () => {
    Platform.OS = 'ios';
    await renderWithI18n(sheet);
    await change(0);
    expect(waiting.size).toBe(0);
    await pass(5000);
    expect(paint()).toBe('sheet-paint-0');
  });

  it('moves the focus, or runs onOpen, at once and only once', async () => {
    await renderWithI18n(sheet);
    await change(0);
    expect(immediate()).toBe(1);
    await pass(5000);
    expect(immediate()).toBe(1);
  });
});
