// M21, the Published page (05 M21, S0-103; the S7-Published F0 board): a white page, the pale-teal disc with
// the teal check (good news), "Your trip is published" (the page's header), the trip in one line ("Tue 15 Dec ·
// To CST Mar Roukoz"), then at the bottom Find passengers now (filled, M28), Add the return trip (outlined; only
// after a trip to the campus) and Done (a text button, M26). An action without a handler is not drawn
// (05 M12: a dead link is not allowed): Find passengers now has none for a series with no trip yet. The
// one-day line is the trip title's (`trip.title.*`); the weekly line ("…, then every Monday · To CST") is a repeating trip's (B29).
// The first-publish notifications sheet (S0-78) belongs to the push lane (B25) and is drawn over this page by
// the route. The disc is 72 dp (S0-103), its check 44, and the block sits high, as the board draws it.
import { tokens } from '@cousj/design-tokens';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { TripDirection } from '../../../ui';
import { formatDate } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppIcon, AppText } from '../../../ui';
import type { LocalDate } from '../when';
import { beirutInstant, weekdayName } from '../when';

export interface PublishedScreenProps {
  day: LocalDate;
  direction: TripDirection;
  /** The campus's short_name. */
  campus: string;
  /** A weekly trip: the line says "then every Monday" (05 S0-103). */
  repeat?: boolean;
  /** A weekly trip with no date made yet (holidays, or it starts later): the line names none. */
  undated?: boolean;
  /** Opens M28; absent when there is no trip to search for yet. */
  onFindPassengers?: () => void;
  /** Opens M16 for the trip back; offered only after a trip to the campus. */
  onAddReturn?: () => void;
  onDone: () => void;
}

export function PublishedScreen({
  day,
  direction,
  campus,
  repeat = false,
  undated = false,
  onFindPassengers,
  onAddReturn,
  onDone,
}: PublishedScreenProps) {
  const theme = useAppTheme();
  const { bottom } = useSafeAreaInsets();
  const { t } = useTranslation();
  const date = formatDate(beirutInstant(day, '12:00'));
  const to = direction === 'to_campus';
  const weekday = weekdayName(day);
  let line: string;
  if (repeat && undated) {
    line = to
      ? t('publish.done.summary.every.to', { day: weekday, campus })
      : t('publish.done.summary.every.from', { day: weekday, campus });
  } else if (repeat) {
    line = to
      ? t('publish.done.summary.repeat.to', { date, day: weekday, campus })
      : t('publish.done.summary.repeat.from', { date, day: weekday, campus });
  } else {
    line = to ? t('trip.title.to', { date, campus }) : t('trip.title.from', { date, campus });
  }
  const disc = theme.size.avatarMd + theme.space['7']; // 72 dp
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      {/* Scrolls, so that large text is never cut off under the buttons (05 §1.4.4). */}
      <ScrollView
        testID="published-body"
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: 'center',
          paddingHorizontal: tokens.layout.gutter,
          gap: theme.space['3'],
        }}
      >
        {/* Twice as much room under the block as over it: the disc sits high (M21). */}
        <View style={{ flex: 1 }} />
        <View
          testID="published-mark"
          style={{
            width: disc,
            height: disc,
            borderRadius: theme.radius.full,
            backgroundColor: theme.colors.tealWash,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AppIcon name="published" size="mark" color="success" />
        </View>
        <AppText
          role="screenTitleLarge"
          style={{ color: theme.colors.primary, textAlign: 'center' }}
        >
          {t('publish.done.title')}
        </AppText>
        <AppText
          role="secondary"
          style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center' }}
        >
          {line}
        </AppText>
        <View style={{ flex: 2 }} />
      </ScrollView>
      {/* The system's buttons lie over the page's foot: a tap there is theirs, not Done's. */}
      <View
        testID="published-actions"
        style={{
          paddingHorizontal: tokens.layout.gutter,
          paddingBottom: theme.space['4'] + bottom,
          gap: theme.space['3'],
        }}
      >
        {onFindPassengers === undefined ? null : (
          <AppButton
            size="lg"
            label={t('publish.done.findPassengers')}
            icon="action.findPassengers"
            onPress={onFindPassengers}
            testID="published-find"
          />
        )}
        {onAddReturn === undefined || direction !== 'to_campus' ? null : (
          <AppButton
            size="lg"
            variant="tertiary"
            label={t('publish.done.addReturn')}
            onPress={onAddReturn}
            testID="published-return"
          />
        )}
        <AppButton
          size="lg"
          variant="text"
          largeLabel
          label={t('common.done')}
          onPress={onDone}
          testID="published-done"
        />
      </View>
    </View>
  );
}
