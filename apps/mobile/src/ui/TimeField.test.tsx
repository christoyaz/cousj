// TimeField (07 §5.2: a read-only AppTextField and the phone's own time picker; 05 M16): a button named by its
// label that shows the time, opens the native picker set to Asia/Beirut in 24 hours, and answers with the
// picked time as "HH:MM" in Beirut; an error is shown under it and read as its hint.
import { tokens } from '@cousj/design-tokens';
import { icons } from '@cousj/design-tokens/icons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Platform } from 'react-native';
import { renderWithI18n } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { TimeField } from './TimeField';

const START = new Date('2026-10-12T04:30:00Z'); // 07:30 in Beirut
const LEAVE = 'Leave at';
const ARRIVE = 'At CXA North Hill by';
const field = () => screen.getByRole('button', { name: LEAVE });
const picker = () => screen.queryByTestId('time-field-picker');
const openPicker = () => screen.getByTestId('time-field-picker');
/** The character MaterialCommunityIcons draws for an icon of the semantic map. */
const glyph = (name: keyof typeof icons) =>
  String.fromCodePoint(
    (MaterialCommunityIcons.glyphMap as Record<string, number>)[icons[name].mdi ?? ''] ?? 0,
  );
const endIcon = () =>
  screen.getByTestId('time-field-face-end-icon', { includeHiddenElements: true });

describe('TimeField (07 §5.2)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is a 48 dp button named by its label, showing the time', async () => {
    await renderWithI18n(
      <TimeField label={LEAVE} value="07:30" pickerStart={START} onChange={jest.fn()} />,
    );
    expect(field()).toBeOnTheScreen();
    expect(field()).toHaveAccessibilityValue({ text: '07:30' });
    expect(screen.getByDisplayValue('07:30')).toBeOnTheScreen();
    expectTouchTarget(field());
  });

  // The device run of B28 (M16's swap): the field was emptied on screen, but Android kept the time it had
  // read ("Leave CXA North Hill at, 08:30"), since an undefined accessibilityValue leaves the old one in
  // place. An empty field gives a defined, empty value, so the old time is replaced.
  it('exposes no stale time once its value is cleared (the swap), with a defined empty value', async () => {
    let clear: () => void = jest.fn();
    function Cleared() {
      const [value, setValue] = useState<string | null>('08:30');
      clear = () => setValue(null);
      return <TimeField label={LEAVE} value={value} pickerStart={START} onChange={jest.fn()} />;
    }
    await renderWithI18n(<Cleared />);
    expect(field()).toHaveAccessibilityValue({ text: '08:30' });
    await act(() => clear());
    expect(screen.queryByDisplayValue('08:30')).toBeNull();
    expect(field()).toHaveProp('accessibilityValue', { text: '' });
  });

  it('gives a defined, empty value while no time is chosen yet', async () => {
    await renderWithI18n(
      <TimeField label={LEAVE} value={null} pickerStart={START} onChange={jest.fn()} />,
    );
    expect(field()).toHaveProp('accessibilityValue', { text: '' });
  });

  it('opens the picker only when pressed, in time mode, in Beirut, at the start given', async () => {
    await renderWithI18n(
      <TimeField label={LEAVE} value={null} pickerStart={START} onChange={jest.fn()} />,
    );
    expect(picker()).toBeNull();
    await fireEvent.press(field());
    expect(picker()).toHaveProp('mode', 'time');
    expect(picker()).toHaveProp('timeZoneName', 'Asia/Beirut');
    expect(picker()).toHaveProp('date', START.getTime());
  });

  // 07 §5.2: 24-hour HH:mm. In datetimepicker 9.1.0 `is24Hour` is read on Android only; the iOS wheels
  // follow `locale`, so a phone set to 12 hours would show AM and PM without en-GB (ADR 0012).
  it('asks the iPhone wheels for 24 hours through the en-GB locale', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithI18n(
      <TimeField label={LEAVE} value={null} pickerStart={START} onChange={jest.fn()} />,
    );
    await fireEvent.press(field());
    expect(picker()).toHaveProp('locale', 'en-GB');
  });

  it('asks the Android dialog for 24 hours through is24Hour, with no locale', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(
      <TimeField label={LEAVE} value={null} pickerStart={START} onChange={jest.fn()} />,
    );
    await fireEvent.press(field());
    expect(picker()).toHaveProp('is24Hour', true);
    expect(picker()).toHaveProp('locale', undefined);
  });

  // Review (cloud lane, Tue 8 Dec 2026): the iOS wheels send a time only when they turn, so an empty field
  // takes the start they show when they close unturned; a turned time is not sent again.
  it('on iOS takes the time the wheels show when they close unturned', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const onChange = jest.fn();
    await renderWithI18n(
      <TimeField label={LEAVE} value={null} pickerStart={START} onChange={onChange} />,
    );
    await fireEvent.press(field());
    await fireEvent.press(field());
    expect(picker()).toBeNull();
    expect(onChange.mock.calls).toEqual([['07:30']]);
  });

  it('on iOS sends a turned time once, and nothing on closing over the time the field holds', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const onChange = jest.fn();
    function Held() {
      const [value, setValue] = useState<string | null>(null);
      return (
        <TimeField
          label={LEAVE}
          value={value}
          pickerStart={START}
          onChange={(time) => {
            onChange(time);
            setValue(time);
          }}
        />
      );
    }
    await renderWithI18n(<Held />);
    await fireEvent.press(field());
    const picked = Date.parse('2026-10-12T05:05:00Z'); // 08:05 in Beirut
    await fireEvent(openPicker(), 'change', { nativeEvent: { timestamp: picked, utcOffset: 180 } });
    await fireEvent.press(field());
    expect(onChange.mock.calls).toEqual([['08:05']]);
  });

  // Review round 2 (cloud lane, Tue 8 Dec 2026): a field that holds a time keeps it when the wheels close
  // unturned, whatever they opened at; and an empty field takes the start the wheels show at closing.
  it('on iOS keeps the time the field holds when the wheels close unturned', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const onChange = jest.fn();
    await renderWithI18n(
      <TimeField label={LEAVE} value="08:05" pickerStart={START} onChange={onChange} />,
    );
    await fireEvent.press(field());
    await fireEvent.press(field());
    expect(onChange).not.toHaveBeenCalled();
  });

  it('on iOS takes the start the wheels show at closing, if it changed while they were open', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const onChange = jest.fn();
    const later = new Date('2026-10-12T04:45:00Z'); // 07:45 in Beirut
    let moveStart: (start: Date) => void = () => undefined;
    function Moving() {
      const [start, setStart] = useState(START);
      moveStart = setStart;
      return <TimeField label={LEAVE} value={null} pickerStart={start} onChange={onChange} />;
    }
    await renderWithI18n(<Moving />);
    await fireEvent.press(field());
    await act(() => moveStart(later));
    expect(openPicker()).toHaveProp('date', later.getTime());
    await fireEvent.press(field());
    expect(onChange.mock.calls).toEqual([['07:45']]);
  });

  it('on Android sends nothing when the dialog is dismissed', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const onChange = jest.fn();
    await renderWithI18n(
      <TimeField label={LEAVE} value={null} pickerStart={START} onChange={onChange} />,
    );
    await fireEvent.press(field());
    await fireEvent(openPicker(), 'dismiss');
    expect(picker()).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('answers with the picked time as HH:MM in Beirut', async () => {
    const onChange = jest.fn();
    await renderWithI18n(
      <TimeField label={LEAVE} value={null} pickerStart={START} onChange={onChange} />,
    );
    await fireEvent.press(field());
    const picked = Date.parse('2026-10-12T05:05:00Z'); // 08:05 in Beirut
    await fireEvent(openPicker(), 'change', { nativeEvent: { timestamp: picked, utcOffset: 180 } });
    expect(onChange).toHaveBeenCalledWith('08:05');
  });

  it('shows its error under it and reads it as the hint', async () => {
    const error = 'With 22 min of driving: 07:52 or later';
    await renderWithI18n(
      <TimeField
        label={ARRIVE}
        value="07:40"
        pickerStart={START}
        error={error}
        onChange={jest.fn()}
      />,
    );
    expect(screen.getByText(error)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: ARRIVE })).toHaveProp('accessibilityHint', error);
  });

  // The S7-Time error frames: the red error mark sits inside the field, at its end, in place of the clock,
  // and the message under it has no second mark.
  it('draws the clock at its end while in no error', async () => {
    await renderWithI18n(
      <TimeField label={ARRIVE} value="07:40" pickerStart={START} onChange={jest.fn()} />,
    );
    expect(endIcon()).toHaveTextContent(glyph('time'));
  });

  it('draws the red error mark in place of the clock while in error, once', async () => {
    await renderWithI18n(
      <TimeField
        label={ARRIVE}
        value="07:40"
        pickerStart={START}
        error="With 22 min of driving: 07:52 or later"
        onChange={jest.fn()}
      />,
    );
    expect(endIcon()).toHaveTextContent(glyph('status.error'));
    expect(endIcon()).toHaveStyle({ color: tokens.color.sys.error });
    expect(
      screen.queryByTestId('time-field-face-error-icon', { includeHiddenElements: true }),
    ).toBeNull();
  });

  // Android's dialog is opened again (and its dial reset) whenever the picker's value or callbacks change.
  it('gives an open picker the same start and callbacks while the page’s clock moves', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const view = (start: Date) => (
      <TimeField label={LEAVE} value={null} pickerStart={start} onChange={() => undefined} />
    );
    const shown = await renderWithI18n(view(START));
    await fireEvent.press(field());
    const before = { ...openPicker().props };
    await shown.rerender(view(new Date(START.getTime() + 30_000)));
    const after = openPicker().props;
    for (const name of Object.keys(before)) {
      expect([name, after[name]]).toEqual([name, before[name]]);
    }
  });
});
