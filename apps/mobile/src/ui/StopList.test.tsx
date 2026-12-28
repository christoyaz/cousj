// StopList (07 §5.4; the a11y annotation P11; 05 P3, S0-34, S0-95): the route as a list, the map's text
// twin. Each row is one element read as one whole sentence in the row's visual order (number, name, stop
// kind, place, time, status): before acceptance another rider's stop is an approximate area with no name;
// after it the short name ("Maya K."), never "Verified"; the viewer's own stop says "you" with a You chip;
// on trip day a status (Waiting, Picked up, Absent, Dropped). The departure, the campus, and the promise
// row last. The container is a list.
import { Dimensions } from 'react-native';
import { tokens } from '@cousj/design-tokens';
import { screen } from '@testing-library/react-native';
import { renderWithI18n, visibleTexts } from '../test/render';
import { textStyle } from './AppText';
import { StopList, type StopEntry } from './StopList';

// Mon 12 Oct 2026 in Beirut (UTC+3).
const at = (hhmm: string) => new Date(`2026-10-12T${hhmm}:00+03:00`);

const PROSPECT_VIEW: StopEntry[] = [
  { kind: 'origin', at: at('07:20'), place: 'Jal el Dib' },
  { kind: 'pickup', index: 1, at: at('07:37'), who: 'you', place: 'Kaslik exit' },
  { kind: 'pickup', index: 2, at: at('07:44'), who: 'prospect', area: 'Dekwaneh' },
  { kind: 'campus', at: at('07:52'), campus: 'CST Mar Roukoz' },
];

const BOOKED_VIEW: StopEntry[] = [
  { kind: 'origin', at: at('07:20'), place: 'Jal el Dib', name: 'Karim H.' },
  { kind: 'pickup', index: 1, at: at('07:37'), who: 'you', place: 'Kaslik exit' },
  {
    kind: 'pickup',
    index: 2,
    at: at('07:44'),
    who: 'rider',
    name: 'Maya K.',
    place: 'Jdeideh bridge',
    status: 'waiting',
  },
  { kind: 'campus', at: at('07:52'), campus: 'CST Mar Roukoz' },
];

const PROMISE = { campus: 'CST Mar Roukoz', at: at('07:55') };

describe('StopList (07 §5.4)', () => {
  it('writes each time in the titleSmall role, as no header (§5.4 Row)', async () => {
    await renderWithI18n(<StopList stops={PROSPECT_VIEW} />);
    const { fontSize, fontWeight } = textStyle('sectionTitle', 'ios');
    expect(screen.getByText('07:20', { includeHiddenElements: true })).toHaveStyle({
      fontSize,
      fontWeight,
    });
    expect(screen.queryByRole('header')).not.toBeOnTheScreen();
  });

  it('is a list of one element per stop, each read as one sentence, in route order', async () => {
    await renderWithI18n(<StopList stops={PROSPECT_VIEW} />);
    // The container is not itself focusable (its rows are), so it is found by id and checked by prop.
    expect(screen.getByTestId('stop-list')).toHaveProp('accessibilityRole', 'list');
    const rows = screen
      .getAllByTestId(/^stop-list-row-\d+$/)
      .map((row) => row.props.accessibilityLabel as string);
    expect(rows).toEqual([
      'Departure, Jal el Dib, about 07:20',
      'Stop 1, you, pickup, Kaslik exit, about 07:37',
      'Stop 2, near Dekwaneh (approximate), about 07:44',
      'CST Mar Roukoz, about 07:52',
    ]);
  });

  it('before acceptance shows another rider’s stop as an area with no name', async () => {
    await renderWithI18n(<StopList stops={PROSPECT_VIEW} />);
    const texts = visibleTexts();
    expect(texts).toContain('Near Dekwaneh (approximate)');
    expect(texts).toContain('07:44');
    expect(texts).not.toContain('Maya K.');
  });

  it('after acceptance shows the short name, the kind and place, and the trip-day status', async () => {
    await renderWithI18n(<StopList stops={BOOKED_VIEW} />);
    const texts = visibleTexts();
    expect(texts).toEqual(
      expect.arrayContaining([
        'Karim H.',
        'Departure · Jal el Dib',
        'Maya K.',
        'Pickup · Jdeideh bridge',
        'Waiting',
      ]),
    );
    expect(screen.getByTestId('stop-list-row-2').props.accessibilityLabel).toBe(
      'Stop 2, Maya K., pickup, Jdeideh bridge, about 07:44, waiting',
    );
    expect(screen.getByTestId('stop-list-row-0').props.accessibilityLabel).toBe(
      'Karim H., departure, Jal el Dib, about 07:20',
    );
  });

  it('never says Verified on a stop row', async () => {
    await renderWithI18n(<StopList stops={BOOKED_VIEW} promise={PROMISE} />);
    expect(screen.queryByText(/Verified/)).toBeNull();
    screen
      .getAllByTestId(/^stop-list-row-\d+$/)
      .forEach((row) => expect(row.props.accessibilityLabel).not.toMatch(/Verified/));
  });

  it('shows markup in a place a member named as plain text (PT-XSS-01)', async () => {
    const place = '<b>hi</b> [tap](https://example.test)';
    await renderWithI18n(<StopList stops={[{ kind: 'origin', at: at('07:20'), place }]} />);
    expect(visibleTexts()).toContain(place);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('marks the viewer’s own stop with a You chip', async () => {
    await renderWithI18n(<StopList stops={BOOKED_VIEW} />);
    expect(screen.getByTestId('stop-list-row-1-you')).toBeOnTheScreen();
    expect(visibleTexts()).toContain('You');
  });

  it.each([
    ['boarded', 'Picked up', 'picked up'],
    ['no_show', 'Absent', 'absent'],
  ] as const)('says a pickup that is %s', async (status, shown, spoken) => {
    const stops: StopEntry[] = [
      {
        kind: 'pickup',
        index: 1,
        at: at('07:44'),
        who: 'rider',
        name: 'Maya K.',
        place: 'Jdeideh bridge',
        status,
      },
    ];
    await renderWithI18n(<StopList stops={stops} />);
    expect(visibleTexts()).toContain(shown);
    expect(screen.getByTestId('stop-list-row-0').props.accessibilityLabel).toBe(
      `Stop 1, Maya K., pickup, Jdeideh bridge, about 07:44, ${spoken}`,
    );
  });

  it('says a drop-off, and a drop-off that is done', async () => {
    const stops: StopEntry[] = [
      {
        kind: 'dropoff',
        index: 1,
        at: at('17:40'),
        who: 'rider',
        name: 'Maya K.',
        place: 'Kaslik exit',
      },
      {
        kind: 'dropoff',
        index: 2,
        at: at('17:52'),
        who: 'rider',
        name: 'Elie N.',
        place: 'Jounieh',
        status: 'dropped',
      },
    ];
    await renderWithI18n(<StopList stops={stops} />);
    expect(visibleTexts()).toEqual(expect.arrayContaining(['Drop-off · Kaslik exit', 'Dropped']));
    expect(screen.getByTestId('stop-list-row-0').props.accessibilityLabel).toBe(
      'Stop 1, Maya K., drop-off, Kaslik exit, about 17:40',
    );
    expect(screen.getByTestId('stop-list-row-1').props.accessibilityLabel).toBe(
      'Stop 2, Elie N., drop-off, Jounieh, about 17:52, dropped',
    );
  });

  it('ends with the driver’s promise to the campus, after the stops', async () => {
    await renderWithI18n(<StopList stops={PROSPECT_VIEW} promise={PROMISE} />);
    const texts = visibleTexts();
    const line = 'Promise: at CST Mar Roukoz by 07:55';
    expect(texts[texts.length - 1]).toBe(line);
  });

  // Review of B14b part 2: a status that does not belong to the stop's kind is neither shown nor said.
  it('reads a pickup marked dropped without a status, and shows no chip', async () => {
    const stops: StopEntry[] = [
      {
        kind: 'pickup',
        index: 1,
        at: at('07:44'),
        who: 'rider',
        name: 'Maya K.',
        place: 'Jdeideh bridge',
        status: 'dropped',
      },
    ];
    await renderWithI18n(<StopList stops={stops} />);
    expect(screen.getByTestId('stop-list-row-0').props.accessibilityLabel).toBe(
      'Stop 1, Maya K., pickup, Jdeideh bridge, about 07:44',
    );
    expect(screen.queryByTestId('stop-list-row-0-status')).toBeNull();
    expect(visibleTexts()).not.toContain('Dropped');
  });

  it('a row with no time is read and drawn without one (a stop the server shows only as an area)', async () => {
    await renderWithI18n(
      <StopList
        stops={[
          { kind: 'origin', at: at('07:20'), place: 'Jal el Dib' },
          { kind: 'pickup', index: 1, who: 'prospect', area: 'Dekwaneh' },
          { kind: 'campus', campus: 'CST Mar Roukoz' },
        ]}
        promise={PROMISE}
      />,
    );
    const rows = screen
      .getAllByTestId(/^stop-list-row-\d+$/)
      .map((row) => row.props.accessibilityLabel as string);
    expect(rows).toEqual([
      'Departure, Jal el Dib, about 07:20',
      'Stop 1, near Dekwaneh (approximate)',
      'CST Mar Roukoz',
    ]);
    const texts = visibleTexts();
    expect(texts).toContain('Near Dekwaneh (approximate)');
    expect(texts).toContain('07:20');
    // The only other time on the list is the promise's line.
    expect(texts.filter((text) => /\d\d:\d\d/.test(text))).toHaveLength(2);
  });
});

// useWindowDimensions reads Dimensions.get('window'), the one shared object.
const textSize = (fontScale: number) =>
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 320, height: 640, scale: 2, fontScale });

describe('StopList columns and promise (issue 1418, find-17 and find-18)', () => {
  it('keeps a 44 dp navy time slot on every row, with or without a time', async () => {
    const untimed: StopEntry[] = [
      { kind: 'origin', at: at('07:20'), place: 'Jal el Dib' },
      { kind: 'campus', campus: 'CST Mar Roukoz' },
    ];
    textSize(1);
    await renderWithI18n(<StopList stops={untimed} />);
    for (const slot of screen.getAllByTestId(/-time$/, { includeHiddenElements: true })) {
      expect(slot).toHaveStyle({ minWidth: 44, minHeight: 24, justifyContent: 'center' });
    }
    expect(screen.getAllByTestId(/-time$/, { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.getByText('07:20', { includeHiddenElements: true })).toHaveStyle({
      color: tokens.color.sys.primary,
    });
    jest.restoreAllMocks();
  });

  it('writes the promise as body text in the text colour', async () => {
    await renderWithI18n(<StopList stops={PROSPECT_VIEW} promise={PROMISE} />);
    expect(screen.getByText(/Promise/)).toHaveStyle({
      color: tokens.color.sys.onSurface,
      fontSize: textStyle('body', 'ios').fontSize,
    });
  });

  it('widens the slot with the text size on rows without a time too', async () => {
    textSize(2);
    await renderWithI18n(<StopList stops={[{ kind: 'campus', campus: 'CST Mar Roukoz' }]} />);
    expect(screen.getByTestId('stop-list-row-0-time', { includeHiddenElements: true })).toHaveStyle(
      {
        minWidth: 88,
      },
    );
    jest.restoreAllMocks();
  });
});
