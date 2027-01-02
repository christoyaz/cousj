// M26's sheet, the passenger before a seat is booked (05 M26, S0-66, S0-67, S0-95, S0-110; B31): the title
// line (the day and the campus), the trip card's first line and driver row, and the bar's one action by
// role: a prospect has "Request a seat", a requester the strip "Request pending" (no time) and "Withdraw
// request". Fictitious personas; every instant is given in UTC and read in Beirut time.
import { tokens } from '@cousj/design-tokens';
import BottomSheet from '@gorhom/bottom-sheet';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { glyphOf } from '../../../test/glyph';
import { expectTouchTarget } from '../../../test/touch-target';
import type { SearchAreaStop } from '@cousj/api-client';
import { prospectStops } from '../prospect-stops';
import { TripDetailSheet, type TripDetailSheetProps } from '../screens/TripDetailSheet';

const { sys } = tokens.color;
const at = (iso: string) => new Date(iso);
const RANGE = '07:39 ⁠– ⁠07:43';
const CST = { shortName: 'CST Mar Roukoz', code: 'CST' };
const SAT = at('2026-10-10T04:12:00Z'); // Sat 10 Oct, 07:12 in Beirut
const KARIM = 'Karim Haddad, Verified, 2 seats left';

const toCampus: TripDetailSheetProps['trip'] = {
  direction: 'to_campus',
  departureAt: at('2026-10-12T04:25:00Z'),
  campus: CST,
  pickupEtaAt: at('2026-10-12T04:41:00Z'),
  latestArrivalAt: at('2026-10-12T04:55:00Z'),
  driver: { name: 'Karim Haddad', verified: true },
  seatsLeft: 2,
};
const fromCampus: TripDetailSheetProps['trip'] = {
  direction: 'from_campus',
  departureAt: at('2026-10-12T14:30:00Z'),
  departsAt: at('2026-10-12T14:30:00Z'),
  campus: CST,
  driver: { name: 'Karim Haddad', verified: true },
  seatsLeft: 2,
};

const area = (count: number): SearchAreaStop => ({
  type: 'area',
  kind: 'pickup',
  centre: { lat: 33.896, lng: 35.527 },
  radiusM: 250,
  locality: 'Mar Mikhael',
  count,
});

const sheet = (over: Partial<TripDetailSheetProps> = {}) => (
  <TripDetailSheet
    trip={toCampus}
    viewer={{ role: 'prospect', onRequest: jest.fn() }}
    now={SAT}
    onDriverPress={jest.fn()}
    {...over}
  />
);

describe('TripDetailSheet, a prospect (05 M26: Request a seat)', () => {
  it('opens with the title line: the day and the campus, read as a header', async () => {
    await renderWithI18n(sheet());
    expect(screen.getByText('Mon 12 Oct · To CST Mar Roukoz')).toBeOnTheScreen();
  });

  it('draws the title line at peek only: half and full open on the card (issue 1418 list C)', async () => {
    await renderWithI18n(sheet());
    const title = 'Monday 12 October · To CST Mar Roukoz';
    const handle = screen.getByTestId('trip.sheet-handle');
    await fireEvent.press(handle);
    expect(screen.queryByRole('header', { name: title })).toBeNull();
    await fireEvent.press(handle);
    expect(screen.queryByRole('header', { name: title })).toBeNull();
    await fireEvent.press(handle);
    expect(screen.getByRole('header', { name: title })).toBeOnTheScreen();
  });

  it('keeps the title line with a screen reader on, which opens the sheet at full', async () => {
    // Asked twice: by the hook that follows the reader, and by the sheet's opening height.
    (AccessibilityInfo.isScreenReaderEnabled as jest.Mock)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);
    await renderWithI18n(sheet());
    expect(
      await screen.findByRole('header', { name: 'Monday 12 October · To CST Mar Roukoz' }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Show less' })).toBeOnTheScreen();
  });

  it('brings the title line back when a screen reader is turned on with the sheet open', async () => {
    await renderWithI18n(sheet());
    const title = 'Monday 12 October · To CST Mar Roukoz';
    await fireEvent.press(screen.getByTestId('trip.sheet-handle'));
    expect(screen.queryByRole('header', { name: title })).toBeNull();
    const { calls } = (AccessibilityInfo.addEventListener as jest.Mock).mock;
    const heard = calls.filter(([event]) => event === 'screenReaderChanged');
    await act(() => (heard.at(-1) as [string, (on: boolean) => void])[1](true));
    expect(screen.getByRole('header', { name: title })).toBeOnTheScreen();
  });

  it('reads the title day in full, "Monday 12 October" (a11y annotations, M26 headings)', async () => {
    await renderWithI18n(sheet());
    expect(
      screen.getByRole('header', { name: 'Monday 12 October · To CST Mar Roukoz' }),
    ).toBeOnTheScreen();
  });

  it('shows the card\'s four texts at peek, no "pickup" after the range and no "by 07:55"', async () => {
    await renderWithI18n(sheet());
    const texts = visibleTexts();
    for (const text of ['Pickup', RANGE, 'Arrives by', '07:55']) expect(texts).toContain(text);
    expect(texts.join('|')).not.toMatch(/07:43.?pickup|by 07:55|≈/);
  });

  it('has the driver row and one action, "Request a seat", which asks for the sheet', async () => {
    const onRequest = jest.fn();
    const onDriverPress = jest.fn();
    await renderWithI18n(sheet({ viewer: { role: 'prospect', onRequest }, onDriverPress }));
    expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel as string)).toEqual([
      'Show more', // the sheet's handle (S0-93)
      KARIM,
      'Request a seat',
    ]);
    const request = screen.getByRole('button', { name: 'Request a seat' });
    expectTouchTarget(request);
    expect(
      screen.getByTestId('trip.action-primary-icon', { includeHiddenElements: true }),
    ).toBeTruthy();
    await fireEvent.press(request);
    expect(onRequest).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: KARIM }));
    expect(onDriverPress).toHaveBeenCalledTimes(1);
  });

  it('keeps the peek tight above the times, as the M26 boards draw it', async () => {
    await renderWithI18n(sheet());
    const times = screen.getByLabelText(/^Pickup between/);
    expect(StyleSheet.flatten(times.props.style)).toMatchObject({
      paddingTop: tokens.space['2'],
    });
  });

  it('says under the stop list how many riders are booked and the seats left (the M26 board)', async () => {
    const stops = prospectStops({
      direction: 'to_campus',
      departureAt: '2026-10-12T04:25:00Z',
      latestArrivalAt: '2026-10-12T04:55:00Z',
      campus: CST.shortName,
      originLabel: 'Achrafieh, Sassine',
      middle: [area(1)],
      unnamedArea: 'the route',
    });
    await renderWithI18n(sheet({ stops }));
    expect(screen.getByText('1 rider booked · 2 seats left')).toBeOnTheScreen();
  });

  it("counts every rider of a shared area, not the stop list's rows (03 stop_view's count)", async () => {
    const stops = prospectStops({
      direction: 'to_campus',
      departureAt: '2026-10-12T04:25:00Z',
      latestArrivalAt: '2026-10-12T04:55:00Z',
      campus: CST.shortName,
      originLabel: 'Achrafieh, Sassine',
      middle: [area(2)],
      unnamedArea: 'the route',
    });
    await renderWithI18n(sheet({ stops }));
    expect(screen.getByText('2 riders booked · 2 seats left')).toBeOnTheScreen();
  });

  it('shows no state strip and no withdraw before a request is sent', async () => {
    await renderWithI18n(sheet());
    expect(screen.queryByText('Request pending')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Withdraw request' })).toBeNull();
  });

  it('says "Today" and "Tomorrow" by the Beirut calendar (05 §4.3)', async () => {
    await renderWithI18n(sheet({ now: at('2026-10-11T21:01:00Z') }));
    expect(screen.getByRole('header', { name: 'Today · To CST Mar Roukoz' })).toBeOnTheScreen();
    await screen.unmount();
    await renderWithI18n(sheet({ now: at('2026-10-11T20:59:00Z') }));
    expect(screen.getByRole('header', { name: 'Tomorrow · To CST Mar Roukoz' })).toBeOnTheScreen();
  });

  it('from a campus: the "From" title and "Leaves CST 17:30", no pickup range', async () => {
    await renderWithI18n(sheet({ trip: fromCampus }));
    expect(
      screen.getByRole('header', { name: 'Monday 12 October · From CST Mar Roukoz' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('Leaves CST 17:30')).toBeOnTheScreen();
    expect(screen.queryByText('Pickup')).toBeNull();
  });
});

describe('TripDetailSheet, a requester (05 M26, S0-95, S0-110: Request pending, Withdraw request)', () => {
  const requested = (withdrawing = false, onWithdraw = jest.fn()) =>
    sheet({ viewer: { role: 'requested', onWithdraw, withdrawing } });

  it('shows the strip "Request pending" with no time, under the title', async () => {
    await renderWithI18n(requested());
    const strip = screen.getByText('Request pending');
    expect(strip).toHaveTextContent('Request pending', { exact: true });
    const texts = visibleTexts();
    expect(texts.indexOf('Mon 12 Oct · To CST Mar Roukoz')).toBeLessThan(
      texts.indexOf('Request pending'),
    );
    expect(texts.indexOf('Request pending')).toBeLessThan(texts.indexOf('Pickup'));
    expect(texts.join('|')).not.toMatch(/expires/i);
  });

  it('has "Withdraw request" in the bar, outlined, in place of "Request a seat"', async () => {
    const onWithdraw = jest.fn();
    await renderWithI18n(requested(false, onWithdraw));
    expect(screen.queryByRole('button', { name: 'Request a seat' })).toBeNull();
    const withdraw = screen.getByRole('button', { name: 'Withdraw request' });
    expect(withdraw.parent).toHaveStyle({ borderWidth: 1, borderColor: sys.outline });
    expect(screen.getByText('Withdraw request')).toHaveStyle({ color: sys.primary });
    expectTouchTarget(withdraw);
    await fireEvent.press(withdraw);
    expect(onWithdraw).toHaveBeenCalledTimes(1);
  });

  it('is busy while withdrawing: a second tap sends nothing', async () => {
    const onWithdraw = jest.fn();
    await renderWithI18n(requested(true, onWithdraw));
    const withdraw = screen.getByRole('button', { name: 'Withdraw request' });
    expect(withdraw).toHaveProp('accessibilityState', expect.objectContaining({ busy: true }));
    await fireEvent.press(withdraw);
    expect(onWithdraw).not.toHaveBeenCalled();
  });
});

describe('TripDetailSheet, the driver (05 §4.2 P1, §4.3)', () => {
  it('reads Verified in the name\'s own label only when it is earned, and no "New"', async () => {
    await renderWithI18n(
      sheet({ trip: { ...toCampus, driver: { name: 'Jad Tannous', verified: false } } }),
    );
    expect(screen.getByRole('button', { name: 'Jad Tannous, 2 seats left' })).toBeOnTheScreen();
    expect(screen.queryAllByText(/Verified|New/, { includeHiddenElements: true })).toEqual([]);
  });

  it('shows the full name and no role', async () => {
    await renderWithI18n(sheet());
    expect(screen.getByText(/^Karim Haddad/)).toBeOnTheScreen();
    expect(visibleTexts().join('|')).not.toMatch(/student|teacher|staff|PSG|faculty/i);
  });
});

describe('TripDetailSheet, a booked passenger (05 M26; B38)', () => {
  it('shows "You\'re booked" with the card and no action bar when the page offers no cancel', async () => {
    const [check, pencil] = [await glyphOf('accept'), await glyphOf('edit')];
    await renderWithI18n(sheet({ viewer: { role: 'booked', status: 'confirmed' } }));
    expect(screen.getByText("You're booked")).toBeOnTheScreen();
    // The confirmed check, as the Trips card: the strip's own pencil read as "edited".
    expect(screen.getByText(check, { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.queryByText(pencil, { includeHiddenElements: true })).toBeNull();
    expect(screen.getByRole('button', { name: KARIM })).toBeOnTheScreen();
    expect(screen.queryByTestId('trip.action-primary')).toBeNull();
    expect(screen.queryByText('Request pending')).toBeNull();
  });

  it.each([
    ['boarded', "You're on board"],
    ['completed', 'Completed'],
  ] as const)('a %s seat reads "%s"', async (status, text) => {
    await renderWithI18n(sheet({ viewer: { role: 'booked', status } }));
    expect(screen.getByText(text)).toBeOnTheScreen();
  });
});

describe('TripDetailSheet, Cancel my seat (05 M26, M31; B36 part 5)', () => {
  it('a confirmed seat has the Cancel my seat action, which asks the page', async () => {
    const onCancel = jest.fn();
    await renderWithI18n(sheet({ viewer: { role: 'booked', status: 'confirmed', onCancel } }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel my seat' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it.each(['boarded', 'completed'] as const)('a %s seat has no cancel action', async (status) => {
    await renderWithI18n(sheet({ viewer: { role: 'booked', status, onCancel: jest.fn() } }));
    expect(screen.queryByRole('button', { name: 'Cancel my seat' })).toBeNull();
  });
});

describe('TripDetailSheet, a booked seat as the half boards draw it (issue 1418 list I)', () => {
  const TITLE = 'Monday 12 October · To CST Mar Roukoz';
  const hidden = { includeHiddenElements: true } as const;
  const booked = (over: object = {}) =>
    sheet({
      viewer: {
        role: 'booked',
        status: 'confirmed',
        onCancel: jest.fn(),
        onTripDay: jest.fn(),
        onMessage: jest.fn(),
        ...over,
      },
    });

  it('keeps the day and the campus at every height', async () => {
    await renderWithI18n(booked());
    const handle = screen.getByTestId('trip.sheet-handle');
    for (let height = 0; height < 3; height += 1) {
      expect(screen.getAllByRole('header', { name: TITLE })).toHaveLength(1);
      await fireEvent.press(handle);
    }
  });

  it('draws the message icon on its one action', async () => {
    const message = await glyphOf('tab.chats');
    await renderWithI18n(booked());
    expect(
      within(screen.getByTestId('trip.action-primary')).getByText(message, hidden),
    ).toBeOnTheScreen();
  });

  it('gives Open trip day and Cancel my seat a disc and an inset line', async () => {
    await renderWithI18n(booked());
    for (const [row, fill] of [
      ['trip.day', sys.surfaceVariant],
      ['trip.cancelSeat', sys.errorContainer],
    ] as const) {
      expect(screen.getByTestId(`${row}-disc`, hidden)).toHaveStyle({
        width: 36,
        height: 36,
        backgroundColor: fill,
      });
      expect(screen.getByTestId(`${row}-divider`, hidden)).toHaveStyle({ marginStart: 16 });
    }
  });

  it('asks the half for the room of its rows, so Cancel my seat is in view', async () => {
    const draw = jest.spyOn(BottomSheet.prototype, 'render');
    // How far the half stands over a peek that is taller than the screen's middle.
    const room = async () => {
      const summary = screen.getByTestId('trip.sheet-peek').children[0];
      if (summary === undefined || typeof summary === 'string') throw new Error('no summary');
      await fireEvent(summary, 'layout', { nativeEvent: { layout: { height: 600 } } });
      const props = (draw.mock.contexts.at(-1) as { props: { snapPoints: number[] } }).props;
      return (props.snapPoints[1] ?? 0) - (props.snapPoints[0] ?? 0);
    };
    await renderWithI18n(booked());
    expect(await room()).toBe(2 * 57);
    await screen.unmount();
    await renderWithI18n(booked({ onTripDay: undefined }));
    expect(await room()).toBe(57);
    draw.mockRestore();
  });
});

describe("TripDetailSheet, the driver's change (05 M26 strip, S0-67, S0-111; B36)", () => {
  const moved = { old: at('2026-10-12T04:25:00Z'), new: at('2026-10-12T04:35:00Z') };

  it('replaces "You\'re booked" with the strip "Departure moved: 07:25 → 07:35", a second line and Review', async () => {
    const onReview = jest.fn();
    await renderWithI18n(
      sheet({ viewer: { role: 'booked', status: 'confirmed', change: { moved, onReview } } }),
    );
    expect(screen.queryByText("You're booked")).toBeNull();
    expect(screen.getByText('Departure moved: 07:25 → 07:35')).toBeOnTheScreen();
    expect(screen.getByText('Keep your seat or cancel for free')).toBeOnTheScreen();
    const strip = screen.getByRole('button', {
      name: 'Departure moved: 07:25 → 07:35, Keep your seat or cancel for free, Review',
    });
    expectTouchTarget(strip);
    // An `info` strip (07 §5.9, S0-67), not the late-risk look of a warning.
    expect(strip).toHaveStyle({ backgroundColor: tokens.color.ext.infoContainer });
    await fireEvent.press(strip);
    expect(onReview).toHaveBeenCalledTimes(1);
  });

  it('a change that moves no departure reads "The driver changed this trip"', async () => {
    await renderWithI18n(
      sheet({
        viewer: {
          role: 'booked',
          status: 'confirmed',
          change: { moved: null, onReview: jest.fn() },
        },
      }),
    );
    expect(screen.getByText('The driver changed this trip')).toBeOnTheScreen();
    expect(screen.queryByText(/Departure moved/)).toBeNull();
  });
});

describe('TripDetailSheet, the stops of a viewer without a seat (05 P3, S0-95; DS-11)', () => {
  const stops = {
    entries: [
      { kind: 'origin' as const, at: at('2026-10-12T04:25:00Z'), place: 'Jounieh' },
      { kind: 'pickup' as const, index: 1, who: 'prospect' as const, area: 'Dekwaneh' },
      { kind: 'campus' as const, campus: 'CST Mar Roukoz' },
    ],
    promise: { campus: 'CST Mar Roukoz', at: at('2026-10-12T04:55:00Z') },
    booked: 1,
  };

  it('lists them under the trip card, another rider only as an approximate area', async () => {
    await renderWithI18n(sheet({ stops }));
    expect(screen.getByTestId('trip.stops')).toBeOnTheScreen();
    expect(screen.getByText('Near Dekwaneh (approximate)')).toBeOnTheScreen();
    expect(screen.getByText('Jounieh')).toBeOnTheScreen();
  });

  it('shows no list when none is given', async () => {
    await renderWithI18n(sheet());
    expect(screen.queryByTestId('trip.stops')).toBeNull();
  });
});

describe('TripDetailSheet, the three heights (05 §4.9, S0-66; M26)', () => {
  const stops = {
    entries: [
      { kind: 'origin' as const, at: at('2026-10-12T04:25:00Z'), place: 'Jounieh' },
      { kind: 'pickup' as const, index: 1, who: 'prospect' as const, area: 'Dekwaneh' },
      { kind: 'campus' as const, campus: 'CST Mar Roukoz' },
    ],
    promise: { campus: 'CST Mar Roukoz', at: at('2026-10-12T04:55:00Z') },
    booked: 1,
  };

  it('is the three-height sheet: its handle is the "Show more" button', async () => {
    await renderWithI18n(sheet());
    expect(screen.getByTestId('trip.sheet')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Show more' })).toBeOnTheScreen();
  });

  it('keeps the title and the driver row at peek, and the stop list for the half height', async () => {
    await renderWithI18n(sheet({ stops }));
    const peek = within(screen.getByTestId('trip.sheet-peek'));
    expect(peek.getByText('Mon 12 Oct · To CST Mar Roukoz')).toBeOnTheScreen();
    expect(peek.getByRole('button', { name: KARIM })).toBeOnTheScreen();
    expect(peek.queryByTestId('trip.stops')).toBeNull();
    expect(
      within(screen.getByTestId('trip.sheet-content')).getByTestId('trip.stops'),
    ).toBeOnTheScreen();
  });

  it('keeps the strip of a state at peek, with the title', async () => {
    await renderWithI18n(sheet({ viewer: { role: 'requested', onWithdraw: jest.fn() } }));
    expect(
      within(screen.getByTestId('trip.sheet-peek')).getByText('Request pending'),
    ).toBeOnTheScreen();
  });

  it("pins the viewer's action in the bar, outside the sheet's own content", async () => {
    await renderWithI18n(sheet());
    const bar = within(screen.getByTestId('trip.sheet-bar'));
    expect(bar.getByTestId('trip.action-primary')).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('trip.sheet-content')).queryByTestId('trip.action-primary'),
    ).toBeNull();
  });

  it('still opens as a sheet for a viewer with no action, with nothing in the bar', async () => {
    await renderWithI18n(sheet({ viewer: { role: 'booked', status: 'boarded' } }));
    expect(screen.getByRole('button', { name: 'Show more' })).toBeOnTheScreen();
    expect(screen.queryByTestId('trip.action-primary')).toBeNull();
  });

  it('puts a blank strip in the bar of such a viewer, so the sheet rests above the bottom inset', async () => {
    await renderWithI18n(sheet({ viewer: { role: 'booked', status: 'boarded' } }));
    const strip = within(screen.getByTestId('trip.sheet-bar')).getByTestId('trip.sheet-bar-inset');
    expect(
      (StyleSheet.flatten(strip.props.style as object) as { height: number }).height,
    ).toBeGreaterThan(0);
  });

  it('tells the page the height it rests at, so the map keeps its markers in the open part', async () => {
    const onSheetHeight = jest.fn<void, [number]>();
    await renderWithI18n(sheet({ onSheetHeight }));
    expect(onSheetHeight).toHaveBeenCalledWith(expect.any(Number));
    expect(onSheetHeight.mock.lastCall?.[0]).toBeGreaterThan(0);
  });
});

const NOTICE = 'the notice';
describe("TripDetailSheet, the route's notice (05 §4.1 S-ERR: in the sheet's head)", () => {
  it('draws it', async () => {
    await renderWithI18n(sheet({ notice: <Text>{NOTICE}</Text> }));
    expect(screen.getByText(NOTICE)).toBeOnTheScreen();
  });
});
