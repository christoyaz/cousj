// MapUnavailable (05 §4.1, M11 S0-88; M17): where a map cannot be drawn, the map's place is a plain background
// with the off-map icon and one line, "Map unavailable"; the screen's card keeps working over it. The caller
// places it over, or instead of, the map and gives the height its own card covers, so the line sits in the part
// left free.
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { EmptyState } from './EmptyState';
import { useAnnounce } from './useAnnounce';

export interface MapUnavailableProps {
  /** The height the screen's card covers at the bottom. */
  bottomInset?: number;
  testID?: string;
}

export function MapUnavailable({
  bottomInset = 0,
  testID = 'map-unavailable',
}: MapUnavailableProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const line = t('map.unavailable');
  // It takes the map's place without a tap (05 §14 4.1.3): iOS is told, TalkBack reads the live region.
  useAnnounce(line);
  return (
    <View
      testID={testID}
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        start: 0,
        end: 0,
        justifyContent: 'center',
        paddingBottom: bottomInset,
        backgroundColor: theme.colors.background,
      }}
    >
      <View testID={`${testID}-live`} accessibilityLiveRegion="polite">
        <EmptyState icon="mapOff" text={line} testID={`${testID}-line`} />
      </View>
    </View>
  );
}
