// The weekly trip's scope on Edit trip (05 M30, S0-111, DS-06): "Only Mon 5 Jan" or "Every Monday". The every-week
// choice also says what it reaches: this day and the days made later (update_trip_series leaves made days alone).
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppText, ToggleChip } from '../../../ui';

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
  return (
    <View style={{ gap: theme.space['2'] }}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t('trip.edit.scope')}
        testID="trip.edit.scopes"
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          columnGap: theme.space['2'],
          // Wrapped rows keep their slops apart.
          rowGap: theme.size.touchMin - theme.space['7'],
          // Room around the 32 dp chips for their slop, so each target stays 48 dp.
          paddingVertical: (theme.size.touchMin - theme.space['7']) / 2,
        }}
      >
        <ToggleChip
          kind="radio"
          label={t('trip.edit.scope.one', { date })}
          checked={scope === 'occurrence'}
          onChange={() => onScope('occurrence')}
          disabled={disabled}
          testID="trip.edit.scope.occurrence"
        />
        <ToggleChip
          kind="radio"
          label={t('trip.edit.scope.series', { weekdays })}
          checked={scope === 'series'}
          onChange={() => onScope('series')}
          disabled={disabled}
          testID="trip.edit.scope.series"
        />
      </View>
      {scope === 'series' ? (
        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {withCar ? t('trip.edit.scope.series.note.car') : t('trip.edit.scope.series.note')}
        </AppText>
      ) : null}
    </View>
  );
}
