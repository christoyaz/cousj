// M67 "Help & contact" (05 M67 as amended by S0-125, H1; B26): a pure screen. The bar holds the back control,
// named "Back" (07 §5.12), and the title. The questions come first, each a button that opens its answer in
// place (several may be open), its chevron turned while open, and its expanded state told to screen readers.
// Then the bottom bar, 07 §5.1's ActionBar: Contact support (the primary) and "Report a problem with the app"
// under it (the soft pill that replaced the text button, the student's choice of Thu 12 Nov 2026).
// While the support address loads, Contact support is busy and Report a problem off; with no address, one
// line says so and neither button is drawn, and after a failed read Try again is offered (05 §4.1 S-ERR). What the
// actions do is the caller's.
import { tokens } from '@cousj/design-tokens';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { wholeAddress } from '../../../ui/whole-address';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { withAlpha } from '../../../ui/colour';
import { RIPPLE } from '../../../ui/state';
import { hiddenFromAccessibility } from '../../../ui/state';
import { ActionBar, AppButton, AppIcon, AppIconButton, AppText } from '../../../ui';
import { FAQ } from '../faq';
import { useContestWindowText } from '../../trip/useContestWindowText';

export type HelpContact = { status: 'loading' } | { status: 'ready'; available: boolean };

export interface HelpScreenProps {
  contact: HelpContact;
  onBack: () => void;
  onContact: () => void;
  onReport: () => void;
  /** Given when the address could not be read: Try again reads it again. */
  onRetry?: () => void;
  /** The contest window in minutes (the server's setting); null while it is not known, as before sign-in. */
  contestMinutes?: number | null;
}

export function HelpScreen(props: HelpScreenProps) {
  const { contact, onBack, onContact, onReport, onRetry, contestMinutes = null } = props;
  const window = useContestWindowText(contestMinutes);
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const gutter = tokens.layout.gutter;
  const loading = contact.status === 'loading';
  const unavailable = contact.status === 'ready' && !contact.available;
  const none = t('help.contact.unavailable');
  const ripple = withAlpha(theme.colors.onSurface, RIPPLE);
  // The line takes the buttons' place, so it is said (WCAG 4.1.3): a polite live region on Android, one
  // announcement on iOS, queued (as OfflineBanner says itself).
  useEffect(() => {
    if (unavailable && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(none, { queue: true });
    }
  }, [unavailable, none]);
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <View testID="help" style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View
        style={{
          paddingTop: top,
          paddingHorizontal: theme.space['1'],
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['1'],
        }}
      >
        <AppIconButton
          icon="back"
          accessibilityLabel={t('common.back')}
          onPress={onBack}
          testID="help.back"
        />
        {/* Navy on Android, the label colour on the iPhone (07 §5.12, S0-62). */}
        <AppText
          role="screenTitle"
          style={{
            flex: 1,
            color: Platform.OS === 'ios' ? theme.colors.onSurface : theme.colors.primary,
          }}
        >
          {t('common.helpAndContact')}
        </AppText>
      </View>
      <ScrollView contentContainerStyle={{ paddingVertical: theme.space['2'] }}>
        <AppText
          role="sectionTitle"
          style={{
            color: theme.colors.onSurfaceVariant,
            paddingHorizontal: gutter,
            paddingVertical: theme.space['2'],
          }}
        >
          {t('help.questions')}
        </AppText>
        {FAQ.map(({ id, question, answer }) => {
          const expanded = open.has(id);
          return (
            <View key={id} testID={`help.group.${id}`}>
              <Pressable
                testID={`help.faq.${id}`}
                accessibilityRole="button"
                accessibilityLabel={t(question)}
                accessibilityState={{ expanded }}
                onPress={() => toggle(id)}
                // Android draws the ripple; iOS, which has none, the same colour while pressed (ConversationRow).
                android_ripple={{ color: ripple }}
                style={({ pressed }) => ({
                  backgroundColor: pressed && Platform.OS === 'ios' ? ripple : undefined,
                  minHeight: tokens.size.touchMin,
                  minWidth: tokens.size.touchMin,
                  paddingHorizontal: gutter,
                  paddingVertical: theme.space['3'],
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.space['2'],
                })}
              >
                <AppText role="body" style={{ flex: 1, color: theme.colors.onSurface }}>
                  {t(question)}
                </AppText>
                <View style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}>
                  <AppIcon name="chevron.expand" color="onSurfaceVariant" />
                </View>
              </Pressable>
              {expanded ? (
                <AppText
                  testID={`help.answer.${id}`}
                  role="secondary"
                  style={{
                    color: theme.colors.onSurfaceVariant,
                    paddingHorizontal: gutter,
                    paddingBottom: theme.space['3'],
                  }}
                >
                  {id === 'driverNoShow' && window !== null
                    ? t('help.a.driverNoShow.window', { window })
                    : t(answer)}
                </AppText>
              ) : null}
              <View
                testID={`help.faq.${id}-line`}
                {...hiddenFromAccessibility}
                style={{
                  marginStart: gutter,
                  marginEnd: gutter,
                  height: 1,
                  backgroundColor: theme.colors.chatBubbleTheirs,
                }}
              />
            </View>
          );
        })}
        <AppText
          role="secondary"
          style={{
            color: theme.colors.onSurfaceVariant,
            paddingHorizontal: gutter,
            paddingVertical: theme.space['3'],
          }}
          accessibilityLabel={t('common.reportsContact')}
        >
          {wholeAddress(t('common.reportsContact'))}
        </AppText>
      </ScrollView>
      {unavailable ? (
        <View
          testID="help.unavailable.region"
          accessibilityLiveRegion="polite"
          style={{
            backgroundColor: theme.colors.surface,
            borderTopWidth: 1,
            borderTopColor: theme.colors.outlineVariant,
            paddingHorizontal: gutter,
            paddingTop: theme.space['3'],
            paddingBottom: bottom + theme.space['3'],
          }}
        >
          <AppText
            testID="help.unavailable"
            role="secondary"
            style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center' }}
          >
            {none}
          </AppText>
          {onRetry === undefined ? null : (
            <AppButton
              variant="tertiary"
              icon="refresh"
              label={t('common.tryAgain')}
              onPress={onRetry}
              testID="help.retry"
            />
          )}
        </View>
      ) : (
        <ActionBar
          testID="help.bar"
          primary={{ label: t('help.contactSupport'), loading, onPress: onContact }}
          text={{ label: t('help.reportProblem'), disabled: loading, onPress: onReport }}
        />
      )}
    </View>
  );
}
