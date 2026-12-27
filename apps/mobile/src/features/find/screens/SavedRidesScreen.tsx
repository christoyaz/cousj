// M69, Saved rides (05 M69, the board docs/design/screens/M69-default-android.png): "2 of 5 saved", one row per
// ride with its own Delete button, and one line on how alerts work. No primary action: saving starts on M23.
// States (05 §4.1): skeleton rows, the error form with Try again, and the empty line. Pure, fed by props.
import { tokens } from '@cousj/design-tokens';
import { Fragment } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useConnection } from '../../../lib/connection';
import { useAppTheme } from '../../../theme/theme';
import {
  AppIconButton,
  AppText,
  Divider,
  EmptyState,
  ErrorState,
  IconTile,
  Skeleton,
} from '../../../ui';
import { OfflineReason } from '../../connection';

/** review-log X7-2: at most five a member. */
export const SAVED_RIDES_MAX = 5;

export interface SavedRideRow {
  id: string;
  title: string;
  /** The title as a screen reader says it. */
  spoken: string;
  detail: string;
}

export type SavedRidesScreenState =
  | { status: 'loading' }
  | { status: 'error'; retrying?: boolean }
  | { status: 'ready'; rides: readonly SavedRideRow[] };

export interface SavedRidesScreenProps {
  state: SavedRidesScreenState;
  onDelete: (id: string) => void;
  onRetry: () => void;
  onHelp: () => void;
  deletingIds?: readonly string[];
}

export function SavedRidesScreen({
  state,
  onDelete,
  onRetry,
  onHelp,
  deletingIds = [],
}: SavedRidesScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { offline } = useConnection();
  const page = {
    flexGrow: 1,
    padding: tokens.layout.gutter,
    backgroundColor: theme.colors.background,
  };
  if (state.status === 'loading') {
    return (
      <View testID="saved-rides" style={page}>
        <Skeleton screen={t('find.saved.title')} rows={2} />
      </View>
    );
  }
  if (state.status === 'error') {
    return (
      <View testID="saved-rides" style={page}>
        <ErrorState
          text={t('find.saved.error')}
          onRetry={onRetry}
          onHelp={onHelp}
          retrying={state.retrying}
        />
      </View>
    );
  }
  if (state.rides.length === 0) {
    return (
      <View testID="saved-rides" style={[page, { justifyContent: 'center' }]}>
        <EmptyState icon="bookmark" text={t('find.saved.empty')} testID="saved-rides.empty" />
      </View>
    );
  }
  return (
    <ScrollView
      testID="saved-rides"
      style={{ backgroundColor: theme.colors.background }}
      contentContainerStyle={{ paddingVertical: theme.space['2'] }}
    >
      <OfflineReason />
      <AppText
        role="caption"
        style={{ color: theme.colors.onSurfaceVariant, padding: tokens.layout.gutter }}
      >
        {t('find.saved.count', { count: state.rides.length, max: SAVED_RIDES_MAX })}
      </AppText>
      <View accessibilityRole="list" style={{ backgroundColor: theme.colors.surface }}>
        {state.rides.map((ride) => (
          <Fragment key={ride.id}>
            <View
              role="listitem"
              testID={`saved-ride-${ride.id}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space['3'],
                minHeight: tokens.layout.listRowTwoLine,
                paddingVertical: theme.space['2'],
                paddingStart: tokens.layout.gutter,
                paddingEnd: theme.space['1'],
              }}
            >
              <IconTile name="bookmark" inRow />
              <View style={{ flex: 1 }}>
                <AppText
                  role="body"
                  accessibilityLabel={ride.spoken}
                  style={{ color: theme.colors.onSurface }}
                >
                  {ride.title}
                </AppText>
                <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
                  {ride.detail}
                </AppText>
              </View>
              <AppIconButton
                icon="delete"
                accessibilityLabel={t('find.saved.delete.a11y', {
                  ride: ride.spoken,
                  detail: ride.detail,
                })}
                onPress={() => onDelete(ride.id)}
                disabled={offline || deletingIds.includes(ride.id)}
                testID={`saved-ride-delete-${ride.id}`}
              />
            </View>
            <Divider />
          </Fragment>
        ))}
      </View>
      <AppText
        role="secondary"
        style={{ color: theme.colors.onSurfaceVariant, padding: tokens.layout.gutter }}
      >
        {t('find.saved.about')}
      </AppText>
    </ScrollView>
  );
}
