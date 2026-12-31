// SheetTitle: the title of a pop-up sheet's content. It is one header element, and a sheet that holds it
// (ModalSheet) gives it the screen reader's focus once open (05 §14). Outside a sheet it is only a header.
// Paper's Text gives its ref no node to focus, so the header is a View around the title.
import { createContext, useContext } from 'react';
import { Platform, type StyleProp, View, type ViewStyle } from 'react-native';
import { useAppTheme } from '../theme/theme';
import { AppText, type TextRole } from './AppText';

/** The enclosing sheet's holder for its title's node; null outside a sheet. */
export const SheetTitleContext = createContext<((node: View | null) => void) | null>(null);

/** A sheet's title as the boards draw it: 24/32 on Android, 22/28 on the iPhone (issue 1418, system-10). */
export const sheetTitleRole = (): TextRole =>
  Platform.OS === 'android' ? 'screenTitleLarge' : 'screenTitle';

export function SheetTitle({
  title,
  style,
  role,
}: {
  title: string;
  style?: StyleProp<ViewStyle>;
  /** A step's title inside a sheet, drawn smaller (M62's category). */
  role?: TextRole;
}) {
  const theme = useAppTheme();
  const hold = useContext(SheetTitleContext);
  return (
    <View
      ref={hold ?? undefined}
      testID="sheet-title"
      accessible
      accessibilityRole="header"
      accessibilityLabel={title}
      style={style}
    >
      <AppText
        role={role ?? sheetTitleRole()}
        accessibilityRole="none"
        style={{ color: theme.colors.onSurface }}
      >
        {title}
      </AppText>
    </View>
  );
}
