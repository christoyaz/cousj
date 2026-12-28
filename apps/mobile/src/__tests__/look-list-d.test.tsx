// Issue 1418, list D: the publish review, the published page and the passenger rows as the boards of M16, M20, M21
// and M28 draw them. The names and places are fictitious.
import { screen } from '@testing-library/react-native';
import { Platform, StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import { tokens } from '@cousj/design-tokens';
import { glyphOf } from '../test/glyph';
import { renderWithI18n } from '../test/render';
import { PublishReviewScreen } from '../features/publish/screens/PublishReviewScreen';
import { PublishedScreen } from '../features/publish/screens/PublishedScreen';
import type { PublishForm } from '../features/publish/form';
import { PassengerPinRow } from '../features/trip/screens/PassengerPinRow';
import { ListRow } from '../ui/ListRow';

const noop = () => undefined;
const PLACE = 'Kaslik exit';
const os = Platform.OS as 'ios' | 'android';
const style = (node: { props: Record<string, unknown> }) =>
  StyleSheet.flatten(node.props['style'] as ViewStyle & TextStyle);
const hidden = { includeHiddenElements: true } as const;
const campus = { code: 'CST', short_name: 'CST Mar Roukoz' };
const form = {
  direction: 'to_campus',
  campusId: 'c1',
  place: { label: 'Kaslik exit' },
  day: '2026-12-15',
  leaveAt: '07:25',
  arriveBy: '08:05',
  seats: 3,
  repeat: false,
} as unknown as PublishForm;

describe('Publish review (M20)', () => {
  it('draws the facts as rows: an icon disc, a title and a grey second line, with dividers', async () => {
    await renderWithI18n(
      <PublishReviewScreen form={form} campus={campus} onBack={noop} onPublish={noop} />,
    );
    expect(screen.getByText('To CST Mar Roukoz')).toBeOnTheScreen();
    for (const id of ['place', 'when', 'seats']) {
      expect(style(screen.getByTestId(`publish-fact-${id}`))).toMatchObject({
        minHeight: 56,
        borderBottomWidth: 1,
      });
      expect(style(screen.getByTestId(`publish-fact-${id}-disc`, hidden))).toMatchObject({
        width: 36,
        height: 36,
      });
    }
  });

  it('puts the campus first on the way from campus', async () => {
    await renderWithI18n(
      <PublishReviewScreen
        form={{ ...form, direction: 'from_campus', arriveBy: null }}
        campus={campus}
        onBack={noop}
        onPublish={noop}
      />,
    );
    expect(screen.getByTestId('publish-fact-place')).toHaveTextContent(
      'From CST Mar RoukozKaslik exit',
      { exact: false },
    );
  });
});

describe('Published (M21)', () => {
  it('draws the 72 dp pale disc with the filled check and the board’s text sizes', async () => {
    const check = await glyphOf('published');
    await renderWithI18n(
      <PublishedScreen
        day="2026-12-15"
        direction="to_campus"
        campus="CST Mar Roukoz"
        onDone={noop}
      />,
    );
    expect(style(screen.getByTestId('published-mark', hidden))).toMatchObject({
      width: 72,
      height: 72,
      backgroundColor: tokens.color.ext.tealWash,
    });
    expect(screen.getByText(check, hidden)).toBeOnTheScreen();
    expect(screen.getByTestId('published-body')).toBeOnTheScreen();
    expect(style(screen.getByText('Tue 15 Dec · To CST Mar Roukoz')).fontSize).toBe(
      tokens.font.role.secondary[os].fontSize,
    );
    expect(style(screen.getByText('Done')).fontSize).toBe(
      tokens.font.role.buttonLarge[os].fontSize,
    );
  });
});

describe('A matching passenger (M28)', () => {
  const pin = {
    id: 'p1',
    passenger: { firstName: 'Rana', lastName: 'Nassar', verified: false },
    area: { locality: 'Kaslik' },
    timeKind: 'arrive_by',
    neededAt: '2026-12-15T06:00:00+00:00',
    note: null,
    estDetourS: 60,
    invited: false,
  } as unknown as Parameters<typeof PassengerPinRow>[0]['pin'];

  it('marks the selected row with a light fill, and ends the top line with the detour', async () => {
    await renderWithI18n(
      <PassengerPinRow testID="row" pin={pin} selected showNote={false} onSelect={noop} />,
    );
    expect(style(screen.getByTestId('row')).backgroundColor).toBe(
      tokens.color.ext.chatBubbleTheirs,
    );
    expect(style(screen.getByTestId('row-detour'))).toMatchObject({ marginStart: 'auto' });
  });
});

describe('A row that centres the map (M17)', () => {
  it('can drop its chevron and draw a divider under itself', async () => {
    const chevron = await glyphOf('chevron.next');
    await renderWithI18n(
      <ListRow title={PLACE} chevron={false} divider testID="row" onPress={noop} />,
    );
    expect(screen.queryByText(chevron, hidden)).toBeNull();
    expect(style(screen.getByTestId('row'))).toMatchObject({ borderBottomWidth: 1 });
  });
});
