// A white card floating over a map at 07's elevation level 2 (07 §3.5), as MapControls' buttons are: the pin
// screen's search bar and its results (B94). Features use this, never Paper's Surface.
import type { ReactNode } from 'react';
import { Surface } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';

export function FloatingSurface({
  children,
  pill = false,
  live = false,
}: {
  children: ReactNode;
  /** Fully round ends (a search bar); left out, the card radius. */
  pill?: boolean;
  /** Its new content is read out (Android). */
  live?: boolean;
}) {
  const theme = useAppTheme();
  return (
    <Surface
      elevation={2}
      accessibilityLiveRegion={live ? 'polite' : 'none'}
      style={{
        backgroundColor: theme.colors.surface,
        borderRadius: pill ? theme.radius.full : theme.radius.md,
      }}
    >
      {children}
    </Surface>
  );
}
