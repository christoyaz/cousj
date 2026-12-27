// 05 M36: under "Estimate without live traffic", for the driver and the passenger. Our own map draws no traffic;
// this opens Google's, on the trip's campus.
import { useTranslation } from 'react-i18next';
import { openLink } from '../../../lib/open-link';
import { AppButton } from '../../../ui';
import { campusTrafficUrl } from '../navigate';

export function LiveTrafficButton({ campus }: { campus: { lat: number; lng: number } }) {
  const { t } = useTranslation();
  return (
    <AppButton
      variant="text"
      label={t('tripday.traffic.see')}
      onPress={() => {
        openLink(campusTrafficUrl(campus)).catch(() => undefined);
      }}
      testID="tripday.traffic"
    />
  );
}
