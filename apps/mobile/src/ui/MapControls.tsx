// MapControls (07 §5.3; 05 §4.9; S0-66): the column of 48 dp round buttons over a map, white (`surface`) at
// 07's elevation level 2 with no edge (AppIconButton's floating form; issue 1418 system-7), each named: Zoom in
// and Zoom out, the single-pointer alternative to pinch (WCAG 2.5.1), then Show the whole route and My
// location where the screen gives their action. 8 dp between buttons. The screen places the column at its
// end side above the attribution (S0-66); it is hidden while the sheet is at full height (`hidden`).
import type { AppIconName } from '@cousj/design-tokens/icons';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { AppIconButton } from './AppIconButton';

export interface MapControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** Fits the camera to the whole route; leave out where there is no route. */
  onFitRoute?: () => void;
  /** Centres on the member's position; leave out where the screen may not use it. */
  onLocate?: () => void;
  /** True while the sheet is at full height. */
  hidden?: boolean;
  testID?: string;
}

interface ControlButton {
  key: string;
  icon: AppIconName;
  label: string;
  onPress: () => void;
}

export function MapControls({
  onZoomIn,
  onZoomOut,
  onFitRoute,
  onLocate,
  hidden = false,
  testID = 'map-controls',
}: MapControlsProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  if (hidden) return null;
  const buttons: ControlButton[] = [
    { key: 'zoomIn', icon: 'zoomIn', label: t('map.controls.zoomIn.a11y'), onPress: onZoomIn },
    { key: 'zoomOut', icon: 'zoomOut', label: t('map.controls.zoomOut.a11y'), onPress: onZoomOut },
  ];
  if (onFitRoute !== undefined) {
    buttons.push({
      key: 'fitRoute',
      icon: 'fitRoute',
      label: t('map.controls.fitRoute.a11y'),
      onPress: onFitRoute,
    });
  }
  if (onLocate !== undefined) {
    buttons.push({
      key: 'locate',
      icon: 'locate',
      label: t('map.controls.myLocation.a11y'),
      onPress: onLocate,
    });
  }
  return (
    <View testID={testID} style={{ gap: theme.space['2'] }}>
      {buttons.map((button) => (
        <AppIconButton
          key={button.key}
          icon={button.icon}
          accessibilityLabel={button.label}
          onPress={button.onPress}
          floating
          testID={`${testID}-${button.key}`}
        />
      ))}
    </View>
  );
}
