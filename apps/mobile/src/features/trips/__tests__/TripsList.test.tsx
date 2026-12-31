// M12, the Trips list's content (05 M12; 07 §5.5 TripRow, §5.7; S0-69, S0-71, S0-106; B36): the chips All ·
// Driving · Riding, then "Upcoming" grouped by day, then "Past", one TripRow per trip that opens it (M26).
// The empty screen is the tab shell's (B25), not this list's. Fictitious personas; every instant is given in
// UTC and read in Beirut time.
import { tokens } from '@cousj/design-tokens';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { TripsList, type TripsItem, type TripsListProps } from '../screens/TripsList';

const { sys } = tokens.color;
const at = (iso: string) => new Date(iso);
const J = ' ⁠'; // a thin space, then a word joiner (lib/time.ts)
const CST = { shortName: 'CST Mar Roukoz' };
const SAT = at('2026-10-10T04:12:00Z'); // Sat 10 Oct, 07:12 in Beirut

const todayDrive: TripsItem = {
  id: 'trip-today',
  side: 'driving',
  direction: 'from_campus',
  departsAt: at('2026-10-10T14:30:00Z'), // Sat 10 Oct, 17:30
  campus: CST,
  status: 'open',
  passengers: 2,
  seatsLeft: 1,
};
const mondayRide: TripsItem = {
  id: 'trip-mon-ride',
  side: 'riding',
  direction: 'to_campus',
  departsAt: at('2026-10-12T04:25:00Z'), // Mon 12 Oct, 07:25
  campus: CST,
  status: 'confirmed',
  pickupEtaAt: at('2026-10-12T04:41:00Z'),
  driver: { name: 'Karim Haddad', verified: true },
};
const mondayDrive: TripsItem = {
  ...todayDrive,
  id: 'trip-mon-drive',
  departsAt: at('2026-10-12T14:30:00Z'), // Mon 12 Oct, 17:30
  weekly: true,
};
const tuesdayRide: TripsItem = {
  ...mondayRide,
  id: 'trip-tue-ride',
  departsAt: at('2026-10-13T04:25:00Z'),
  pickupEtaAt: at('2026-10-13T04:41:00Z'),
  status: 'cancelled_by_driver',
  driver: { name: 'Jad Tannous', verified: false },
};
const fridayDrive: TripsItem = {
  ...todayDrive,
  id: 'trip-fri',
  departsAt: at('2026-10-09T14:30:00Z'), // Fri 9 Oct, 17:30
  status: 'completed',
  seatsLeft: 0,
};

const list = (over: Partial<TripsListProps> = {}) => (
  <TripsList
    filter="all"
    onFilterChange={jest.fn()}
    upcoming={[todayDrive, mondayRide, mondayDrive, tuesdayRide]}
    past={[fridayDrive]}
    now={SAT}
    onOpenTrip={jest.fn()}
    {...over}
  />
);

describe('TripsList (05 M12)', () => {
  // a11y annotations, M12: a radio group, each chip a radio with `selected` (one choice). The group's name
  // "Show" has no key in the copy draft yet (decisions log, B36).
  it('opens with the chips All · Driving · Riding as one radio group, the current one selected', async () => {
    await renderWithI18n(list({ filter: 'riding' }));
    expect(screen.getByTestId('trips.filter-group')).toHaveProp('accessibilityRole', 'radiogroup');
    // The chips' 8 dp of touch slop stays inside the list: nothing clips it or lies over it.
    expect(screen.getByTestId('trips.filter-room')).toHaveStyle({ paddingVertical: 8 });
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.getByRole('radio', { name: 'All' })).not.toBeSelected();
    expect(screen.getByRole('radio', { name: 'Driving' })).not.toBeSelected();
    expect(screen.getByRole('radio', { name: 'Riding' })).toBeSelected();
  });

  it('a chip asks for its filter; the selected one asks for nothing', async () => {
    const onFilterChange = jest.fn();
    await renderWithI18n(list({ onFilterChange }));
    await fireEvent.press(screen.getByRole('radio', { name: 'All' }));
    expect(onFilterChange).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Driving' }));
    expect(onFilterChange).toHaveBeenCalledWith('driving');
  });

  // 05 §4.3: the day is the Beirut calendar day, whatever the UTC date.
  it('puts a trip at 00:30 on Monday in Beirut (Sunday in UTC) under "Monday 12 October"', async () => {
    const pastMidnight: TripsItem = {
      ...mondayDrive,
      id: 'trip-0030',
      departsAt: at('2026-10-11T21:30:00Z'),
      weekly: false,
    };
    await renderWithI18n(list({ upcoming: [pastMidnight, mondayRide], past: [] }));
    expect(screen.getAllByRole('header', { name: /^(Sunday|Monday)/ })).toHaveLength(1);
    expect(screen.getByRole('header', { name: 'Monday 12 October' })).toBeOnTheScreen();
    expect(screen.getByText('Leaves 00:30')).toBeOnTheScreen();
  });

  it('puts a trip at 23:50 on Sunday in Beirut under "Tomorrow", apart from Monday', async () => {
    const sundayLate: TripsItem = {
      ...mondayDrive,
      id: 'trip-2350',
      departsAt: at('2026-10-11T20:50:00Z'), // Sun 11 Oct, 23:50 in Beirut
      weekly: false,
    };
    await renderWithI18n(list({ upcoming: [sundayLate, mondayRide], past: [] }));
    expect(screen.getByRole('header', { name: 'Tomorrow' })).toBeOnTheScreen();
    const texts = visibleTexts();
    expect(['Tomorrow', 'Leaves 23:50', 'Mon 12 Oct'].every((text) => texts.includes(text))).toBe(
      true,
    );
    expect(texts.indexOf('Tomorrow')).toBeLessThan(texts.indexOf('Leaves 23:50'));
    expect(texts.indexOf('Leaves 23:50')).toBeLessThan(texts.indexOf('Mon 12 Oct'));
    expect(screen.getByRole('header', { name: 'Monday 12 October' })).toBeOnTheScreen();
  });

  it('is one list: "Upcoming" by day (Today, then the date), then "Past", as headers', async () => {
    await renderWithI18n(list());
    // A day header is named as it is read (the next test).
    const headers = ['Upcoming', 'Today', 'Monday 12 October', 'Tuesday 13 October', 'Past'];
    for (const name of [...headers, 'Friday 9 October']) {
      expect(screen.getByRole('header', { name })).toBeOnTheScreen();
    }
    const texts = visibleTexts();
    const order = ['Upcoming', 'Today', 'Mon 12 Oct', 'Tue 13 Oct', 'Past', 'Fri 9 Oct'];
    expect(order.map((text) => texts.indexOf(text))).toEqual(
      order.map((text) => texts.indexOf(text)).sort((a, b) => a - b),
    );
  });

  it('puts the trips of one Beirut day under one day header', async () => {
    await renderWithI18n(list());
    expect(screen.getAllByRole('header', { name: 'Monday 12 October' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /^(To|From) CST Mar Roukoz/ })).toHaveLength(5);
  });

  it('reads the day header in full ("Monday 12 October")', async () => {
    await renderWithI18n(list());
    expect(screen.getByText('Mon 12 Oct')).toHaveProp('accessibilityLabel', 'Monday 12 October');
    expect(screen.getByText('Mon 12 Oct')).toHaveProp('accessibilityRole', 'header');
  });

  it("riding to a campus: the pickup range, the driver's full name with Verified, Confirmed", async () => {
    await renderWithI18n(list({ upcoming: [mondayRide], past: [] }));
    expect(
      screen.getByRole('button', {
        name: 'To CST Mar Roukoz, Pickup between 07:39 and 07:43, Karim Haddad, Verified, Confirmed',
      }),
    ).toBeOnTheScreen();
    expect(screen.getByText(`Pickup 07:39${J}–${J}07:43`)).toBeOnTheScreen();
  });

  it('driving: when it leaves and the passengers with the seats left, Open', async () => {
    await renderWithI18n(list({ upcoming: [todayDrive], past: [] }));
    expect(
      screen.getByRole('button', {
        name: 'From CST Mar Roukoz, Leaves 17:30, 2 passengers, 1 seat left, Open',
      }),
    ).toBeOnTheScreen();
  });

  it('a weekly trip adds "Every Monday" (S0-106); a one-off trip has no such line', async () => {
    await renderWithI18n(list());
    expect(screen.getAllByText('Every Monday')).toHaveLength(1);
    expect(
      screen.getByRole('button', {
        name: 'From CST Mar Roukoz, Leaves 17:30, 2 passengers, 1 seat left, Every Monday, Open',
      }),
    ).toBeOnTheScreen();
  });

  it('a trip the driver cancelled reads "Cancelled by driver" in red, with no Verified for Jad', async () => {
    await renderWithI18n(list());
    expect(
      screen.getByRole('button', {
        name: 'To CST Mar Roukoz, Pickup between 07:39 and 07:43, Jad Tannous, Cancelled by driver',
      }),
    ).toBeOnTheScreen();
    expect(screen.getByText('Cancelled by driver')).toHaveStyle({ color: sys.error });
  });

  it.each([
    ['car_problem', 'Cancelled by driver: car problem'],
    ['illness', 'Cancelled by driver: illness'],
    ['emergency', 'Cancelled by driver: emergency'],
    ['schedule_change', 'Cancelled by driver: schedule change'],
    ['holiday', 'Cancelled by driver: holiday'],
  ] as const)('a cancelled seat says why: %s (05 M12)', async (cancelReason, words) => {
    await renderWithI18n(list({ upcoming: [{ ...tuesdayRide, cancelReason }] }));
    expect(screen.getByText(words)).toBeOnTheScreen();
  });

  it('a completed past drive reads "Left 17:30" and the passengers, with no seats left', async () => {
    await renderWithI18n(list());
    expect(
      screen.getByRole('button', {
        name: 'From CST Mar Roukoz, Left 17:30, 2 passengers, Completed',
      }),
    ).toBeOnTheScreen();
  });

  it('a row opens its trip (M26)', async () => {
    const onOpenTrip = jest.fn();
    await renderWithI18n(list({ onOpenTrip }));
    await fireEvent.press(
      screen.getByRole('button', { name: /Karim Haddad, Verified, Confirmed$/ }),
    );
    expect(onOpenTrip).toHaveBeenCalledWith('trip-mon-ride');
  });

  it('with no past trips shows no "Past" header', async () => {
    await renderWithI18n(list({ past: [] }));
    expect(screen.getByRole('header', { name: 'Upcoming' })).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Past' })).toBeNull();
  });

  it('with no upcoming trips shows no "Upcoming" header, and "Past" first', async () => {
    await renderWithI18n(list({ upcoming: [] }));
    expect(screen.queryByRole('header', { name: 'Upcoming' })).toBeNull();
    expect(screen.getByRole('header', { name: 'Past' })).toBeOnTheScreen();
  });

  it('shows no member role anywhere (S0-19)', async () => {
    await renderWithI18n(list());
    expect(screen.queryAllByText(/Student|Teacher|PSG/, { includeHiddenElements: true })).toEqual(
      [],
    );
  });
});

// The M12 loading boards: the chips and "Upcoming" over placeholder rows, said "Loading Trips" (05 §4.1
// S-LOAD; 07 §5.11), the Skeleton after its 300 ms.
describe('TripsList loading (05 M12, S-LOAD)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('draws the chips, "Upcoming" and the placeholder rows, read "Loading Trips", and no trip', async () => {
    await renderWithI18n(list({ loading: true }));
    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
    });
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('header', { name: 'Upcoming' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Loading Trips')).toBeOnTheScreen();
    // The M12 loading boards draw four placeholder rows.
    expect(
      screen.getAllByTestId('trips.skeleton-row', { includeHiddenElements: true }),
    ).toHaveLength(4);
    expect(screen.queryByRole('button', { name: /CST Mar Roukoz/ })).toBeNull();
    expect(screen.queryByRole('header', { name: 'Past' })).toBeNull();
  });

  it('draws no placeholder when it is not loading', async () => {
    await renderWithI18n(list());
    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
    });
    expect(screen.queryByLabelText('Loading Trips')).toBeNull();
  });
});
