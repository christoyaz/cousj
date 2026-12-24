// Home's way to M70 while the server cannot be reached (05 M70): only with a saved ride.
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useConnection } from '../../../lib/connection';
import { formatDate } from '../../../lib/time';
import { IconTile, ListRow } from '../../../ui';
import { useNextCard } from '../useNextCard';
import { tripLine } from './OfflineCardScreen';

export function OfflineCardEntry() {
  const router = useRouter();
  const { t } = useTranslation();
  const { offline } = useConnection();
  const card = useNextCard(offline);
  if (!offline || card === undefined || card === null) return null;
  return (
    <ListRow
      title={t('offlineCard.title')}
      supporting={tripLine(card, formatDate(new Date(card.departsAt)), t)}
      leading={<IconTile name="car.details" inRow />}
      onPress={() => router.push('/offline-card')}
      testID="home.offlineCard"
    />
  );
}
