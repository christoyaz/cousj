// M70 wired: what `(app)/offline-card` shows.
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useConnection } from '../../../lib/connection';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton, AppText } from '../../../ui';
import { quickRepliesOpen, quickReplyKey, quickReplySet } from '../../chat/quick-replies';
import { queueQuickReply } from '../../chat/waiting-sends';
import { useTranslation } from 'react-i18next';
import { useNextCard } from '../useNextCard';
import { OfflineCardScreen } from './OfflineCardScreen';

// 07's `AppTopBar` is not built yet: the small bar as M22 draws it. Not imported from find, whose screens would
// come into sign-out and boot with it.
function TopBar({ onBack, title }: { onBack: () => void; title: string }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  const ios = Platform.OS === 'ios';
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space['2'],
        paddingTop: top,
        paddingStart: ios ? tokens.layout.gutter : theme.space['1'],
        paddingEnd: tokens.layout.gutter,
        minHeight: top + theme.size.touchMin,
        backgroundColor: theme.colors.surface,
      }}
    >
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
    </View>
  );
}

const NOTES = {
  sent: tk('offlineCard.quick.sent'),
  waiting: tk('offlineCard.quick.waiting'),
  failed: tk('offlineCard.quick.failed'),
} as const;

export function OfflineCardRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { offline } = useConnection();
  const card = useNextCard(true);
  const [sending, setSending] = useState(false);
  const [last, setLast] = useState<{ label: string; state: keyof typeof NOTES } | null>(null);
  let quick;
  if (
    card?.side === 'riding' &&
    card.driverName !== null &&
    typeof card.conversationId === 'string' &&
    quickRepliesOpen({ departureAt: new Date(card.departsAt), arrived: false, now: new Date() })
  ) {
    const { conversationId, tripId } = card;
    const codes = quickReplySet('passenger').slice(0, 3);
    const replies = codes.map((code) => ({ code, label: t(quickReplyKey(code, 'passenger')) }));
    quick = {
      to: card.driverName,
      replies,
      sending,
      note: last === null ? null : t(NOTES[last.state], { message: last.label }),
      onSend: (tapped: string) => {
        const code = codes.find((c) => c === tapped);
        if (code === undefined) return;
        const label = t(quickReplyKey(code, 'passenger'));
        setSending(true);
        void queueQuickReply(conversationId, tripId, code).then((state) => {
          setSending(false);
          setLast({ label, state });
        });
      },
    };
  }
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <TopBar
        title={t('offlineCard.title')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
      <View style={{ flex: 1 }}>
        <OfflineCardScreen card={card} offline={offline} quick={quick} />
      </View>
    </View>
  );
}
