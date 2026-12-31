// M23, the search results (05 M23, S0-58, S0-63 … S0-66, S0-94; the S6-Results board), the sheet's content
// without the map: "2 drivers going to CXA North Hill" as the heading, then each result as the TripCard in
// the server's order (never re-sorted here), the card opening the trip and the driver row the person card;
// with no result the EmptyState line naming the window and the campus; a failed search the ErrorState; and
// Post my request in the bar in every state. Fed by props; the people, campus and times are fictitious.
import BottomSheet from '@gorhom/bottom-sheet';
import { StyleSheet, AccessibilityInfo, Platform } from 'react-native';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { renderWithI18n } from '../../../test/render';
import { textStyle } from '../../../ui/AppText';
import {
  SearchResultsScreen,
  type SearchResult,
  type SearchResultsScreenProps,
} from '../screens/SearchResultsScreen';

const CAMPUS = { shortName: 'CXA North Hill', code: 'CXA' };
// The asked window, ± 30 min around 07:55 in Beirut (UTC+3), as the server returns it.
const WINDOW = { from: new Date('2026-10-12T04:25:00Z'), to: new Date('2026-10-12T05:25:00Z') };
const FIRST: SearchResult = {
  tripId: 'trip-1',
  driver: { name: 'Maya Khoury', verified: true },
  seatsLeft: 2,
  times: {
    direction: 'to_campus',
    pickupEtaAt: new Date('2026-10-12T04:41:00Z'), // 07:41: the range 07:39 – 07:43
    latestArrivalAt: new Date('2026-10-12T04:55:00Z'),
  },
};
// Its pickup is earlier than the first's: the server ranked it second (a longer detour), and it stays so.
const SECOND: SearchResult = {
  tripId: 'trip-2',
  driver: { name: 'Rami Nassar', verified: false },
  seatsLeft: 1,
  times: {
    direction: 'to_campus',
    pickupEtaAt: new Date('2026-10-12T04:32:00Z'), // 07:32: the range 07:30 – 07:34
    latestArrivalAt: new Date('2026-10-12T05:05:00Z'),
  },
};
// lib/time.ts's range, the one form of 05 §4.3: a thin space and a word joiner on each side of the dash,
// so the line never breaks after it.
const RANGE = '07:25 ⁠– ⁠08:25';
const FIRST_CARD = 'Pickup between 07:39 and 07:43, arrives by 07:55 at CXA North Hill.';
const SECOND_CARD = 'Pickup between 07:30 and 07:34, arrives by 08:05 at CXA North Hill.';
const handlers = {
  onOpenTrip: jest.fn(),
  onOpenDriver: jest.fn(),
  onPostRequest: jest.fn(),
  onRetry: jest.fn(),
  onHelp: jest.fn(),
};

function show(patch: Partial<SearchResultsScreenProps> = {}) {
  return renderWithI18n(
    <SearchResultsScreen
      campus={CAMPUS}
      direction="to_campus"
      timeWindow={WINDOW}
      state={{ status: 'ready', results: [FIRST, SECOND] }}
      {...handlers}
      {...patch}
    />,
  );
}
const cardNames = () =>
  screen
    .getAllByRole('button')
    .map((button) => button.props.accessibilityLabel as string)
    .filter((name) => name.startsWith('Pickup') || name.startsWith('Leaves'));

describe('SearchResultsScreen (M23)', () => {
  beforeEach(() => Object.values(handlers).forEach((handler) => handler.mockClear()));

  it('heads the list with the count and the campus', async () => {
    await show();
    expect(
      screen.getByRole('header', { name: '2 drivers going to CXA North Hill' }),
    ).toBeOnTheScreen();
  });

  it('says one driver, and drivers leaving the campus from it', async () => {
    await show({ state: { status: 'ready', results: [FIRST] } });
    expect(
      screen.getByRole('header', { name: '1 driver going to CXA North Hill' }),
    ).toBeOnTheScreen();
    await screen.unmount();
    await show({
      direction: 'from_campus',
      state: {
        status: 'ready',
        results: [
          {
            ...FIRST,
            times: { direction: 'from_campus', departsAt: new Date('2026-10-12T14:30:00Z') },
          },
        ],
      },
    });
    expect(
      screen.getByRole('header', { name: '1 driver leaving CXA North Hill' }),
    ).toBeOnTheScreen();
    // One match opens at peek, its driver row only: the card shows from half up.
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    expect(
      screen.getByRole('button', { name: 'Leaves CXA North Hill at 17:30.' }),
    ).toBeOnTheScreen();
  });

  it("keeps the server's order, never re-sorting by the pickup time", async () => {
    await show();
    expect(cardNames()).toEqual([FIRST_CARD, SECOND_CARD]);
    await screen.unmount();
    await show({ state: { status: 'ready', results: [SECOND, FIRST] } });
    expect(cardNames()).toEqual([SECOND_CARD, FIRST_CARD]);
  });

  it("opens the trip from a card with that row's trip id", async () => {
    await show();
    await fireEvent.press(screen.getByRole('button', { name: SECOND_CARD }));
    expect(handlers.onOpenTrip.mock.calls).toEqual([['trip-2']]);
    expect(handlers.onOpenDriver).not.toHaveBeenCalled();
  });

  // search_trips sends no driver id (03 §4.4 as built): the person card opens from the row by its trip.
  it('opens the person card from the driver row, a second target, with the trip', async () => {
    await show();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Maya Khoury, Verified, 2 seats left' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Rami Nassar, 1 seat left' }));
    expect(handlers.onOpenDriver.mock.calls).toEqual([['trip-1'], ['trip-2']]);
    expect(handlers.onOpenTrip).not.toHaveBeenCalled();
  });

  it('gives each row a test id with its index (05 §4.8)', async () => {
    await show();
    expect(screen.getByTestId('results.row.0')).toBeOnTheScreen();
    expect(screen.getByTestId('results.row.1')).toBeOnTheScreen();
  });

  // Review (cloud lane, Tue 8 Dec 2026): 05 §16's list budget, a FlatList keyed by the trip id. Only a
  // virtualised list hands its rows to the scroll view as `data`; a ScrollView that maps them does not.
  it('draws the rows as a FlatList keyed by the trip id (05 §16)', async () => {
    await show();
    const list = screen.getByTestId('results.more');
    const { data, keyExtractor } = list.props as {
      data: unknown;
      keyExtractor: (item: SearchResult, index: number) => string;
    };
    expect(data).toEqual([FIRST, SECOND]);
    expect(keyExtractor(SECOND, 1)).toBe('trip-2');
  });

  it('while the search runs: the loading rows, said as loading, and no card or empty line', async () => {
    await show({ state: { status: 'loading' } });
    // The Skeleton shows after its 300 ms (05 §4.5), said as "Loading drivers to CXA North Hill".
    expect(
      await screen.findByLabelText('Loading drivers to CXA North Hill', {}, { timeout: 1000 }),
    ).toBeOnTheScreen();
    // Shaped like the trip cards to come (07 §5.11).
    expect(
      screen.getAllByTestId('results.loading-driver', { includeHiddenElements: true }),
    ).toHaveLength(1); // one: the loading sheet stays about the height the results open at
    expect(cardNames()).toEqual([]);
    expect(screen.queryByText(/No driver matches yet/)).toBeNull();
  });

  // M24 (Post my request) comes with B32: until a screen gives the action, the bar is not drawn.
  it('draws no bar when Post my request is not given', async () => {
    await show({ onPostRequest: undefined });
    expect(screen.queryByRole('button', { name: 'Post my request' })).toBeNull();
    expect(cardNames()).toEqual([FIRST_CARD, SECOND_CARD]);
  });

  it('writes the count in the cardTitle role (M23 board)', async () => {
    await show();
    const { fontSize, lineHeight } = textStyle('cardTitle', 'ios');
    expect(screen.getByRole('header', { name: /drivers going/ })).toHaveStyle({
      fontSize,
      lineHeight,
    });
  });

  it('has Post my request in the bar, with results', async () => {
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Post my request' }));
    expect(handlers.onPostRequest).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('results.action-primary')).toBeOnTheScreen();
  });

  it('with no result: the line names the window and the campus, read as "between", and Post stays', async () => {
    await show({ state: { status: 'ready', results: [] } });
    const shown = `No driver matches yet for ${RANGE} to CXA North Hill.`;
    expect(screen.getByText(shown)).toBeOnTheScreen();
    expect(
      screen.getByLabelText('No driver matches yet between 07:25 and 08:25 to CXA North Hill.'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('header')).toBeNull();
    expect(cardNames()).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Post my request' }));
    expect(handlers.onPostRequest).toHaveBeenCalledTimes(1);
  });

  it('with no result from the campus: the line says from the campus, and is read so', async () => {
    await show({ direction: 'from_campus', state: { status: 'ready', results: [] } });
    expect(
      screen.getByText(`No driver matches yet for ${RANGE} from CXA North Hill.`),
    ).toBeOnTheScreen();
    expect(
      screen.getByLabelText('No driver matches yet between 07:25 and 08:25 from CXA North Hill.'),
    ).toBeOnTheScreen();
  });

  it('a failed search shows the mapped message and Try again, no list, and Post stays', async () => {
    const message = 'Something went wrong. Try again, or contact help with code X-0001.';
    await show({ state: { status: 'error', message } });
    expect(screen.getByText(message)).toBeOnTheScreen();
    expect(screen.queryByRole('header')).toBeNull();
    expect(cardNames()).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(handlers.onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Post my request' })).toBeOnTheScreen();
  });

  it('a failed search has Get help, which calls onHelp (B26)', async () => {
    await show({ state: { status: 'error', message: 'Something went wrong.' } });
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(handlers.onHelp).toHaveBeenCalledTimes(1);
  });
});

describe('SearchResultsScreen, the three heights (05 §4.9, S0-66, S0-94; M23)', () => {
  const draw = jest.spyOn(BottomSheet.prototype, 'render');
  const openedAt = () => (draw.mock.contexts.at(-1) as { props: { index: number } }).props.index;
  beforeEach(() => draw.mockClear());

  it('is the three-height sheet: its handle is the "Show more" button', async () => {
    await show();
    expect(screen.getByTestId('results.sheet')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Show more' })).toBeOnTheScreen();
  });

  // 05 §4.9 (the Peek row) and the M23 boards: at peek, the count and the best match's driver row only; the
  // cards, the best match first, are the half and full content.
  it("keeps the count and the best match's driver row at peek, without its times", async () => {
    await show({ state: { status: 'ready', results: [FIRST] } });
    const peek = within(screen.getByTestId('results.sheet-content'));
    expect(screen.getByTestId('results.peek')).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('results.sheet-peek')).getByRole('header', {
        name: '1 driver going to CXA North Hill',
      }),
    ).toBeOnTheScreen();
    expect(peek.queryByText('Pickup')).toBeNull();
    expect(screen.queryByTestId('results.row.0')).toBeNull();
  });

  it('shows every card from half up, and no second copy of the best driver', async () => {
    await show();
    expect(screen.queryByTestId('results.peek')).toBeNull();
    const content = within(screen.getByTestId('results.sheet-content'));
    expect(content.getByTestId('results.row.0')).toBeOnTheScreen();
    expect(content.getByTestId('results.row.1')).toBeOnTheScreen();
  });

  it('swaps the cards for the driver row when the sheet goes back to peek', async () => {
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.getByTestId('results.peek')).toBeOnTheScreen();
    expect(screen.queryByTestId('results.row.0')).toBeNull();
    expect(screen.getByTestId('results.row.1')).toBeOnTheScreen();
  });

  it('opens at the half height when there are several rows, and at peek otherwise', async () => {
    await show();
    expect(openedAt()).toBe(1);
    await screen.unmount();
    await show({ state: { status: 'ready', results: [FIRST] } });
    expect(openedAt()).toBe(0);
    await screen.unmount();
    await show({ state: { status: 'ready', results: [] } });
    expect(openedAt()).toBe(0);
  });

  it('pins Post my request in the bar, outside the sheet', async () => {
    await show();
    expect(
      within(screen.getByTestId('results.sheet-bar')).getByTestId('results.action-primary'),
    ).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('results.sheet-content')).queryByTestId('results.action-primary'),
    ).toBeNull();
  });

  it('keeps the empty line at peek, with Post my request below', async () => {
    await show({ state: { status: 'ready', results: [] } });
    expect(
      within(screen.getByTestId('results.sheet-peek')).getByTestId('results.empty'),
    ).toBeOnTheScreen();
  });

  it('keeps the error and its two buttons at peek', async () => {
    await show({ state: { status: 'error', message: 'Something went wrong.' } });
    const peek = within(screen.getByTestId('results.sheet-peek'));
    expect(peek.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
    expect(peek.getByRole('button', { name: 'Get help' })).toBeOnTheScreen();
  });

  it('still opens as a sheet when no bar action is given', async () => {
    await show({ onPostRequest: undefined });
    expect(screen.getByRole('button', { name: 'Show more' })).toBeOnTheScreen();
  });

  it('tells the page the height it rests at, so the map keeps its markers in the open part', async () => {
    const onSheetHeight = jest.fn<void, [number]>();
    await show({ onSheetHeight });
    expect(onSheetHeight.mock.lastCall?.[0]).toBeGreaterThan(0);
  });

  it('adds no scroll view of its own around the list: the FlatList is the only scroller (05 §16)', async () => {
    await show();
    let node = screen.getByTestId('results.more').parent;
    while (node !== null && node.props.testID !== 'results.sheet-content') {
      expect(node.type).not.toBe('RCTScrollView');
      node = node.parent;
    }
    expect(node).not.toBeNull();
  });

  it('opens at the half height when the answer arrives after the loading rows, and tells the page the new height', async () => {
    const onSheetHeight = jest.fn<void, [number]>();
    let arrive: () => void = () => undefined;
    function Harness() {
      const [state, set] = useState<SearchResultsScreenProps['state']>({ status: 'loading' });
      arrive = () => set({ status: 'ready', results: [FIRST, SECOND] });
      return (
        <SearchResultsScreen
          campus={CAMPUS}
          direction="to_campus"
          timeWindow={WINDOW}
          state={state}
          onSheetHeight={onSheetHeight}
          {...handlers}
        />
      );
    }
    await renderWithI18n(<Harness />);
    expect(openedAt()).toBe(0);
    const loadingHeight = onSheetHeight.mock.lastCall?.[0] ?? 0;
    await act(async () => {
      arrive();
      await Promise.resolve();
    });
    expect(openedAt()).toBe(1);
    expect(onSheetHeight.mock.lastCall?.[0]).toBeGreaterThan(loadingHeight);
  });

  it('puts a blank strip in the bar when no action is given, so the sheet clears the bottom inset', async () => {
    await show({ onPostRequest: undefined });
    const strip = within(screen.getByTestId('results.sheet-bar')).getByTestId(
      'results.sheet-bar-inset',
    );
    expect(
      (StyleSheet.flatten(strip.props.style as object) as { height: number }).height,
    ).toBeGreaterThan(0);
  });
});

describe('estimated detours (04 §2.9)', () => {
  const LINE = 'Detour estimated';

  it('says so above the rows when the server could not refine', async () => {
    await show({ state: { status: 'ready', results: [FIRST, SECOND], estimated: true } });
    expect(screen.getByText(LINE)).toBeOnTheScreen();
  });

  it('says nothing of a refined list, nor with no result', async () => {
    await show({ state: { status: 'ready', results: [FIRST] } });
    expect(screen.queryByText(LINE)).not.toBeOnTheScreen();
    await screen.unmount();
    await show({ state: { status: 'ready', results: [], estimated: true } });
    expect(screen.queryByText(LINE)).not.toBeOnTheScreen();
  });
});

describe('SearchResultsScreen, said on iPhone (07 §9.2)', () => {
  const said = () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    return jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => undefined);
  };
  afterEach(() => jest.restoreAllMocks());

  it('says how many drivers were found', async () => {
    const announce = said();
    await show();
    expect(announce).toHaveBeenCalledWith('2 drivers going to CXA North Hill', { queue: true });
  });

  it('says that none was found', async () => {
    const announce = said();
    await show({ state: { status: 'ready', results: [] } });
    expect(announce).toHaveBeenLastCalledWith(expect.stringMatching(/^No driver matches/u), {
      queue: true,
    });
  });

  it('is a live line on Android too, for the heading and for none found', async () => {
    await show();
    expect(screen.getByRole('header').props.accessibilityLiveRegion).toBe('polite');
    await screen.unmount();
    await show({ state: { status: 'ready', results: [] } });
    expect(screen.getByText(/^No driver matches/u).props.accessibilityLiveRegion).toBe('polite');
  });
});

it('names its sheet as it says the new height (05 §14)', async () => {
  const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  said.mockClear();
  await show();
  await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
  expect(said).toHaveBeenCalledWith(expect.stringMatching(/^Rides, (half|full) height$/));
});
