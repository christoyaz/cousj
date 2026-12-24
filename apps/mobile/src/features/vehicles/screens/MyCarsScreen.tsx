// M46, My cars (05 M46; S0-129): one row per car, "Add a car" up to three. A pure screen fed by props.
import type { Vehicle } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import {
  AppButton,
  AppText,
  EmptyState,
  ErrorState,
  IconTile,
  ListRow,
  Skeleton,
} from '../../../ui';
import { carName, formatPlate, MAX_CARS } from '../car';
import { CATEGORY_KEYS, COLOUR_KEYS } from '../keys';

export type MyCarsState =
  | { status: 'loading' }
  | { status: 'error'; retrying?: boolean }
  | { status: 'ready'; cars: readonly Vehicle[] };

export interface MyCarsScreenProps {
  state: MyCarsState;
  onAdd: () => void;
  onOpen: (id: string) => void;
  onRetry: () => void;
  onHelp: () => void;
}

export function MyCarsScreen({ state, onAdd, onOpen, onRetry, onHelp }: MyCarsScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const page = {
    flexGrow: 1,
    padding: tokens.layout.gutter,
    backgroundColor: theme.colors.background,
  };
  if (state.status === 'loading') {
    return (
      <View testID="my-cars" style={page}>
        <Skeleton screen={t('vehicles.title')} rows={2} />
      </View>
    );
  }
  if (state.status === 'error') {
    return (
      <View testID="my-cars" style={page}>
        <ErrorState
          text={t('vehicles.error')}
          onRetry={onRetry}
          onHelp={onHelp}
          retrying={state.retrying}
        />
      </View>
    );
  }
  if (state.cars.length === 0) {
    return (
      <View testID="my-cars" style={[page, { justifyContent: 'center' }]}>
        <EmptyState
          icon="car.details"
          text={t('vehicles.empty')}
          primary={{ label: t('vehicles.add'), onPress: onAdd }}
          testID="my-cars.empty"
        />
      </View>
    );
  }
  return (
    <ScrollView
      testID="my-cars"
      style={{ backgroundColor: theme.colors.background }}
      contentContainerStyle={{ paddingVertical: theme.space['2'], gap: theme.space['3'] }}
    >
      <View style={{ backgroundColor: theme.colors.surface }}>
        {state.cars.map((car) => (
          <ListRow
            key={car.id}
            title={t('vehicles.row.title', {
              car: carName(car, t(CATEGORY_KEYS[car.category])),
              year: String(car.modelYear),
            })}
            supporting={t(car.isDefault ? tk('vehicles.row.default') : tk('vehicles.row'), {
              colour: t(COLOUR_KEYS[car.colour]),
              plate: formatPlate(car.plate),
            })}
            leading={<IconTile name="car.details" inRow />}
            onPress={() => onOpen(car.id)}
            testID={`car-row-${car.id}`}
          />
        ))}
      </View>
      <View style={{ paddingHorizontal: tokens.layout.gutter }}>
        {state.cars.length < MAX_CARS ? (
          <AppButton label={t('vehicles.add')} onPress={onAdd} />
        ) : (
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {t('errors.limit_reached', { max: MAX_CARS })}
          </AppText>
        )}
      </View>
    </ScrollView>
  );
}
