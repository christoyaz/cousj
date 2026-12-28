// Issue 1418, list B: sizes, spacing and marks as the boards of M02, M08, M11, M38 and M43 draw them. The names are
// fictitious.
import { screen } from '@testing-library/react-native';
import { createElement, Fragment, useImperativeHandle, type ReactNode, type Ref } from 'react';
import { StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { tokens } from '@cousj/design-tokens';
import { icons, type AppIconName } from '@cousj/design-tokens/icons';
import { renderWithI18n } from '../test/render';
import { WelcomeScreen } from '../features/auth/screens/WelcomeScreen';
import { AttentionLine } from '../features/home/components/AttentionLine';
import { LegalMarkdown } from '../features/legal/components/LegalMarkdown';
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
const style = (node: { props: Record<string, unknown> }) =>
  StyleSheet.flatten(node.props['style'] as ViewStyle & TextStyle);
const hidden = { includeHiddenElements: true } as const;
/** The icon font's character for one of the app's icon names. */
const glyph = (name: AppIconName) =>
  String.fromCodePoint(
    (MaterialCommunityIcons.glyphMap as Record<string, number>)[icons[name].mdi ?? ''] ?? 0,
  );

describe('Welcome (M02)', () => {
  it('starts the column near the top and sets the headline in two even lines', async () => {
    await renderWithI18n(<WelcomeScreen state={{ kind: 'ready' }} onSignIn={noop} onHelp={noop} />);
    expect(screen.getByRole('header').props['textBreakStrategy']).toBe('balanced');
    expect(style(screen.getByTestId('welcome.column'))).not.toHaveProperty('justifyContent');
    expect(screen.getByTestId('welcome.lead', hidden)).toBeOnTheScreen();
  });

  it('draws the members-only line small, and an error message larger', async () => {
    await renderWithI18n(<WelcomeScreen state={{ kind: 'ready' }} onSignIn={noop} onHelp={noop} />);
    expect(style(screen.getByTestId('welcome.line')).fontSize).toBe(
      tokens.font.role.caption.android.fontSize,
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
      tokens.font.role.secondary.android.fontSize,
    );
  });
});

describe('Driver facts (M08)', () => {
  it('keeps the two tick rows together and draws the board’s marks', async () => {
    await renderWithI18n(<DriverAttestationScreen onConfirm={noop} />);
    expect(style(screen.getByTestId('driver-ticks'))).toMatchObject({ gap: 0 });
    expect(screen.getByTestId('driver-fact-documents-icon', hidden).props['children']).toBe(
      glyph('noDocuments'),
    );
    expect(screen.getByTestId('driver-fact-position-icon', hidden).props['children']).toBe(
      glyph('positionRing'),
    );
  });
});

describe('Home (M11)', () => {
  it('rings the bell on the attention line', async () => {
    await renderWithI18n(
      <AttentionLine
        attention={{ requestsToAnswer: 1, invites: 0, tripChanges: 0 }}
        onOpen={noop}
      />,
    );
    expect(screen.getByText(glyph('attention'), hidden)).toBeOnTheScreen();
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
      <NotificationRow icon="time" title="Request accepted" time="07:40" onPress={noop} />,
    );
    expect(screen.getByTestId('notification-row-headline')).toHaveTextContent(
      /Request accepted.*07:40/,
    );
  });
});

describe('Live consent text (M38)', () => {
  it('can be set at the secondary size', async () => {
    await renderWithI18n(<LegalMarkdown bodyMd="Your location is never stored." compact />);
    expect(style(screen.getByText('Your location is never stored.')).fontSize).toBe(
      tokens.font.role.secondary.android.fontSize,
    );
  });
});
