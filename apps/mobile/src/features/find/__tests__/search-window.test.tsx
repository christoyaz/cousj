// M22's times and the local window (03 DL-6, 05:00–22:59 Beirut): search_trips refuses a time outside it, so the
// screen says so and keeps Search off, the picker starts at a time it takes, and a form with no time left today
// starts tomorrow. Run 51848956873 found it at 23:50. The campus and the point are fictitious.
import { fireEvent, screen } from '@testing-library/react-native';
import { useReducer } from 'react';
import type { CampusOption } from '../../../ui';
import { renderWithI18n } from '../../../test/render';
import { findFormReducer, initialFindForm, type FindForm } from '../form';
import { searchPickerStart, searchableDay } from '../search-window';
import { WhereToScreen } from '../screens/WhereToScreen';

const CAMPUSES: CampusOption[] = [
  {
    id: 'id-CXA',
    code: 'CXA',
    short_name: 'CXA North Hill',
    name: 'Health Sciences Campus',
    aliases: [],
    address: 'North Hill, Rue des Pins',
    sort: 1,
  },
];
const PLACE = { label: 'Zouk Mosbeh, main road', lat: 33.96512, lng: 35.61234 };
/** A Beirut time on Mon 12 Oct 2026 (UTC+3). */
const at = (time: string) => new Date(`2026-10-12T${time}:00+03:00`);

function Screen({ now, initial }: { now: Date; initial?: FindForm }) {
  const [form, dispatch] = useReducer(
    findFormReducer,
    initial ?? initialFindForm(now, 'id-CXA', PLACE),
  );
  return (
    <WhereToScreen
      form={form}
      dispatch={dispatch}
      campuses={CAMPUSES}
      now={now}
      onPressPlace={jest.fn()}
      onSearch={jest.fn()}
    />
  );
}
const field = () => screen.getByRole('button', { name: /^(Arrive at|Leave) CXA North Hill/ });
const search = () => screen.getByRole('button', { name: 'Search' });
async function openPicker(): Promise<number> {
  await fireEvent.press(field());
  const props = screen.getByTestId('find.time-picker').props as { date?: number; value?: Date };
  return props.value?.getTime() ?? props.date ?? 0;
}
const take = (timestamp: number) =>
  fireEvent(screen.getByTestId('find.time-picker'), 'change', {
    nativeEvent: { timestamp, utcOffset: 180 },
  });

describe('M22 and the local time window', () => {
  it.each([
    ['04:30', '2026-10-12', '05:00'],
    ['12:00', '2026-10-12', '12:05'],
    ['22:50', '2026-10-12', '22:55'],
    ['22:56', '2026-10-12', '22:59'],
    ['23:30', '2026-10-13', '05:00'],
    ['23:58', '2026-10-13', '05:00'],
  ])('at %s the time the picker shows can be searched (%s %s)', async (now, day, time) => {
    expect(searchableDay(at(now))).toBe(day);
    await renderWithI18n(<Screen now={at(now)} />);
    const start = await openPicker();
    expect(start).toBe(new Date(`${day}T${time}:00+03:00`).getTime());
    await take(start);
    expect(screen.queryByText(/^Choose a time from|That time has passed/)).toBeNull();
    expect(search()).toBeEnabled();
  });

  it.each(['04:59', '23:00', '23:30'])(
    'says a chosen %s is outside the window, and keeps Search off',
    async (time) => {
      const initial = {
        ...initialFindForm(at('12:00'), 'id-CXA', PLACE),
        day: '2026-10-13',
        time,
      };
      await renderWithI18n(<Screen now={at('12:00')} initial={initial} />);
      expect(screen.getByText('Choose a time from 05:00 to 22:59.')).toBeOnTheScreen();
      expect(search()).toBeDisabled();
    },
  );

  it('starts the picker inside the window on a later day too', () => {
    expect(searchPickerStart('2026-10-14', at('23:30')).getTime()).toBe(
      new Date('2026-10-14T05:00:00+03:00').getTime(),
    );
  });

  it('starts the picker no later than the horizon on its last day', () => {
    expect(searchPickerStart('2026-10-19', at('12:00')).getTime()).toBe(
      new Date('2026-10-19T12:00:00+03:00').getTime(),
    );
  });
});
