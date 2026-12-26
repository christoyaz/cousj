// M46's route (05 §3.2 `(app)/profile/vehicles`; X1): what Profile's "My cars" row opens.
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ListPageFrame } from '../../safety';
import { OfflineNotice } from '../../connection';
import { useMyVehicles } from '../useMyVehicles';
import { MyCarsScreen } from './MyCarsScreen';

export function MyCarsRoute() {
  const router = useRouter();
  const { t } = useTranslation();
  const { state, retry } = useMyVehicles();
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  return (
    <ListPageFrame title={t('vehicles.title')} onBack={goBack} testID="profile-vehicles">
      <OfflineNotice loaded={state.status === 'ready'} />
      <MyCarsScreen
        // With the extra off nothing links here; a link that does gets the plain error.
        state={state.status === 'off' ? { status: 'error' } : state}
        onAdd={() => router.push('/profile/vehicles/new')}
        onOpen={(id) => router.push(`/profile/vehicles/${id}`)}
        onRetry={retry}
        onHelp={() => router.push('/help')}
      />
    </ListPageFrame>
  );
}
