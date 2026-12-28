// StatusChip (07 §5.7, S0-69): no pill. A state is its 18 dp icon and its word in the state's ink, the word
// in the secondary size; it is text, never a button. B05 takes the ink, the icon and the label; the
// exhaustive status table joins with the status enums (02 §4).
import { tokens } from '@cousj/design-tokens';
import { icons, type AppIconName } from '@cousj/design-tokens/icons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { renderWithI18n } from '../test/render';
import { StatusChip, type StatusInk } from './StatusChip';
import { androidFace } from '../test/android-face';

const { ext, sys } = tokens.color;
const CONFIRMED = 'Confirmed';
const glyph = (name: AppIconName) =>
  String.fromCodePoint(
    (MaterialCommunityIcons.glyphMap as Record<string, number>)[icons[name].mdi ?? ''] ?? 0,
  );

describe('StatusChip (07 §5.7)', () => {
  afterEach(() => jest.restoreAllMocks());

  const INKS: [StatusInk, AppIconName, string, string][] = [
    ['success', 'status.ok', 'Confirmed', ext.success],
    ['neutral', 'status.pending', 'Pending', sys.onSurfaceVariant],
    ['error', 'cancel', 'Cancelled by driver', sys.error],
    ['primary', 'seats', 'On board', sys.primary],
    ['warning', 'absent', 'Marked absent', ext.warning],
    ['info', 'status.info', 'Under review', ext.info],
  ];

  it.each(INKS)('%s: the %s icon and the word %p in %s', async (ink, icon, label, colour) => {
    await renderWithI18n(<StatusChip ink={ink} icon={icon} label={label} testID="chip" />);
    expect(screen.getByText(label)).toHaveStyle({
      color: colour,
      fontSize: tokens.font.role.secondary.ios.fontSize,
    });
    expect(screen.getByText(glyph(icon), { includeHiddenElements: true })).toHaveStyle({
      color: colour,
      fontSize: tokens.size.iconSm,
    });
    const chip = screen.getByTestId('chip');
    expect(chip.props.style).not.toHaveProperty('backgroundColor');
    expect(chip.props.style).not.toHaveProperty('borderRadius');
  });

  it.each(['ios', 'android'] as const)(
    'on %s the word is the secondary size, semibold: sectionTitle’s style (05 §4.6), not a header',
    async (os) => {
      jest.replaceProperty(Platform, 'OS', os);
      await renderWithI18n(<StatusChip ink="success" icon="status.ok" label={CONFIRMED} />);
      const { fontSize, lineHeight, fontWeight } = tokens.font.role.sectionTitle[os];
      expect({ fontSize, lineHeight, fontWeight }).toEqual(
        os === 'ios'
          ? { fontSize: 15, lineHeight: 20, fontWeight: '600' }
          : { fontSize: 14, lineHeight: 20, fontWeight: '500' },
      );
      expect(screen.getByText(CONFIRMED)).toHaveStyle({
        fontSize,
        lineHeight,
        ...androidFace(fontWeight, os),
      });
      expect(screen.queryByRole('header')).toBeNull();
    },
  );

  it('is not a button, and its icon is not read', async () => {
    await renderWithI18n(<StatusChip ink="success" icon="status.ok" label={CONFIRMED} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(glyph('status.ok'))).toBeNull();
    expect(screen.getByText(CONFIRMED)).toBeOnTheScreen();
  });

  it('takes only the six inks', async () => {
    await renderWithI18n(
      // @ts-expect-error -- no ink outside 07 §5.7's six
      <StatusChip ink="red" icon="status.ok" label={CONFIRMED} />,
    );
    expect(screen.getByText('Confirmed')).toBeOnTheScreen();
  });
});
