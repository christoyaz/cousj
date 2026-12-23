// The headline of a first-run page (05 §4.11, S0-78): `font.brand.headline`, 28/36 at weight 800, navy, a
// header for the screen reader. In the brand font once it has loaded (theme/brand-font.ts). It grows with the OS text size.
import { Text } from 'react-native';
import { useBrandStyle } from '../../../theme/brand-font';
import { useAppTheme } from '../../../theme/theme';

export function PageHeadline({ text }: { text: string }) {
  const theme = useAppTheme();
  const brand = useBrandStyle('headline');
  return (
    <Text
      accessibilityRole="header"
      style={{ ...brand, color: theme.colors.primary, textAlign: 'auto' }}
    >
      {text}
    </Text>
  );
}
