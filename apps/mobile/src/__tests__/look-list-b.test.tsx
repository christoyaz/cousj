// Issue 1418, list B: sizes, spacing and marks as the boards of M02, M08, M11 and M43 draw them. The names are
// fictitious.
import { screen } from '@testing-library/react-native';
import { createElement, Fragment, useImperativeHandle, type ReactNode, type Ref } from 'react';
import { Dimensions, Platform, StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import { tokens } from '@cousj/design-tokens';
import { glyphOf } from '../test/glyph';
import { renderWithI18n } from '../test/render';
import { WelcomeScreen } from '../features/auth/screens/WelcomeScreen';
import { TopOffset } from '../ui/RibbonFrame';
import { AttentionLine } from '../features/home/components/AttentionLine';
import { DriverAttestationScreen } from '../features/onboarding/screens/DriverAttestationScreen';
import { NotificationRow } from '../ui/NotificationRow';
import { WhereToCard } from '../ui/WhereToCard';

// The library's modal draws its children in place (the sheet tests cover the sheet itself).
function MockBottomSheetModal({ ref, children }: { ref?: Ref<unknown>; children?: ReactNode }) {
  useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
  return createElement(Fragment, null, children);
}
jest.mock('@gorhom/bottom-sheet', () => ({
  ...jest.requireActual<object>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const noop = () => undefined;
const TITLE = 'Request accepted';
const style = (node: { props: Record<string, unknown> }) =>
  StyleSheet.flatten(node.props['style'] as ViewStyle & TextStyle);
const hidden = { includeHiddenElements: true } as const;
describe('Welcome (M02)', () => {
  it('starts the column near the top and sets the headline in two even lines', async () => {
    await renderWithI18n(<WelcomeScreen state={{ kind: 'ready' }} onSignIn={noop} onHelp={noop} />);
    expect(screen.getByRole('header').props['textBreakStrategy']).toBe('balanced');
    expect(style(screen.getByTestId('welcome.column'))).not.toHaveProperty('justifyContent');
    expect(screen.getByTestId('welcome.lead', hidden)).toBeOnTheScreen();
  });

  it('takes room from above the logo when the text is large', async () => {
    const at = (fontScale: number) =>
      jest
        .spyOn(Dimensions, 'get')
        .mockReturnValue({ width: 360, height: 800, scale: 3, fontScale });
    const lead = async () => {
      const view = await renderWithI18n(
        <WelcomeScreen state={{ kind: 'ready' }} onSignIn={noop} onHelp={noop} />,
      );
      const { height } = style(screen.getByTestId('welcome.lead', hidden));
      await view.unmount();
      return Number(height);
    };
    at(1);
    const normal = await lead();
    at(2);
    expect(await lead()).toBeLessThan(normal);
    jest.restoreAllMocks();
  });

  it("takes the environment ribbon's height off the space above the logo", async () => {
    jest
      .spyOn(Dimensions, 'get')
      .mockReturnValue({ width: 360, height: 800, scale: 3, fontScale: 1 });
    await renderWithI18n(
      <TopOffset.Provider value={48}>
        <WelcomeScreen state={{ kind: 'ready' }} onSignIn={noop} onHelp={noop} />
      </TopOffset.Provider>,
    );
    expect(style(screen.getByTestId('welcome.lead', hidden)).height).toBe(132); // 180 less the head
    jest.restoreAllMocks();
  });

  it('draws the members-only line small, and an error message larger', async () => {
    await renderWithI18n(<WelcomeScreen state={{ kind: 'ready' }} onSignIn={noop} onHelp={noop} />);
    expect(style(screen.getByTestId('welcome.line')).fontSize).toBe(
      tokens.font.role.caption[Platform.OS as 'ios' | 'android'].fontSize,
    );
  });

  it('keeps an error message at its size', async () => {
    await renderWithI18n(
      <WelcomeScreen
        state={{ kind: 'ready', notice: 'sessionExpired' }}
        onSignIn={noop}
        onHelp={noop}
      />,
    );
    expect(style(screen.getByTestId('welcome.line')).fontSize).toBe(
      tokens.font.role.secondary[Platform.OS as 'ios' | 'android'].fontSize,
    );
  });
});

describe('Driver facts (M08)', () => {
  it('draws the board’s marks', async () => {
    const [documents, position] = [await glyphOf('noDocuments'), await glyphOf('positionRing')];
    await renderWithI18n(<DriverAttestationScreen onConfirm={noop} />);
    expect(screen.getByTestId('driver-fact-documents-icon', hidden)).toHaveTextContent(documents);
    expect(screen.getByTestId('driver-fact-position-icon', hidden)).toHaveTextContent(position);
  });
});

describe('Home (M11)', () => {
  it('rings the bell on the attention line', async () => {
    const bell = await glyphOf('attention');
    await renderWithI18n(
      <AttentionLine
        attention={{ requestsToAnswer: 1, invites: 0, tripChanges: 0 }}
        onOpen={noop}
      />,
    );
    expect(screen.getByText(bell, hidden)).toBeOnTheScreen();
  });

  it('draws Offer a ride’s mark at 36 dp', async () => {
    await renderWithI18n(<WhereToCard onWhereTo={noop} onOffer={noop} />);
    expect(style(screen.getByTestId('home.offerRide.mark', hidden))).toMatchObject({
      width: 36,
      height: 36,
    });
  });
});

describe('Notifications (M43)', () => {
  it('puts the time beside the title when there is no second line', async () => {
    await renderWithI18n(
      <NotificationRow icon="time" title={TITLE} time="07:40" unread={false} onPress={noop} />,
    );
    expect(screen.getByTestId('notification-row-title').props['numberOfLines']).toBe(2);
    expect(screen.getByTestId('notification-row-headline')).toHaveTextContent(
      /Request accepted.*07:40/,
    );
  });
});
