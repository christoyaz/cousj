// M19, the seats step (05 M19, S0-102; the S7-Seats board): the top bar ("2 of 3"), the Seats row with the
// SeatStepper (1 to 4, 3 by default) and Next. The car row (B57, S0-102) shows the default car and opens My cars
// ("Add a car" with none opens the car form);
// the cost share row (B71) says the amount and opens its sheet; the instant booking (B90) row comes with
// its step. The row's 36 dp icon disc is
// not drawn: the tokens have no 36 dp mark size (as CampusPicker's rows, B30). The word "Seats" is the
// stepper's name, so the screen reader hears it once, from the stepper.
import type { SeatShare } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import type { Dispatch } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { ActionBar, AppText, IconTile, ListRow, SeatStepper } from '../../../ui';
import { hiddenFromAccessibility } from '../../../ui/state';
import { usd } from '../../cost-share';
import { PublishTopBar } from '../components/PublishTopBar';
import { CATEGORY_KEYS, COLOUR_KEYS, carName, type CarOnM19 } from '../../vehicles';
import type { PublishForm, PublishFormAction } from '../form';

export interface PublishSeatsScreenProps {
  form: PublishForm;
  dispatch: Dispatch<PublishFormAction>;
  onBack: () => void;
  onNext: () => void;
  /** B57: the default car, null for a driver with none; left out while the extra is off or not read. */
  car?: CarOnM19 | null;
  onCar?: () => void;
  /** The cars are still being read: Next waits, so no ride goes out without the car unseen. */
  carsLoading?: boolean;
  /** Set when the cars could not be read: the row says so, and a press reads again. */
  onCarsRetry?: () => void;
  /** B71: one seat's cost share, the server's; left out while cost sharing is off or not read. */
  share?: SeatShare | null;
  /** The driver has no car: a free seat says how to share the cost. */
  noCar?: boolean;
  onShare?: () => void;
}

function ShareRow({
  share,
  seats,
  noCar,
  onPress,
}: {
  share: SeatShare;
  seats: number;
  noCar: boolean;
  /** Opens the price sheet; left out where there is nothing to choose. */
  onPress?: () => void;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const priced = share.state === 'priced';
  const title = priced
    ? t('costShare.seatRow', { amount: usd(share.perSeatMinor) })
    : share.state === 'unavailable' && !noCar
      ? t('costShare.unavailable')
      : t('costShare.free');
  const lines = [
    ...(priced && seats > 1 ? [t('costShare.dropsMore')] : []),
    ...(share.state === 'unavailable' && noCar ? [t('costShare.addCar')] : []),
    t('costShare.indicative'),
  ];
  const Row = onPress === undefined ? View : Pressable;
  return (
    <Row
      testID="publish-cost-share"
      {...(onPress === undefined ? {} : { accessibilityRole: 'button' as const, onPress })}
      style={{ minHeight: tokens.layout.listRowTwoLine, justifyContent: 'center' }}
    >
      <AppText role="body" style={{ color: theme.colors.onSurface }}>
        {title}
      </AppText>
      {lines.map((line) => (
        <AppText key={line} role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {line}
        </AppText>
      ))}
    </Row>
  );
}

export function PublishSeatsScreen({
  form,
  dispatch,
  onBack,
  onNext,
  car,
  onCar,
  carsLoading = false,
  onCarsRetry,
  share = null,
  noCar = false,
  onShare,
}: PublishSeatsScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const label = t('publish.seats.label');
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <PublishTopBar step={2} onBack={onBack} />
      <View style={{ flex: 1, paddingHorizontal: tokens.layout.gutter }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: tokens.layout.listRowOneLine,
            gap: theme.space['3'],
          }}
        >
          <AppText
            role="body"
            {...hiddenFromAccessibility}
            style={{ flex: 1, color: theme.colors.onSurface }}
          >
            {label}
          </AppText>
          <SeatStepper
            label={label}
            value={form.seats}
            onChange={(seats) => dispatch({ type: 'seats', seats })}
            testID="publish-seats"
          />
        </View>
        {onCarsRetry === undefined ? null : (
          <ListRow
            testID="publish-car-error"
            leading={<IconTile name="car.details" inRow />}
            title={t('vehicles.error')}
            supporting={t('vehicles.form.searchAgain')}
            onPress={onCarsRetry}
          />
        )}
        {car === undefined || onCar === undefined ? null : (
          <ListRow
            testID="publish-car"
            leading={<IconTile name="car.details" inRow />}
            title={car === null ? t('vehicles.add') : carName(car, t(CATEGORY_KEYS[car.category]))}
            supporting={
              car === null
                ? undefined
                : t('publish.seats.car.default', { colour: t(COLOUR_KEYS[car.colour]) })
            }
            onPress={onCar}
          />
        )}
        {share === null ? null : (
          <ShareRow
            share={share}
            seats={form.seats}
            noCar={noCar}
            {...(onShare === undefined ? {} : { onPress: onShare })}
          />
        )}
      </View>
      <ActionBar
        primary={{
          label: t('common.next'),
          icon: 'action.next',
          onPress: onNext,
          disabled: carsLoading,
        }}
        testID="publish-seats-action"
      />
    </View>
  );
}
