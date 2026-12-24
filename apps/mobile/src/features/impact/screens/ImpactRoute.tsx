// M15b's route (05 §3.2 `(app)/profile/impact`; S0-130): what Profile's "Your impact" row opens. A card with
// its own bar (Back, "Your impact"), ImpactScreen fed by useImpact. With features.pricing off there is no such
// page: it goes to the index (05 §4.5 S-FLAG).
import { Redirect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ListPageFrame } from '../../safety';
import { useImpact } from '../queries';
import { ImpactScreen } from './ImpactScreen';

export function ImpactRoute() {
  const router = useRouter();
  const { t } = useTranslation();
  const impact = useImpact();
  if (impact.off) return <Redirect href="/" />;
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  return (
    <ListPageFrame title={t('profile.row.impact')} onBack={goBack} testID="profile-impact">
      <ImpactScreen
        state={impact.state}
        saving={impact.saving}
        saveError={impact.saveError}
        onAnswer={impact.answer}
        onRetry={impact.retry}
        onHelp={() => router.push('/help')}
      />
    </ListPageFrame>
  );
}
