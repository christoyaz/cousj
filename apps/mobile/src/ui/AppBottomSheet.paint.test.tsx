// AppBottomSheet's one more paint (the workaround of SheetContent, for the map screens' sheet): on Android the grabber
// changes one host prop 250 ms after the library reports a height, so a sheet that went back to an older place is drawn
// at its own again. Neither the sheet, its peek nor its list is drawn again.
import BottomSheet from '@gorhom/bottom-sheet';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform, Text } from 'react-native';
import { renderWithI18n } from '../test/render';
import { AppBottomSheet, SheetFlatList } from './AppBottomSheet';

// Test content, not app copy
const PEEK = 'Near Kaslik';
const BAR = 'Confirm this point';
const RECENT = 'Recent';

const os = Platform.OS;
const draw = jest.spyOn(BottomSheet.prototype, 'render');
const peekDrawn = jest.fn();
const rowDrawn = jest.fn();

function Peek() {
  peekDrawn();
  return <Text>{PEEK}</Text>;
}
function Row() {
  rowDrawn();
  return <Text>{RECENT}</Text>;
}
const sheet = (
  <AppBottomSheet peek={<Peek />} bar={<Text>{BAR}</Text>} scrolls={false}>
    <SheetFlatList data={['one']} renderItem={() => <Row />} />
  </AppBottomSheet>
);

const paint = () => screen.getByTestId('app-bottom-sheet-grabber').props.nativeID as unknown;
const change = (index: number) =>
  act(() => {
    const last = draw.mock.contexts.at(-1) as { props: { onChange: (index: number) => void } };
    last.props.onChange(index);
  });
const pass = (ms: number) => act(() => jest.advanceTimersByTime(ms));
/** The 250 ms timers that were started and neither ran nor were cleared. */
const waiting = new Set<unknown>();

describe('AppBottomSheet: one more paint after each height (Android)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    Platform.OS = 'android';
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
    draw.mockClear();
  });
  afterEach(() => {
    Platform.OS = os;
    jest.mocked(globalThis.setTimeout).mockRestore();
    jest.mocked(globalThis.clearTimeout).mockRestore();
    jest.useRealTimers();
  });

  it('has its host prop from the first draw', async () => {
    await renderWithI18n(sheet);
    expect(paint()).toBe('sheet-paint-0');
  });

  it('changes it once, 250 ms after it opened', async () => {
    await renderWithI18n(sheet);
    await change(0);
    await pass(249);
    expect(paint()).toBe('sheet-paint-0');
    await pass(1);
    expect(paint()).toBe('sheet-paint-1');
    await pass(5000);
    expect(paint()).toBe('sheet-paint-1');
  });

  it('draws neither the sheet, the peek nor a row of its list again', async () => {
    await renderWithI18n(sheet);
    await change(0);
    const before = [draw, peekDrawn, rowDrawn].map((drawn) => drawn.mock.calls.length);
    expect(Math.min(...before)).toBeGreaterThan(0);
    await pass(5000);
    expect(paint()).toBe('sheet-paint-1');
    expect([draw, peekDrawn, rowDrawn].map((drawn) => drawn.mock.calls.length)).toEqual(before);
  });

  it('does it again after each step: half, full, and back to the peek', async () => {
    await renderWithI18n(sheet);
    await change(0);
    await pass(250);
    for (const [step, next] of [1, 2, 0].entries()) {
      await fireEvent.press(screen.getByTestId('app-bottom-sheet-handle'));
      await change(next);
      await pass(249);
      expect(paint()).toBe(`sheet-paint-${String(step + 1)}`);
      await pass(1);
      expect(paint()).toBe(`sheet-paint-${String(step + 2)}`);
    }
  });

  it('two heights close together make one, 250 ms after the second', async () => {
    await renderWithI18n(sheet);
    await change(0);
    await pass(100);
    await change(1);
    expect(waiting.size).toBe(1);
    await pass(249);
    expect(paint()).toBe('sheet-paint-0');
    await pass(5000);
    expect(paint()).toBe('sheet-paint-1');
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
    await view.unmount();
    expect(waiting.size).toBe(0);
  });

  it('a new sheet by its key (a screen reader opens it at full) leaves no timer of the old one', async () => {
    let answer: (on: boolean) => void = () => undefined;
    const reader = new Promise<boolean>((resolve) => {
      answer = resolve;
    });
    // The sheet asks, and so does its own useScreenReader.
    jest
      .mocked(AccessibilityInfo.isScreenReaderEnabled)
      .mockReturnValueOnce(reader)
      .mockReturnValueOnce(reader);
    await renderWithI18n(sheet);
    await change(0);
    expect(waiting.size).toBe(1);
    await act(async () => {
      answer(true);
      await Promise.resolve();
    });
    expect(waiting.size).toBe(0);
    await pass(5000);
    expect(paint()).toBe('sheet-paint-0');
    await change(2);
    await pass(250);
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

  it('tells the screen its height at once, and only once', async () => {
    const onIndexChange = jest.fn();
    await renderWithI18n(
      <AppBottomSheet peek={<Peek />} bar={<Text>{BAR}</Text>} onIndexChange={onIndexChange} />,
    );
    onIndexChange.mockClear();
    await change(1);
    expect(onIndexChange).toHaveBeenCalledTimes(1);
    await pass(5000);
    expect(onIndexChange).toHaveBeenCalledTimes(1);
  });
});
