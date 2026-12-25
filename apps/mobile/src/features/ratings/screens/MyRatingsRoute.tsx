// M49's route (05 M49, §3.2 `(app)/profile/ratings`; B76): the frame, then the summary, its placeholder, S-ERR with
// Try again, or one line while features.ratings is off (a link or an old row may still open it).
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { EmptyState, ErrorState, Skeleton } from '../../../ui';
import { OfflineNotice } from '../../connection/OfflineNotice';
import { ListPageFrame } from '../../safety/components/ListPageFrame';
import { useRatingSummary } from '../useRatingSummary';
import { MyRatingsScreen } from './MyRatingsScreen';

export function MyRatingsRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { query, refetch } = useRatingSummary();
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  let body;
  if (query.status === 'ready' && query.summary.on) {
    body = <MyRatingsScreen summary={query.summary} />;
  } else if (query.status === 'loading') {
    body = <Skeleton screen={t('ratings.mine.title')} rows={3} />;
  } else if (query.status === 'error') {
    body = (
      <ErrorState
        text={t('ratings.mine.error')}
        onRetry={refetch}
        onHelp={() => router.push('/help')}
      />
    );
  } else {
    body = <EmptyState icon="rating.off" text={t('ratings.mine.off')} testID="my-ratings.off" />;
  }
  return (
    <ListPageFrame title={t('ratings.mine.title')} onBack={goBack} testID="profile-ratings">
      <OfflineNotice loaded={query.status === 'ready'} />
      <View style={{ flex: 1, padding: theme.space['0'] }}>{body}</View>
    </ListPageFrame>
  );
}
