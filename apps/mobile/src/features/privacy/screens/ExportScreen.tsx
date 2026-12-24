// M60, Download my data (05 M60; B43): a pure screen. One export per day. With none, a failed or an expired one,
// the member can ask for it, unless the next may not be asked yet (then the day and time are shown and the
// button is off); while it prepares, "Preparing your file. We'll notify you." and no second request; once ready,
// **Save or share**, with the time the file stays. S-LOAD and S-ERR as 05 §4.1. What each action does is the
// caller's: the page keeps no file, and the link is made when Save or share is pressed.
import type { DataExportRead } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import type { ReactElement } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useConnection } from '../../../lib/connection';
import { formatDate, formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppProgress, AppText, ErrorState, Skeleton, useAnnounce } from '../../../ui';
import { OfflineNotice } from '../../connection/OfflineNotice';
import { PrivacyBar } from '../components/PrivacyBar';

export type ExportState =
  | { status: 'loading' }
  | { status: 'error'; /** The mapped message, already translated. */ text: string }
  | { status: 'ready'; read: DataExportRead };

export interface ExportScreenProps {
  state: ExportState;
  /** The time the page decides "may ask again" by. */
  now: Date;
  /** The request for the file is running. */
  requesting: boolean;
  /** The link for Save or share is being made. */
  opening: boolean;
  onRequest: () => void;
  onSave: () => void;
  onBack: () => void;
  onRetry: () => void;
  /** "Get help" on the error state opens M67 (05 §4.1; B26). */
  onHelp: () => void;
  /** What the last request for the file answered, already translated, kept on the page until the next request (a snackbar is gone in seconds). */
  requestError?: string | null;
}

export function ExportScreen({
  state,
  now,
  requesting,
  opening,
  onRequest,
  onSave,
  onBack,
  onRetry,
  onHelp,
  requestError = null,
}: ExportScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const { offline } = useConnection();
  const title = t('privacy.export.title');
  const when = (iso: string) => {
    const at = new Date(iso);
    return { date: formatDate(at), time: formatTime(at) };
  };

  // What the file is doing, said when it changes.
  const fileNow = state.status === 'ready' ? state.read.export : null;
  const readyNow =
    fileNow?.status === 'ready' &&
    !(fileNow.expiresAt !== null && new Date(fileNow.expiresAt) <= now);
  const preparingNow = requesting || fileNow?.status === 'preparing';
  const lapsedNow = fileNow?.status === 'ready' && !readyNow;
  useAnnounce(
    state.status !== 'ready'
      ? null
      : preparingNow
        ? t('privacy.export.preparing')
        : readyNow
          ? t('privacy.export.ready')
          : fileNow?.status === 'failed'
            ? t('privacy.export.failed')
            : fileNow?.status === 'expired' || lapsedNow
              ? t('privacy.export.expired')
              : null,
  );

  // A failed request is said when it appears (iOS here; Android's live region is on the line itself), as the snackbar was.
  useAnnounce(requestError, { interrupt: true });

  let body: ReactElement;
  if (state.status === 'ready') {
    const { export: current, nextAllowedAt } = state.read;
    // A file whose time has passed is no longer offered, whatever the last read said.
    const lapsed =
      current?.status === 'ready' &&
      current.expiresAt !== null &&
      new Date(current.expiresAt) <= now;
    const preparing = preparingNow;
    const ready = !preparing && readyNow && current !== null;
    const waiting = nextAllowedAt !== null && new Date(nextAllowedAt) > now;
    body = (
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.space['4'],
          paddingTop: theme.space['2'],
          paddingBottom: bottom + theme.space['6'],
          gap: theme.space['4'],
        }}
      >
        <AppText role="body" style={{ color: theme.colors.onSurface }}>
          {t('privacy.export.intro')}
        </AppText>
        <View accessibilityLiveRegion="polite" testID="privacy-export-status">
          {preparing ? (
            <View
              accessible
              style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}
            >
              <AppProgress testID="privacy-export-progress" />
              <AppText role="body" style={{ flex: 1, color: theme.colors.onSurface }}>
                {t('privacy.export.preparing')}
              </AppText>
            </View>
          ) : ready ? (
            <View style={{ gap: theme.space['1'] }}>
              <AppText
                role="sectionTitle"
                accessibilityRole="text"
                style={{ color: theme.colors.onSurface }}
              >
                {t('privacy.export.ready')}
              </AppText>
              {current.expiresAt === null ? null : (
                <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
                  {t('privacy.export.readyUntil', when(current.expiresAt))}
                </AppText>
              )}
            </View>
          ) : (
            <View style={{ gap: theme.space['1'] }}>
              {current !== null &&
              (current.status === 'failed' || current.status === 'expired' || lapsed) ? (
                <AppText role="body" style={{ color: theme.colors.onSurface }}>
                  {t(
                    current.status === 'failed'
                      ? tk('privacy.export.failed')
                      : tk('privacy.export.expired'),
                  )}
                </AppText>
              ) : null}
              {waiting ? (
                <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
                  {t('privacy.export.again', when(nextAllowedAt))}
                </AppText>
              ) : null}
            </View>
          )}
        </View>
        {requestError === null ? null : (
          <AppText
            role="body"
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
            testID="privacy-export-failure"
            style={{ color: theme.colors.error }}
          >
            {requestError}
          </AppText>
        )}
        {preparing ? null : ready ? (
          <AppButton
            label={t('privacy.export.save')}
            icon="export"
            loading={opening}
            disabled={offline}
            onPress={onSave}
            testID="privacy-export-save"
          />
        ) : (
          <AppButton
            label={t('privacy.export.request')}
            disabled={waiting || offline}
            onPress={onRequest}
            testID="privacy-export-request"
          />
        )}
      </ScrollView>
    );
  } else {
    body = (
      <View
        style={{
          flex: 1,
          paddingHorizontal: theme.space['4'],
          paddingTop: theme.space['2'],
          paddingBottom: bottom + theme.space['4'],
        }}
      >
        {state.status === 'loading' ? (
          <Skeleton screen={title} rows={3} testID="privacy-export-loading" />
        ) : (
          <ErrorState
            text={state.text}
            onRetry={onRetry}
            onHelp={onHelp}
            testID="privacy-export-error"
          />
        )}
      </View>
    );
  }

  return (
    <View testID="privacy-export" style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <PrivacyBar title={title} onBack={onBack} testID="privacy-export-bar" />
      <OfflineNotice loaded={state.status === 'ready'} />
      {body}
    </View>
  );
}
