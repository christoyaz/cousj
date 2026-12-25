// S-OFF's reason line under actions that need the server (05 §4.1): nothing while online. The actions are
// greyed by their screen, which reads the same connection.
import { useTranslation } from 'react-i18next';
import { useConnection } from '../../lib/connection';
import { useAppTheme } from '../../theme/theme';
import { AppText } from '../../ui';

export function OfflineReason() {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { offline } = useConnection();
  if (!offline) return null;
  return (
    <AppText
      role="secondary"
      style={{
        alignSelf: 'center',
        paddingHorizontal: theme.space['3'],
        color: theme.colors.onSurfaceVariant,
      }}
    >
      {t('offline.needsNetwork')}
    </AppText>
  );
}
