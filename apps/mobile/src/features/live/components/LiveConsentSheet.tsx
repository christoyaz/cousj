// M38, the live-location consent at the first Publish (05 M20, M21, S0-103; 08 §20.8; the S7-Published F2
// board): a ConfirmSheet over the review titled "Live location while you drive", the published
// live-location notice (get_legal_document('live_location_notice'), the text record_consent's version names)
// in full in an outlined box that scrolls, then Share my location (filled) and Not now (outlined). The notice
// is never trimmed: it is the store and legal disclosure, and a shorter text would be a change to 08. Share my
// location hands back the version shown, so the grant names the text the driver read; it is off until the text
// has come. A text that could not be read shows its error and Try again in place of Share my location, so no
// consent is ever given to an empty box. Not now, the scrim, back and a swipe down on the handle close the sheet:
// nothing is recorded or published. A drag on the content scrolls (the notice, then the sheet), never the sheet.
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppText, ConfirmSheet } from '../../../ui';
import { LegalMarkdown } from '../../legal';
import { useAnnounce } from '../../../ui/useAnnounce';

/** The notice as the sheet shows it: loading, the text and its version, or the error's sentence. */
export type LiveConsentText =
  | { status: 'loading' }
  | { status: 'ready'; version: string; bodyMd: string }
  | { status: 'error'; message: string };

export interface LiveConsentSheetProps {
  visible: boolean;
  text: LiveConsentText;
  /** The grant is being recorded. */
  recording?: boolean;
  /** Share my location, with the version of the text shown. */
  onAccept: (version: string) => void;
  onNotNow: () => void;
  /** Reads the notice again after an error. */
  onRetry: () => void;
}

/** The box's height: a few lines of the notice, the rest by scrolling (the board's outlined box). */
const BOX_MAX_HEIGHT = 280;

export function LiveConsentSheet({
  visible,
  text,
  recording = false,
  onAccept,
  onNotNow,
  onRetry,
}: LiveConsentSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  useAnnounce(visible && text.status === 'error' ? text.message : null);
  const confirm =
    text.status === 'error'
      ? { label: t('common.tryAgain'), onPress: onRetry }
      : {
          label: t('live.consent.accept'),
          icon: 'locate' as const,
          onPress: () => {
            if (text.status === 'ready') onAccept(text.version);
          },
          disabled: text.status !== 'ready',
          busy: recording,
        };
  return (
    <ConfirmSheet
      visible={visible}
      title={t('live.consent.title')}
      content={
        text.status === 'error' ? (
          <AppText
            role="body"
            accessibilityLiveRegion="polite"
            style={{ color: theme.colors.error }}
          >
            {text.message}
          </AppText>
        ) : (
          <View
            accessible={false}
            style={{
              maxHeight: BOX_MAX_HEIGHT,
              borderWidth: 1,
              borderColor: theme.colors.outlineVariant,
              borderRadius: theme.radius.md,
            }}
          >
            <ScrollView
              accessibilityLabel={t('live.consent.body.a11y')}
              persistentScrollbar
              nestedScrollEnabled
              contentContainerStyle={{ padding: theme.space['3'] }}
              testID="live-consent-text"
            >
              {text.status === 'ready' ? <LegalMarkdown bodyMd={text.bodyMd} /> : null}
            </ScrollView>
          </View>
        )
      }
      scrollingContent
      confirm={confirm}
      cancelLabel={t('common.notNow')}
      onCancel={onNotNow}
      testID="live-consent"
    />
  );
}
