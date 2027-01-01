// M66 "Legal document viewer" (05 §5 M66, §3.2: a card): a pure screen. The bar holds the back control,
// named "Back" (07 §5.12), and the title: the document's own once loaded, its name before. Once loaded:
// "Version 1.2 · Mon 5 Oct" (the published date in Beirut, 05 §4.3) and the body through LegalMarkdown, the
// page scrolling as a whole. While loading: S-LOAD's placeholder (Skeleton, "Loading <name>"); on a failed
// load: S-ERR (ErrorState, the caller's mapped line, Try again and Get help, which opens M67, 05 §4.1).
// What loads, and what Back and Try again do, are the caller's.
import { Platform, ScrollView, View } from 'react-native';
import { OfflineNotice } from '../../connection/OfflineNotice';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDate } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton, AppText, ErrorState, Skeleton, useSmallBarMinHeight } from '../../../ui';
import { LegalMarkdown } from '../components/LegalMarkdown';

/** What the screen shows of a published text. */
export interface LegalDocumentView {
  title: string;
  version: string;
  /** An ISO date-time with its offset, as get_legal_document returns it. */
  publishedAt: string;
  bodyMd: string;
}

export type LegalDocumentState =
  | { status: 'loading' }
  | { status: 'error'; /** The mapped message, already translated. */ text: string }
  | { status: 'ready'; document: LegalDocumentView };

export interface LegalDocumentScreenProps {
  /** The document's name, already translated ("Privacy notice"): the title until the text loads. */
  name: string;
  state: LegalDocumentState;
  onBack: () => void;
  /** Runs the load again (S-ERR's Try again). */
  onRetry: () => void;
  /** Get help under S-ERR: opens the help screen (M67). */
  onHelp: () => void;
}

export function LegalDocumentScreen({
  name,
  state,
  onBack,
  onRetry,
  onHelp,
}: LegalDocumentScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const barMinHeight = useSmallBarMinHeight();
  const gutter = theme.space['4'];
  const title = state.status === 'ready' ? state.document.title : name;
  return (
    <View testID="legal-document" style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View
        testID="legal-document-bar"
        style={{
          paddingTop: top,
          minHeight: barMinHeight,
          paddingHorizontal: theme.space['1'],
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['1'],
        }}
      >
        <AppIconButton
          icon="back"
          accessibilityLabel={t('common.back.a11y')}
          onPress={onBack}
          testID="legal-document-back"
        />
        {/* Navy on Android, the label colour on the iPhone (07 §5.12, S0-62). */}
        <AppText
          role="screenTitle"
          style={{
            flex: 1,
            color: Platform.OS === 'ios' ? theme.colors.onSurface : theme.colors.primary,
          }}
        >
          {title}
        </AppText>
      </View>
      <OfflineNotice loaded={state.status === 'ready'} />
      {state.status === 'ready' ? (
        <ScrollView
          testID="legal-document-body"
          contentContainerStyle={{
            paddingHorizontal: gutter,
            paddingTop: theme.space['2'],
            paddingBottom: bottom + theme.space['6'],
            gap: theme.space['4'],
          }}
        >
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {t('legal.version', {
              version: state.document.version,
              date: formatDate(new Date(state.document.publishedAt)),
            })}
          </AppText>
          <LegalMarkdown bodyMd={state.document.bodyMd} />
        </ScrollView>
      ) : (
        <View
          style={{
            flex: 1,
            paddingHorizontal: gutter,
            paddingTop: theme.space['2'],
            paddingBottom: bottom + theme.space['4'],
          }}
        >
          {state.status === 'loading' ? (
            <Skeleton screen={name} rows={3} testID="legal-document-loading" />
          ) : (
            <ErrorState
              text={state.text}
              onRetry={onRetry}
              onHelp={onHelp}
              testID="legal-document-error"
            />
          )}
        </View>
      )}
    </View>
  );
}
