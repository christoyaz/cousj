// M16, the publish route and time (05 M16 and M18 on it since S0-100, S0-101; the S7-Route and S7-Time
// boards): the top bar "Offer a ride" with "1 of 3", the driver's route card, the day chips, the time fields
// of the direction, the usual drive, the field errors of draft.ts in 05's copy and Next, off until the step
// is complete and clean. Fed by props and the form state; the campuses are fictitious.
import { SafeAreaProvider } from 'react-native-safe-area-context';
import safeArea from 'react-native-safe-area-context/jest/mock';
import { fireEvent, screen } from '@testing-library/react-native';
import { useReducer } from 'react';
import type { CampusOption } from '../../../ui';
import { renderWithI18n } from '../../../test/render';
import type { PublishRules } from '../draft';
import { initialPublishForm, publishFormReducer, type PublishForm } from '../form';
import { PublishRouteScreen } from '../screens/PublishRouteScreen';

const RULES: PublishRules = {
  minLeadMinutes: 30,
  localTimeWindow: { start: '05:00', end: '22:59' },
  maxPromiseSpanHours: 3,
  publishHorizonDays: 7,
};
const NOW = new Date('2026-10-12T06:41:00Z'); // Mon 12 Oct 2026, 09:41 in Beirut (UTC+3)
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
  {
    id: 'id-CXB',
    code: 'CXB',
    short_name: 'CXB Old Port',
    name: 'Maritime Campus',
    aliases: [],
    address: 'Old Port, Quay 4',
    sort: 2,
  },
];
const PLACE = 'Zouk Mosbeh, main road';
const handlers = { onPressPlace: jest.fn(), onBack: jest.fn(), onNext: jest.fn() };

function Screen({
  initial,
  drive = 22 * 60,
  now = NOW,
}: {
  initial: PublishForm;
  drive?: number | null;
  now?: Date;
}) {
  const [form, dispatch] = useReducer(publishFormReducer, initial);
  return (
    <PublishRouteScreen
      form={form}
      dispatch={dispatch}
      campuses={CAMPUSES}
      now={now}
      rules={RULES}
      usualDurationS={drive ?? undefined}
      {...handlers}
    />
  );
}
const toCampus = (patch: Partial<PublishForm> = {}): PublishForm => ({
  ...initialPublishForm(NOW, 'id-CXA'),
  place: { label: PLACE, lat: 33.95, lng: 35.62 },
  ...patch,
});
const next = () => screen.getByRole('button', { name: 'Next' });
/** Picks a time on a field's native picker, as the phone answers it (a UTC instant). */
async function pick(name: string, testID: string, iso: string) {
  await fireEvent.press(screen.getByRole('button', { name }));
  await fireEvent(screen.getByTestId(`${testID}-picker`), 'change', {
    nativeEvent: { timestamp: Date.parse(iso), utcOffset: 180 },
  });
}

describe('PublishRouteScreen (M16)', () => {
  // With three-button navigation the system's buttons lie over the list's end (PR 1305).
  it('ends the campus list above the system bar', async () => {
    const metrics = safeArea.initialWindowMetrics;
    await renderWithI18n(
      <SafeAreaProvider initialMetrics={{ ...metrics, insets: { ...metrics.insets, bottom: 48 } }}>
        <Screen initial={toCampus()} />
      </SafeAreaProvider>,
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'To CXA North Hill. Change the campus' }),
    );
    let node = screen.getByTestId('publish-campus-list').parent;
    while (node !== null && node.type !== 'RCTScrollView') node = node.parent;
    const style = node?.props['contentContainerStyle'] as { paddingBottom?: number } | undefined;
    expect(style?.paddingBottom).toBe(48);
  });
  beforeEach(() => Object.values(handlers).forEach((handler) => handler.mockClear()));

  it('has the top bar: Back, the title "Offer a ride" and "1 of 3"', async () => {
    await renderWithI18n(<Screen initial={toCampus()} />);
    expect(screen.getByRole('header', { name: 'Offer a ride' })).toBeOnTheScreen();
    expect(screen.getByText('1 of 3')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(handlers.onBack).toHaveBeenCalledTimes(1);
  });

  it("shows the driver's route card and opens the point from it", async () => {
    await renderWithI18n(<Screen initial={toCampus()} />);
    expect(
      screen.getByRole('button', { name: `From ${PLACE}. Change the point` }),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: `From ${PLACE}. Change the point` }));
    expect(handlers.onPressPlace).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('button', { name: 'To CXA North Hill. Change the campus' }),
    ).toBeOnTheScreen();
  });

  it('offers today and the next 7 days, Today chosen, and moves to the day tapped', async () => {
    await renderWithI18n(<Screen initial={toCampus()} />);
    const days = screen
      .getAllByRole('radio')
      .map((chip) => chip.props.accessibilityLabel as string);
    expect(days).toEqual([
      'Today',
      'Tomorrow',
      'Wed 14 Oct',
      'Thu 15 Oct',
      'Fri 16 Oct',
      'Sat 17 Oct',
      'Sun 18 Oct',
      'Mon 19 Oct',
    ]);
    expect(screen.getByRole('radio', { name: 'Today' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Tomorrow' }));
    expect(screen.getByRole('radio', { name: 'Tomorrow' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Today' })).not.toBeChecked();
  });

  it('to the campus: "Leave at", "At <campus> by" and the usual drive', async () => {
    await renderWithI18n(<Screen initial={toCampus()} />);
    expect(screen.getByRole('button', { name: 'Leave at' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'At CXA North Hill by' })).toBeOnTheScreen();
    expect(screen.getByText('Usually 22 min at this hour')).toBeOnTheScreen();
  });

  it('from the campus: "Leave <campus> at" alone', async () => {
    await renderWithI18n(<Screen initial={toCampus({ direction: 'from_campus' })} />);
    expect(screen.getByRole('button', { name: 'Leave CXA North Hill at' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Leave at' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'At CXA North Hill by' })).toBeNull();
  });

  // S0-101: the weekly repeat is one weekday, the day chosen; the switch sits under the times.
  it('offers "Every week", off, once the campus is chosen, and says the day it repeats on', async () => {
    await renderWithI18n(<Screen initial={toCampus()} />);
    expect(screen.getByRole('switch', { name: 'Every week' })).not.toBeChecked();
    expect(screen.queryByText(/holidays are skipped/)).toBeNull();
    await fireEvent.press(screen.getByRole('switch', { name: 'Every week' }));
    expect(screen.getByRole('switch', { name: 'Every week' })).toBeChecked();
    expect(screen.getByText('Every Monday · holidays are skipped')).toBeOnTheScreen();
  });

  it('follows the day chosen: Tomorrow is a Tuesday', async () => {
    await renderWithI18n(<Screen initial={toCampus({ repeat: true })} />);
    expect(screen.getByText('Every Monday · holidays are skipped')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Tomorrow' }));
    expect(screen.getByText('Every Tuesday · holidays are skipped')).toBeOnTheScreen();
  });

  it('offers "Every week" for a trip from the campus as well, and turns it off again', async () => {
    await renderWithI18n(<Screen initial={toCampus({ direction: 'from_campus', repeat: true })} />);
    await fireEvent.press(screen.getByRole('switch', { name: 'Every week' }));
    expect(screen.getByRole('switch', { name: 'Every week' })).not.toBeChecked();
  });

  it('shows no usual drive before the route has one', async () => {
    await renderWithI18n(<Screen initial={toCampus()} drive={null} />);
    expect(screen.queryByText(/^Usually/)).toBeNull();
  });

  it('keeps Next off until the times are set, then goes on', async () => {
    await renderWithI18n(<Screen initial={toCampus({ day: '2026-10-13' })} />);
    expect(next()).toBeDisabled();
    await pick('Leave at', 'publish-leave-at', '2026-10-13T04:30:00Z'); // 07:30
    expect(next()).toBeDisabled();
    await pick('At CXA North Hill by', 'publish-arrive-by', '2026-10-13T04:55:00Z'); // 07:55
    expect(screen.getByRole('button', { name: 'Leave at' })).toHaveAccessibilityValue({
      text: '07:30',
    });
    expect(next()).toBeEnabled();
    await fireEvent.press(next());
    expect(handlers.onNext).toHaveBeenCalledTimes(1);
  });

  it('keeps Next off without a point', async () => {
    await renderWithI18n(
      <Screen
        initial={toCampus({ place: null, day: '2026-10-13', leaveAt: '07:30', arriveBy: '07:55' })}
      />,
    );
    expect(next()).toBeDisabled();
  });

  it('shows 05\'s min-lead error under "Leave at": 10:00 today at 09:41 (the M16 iPhone board)', async () => {
    await renderWithI18n(<Screen initial={toCampus({ leaveAt: '10:00', arriveBy: '10:30' })} />);
    expect(screen.getByText('Leave at least 30 min from now: 10:11 or later')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Leave at' })).toHaveProp(
      'accessibilityHint',
      'Leave at least 30 min from now: 10:11 or later',
    );
    expect(next()).toBeDisabled();
  });

  it("shows 05's promise error under the arrival: 07:30, by 07:40, 22 min (05 M18 Accept)", async () => {
    await renderWithI18n(
      <Screen initial={toCampus({ day: '2026-10-13', leaveAt: '07:30', arriveBy: '07:40' })} />,
    );
    expect(screen.getByText('With 22 min of driving: 07:52 or later')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'At CXA North Hill by' })).toHaveProp(
      'accessibilityHint',
      'With 22 min of driving: 07:52 or later',
    );
    expect(next()).toBeDisabled();
  });

  // Review (cloud lane, Tue 8 Dec 2026): with the keyboard up after a search, a tap on a campus row picks it.
  // React Native's default ("never") spends the first tap on closing the keyboard; RNTL has no keyboard, so
  // the prop itself is checked.
  it('lets one tap pick a campus while the search keyboard is up', async () => {
    await renderWithI18n(<Screen initial={toCampus()} />);
    await fireEvent.press(
      screen.getByRole('button', { name: 'To CXA North Hill. Change the campus' }),
    );
    expect(screen.getByTestId('publish-campus-scroll')).toHaveProp(
      'keyboardShouldPersistTaps',
      'handled',
    );
  });

  // Review (cloud lane, Tue 8 Dec 2026): before the route has a usual drive, an arrival before the departure
  // keeps Next off but shows no "With 0 min of driving" sentence.
  it('shows no promise sentence before the route has a usual drive, and keeps Next off', async () => {
    await renderWithI18n(
      <Screen
        initial={toCampus({ day: '2026-10-13', leaveAt: '07:30', arriveBy: '07:20' })}
        drive={null}
      />,
    );
    expect(screen.queryByText(/min of driving/)).toBeNull();
    expect(next()).toBeDisabled();
  });

  it('opens the campus list from the campus row; a new campus comes back with the times cleared', async () => {
    await renderWithI18n(
      <Screen initial={toCampus({ day: '2026-10-13', leaveAt: '07:30', arriveBy: '07:55' })} />,
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'To CXA North Hill. Change the campus' }),
    );
    await fireEvent.press(screen.getByRole('radio', { name: 'CXB Old Port, Old Port, Quay 4' }));
    expect(
      screen.getByRole('button', { name: 'To CXB Old Port. Change the campus' }),
    ).toBeOnTheScreen();
    expect(screen.queryByDisplayValue('07:30')).toBeNull();
    expect(screen.queryByDisplayValue('07:55')).toBeNull();
    expect(next()).toBeDisabled();
  });

  // As "Where to?" (run 52202681251): a scroll view React keeps carries the list's scroll position to the form.
  it('gives the form a scroll view of its own after a campus is picked', async () => {
    const scrollOf = (element: ReturnType<typeof screen.getByTestId>) => {
      let node = element.parent;
      while (node !== null && node.type !== 'RCTScrollView') node = node.parent;
      if (node === null) throw new Error('not in a scroll view');
      return node;
    };
    await renderWithI18n(<Screen initial={toCampus()} />);
    await fireEvent.press(
      screen.getByRole('button', { name: 'To CXA North Hill. Change the campus' }),
    );
    const list = scrollOf(screen.getByTestId('publish-campus-list'));
    await fireEvent.press(screen.getByRole('radio', { name: 'CXB Old Port, Old Port, Quay 4' }));
    // A boolean: a failing toBe on two instances is too large for Jest to print.
    expect(scrollOf(screen.getByTestId('publish-route')) === list).toBe(false);
  });

  // 05 M16: with no campus yet the route card is there, its campus row empty, and it opens the list; the
  // time fields, whose labels name the campus, wait for it. The demo taps the route card.
  it('shows the route card with an empty campus row when no campus is chosen yet', async () => {
    await renderWithI18n(<Screen initial={{ ...toCampus(), campusId: null }} />);
    expect(screen.queryByTestId('publish-campus-list')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Leave at' })).toBeNull();
    expect(next()).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'To · campus' }));
    expect(screen.getByTestId('publish-campus-list')).toHaveProp('accessibilityRole', 'radiogroup');
    await fireEvent.press(
      screen.getByRole('radio', { name: 'CXA North Hill, North Hill, Rue des Pins' }),
    );
    expect(
      screen.getByRole('button', { name: 'To CXA North Hill. Change the campus' }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Leave at' })).toBeOnTheScreen();
  });

  it('goes back from the campus list with no campus to the empty route card, not out', async () => {
    await renderWithI18n(<Screen initial={{ ...toCampus(), campusId: null }} />);
    await fireEvent.press(screen.getByRole('button', { name: 'To · campus' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(handlers.onBack).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'To · campus' })).toBeOnTheScreen();
  });

  // The S7-Route and S7-Time boards: the usual drive sits under the arrival promise, so only to a campus,
  // and the error frames draw no drive line while a time is in error.
  it('shows no usual drive from the campus', async () => {
    await renderWithI18n(<Screen initial={toCampus({ direction: 'from_campus' })} />);
    expect(screen.queryByText(/^Usually/)).toBeNull();
  });

  it('hides the usual drive while a time field is in error', async () => {
    await renderWithI18n(
      <Screen initial={toCampus({ day: '2026-10-13', leaveAt: '07:30', arriveBy: '07:40' })} />,
    );
    expect(screen.getByText('With 22 min of driving: 07:52 or later')).toBeOnTheScreen();
    expect(screen.queryByText(/^Usually/)).toBeNull();
  });

  // Every fault that keeps Next off says why under its field (the Android run of 24 Dec 2026: "at CST by"
  // 13:30 after 07:47 left Next grey with no reason). So the drive line goes too, as with any time in error.
  it('says why for a span over 3 h: by 10:45 after 07:30, and names the last time it takes', async () => {
    await renderWithI18n(
      <Screen initial={toCampus({ day: '2026-10-13', leaveAt: '07:30', arriveBy: '10:45' })} />,
    );
    expect(screen.getByText('At most 3 h after you leave: 10:30 or earlier')).toBeOnTheScreen();
    expect(screen.queryByText(/^Usually/)).toBeNull();
    expect(next()).toBeDisabled();
  });

  it.each([
    ['the departure', { direction: 'from_campus' as const, leaveAt: '23:00' }],
    ['the arrival', { leaveAt: '22:00', arriveBy: '23:10' }],
  ])('says the hours when %s is outside them', async (_field, times) => {
    await renderWithI18n(<Screen initial={toCampus({ day: '2026-10-13', ...times })} />);
    expect(screen.getByText('Choose a time from 05:00 to 22:59.')).toBeOnTheScreen();
    expect(next()).toBeDisabled();
  });

  it('says the arrival is too early for one before the departure with no usual drive yet', async () => {
    await renderWithI18n(
      <Screen
        initial={toCampus({ day: '2026-10-13', leaveAt: '07:30', arriveBy: '07:20' })}
        drive={null}
      />,
    );
    expect(
      screen.getByText('Your latest arrival is too early for this drive. Choose a later time.'),
    ).toBeOnTheScreen();
  });

  // trip.publish_horizon is 7 days of 24 h from now (03 §4.2 step 6): the last chip takes times up to now's.
  it('says how far ahead for a departure past the horizon on the last day', async () => {
    await renderWithI18n(
      <Screen initial={toCampus({ day: '2026-10-19', leaveAt: '10:00', arriveBy: '10:45' })} />,
    );
    expect(screen.getByText('Up to 7 days ahead: 09:41 or earlier')).toBeOnTheScreen();
    expect(next()).toBeDisabled();
  });

  it('takes a weekly time on the last day: the horizon does not refuse a series', async () => {
    await renderWithI18n(
      <Screen
        initial={toCampus({ day: '2026-10-19', leaveAt: '10:00', arriveBy: '10:45', repeat: true })}
      />,
    );
    expect(screen.queryByText(/days ahead/)).toBeNull();
    expect(next()).toBeEnabled();
  });

  // At 03:00 no time the last chip offers is inside the horizon, so no "or earlier" time is named.
  it('gives the general sentence when the last day has no time left', async () => {
    const early = new Date('2026-10-12T00:00:00Z');
    await renderWithI18n(
      <Screen
        initial={toCampus({ day: '2026-10-19', direction: 'from_campus', leaveAt: '08:00' })}
        now={early}
      />,
    );
    expect(screen.getByText('Trips can be published up to 7 days ahead.')).toBeOnTheScreen();
    expect(screen.queryByText(/or earlier/)).toBeNull();
  });
});

// The picker opens at a time the form takes: inside the local window and past the minimum lead.
describe('PublishRouteScreen: where the time picker opens', () => {
  const at = (time: string) => new Date(`2026-10-12T${time}:00+03:00`);

  it.each([
    ['04:00', '2026-10-12', '05:00'],
    ['12:00', '2026-10-12', '12:35'],
    ['22:20', '2026-10-12', '22:55'],
    ['22:40', '2026-10-12', '05:00'],
    ['12:00', '2026-10-19', '12:00'],
    ['23:30', '2026-10-13', '05:00'],
    ['12:00', '2026-10-14', '12:35'],
    ['23:30', '2026-10-12', '05:00'],
  ])('at %s, for %s, at %s', async (now, day, time) => {
    await renderWithI18n(<Screen initial={toCampus({ day })} now={at(now)} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Leave at' }));
    const props = screen.getByTestId('publish-leave-at-picker').props as {
      date?: number;
      value?: Date;
    };
    expect(props.value?.getTime() ?? props.date).toBe(
      new Date(`${day}T${time}:00+03:00`).getTime(),
    );
  });
});
