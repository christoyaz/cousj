// E2eUrlLog (05 §19.2 day-02; B38): the e2e build's one line under its ribbon: "Opened link: <the last link the
// app was asked to open>", whole and never cut, so that the Maestro flow `day-02` can assert the link the Navigate
// chooser built (lib/open-link.ts). Nothing is drawn before a link, and nothing outside an e2e build. The link holds
// fictitious stop coordinates only: the e2e build runs on the seeded demo data.
import { useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { isE2eBuild, lastOpenedUrl, subscribeOpenedUrl } from '../lib/open-link';
import { useAppTheme } from '../theme/theme';
import { AppText } from './AppText';

export function E2eUrlLog() {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const url = useSyncExternalStore(subscribeOpenedUrl, lastOpenedUrl);
  if (!isE2eBuild() || url === undefined) return null;
  return (
    <View
      testID="e2e.url-log"
      accessible
      accessibilityRole="text"
      accessibilityLabel={t('e2e.urlLog', { url })}
      style={{
        alignSelf: 'stretch',
        paddingHorizontal: theme.space['4'],
        paddingVertical: theme.space['1'],
        backgroundColor: theme.colors.envRibbon,
      }}
    >
      <AppText role="caption" style={{ color: theme.colors.onEnvRibbon }}>
        {t('e2e.urlLog', { url })}
      </AppText>
    </View>
  );
}
