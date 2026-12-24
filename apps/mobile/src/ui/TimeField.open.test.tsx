// TimeField while its picker is open: the library's Android picker calls the native dialog again, which resets
// the dial the member is turning, whenever the value or a callback it was given changes. The picker is faked
// here to read what it is given.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Platform } from 'react-native';
import { renderWithI18n } from '../test/render';
import { TimeField } from './TimeField';

const mockGiven: Record<string, unknown>[] = [];
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockGiven.push(props);
    return null;
  },
}));

const START = new Date('2026-10-12T04:30:00Z'); // 07:30 in Beirut
const LEAVE = 'Leave at';

describe('TimeField with its Android picker open', () => {
  afterEach(() => jest.restoreAllMocks());

  it('gives it the same start and callbacks while the page’s clock moves', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    let tick: () => void = jest.fn();
    function Ticking() {
      const [start, setStart] = useState(START);
      tick = () => setStart(new Date(START.getTime() + 30_000));
      return (
        <TimeField label={LEAVE} value={null} pickerStart={start} onChange={() => undefined} />
      );
    }
    await renderWithI18n(<Ticking />);
    await fireEvent.press(screen.getByRole('button', { name: LEAVE }));
    const before = mockGiven.at(-1);
    const renders = mockGiven.length;
    await act(() => tick());
    expect(mockGiven.length).toBeGreaterThan(renders);
    const after = mockGiven.at(-1);
    for (const name of ['value', 'onValueChange', 'onDismiss']) {
      expect(after?.[name]).toBe(before?.[name]);
    }
  });
});
