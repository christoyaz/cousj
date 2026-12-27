// M22's "Saved rides" rows (05 M69, the M22 board): under Recent, a tap opens the ride's results; "Manage" opens
// M69, where they are deleted. Pure, fed by props. With no saved ride, no section; a ride to a closed campus has no
// row here, and Manage stays so it can still be deleted.
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, Divider, IconTile, ListRow, SectionHeader } from '../../../ui';
import type { SavedRideRow } from '../screens/SavedRidesScreen';

export interface SavedRidesSectionProps {
  rides: readonly SavedRideRow[];
  /** The member has a saved ride, shown here or not. */
  any: boolean;
  onPressRide: (id: string) => void;
  onManage: () => void;
}

export function SavedRidesSection({ rides, any, onPressRide, onManage }: SavedRidesSectionProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  if (!any) return null;
  return (
    <View testID="find.saved">
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingEnd: theme.space['2'],
          paddingTop: theme.space['2'],
        }}
      >
        <View style={{ flex: 1 }}>
          <SectionHeader title={t('find.saved.title')} />
        </View>
        <AppButton
          label={t('find.saved.manage')}
          accessibilityLabel={t('find.saved.manage.a11y')}
          variant="text"
          onPress={onManage}
          testID="find.saved.manage"
        />
      </View>
      {rides.map((ride) => (
        <ListRow
          key={ride.id}
          title={ride.title}
          spokenTitle={ride.spoken}
          supporting={ride.detail}
          leading={<IconTile name="bookmark" inRow />}
          onPress={() => onPressRide(ride.id)}
          testID={`find.saved.row.${ride.id}`}
        />
      ))}
      <Divider />
    </View>
  );
}
