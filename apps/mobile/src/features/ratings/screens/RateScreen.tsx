// M48, rating the other member of a completed ride (05 M48 as amended by S0-131): Skip, the person, the question by
// full name (S0-34), the trip line, five stars read as a group of radios, "What went well?" with a tile per tag (a
// driver's four, a passenger's two), and Done in a bottom bar, off until a star is picked. Fed by props.
import { tokens } from '@cousj/design-tokens';
import type { AppIconName } from '@cousj/design-tokens/icons';
import { tk } from '@cousj/i18n';
import {
  DRIVER_RATING_TAGS,
  PASSENGER_RATING_TAGS,
  type PendingRating,
  type RatingTag,
} from '@cousj/schemas';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { formatDate, formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import {
  AppButton,
  AppText,
  Avatar,
  IconToggle,
  StarPicker,
  StatusStrip,
  photoOf,
} from '../../../ui';

const TAGS: Record<RatingTag, { label: string; icon: AppIconName }> = {
  punctual: { label: tk('ratings.tag.punctual'), icon: 'tag.punctual' },
  safe_driving: { label: tk('ratings.tag.safeDriving'), icon: 'tag.safeDriving' },
  friendly: { label: tk('ratings.tag.friendly'), icon: 'tag.friendly' },
  clean_car: { label: tk('ratings.tag.cleanCar'), icon: 'tag.cleanCar' },
};
const TRIP_LINE = {
  to_campus: tk('ratings.rate.trip.to'),
  from_campus: tk('ratings.rate.trip.from'),
};

export interface RateScreenProps {
  ride: PendingRating;
  submitting: boolean;
  /** What the server refused, translated. */
  refusal?: string | undefined;
  onSkip: () => void;
  onDone: (rating: { stars: number; tags: RatingTag[] }) => void;
}

export function RateScreen({ ride, submitting, refusal, onSkip, onDone }: RateScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [stars, setStars] = useState(0);
  const [picked, setPicked] = useState<readonly RatingTag[]>([]);
  const offered: readonly RatingTag[] =
    ride.rateeRole === 'driver' ? DRIVER_RATING_TAGS : PASSENGER_RATING_TAGS;
  const at = new Date(ride.departureAt);
  const toggle = (tag: RatingTag) =>
    setPicked((was) => (was.includes(tag) ? was.filter((x) => x !== tag) : [...was, tag]));
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface, paddingTop: insets.top }}>
      <View style={{ alignItems: 'flex-end', paddingHorizontal: theme.space['2'] }}>
        <AppButton variant="text" label={t('ratings.rate.skip')} onPress={onSkip} />
      </View>
      <ScrollView
        contentContainerStyle={{
          alignItems: 'center',
          paddingHorizontal: tokens.layout.gutter,
          paddingBottom: theme.space['4'],
          gap: theme.space['4'],
        }}
      >
        <Avatar
          name={ride.other.name}
          photo={photoOf({ id: ride.other.userId, hasPhoto: ride.other.hasPhoto })}
          size="lg"
        />
        <AppText role="screenTitle" style={{ textAlign: 'center' }}>
          {t('ratings.rate.question', { name: ride.other.name })}
        </AppText>
        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {t(TRIP_LINE[ride.direction], {
            date: formatDate(at),
            time: formatTime(at),
            campus: ride.campusCode,
          })}
        </AppText>
        <StarPicker
          value={stars}
          onChange={setStars}
          disabled={submitting}
          label={t('ratings.rate.stars')}
          starLabel={(count) => t('ratings.rate.star', { count })}
        />
        <AppText role="secondary">{t('ratings.rate.wentWell')}</AppText>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: theme.space['4'],
          }}
        >
          {offered.map((tag) => (
            <IconToggle
              key={tag}
              icon={TAGS[tag].icon}
              label={t(TAGS[tag].label)}
              checked={picked.includes(tag)}
              onPress={() => toggle(tag)}
              disabled={submitting}
            />
          ))}
        </View>
      </ScrollView>
      <View
        style={{
          paddingHorizontal: tokens.layout.gutter,
          paddingTop: theme.space['3'],
          paddingBottom: theme.space['3'] + insets.bottom,
          gap: theme.space['2'],
        }}
      >
        {refusal === undefined ? null : (
          <StatusStrip kind="error" text={refusal} testID="rate.refusal" />
        )}
        <AppButton
          label={t('common.done')}
          disabled={stars === 0}
          loading={submitting}
          // In the order the tags are offered, so the same choice keeps the same key.
          onPress={() => onDone({ stars, tags: offered.filter((tag) => picked.includes(tag)) })}
        />
      </View>
    </View>
  );
}
