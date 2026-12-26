// 07 §12.2 ReliabilityCounts (X4): three neutral lines, zeros included, muted, never red and no score.
import type { PersonCard } from '@cousj/api-client';
import type { AppIconName } from '@cousj/design-tokens/icons';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';

export type Reliability = NonNullable<PersonCard['reliability']>;

/** The three lines' words, for a row that names itself as one sentence. */
export function useReliabilityWords(reliability: Reliability | undefined): string[] {
  const { t } = useTranslation();
  if (reliability === undefined) return [];
  return [
    t('person.reliability.lateCancellations', { count: reliability.lateCancellations }),
    t('person.reliability.noShows', { count: reliability.noShows }),
    t('person.reliability.lateArrivals', { count: reliability.lateArrivals }),
  ];
}

const ICONS: readonly AppIconName[] = ['lateCancel', 'absent', 'promise.risk'];

export function ReliabilityCounts({ reliability }: { reliability: Reliability | undefined }) {
  const theme = useAppTheme();
  const words = useReliabilityWords(reliability);
  return words.map((text, i) => (
    <View
      key={ICONS[i]}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}
    >
      <AppIcon name={ICONS[i] ?? 'absent'} size="sm" />
      <AppText role="secondary" style={{ flex: 1, color: theme.colors.onSurfaceVariant }}>
        {text}
      </AppText>
    </View>
  ));
}
