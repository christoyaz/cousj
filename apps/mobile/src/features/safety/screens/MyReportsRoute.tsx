// M62b's route (05 M62b, §3.2 `(app)/profile/reports`; B39): what Profile's "My reports" row opens, and where the
// `report.received` and `report.closed` notifications land (lib/notification-route.ts). A card with its own bar
// (ListPageFrame: Back and "My reports"), MyReportsScreen fed by useMyReports, and Get help to M67. Read only.
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { OfflineNotice } from '../../connection/OfflineNotice';
import { ListPageFrame } from '../components/ListPageFrame';
import { useMyReports } from '../useMyReports';
import { MyReportsScreen } from './MyReportsScreen';

export function MyReportsRoute() {
  const router = useRouter();
  const { t } = useTranslation();
  const reports = useMyReports();
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  return (
    <ListPageFrame title={t('profile.row.reports')} onBack={goBack} testID="profile-reports">
      <OfflineNotice loaded={reports.state.status === 'ready'} />
      <MyReportsScreen
        state={reports.state}
        onRetry={reports.retry}
        onHelp={() => router.push('/help')}
      />
    </ListPageFrame>
  );
}
