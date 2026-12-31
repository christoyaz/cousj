// M49, Ratings & reliability (05 M49 as amended by S0-131; B76): a grey summary card (the average beside its stars
// and the count, or when it appears), "What went well" as round tiles with their counts, then "Reliability" as three
// rows. A pure screen fed by props.
import { DRIVER_RATING_TAGS, type RatingSummary, type RatingTag } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import type { AppIconName } from '@cousj/design-tokens/icons';
import { tk } from '@cousj/i18n';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppIcon, AppText } from '../../../ui';

const TAGS: Record<RatingTag, { label: string; icon: AppIconName }> = {
  punctual: { label: tk('ratings.tag.punctual'), icon: 'tag.punctual' },
  safe_driving: { label: tk('ratings.tag.safeDriving'), icon: 'tag.safeDriving' },
  friendly: { label: tk('ratings.tag.friendly'), icon: 'tag.friendly' },
  clean_car: { label: tk('ratings.tag.cleanCar'), icon: 'tag.cleanCar' },
};

// An average is published in groups of three (08 §13.5): a minimum between two groups is first reached at the next one.
const shownFrom = (min: number): number => Math.max(1, Math.ceil(min / 3)) * 3;

export function MyRatingsScreen({ summary }: { summary: Extract<RatingSummary, { on: true }> }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { average, count, minForAverage, reliability } = summary;
  const tags = DRIVER_RATING_TAGS.filter((tag) => (summary.tags[tag] ?? 0) > 0);
  const muted = { color: theme.colors.onSurfaceVariant };
  const rows = [
    {
      key: 'lateCancellations',
      label: t('ratings.mine.lateCancellations'),
      value: reliability.lateCancellations,
    },
    { key: 'noShows', label: t('ratings.mine.noShows'), value: reliability.noShows },
    { key: 'lateArrivals', label: t('ratings.mine.lateArrivals'), value: reliability.lateArrivals },
  ];
  return (
    <ScrollView
      testID="my-ratings"
      contentContainerStyle={{ padding: tokens.layout.gutter, gap: theme.space['4'] }}
    >
      <View
        style={{
          backgroundColor: theme.colors.surfaceVariant,
          borderRadius: theme.radius.lg,
          padding: theme.space['4'],
        }}
      >
        {average === null ? (
          <AppText role="body" style={muted}>
            {t('ratings.mine.pending', { min: shownFrom(minForAverage), count })}
          </AppText>
        ) : (
          <View
            accessible
            accessibilityLabel={t('ratings.mine.average.a11y', {
              average: average.toFixed(1),
              count,
            })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}
          >
            <AppText role="screenTitle">{average.toFixed(1)}</AppText>
            <View style={{ flexDirection: 'row' }}>
              {[1, 2, 3, 4, 5].map((star) => (
                <AppIcon
                  key={star}
                  name={star <= Math.round(average) ? 'rating.on' : 'rating.off'}
                  color="primary"
                />
              ))}
            </View>
            <AppText role="secondary" style={muted}>
              {t('ratings.mine.count', { count })}
            </AppText>
          </View>
        )}
      </View>
      {tags.length === 0 ? null : (
        <View style={{ gap: theme.space['2'] }}>
          <AppText role="sectionTitle" style={muted}>
            {t('ratings.mine.wentWell')}
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['4'] }}>
            {tags.map((tag) => (
              <View
                key={tag}
                accessible
                accessibilityLabel={t('ratings.mine.item.a11y', {
                  label: t(TAGS[tag].label),
                  value: summary.tags[tag],
                })}
                style={{ alignItems: 'center', gap: theme.space['1'] }}
              >
                <View
                  style={{
                    width: theme.size.avatarLg,
                    height: theme.size.avatarLg,
                    borderRadius: theme.radius.full,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: theme.colors.surfaceVariant,
                  }}
                >
                  <AppIcon name={TAGS[tag].icon} color="onSurfaceVariant" />
                </View>
                <AppText role="caption">{t(TAGS[tag].label)}</AppText>
                <AppText role="caption" style={muted}>
                  {summary.tags[tag]}
                </AppText>
              </View>
            ))}
          </View>
        </View>
      )}
      <View style={{ gap: theme.space['1'] }}>
        <AppText role="sectionTitle" style={muted}>
          {t('ratings.mine.reliability')}
        </AppText>
        {rows.map((row) => (
          <View
            key={row.key}
            accessible
            accessibilityLabel={t('ratings.mine.item.a11y', { label: row.label, value: row.value })}
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              minHeight: theme.size.touchMin,
              gap: theme.space['4'],
            }}
          >
            <AppText role="body" style={{ flex: 1 }}>
              {row.label}
            </AppText>
            <AppText role="body">{row.value}</AppText>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
