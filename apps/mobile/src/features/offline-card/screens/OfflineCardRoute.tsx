// M70 wired: what `(app)/offline-card` shows.
import { useRouter } from 'expo-router';
import { Platform, View } from 'react-native';
import { useConnection } from '../../../lib/connection';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton, AppText, TopBarFrame } from '../../../ui';
import { useTranslation } from 'react-i18next';
import { useNextCard } from '../useNextCard';
import { OfflineCardScreen } from './OfflineCardScreen';

// 07's `AppTopBar` is not built yet: the small bar as M22 draws it. Not imported from find, whose screens would
// come into sign-out and boot with it.
function TopBar({ onBack, title }: { onBack: () => void; title: string }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const ios = Platform.OS === 'ios';
  return (
    <TopBarFrame filled>
      <AppIconButton
        icon="back"
        color={ios ? 'onSurface' : 'primary'}
        outlined={ios}
        accessibilityLabel={t('common.back.a11y')}
        onPress={onBack}
        testID="offline-card.back"
      />
      <AppText
        role="screenTitle"
        accessibilityRole="header"
        style={{
          flex: 1,
          color: ios ? theme.colors.onSurface : theme.colors.primary,
          textAlign: ios ? 'center' : 'auto',
        }}
      >
        {title}
      </AppText>
      {/* Keeps the iPhone's title centred: as wide as the back button. */}
      {ios ? <View style={{ width: theme.size.touchMin }} /> : null}
    </TopBarFrame>
  );
}

export function OfflineCardRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { offline } = useConnection();
  const card = useNextCard(true);
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <TopBar
        title={t('offlineCard.title')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
      <View style={{ flex: 1 }}>
        <OfflineCardScreen card={card} offline={offline} />
      </View>
    </View>
  );
}
