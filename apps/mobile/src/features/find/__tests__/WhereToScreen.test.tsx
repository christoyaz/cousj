// M22, "Where to?" (05 M22, S0-68, S0-90; the S6-WhereTo and S3-Forms boards): the campus step (the
// CampusPicker, no bar) until a campus is chosen, then on the same page the trip step: the passenger's
// route card, the day chips (today and the 7 days after it), the time of the direction ("Arrive at
// {{campus}} by" or "Leave {{campus}} at") and Search, off until campus, point, day and time are set. Fed by
// props and the form state; the campuses, the point and the clock are fictitious.
import { SafeAreaProvider } from 'react-native-safe-area-context';
import safeArea from 'react-native-safe-area-context/jest/mock';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { useReducer } from 'react';
import type { CampusOption } from '../../../ui';
import { renderWithI18n } from '../../../test/render';
import { findFormReducer, initialFindForm, type FindForm } from '../form';
import { WhereToScreen } from '../screens/WhereToScreen';

const NOW = new Date('2026-10-12T03:41:00Z'); // Mon 12 Oct 2026, 06:41 in Beirut (UTC+3), before the times picked
const CAMPUSES: CampusOption[] = [
  {
    id: 'id-CXB',
    code: 'CXB',
    short_name: 'CXB Old Port',
    name: 'Maritime Campus',
    aliases: [],
    address: 'Old Port, Quay 4',
    sort: 2,
  },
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
// The point M17 handed back (lib/pin-result.ts): its label and where it is.
const PLACE = { label: 'Zouk Mosbeh, main road', lat: 33.96512, lng: 35.61234 };
const handlers = { onPressPlace: jest.fn(), onSearch: jest.fn() };

function Screen({ initial }: { initial: FindForm }) {
  const [form, dispatch] = useReducer(findFormReducer, initial);
  return (
    <WhereToScreen
      form={form}
      dispatch={dispatch}
      campuses={CAMPUSES}
      recentCampusIds={['id-CXB']}
      now={NOW}
      {...handlers}
    />
  );
}
const ready = (patch: Partial<FindForm> = {}): FindForm => ({
  ...initialFindForm(NOW, 'id-CXA', PLACE),
  ...patch,
});
const search = () => screen.getByRole('button', { name: 'Search' });
/** Picks a time on the field's native picker, as the phone answers it (a UTC instant). */
async function pick(name: string, iso: string) {
  await fireEvent.press(screen.getByRole('button', { name }));
  await fireEvent(screen.getByTestId('find.time-picker'), 'change', {
    nativeEvent: { timestamp: Date.parse(iso), utcOffset: 180 },
  });
}

/** The scroll view an element sits in. */
function scrollOf(element: ReturnType<typeof screen.getByTestId>) {
  let node = element.parent;
  while (node !== null && node.type !== 'RCTScrollView') node = node.parent;
  if (node === null) throw new Error('not in a scroll view');
  return node;
}

describe('WhereToScreen (M22)', () => {
  // With three-button navigation the system's buttons lie over the list's end (PR 1305).
  it('ends the campus list above the system bar', async () => {
    const metrics = safeArea.initialWindowMetrics;
    await renderWithI18n(
      <SafeAreaProvider initialMetrics={{ ...metrics, insets: { ...metrics.insets, bottom: 48 } }}>
        <Screen initial={initialFindForm(NOW)} />
      </SafeAreaProvider>,
    );
    let node = screen.getByTestId('find.campus.CXA').parent;
    while (node !== null && node.type !== 'RCTScrollView') node = node.parent;
    const style = node?.props['contentContainerStyle'] as { paddingBottom?: number } | undefined;
    expect(style?.paddingBottom).toBe(48);
  });
  beforeEach(() => Object.values(handlers).forEach((handler) => handler.mockClear()));

  it('opens on the campus step with no campus: the search, Recent and All campuses, no Search', async () => {
    await renderWithI18n(<Screen initial={initialFindForm(NOW)} />);
    expect(screen.getByRole('search', { name: 'Search a campus' })).toBeOnTheScreen();
    expect(
      screen.getByRole('radio', { name: 'CXB Old Port, Old Port, Quay 4, recent' }),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('find.campus.CXA')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Search' })).toBeNull();
  });

  it('moves the same page on to the trip step with the campus chosen', async () => {
    await renderWithI18n(<Screen initial={initialFindForm(NOW, null, PLACE)} />);
    await fireEvent.press(
      screen.getByRole('radio', { name: 'CXA North Hill, North Hill, Rue des Pins' }),
    );
    expect(screen.queryByRole('search')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'To CXA North Hill. Change the campus' }),
    ).toBeOnTheScreen();
  });

  // React keeps a native scroll view that stays at one place in the tree, with where it was scrolled to: the
  // list, scrolled to reach a campus, would open the form with its route card above the top (run 52202681251).
  it('gives the trip step a scroll view of its own, so it opens at the top', async () => {
    await renderWithI18n(<Screen initial={initialFindForm(NOW, null, PLACE)} />);
    const list = scrollOf(screen.getByTestId('find.campus.CXA'));
    await fireEvent.press(screen.getByTestId('find.campus.CXA'));
    // A boolean: a failing toBe on two instances is too large for Jest to print.
    expect(scrollOf(screen.getByTestId('find.route')) === list).toBe(false);
  });

  it('shows the campus step for a campus no longer in the active rows', async () => {
    await renderWithI18n(<Screen initial={ready({ campusId: 'id-closed' })} />);
    expect(screen.getByRole('search', { name: 'Search a campus' })).toBeOnTheScreen();
  });

  it("to the campus: the passenger's route card, then the time to arrive by", async () => {
    await renderWithI18n(<Screen initial={ready()} />);
    await fireEvent.press(
      screen.getByRole('button', { name: `From ${PLACE.label}. Change the pickup point` }),
    );
    expect(handlers.onPressPlace).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Arrive at CXA North Hill by' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Leave CXA North Hill at' })).toBeNull();
  });

  it('offers today and the 7 days after it as one radio group, today chosen', async () => {
    await renderWithI18n(<Screen initial={ready()} />);
    const days = within(screen.getByTestId('find.day-group')).getAllByRole('radio');
    expect(days.map((day) => day.props.accessibilityLabel as string)).toEqual([
      'Today',
      'Tomorrow',
      'Wed 14 Oct',
      'Thu 15 Oct',
      'Fri 16 Oct',
      'Sat 17 Oct',
      'Sun 18 Oct',
      'Mon 19 Oct',
    ]);
    expect(screen.getByRole('radio', { name: 'Today', checked: true })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Thu 15 Oct' }));
    expect(screen.getByRole('radio', { name: 'Thu 15 Oct', checked: true })).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Today', checked: false })).toBeOnTheScreen();
  });

  it('opens the time picker a few minutes ahead, so that taking the time shown today is not already past', async () => {
    await renderWithI18n(<Screen initial={ready()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Arrive at CXA North Hill by' }));
    const shown = screen.getByTestId('find.time-picker').props as { date?: number; value?: Date };
    const at = shown.value?.getTime() ?? shown.date ?? 0;
    expect(at).toBeGreaterThanOrEqual(NOW.getTime() + 60_000);
  });

  it('keeps Search off until the time is set, then searches', async () => {
    await renderWithI18n(<Screen initial={ready()} />);
    expect(search()).toBeDisabled();
    await pick('Arrive at CXA North Hill by', '2026-10-12T04:55:00Z');
    expect(
      screen.getByRole('button', { name: 'Arrive at CXA North Hill by' }),
    ).toHaveAccessibilityValue({
      text: '07:55',
    });
    expect(search()).toBeEnabled();
    await fireEvent.press(search());
    expect(handlers.onSearch).toHaveBeenCalledTimes(1);
  });

  it('keeps Search off with no point, whose row is named by its caption', async () => {
    await renderWithI18n(<Screen initial={ready({ place: null, time: '07:55' })} />);
    expect(search()).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'From · pickup point' }));
    expect(handlers.onPressPlace).toHaveBeenCalledTimes(1);
  });

  it('swaps to leaving the campus: the time is asked again, as the time to leave', async () => {
    await renderWithI18n(<Screen initial={ready({ time: '07:55' })} />);
    expect(search()).toBeEnabled();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Swap the direction: from CXA North Hill' }),
    );
    const leave = screen.getByRole('button', { name: 'Leave CXA North Hill at' });
    const value = leave.props.accessibilityValue as { text?: string } | undefined;
    // Asked again: the empty text, defined, so Android drops the time it read (TimeField, the device run).
    expect(value?.text).toBe('');
    expect(screen.queryByRole('button', { name: 'Arrive at CXA North Hill by' })).toBeNull();
    expect(
      screen.getByRole('button', { name: `To ${PLACE.label}. Change the drop-off point` }),
    ).toBeOnTheScreen();
    expect(search()).toBeDisabled();
  });

  it('changes the campus from its row and keeps the point (05 M22 Accept)', async () => {
    await renderWithI18n(<Screen initial={ready({ time: '07:55' })} />);
    await fireEvent.press(
      screen.getByRole('button', { name: 'To CXA North Hill. Change the campus' }),
    );
    expect(
      screen.getByRole('radio', {
        name: 'CXA North Hill, North Hill, Rue des Pins',
        checked: true,
      }),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'CXB Old Port, Old Port, Quay 4' }));
    expect(
      screen.getByRole('button', { name: 'To CXB Old Port. Change the campus' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: `From ${PLACE.label}. Change the pickup point` }),
    ).toBeOnTheScreen();
    expect(search()).toBeEnabled();
  });

  it('gives Maestro the test ids of 05 §4.8: the campus rows and the action', async () => {
    await renderWithI18n(<Screen initial={initialFindForm(NOW)} />);
    expect(screen.getByTestId('find.campus.CXB')).toBeOnTheScreen();
    await screen.unmount();
    await renderWithI18n(<Screen initial={ready()} />);
    expect(screen.getByTestId('find.action-primary')).toBeOnTheScreen();
  });
});

// 05 M22 (S0-90, S0-142b): one "Every week" switch on the trip step, off at first, with no line under it.
describe('WhereToScreen: the Every week switch', () => {
  beforeEach(() => Object.values(handlers).forEach((handler) => handler.mockClear()));

  it('is off on the trip step, and a tap turns it on and off', async () => {
    await renderWithI18n(<Screen initial={ready()} />);
    const weekly = () => screen.getByRole('switch', { name: 'Every week' });
    expect(weekly()).not.toBeChecked();
    await fireEvent.press(weekly());
    expect(weekly()).toBeChecked();
    // No line under it (S0-142b): the row's only text is its label.
    expect(within(screen.getByTestId('find.weekly')).getAllByText(/./)).toHaveLength(1);
    await fireEvent.press(weekly());
    expect(weekly()).not.toBeChecked();
  });

  it('is not on the campus step', async () => {
    await renderWithI18n(<Screen initial={initialFindForm(NOW)} />);
    expect(screen.queryByRole('switch')).toBeNull();
  });
});
