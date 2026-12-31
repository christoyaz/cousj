// The weekly trip's scope on Edit trip (05 M30, S0-111, DS-06): "Only Mon 5 Jan" or "Every Monday". The every-week
// choice also says what it reaches: this day and the days made later (update_trip_series leaves made days alone).
import { Platform, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppIcon, AppText } from '../../../ui';

/** How faint a pressed segment is on iOS. */
const PRESSED = 0.6;

export type EditScopeValue = 'occurrence' | 'series';

export function EditScope({
  date,
  weekdays,
  scope,
  onScope,
  disabled,
  withCar,
}: {
  /** This trip's day, already formatted. */
  date: string;
  /** The series' days, already formatted ("Monday"). */
  weekdays: string;
  scope: EditScopeValue;
  onScope: (scope: EditScopeValue) => void;
  disabled: boolean;
  /** X1: the driver's car is on the page, so the coming days take it too. */
  withCar: boolean;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const segment = (value: EditScopeValue, label: string) => {
    const checked = scope === value;
    const ink = disabled
      ? theme.colors.onSurfaceDisabled
      : checked
        ? theme.colors.onSecondaryContainer
        : theme.colors.onSurface;
    return (
      <Pressable
        onPress={() => onScope(value)}
        disabled={disabled}
        accessibilityRole="radio"
        accessibilityLabel={label}
        accessibilityState={{ checked, disabled, selected: checked }}
        testID={`trip.edit.scope.${value}`}
        android_ripple={{ color: theme.colors.surfaceVariant }}
        // iOS has no ripple: the press shows as a dimmed segment.
        style={({ pressed }) => ({
          flexGrow: 1,
          minHeight: theme.size.touchMin,
          minWidth: theme.size.touchMin,
          justifyContent: 'center',
          paddingHorizontal: theme.space['3'],
          paddingVertical: theme.space['1'],
          backgroundColor: !checked
            ? theme.colors.surface
            : disabled
              ? theme.colors.surfaceDisabled
              : theme.colors.secondaryContainer,
          opacity: pressed && Platform.OS === 'ios' ? PRESSED : 1,
        })}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: theme.space['2'],
          }}
        >
          {checked ? (
            <AppIcon
              name="accept"
              size="sm"
              color={disabled ? 'onSurfaceDisabled' : 'onSecondaryContainer'}
            />
          ) : null}
          <AppText role="buttonText" style={{ color: ink, flexShrink: 1, textAlign: 'center' }}>
            {label}
          </AppText>
        </View>
      </Pressable>
    );
  };
  return (
    <View style={{ gap: theme.space['2'] }}>
      {/* One segmented control (issue 1418, day-safety-19): at a large text size a segment takes its own line. */}
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t('trip.edit.scope')}
        testID="trip.edit.scopes"
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          borderWidth: 1,
          borderColor: theme.colors.outline,
          borderRadius: theme.radius.lg,
          overflow: 'hidden',
        }}
      >
        {segment('occurrence', t('trip.edit.scope.one', { date }))}
        {segment('series', t('trip.edit.scope.series', { weekdays }))}
      </View>
      {scope === 'series' ? (
        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {withCar ? t('trip.edit.scope.series.note.car') : t('trip.edit.scope.series.note')}
        </AppText>
      ) : null}
    </View>
  );
}
