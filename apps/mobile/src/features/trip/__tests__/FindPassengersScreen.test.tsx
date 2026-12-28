// M28 Find passengers sheet (05 M28 as amended by S0-104, §4.9; B32 part M28-P3): peek = count and best pin, half =
// the others, full = notes; a row or a badge selects; the map gets one memoized areas array. The bar's Invite (P4b):
// "Invite {{name}}" on the chosen row, "Invite anyway?" for a late stop, "Invite sent to {{name}}" and the next match.
import type { DriverTrip, PassengerPin } from '@cousj/api-client';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo, Platform, Pressable } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import {
  FindPassengersScreen,
  type FindPassengersScreenProps,
} from '../screens/FindPassengersScreen';

type MapProps = {
  requestAreas?: { id: string; selected: boolean; label: string }[];
  onSelectArea?: (id: string) => void;
};
const mockMap = jest.fn<undefined, [MapProps]>();
jest.mock('../../../map', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    driverTripMap: () => ({
      parts: [],
      stops: [],
      campus: { at: { lat: 33.86, lng: 35.56 }, code: 'CST' },
    }),
    TripRouteMap: (props: MapProps) => {
      mockMap(props);
      return <View testID="trip-route-map" />;
    },
  };
});

const trip = {
  relation: 'driver',
  id: '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e',
  direction: 'to_campus',
  departureAt: '2026-12-21T05:30:00Z',
  campus: { id: 'c', code: 'CST', shortName: 'CST Mar Roukoz' },
  stops: [],
} as unknown as DriverTrip;

const pin = (id: string, first: string, over: Partial<PassengerPin> = {}): PassengerPin => ({
  id,
  passenger: { firstName: first, lastName: 'Khoury', verified: false },
  area: { centre: { lat: 33.9, lng: 35.6 }, radiusM: 500, locality: 'Jounieh' },
  timeKind: 'arrive_by',
  neededAt: '2026-12-21T05:55:00Z',
  note: null,
  estDetourS: 240,
  timeDeltaS: 0,
  invited: false,
  ...over,
});
const MAYA = pin('p1', 'Maya', {
  passenger: { firstName: 'Maya', lastName: 'Khoury', verified: true },
});
const ELIE = pin('p2', 'Elie', {
  timeKind: 'depart_at',
  neededAt: '2026-12-21T15:30:00Z',
  invited: true,
  estDetourS: 600,
  note: 'Two bags, please',
  area: { centre: { lat: 33.95, lng: 35.61 }, radiusM: 1000, locality: null },
});
const NOUR = pin('p3', 'Nour', { estDetourS: 20 });

const ready = (pins: PassengerPin[]): FindPassengersScreenProps['query'] => ({
  status: 'ready',
  pins,
});
const idle = (over: Partial<FindPassengersScreenProps['invite']> = {}) => ({
  busy: false,
  late: null,
  failure: null,
  sent: null,
  invite: jest.fn(),
  confirmLate: jest.fn(),
  cancelLate: jest.fn(),
  clearSent: jest.fn(),
  ...over,
});
const props = (
  query: FindPassengersScreenProps['query'],
  over: {
    onRetry?: () => void;
    onBack?: () => void;
    invite?: Partial<FindPassengersScreenProps['invite']>;
  } = {},
) => ({
  trip,
  query,
  invite: idle(over.invite),
  onRetry: over.onRetry ?? jest.fn(),
  onBack: over.onBack ?? jest.fn(),
  onHelp: jest.fn(),
});
const lastAreas = () => mockMap.mock.calls.at(-1)?.[0].requestAreas ?? [];

beforeEach(() => {
  mockMap.mockClear();
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

describe('M28 with matches', () => {
  it('says how many match and shows the best one at the peek, the others in the list', async () => {
    await renderWithI18n(<FindPassengersScreen {...props(ready([MAYA, ELIE, NOUR]))} />);
    expect(screen.getByText('3 passengers match')).toBeOnTheScreen();
    const peek = within(screen.getByTestId('find-passengers.sheet-peek'));
    expect(peek.getByText(/Maya Khoury/)).toBeOnTheScreen();
    expect(peek.queryByText(/Elie Khoury/)).toBeNull();
    expect(screen.getByText(/Elie Khoury/)).toBeOnTheScreen();
    expect(screen.getByText(/Nour Khoury/)).toBeOnTheScreen();
  });

  it('says one match in the singular', async () => {
    await renderWithI18n(<FindPassengersScreen {...props(ready([MAYA]))} />);
    expect(screen.getByText('1 passenger matches')).toBeOnTheScreen();
  });

  it('writes each row from the area and the time, never a point or a role', async () => {
    await renderWithI18n(<FindPassengersScreen {...props(ready([MAYA, ELIE, NOUR]))} />);
    expect(screen.getAllByText('Jounieh · by 07:55')).toHaveLength(2);
    expect(screen.getByText('Near your route · from 17:30')).toBeOnTheScreen();
    expect(screen.getByText('Adds about 4 min')).toBeOnTheScreen();
    expect(screen.getByText('Adds about 10 min')).toBeOnTheScreen();
    expect(screen.getByText('Adds about 1 min')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Maya Khoury, Verified\./ })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Elie Khoury\./ })).toBeOnTheScreen();
  });

  it('writes "by" on a chip only for a time to arrive by (S0-104)', async () => {
    await renderWithI18n(<FindPassengersScreen {...props(ready([MAYA, ELIE]))} />);
    expect(lastAreas().map((a) => a.label)).toEqual(['by 07:55', '17:30']);
  });

  it('shows Invited on a row whose invite is pending', async () => {
    await renderWithI18n(<FindPassengersScreen {...props(ready([MAYA, ELIE]))} />);
    expect(screen.getByText('Invited')).toBeOnTheScreen();
  });

  it('says the trip in the peek: its day, direction with the campus, and time', async () => {
    const first = await renderWithI18n(<FindPassengersScreen {...props(ready([MAYA]))} />);
    expect(
      screen.getByText(/^Mon 21 Dec · To CST Mar Roukoz · leave \d\d:\d\d$/),
    ).toBeOnTheScreen();
    await first.unmount();
    await renderWithI18n(
      <FindPassengersScreen
        {...props(ready([MAYA]))}
        trip={{ ...trip, direction: 'from_campus' }}
      />,
    );
    expect(
      screen.getByText(/^Mon 21 Dec · From CST Mar Roukoz · leave \d\d:\d\d$/),
    ).toBeOnTheScreen();
  });

  it('shows the notes only at full height', async () => {
    await renderWithI18n(<FindPassengersScreen {...props(ready([MAYA, ELIE]))} />);
    expect(screen.queryByText('Two bags, please')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.getByText('Two bags, please')).toBeOnTheScreen();
  });

  it('selects the first row by default and another on a tap, on the map too', async () => {
    await renderWithI18n(<FindPassengersScreen {...props(ready([MAYA, ELIE, NOUR]))} />);
    expect(lastAreas().map((a) => [a.id, a.selected])).toEqual([
      ['p1', true],
      ['p2', false],
      ['p3', false],
    ]);
    await fireEvent.press(screen.getByRole('button', { name: /^Nour Khoury/ }));
    expect(lastAreas().map((a) => a.selected)).toEqual([false, false, true]);
    expect(screen.getByRole('button', { name: /^Nour Khoury/ })).toBeSelected();
    expect(screen.getByRole('button', { name: /^Maya Khoury/ })).not.toBeSelected();
  });

  it('selects the row of a badge the driver taps on the map', async () => {
    await renderWithI18n(<FindPassengersScreen {...props(ready([MAYA, ELIE]))} />);
    const onSelectArea = mockMap.mock.calls.at(-1)?.[0].onSelectArea;
    await act(() => {
      onSelectArea?.('p2');
      return Promise.resolve();
    });
    await screen.findByRole('button', { name: /^Elie Khoury/, selected: true });
    expect(lastAreas().map((a) => a.selected)).toEqual([false, true]);
  });

  it('gives the map the same array when only the sheet moves (a new one rebuilds every ring)', async () => {
    await renderWithI18n(<FindPassengersScreen {...props(ready([MAYA, ELIE]))} />);
    const first = mockMap.mock.calls.at(-1)?.[0].requestAreas;
    const drawn = mockMap.mock.calls.length;
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    expect(mockMap.mock.calls.length).toBeGreaterThan(drawn);
    expect(mockMap.mock.calls.at(-1)?.[0].requestAreas).toBe(first);
  });

  it('goes back from the back button, and the bar holds Invite instead of Back to my trip', async () => {
    const onBack = jest.fn();
    await renderWithI18n(<FindPassengersScreen {...props(ready([MAYA]), { onBack })} />);
    expect(screen.queryByRole('button', { name: 'Back to my trip' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('M28 Invite', () => {
  it('invites the chosen row, by full name, and follows the choice', async () => {
    const invite = jest.fn();
    await renderWithI18n(
      <FindPassengersScreen {...props(ready([MAYA, NOUR]), { invite: { invite } })} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Invite Maya Khoury' }));
    expect(invite).toHaveBeenLastCalledWith(MAYA);
    await fireEvent.press(screen.getByRole('button', { name: /^Nour Khoury/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Invite Nour Khoury' }));
    expect(invite).toHaveBeenLastCalledWith(NOUR);
  });

  it.each([
    ['is already invited', ready([ELIE]), {}],
    ['is being invited', ready([MAYA]), { busy: true }],
  ])('keeps Invite off while the chosen row %s', async (_why, query, invite) => {
    await renderWithI18n(<FindPassengersScreen {...props(query, { invite })} />);
    const name = query.status === 'ready' ? query.pins[0]?.passenger.firstName : '';
    expect(screen.getByRole('button', { name: `Invite ${name ?? ''} Khoury` })).toBeDisabled();
  });

  it('keeps Back to my trip as the action of the empty state', async () => {
    const onBack = jest.fn();
    await renderWithI18n(<FindPassengersScreen {...props(ready([]), { onBack })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back to my trip' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /^Invite/ })).toBeNull();
  });

  it('asks "Invite anyway?" for a late stop, with the numbers, and answers yes or no', async () => {
    const confirmLate = jest.fn();
    const cancelLate = jest.fn();
    const late = {
      pin: MAYA,
      quote: {
        arrivalAt: '2026-12-21T06:03:30Z',
        latestArrivalAt: '2026-12-21T05:55:00Z',
        lateByS: 480,
      },
    } as never;
    await renderWithI18n(
      <FindPassengersScreen
        {...props(ready([MAYA]), { invite: { late, confirmLate, cancelLate } })}
      />,
    );
    expect(await screen.findByText('Invite anyway?')).toBeOnTheScreen();
    expect(
      screen.getByText(
        "With Maya Khoury's stop you'd reach CST Mar Roukoz at about 08:03, 8 min after your promise (07:55). The late-arrival rules still apply.",
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Invite anyway' }));
    expect(confirmLate).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(cancelLate).toHaveBeenCalledTimes(1);
  });

  it('says "Invite sent to {name}", clears it after 4 s, and chooses the next one not yet invited', async () => {
    const clearSent = jest.fn();
    const sent = { pinId: 'p1', name: 'Maya Khoury' };
    const sentProps = props(ready([{ ...MAYA, invited: true }, ELIE, NOUR]), {
      invite: { sent, clearSent },
    });
    await renderWithI18n(<FindPassengersScreen {...sentProps} />);
    expect(await screen.findByText('Invite sent to Maya Khoury')).toBeOnTheScreen();
    expect(lastAreas().map((a) => a.selected)).toEqual([false, false, true]);
    expect(screen.getByRole('button', { name: 'Invite Nour Khoury' })).toBeEnabled();
    await act(() => void jest.advanceTimersByTime(4_000));
    expect(clearSent).toHaveBeenCalledTimes(1);
  });

  it('counts a second sent notice afresh and keeps the choice while the rows change', async () => {
    const clearSent = jest.fn();
    const inv = (p: PassengerPin) => ({ ...p, invited: true });
    const open = { ...ELIE, invited: false };
    function Harness() {
      const [sent, setSent] = useState({ pinId: 'p1', name: 'Maya Khoury' });
      const [pins, setPins] = useState([inv(MAYA), open, NOUR]);
      return (
        <>
          <Pressable
            testID="swap"
            onPress={() => {
              setSent({ pinId: 'p3', name: 'Nour Khoury' });
              setPins([inv(MAYA), open, inv(NOUR)]);
            }}
          />
          <Pressable
            testID="drop"
            onPress={() => setPins((last) => last.filter((p) => p.id !== 'p2'))}
          />
          <FindPassengersScreen {...props(ready(pins), { invite: { sent, clearSent } })} />
        </>
      );
    }
    await renderWithI18n(<Harness />);
    expect(lastAreas().map((a) => a.selected)).toEqual([false, true, false]);
    await fireEvent.press(screen.getByRole('button', { name: /^Nour Khoury/ }));
    await act(() => void jest.advanceTimersByTime(3_000));
    await fireEvent.press(screen.getByTestId('swap'));
    expect(await screen.findByText('Invite sent to Nour Khoury')).toBeOnTheScreen();
    await act(() => void jest.advanceTimersByTime(3_000));
    expect(clearSent).not.toHaveBeenCalled();
    await act(() => void jest.advanceTimersByTime(1_000));
    expect(clearSent).toHaveBeenCalledTimes(1);
    // A row dropped while the notice shows does not move the choice again.
    await fireEvent.press(screen.getByRole('button', { name: /^Maya Khoury/ }));
    await fireEvent.press(screen.getByTestId('drop'));
    expect(lastAreas().map((a) => a.selected)).toEqual([true, false]);
  });

  it('shows a refusal above the bar: a gone request in its own words, any other as the server said', async () => {
    const first = await renderWithI18n(
      <FindPassengersScreen {...props(ready([MAYA]), { invite: { failure: { kind: 'gone' } } })} />,
    );
    expect(screen.getByText("This request isn't open any more.")).toBeOnTheScreen();
    await first.unmount();
    await renderWithI18n(
      <FindPassengersScreen
        {...props(ready([MAYA]), {
          invite: { failure: { kind: 'error', error: { code: 'trip_full', params: {} } } },
        })}
      />,
    );
    expect(screen.getByText('No seats left on this trip.')).toBeOnTheScreen();
  });
});

describe('M28 without matches', () => {
  it('says nobody is looking along the route, with no row and no area', async () => {
    await renderWithI18n(<FindPassengersScreen {...props(ready([]))} />);
    expect(
      screen.getByText(
        "Nobody is looking along your route right now. We'll notify you when someone posts a request that fits.",
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/match/)).toBeNull();
    expect(lastAreas()).toEqual([]);
  });

  it('waits quietly while the pins are read', async () => {
    await renderWithI18n(<FindPassengersScreen {...props({ status: 'loading' })} />);
    expect(screen.getByText('Looking along your route…')).toBeOnTheScreen();
    expect(lastAreas()).toEqual([]);
  });

  it('shows a failed read with Try again, which reads once more', async () => {
    const onRetry = jest.fn();
    await renderWithI18n(
      <FindPassengersScreen
        {...props(
          { status: 'error', error: { code: 'rate_limited', params: {} }, retrying: false },
          { onRetry },
        )}
      />,
    );
    expect(
      screen.getByText('Too many actions in a short time. Try again later.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

// The refusal line is a live region, which only Android has.
describe('M28 on iOS, an invite is refused', () => {
  afterEach(() => jest.restoreAllMocks());

  it('says the refusal, over what the reader is saying', async () => {
    const said: unknown[] = [];
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation((words, options) => void said.push([words, options]));
    await renderWithI18n(
      <FindPassengersScreen {...props(ready([MAYA]), { invite: { failure: { kind: 'gone' } } })} />,
    );
    expect(said).toEqual([["This request isn't open any more.", { queue: false }]]);
  });
});

it('names its sheet as it says the new height (05 §14)', async () => {
  const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  said.mockClear();
  await renderWithI18n(<FindPassengersScreen {...props(ready([MAYA, ELIE, NOUR]))} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
  expect(said).toHaveBeenCalledWith(expect.stringMatching(/^Passengers, (half|full) height$/));
});
