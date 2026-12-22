// M60's route (05 §3.2 `(account)/privacy/export`; B43): reads get_data_export (queries.ts) and gives the pure
// ExportScreen its state. Request my data asks the export-my-data function for the file and then reads the export
// again, whatever came back: an answer that was lost (a 502, a lost connection, a timeout) is settled by that
// read, so the member never asks twice for one file. Save or share makes a fresh link and opens it in the
// phone's browser, only when the link is on this build's own API origin (queries.ts); no file and no link is kept.
// A refusal says why in a snackbar (05 §4.4's mapped line). A suspended or banned member reaches the page too
// (05 §3.1).
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar } from '../../../ui';
import { requestExport, saveExport, useDataExport } from '../queries';
import { ExportScreen, type ExportState } from './ExportScreen';
import { usePrivacyBack } from './PrivacyCentreRoute';

/** The reference errors.unknown shows: this screen's id, until a request id exists (05 §4.4). */
const REF = 'M60';

/** A lost answer of the request: the read that follows settles it, so no line says "no connection" over it. */
const SETTLED_BY_READ = new Set(['network', 'timeout', 'unknown']);

export function ExportRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const onBack = usePrivacyBack();
  const { query, reload } = useDataExport();
  const [requesting, setRequesting] = useState(false);
  const [opening, setOpening] = useState(false);
  // The guards are refs, set before the call: two presses before the next render send one call.
  const requestRunning = useRef(false);
  const saveRunning = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);

  let state: ExportState;
  if (query.status === 'ready') state = { status: 'ready', read: query.read };
  else if (query.status === 'loading') state = { status: 'loading' };
  else {
    const { key, params } = errorText(query.error, REF);
    state = { status: 'error', text: t(key, params) };
  }

  const onRequest = () => {
    if (requestRunning.current) return;
    requestRunning.current = true;
    setRequesting(true);
    void requestExport().then((result) => {
      requestRunning.current = false;
      setRequesting(false);
      // Whatever the answer, the export's own state decides what the page shows next.
      reload();
      if (result.error !== null && !SETTLED_BY_READ.has(result.error.code)) {
        const { key, params } = errorText(result.error, REF);
        setNotice(t(key, params));
      }
    });
  };

  const onSave = () => {
    const current = query.status === 'ready' ? query.read.export : null;
    if (saveRunning.current || current === null || current.status !== 'ready') return;
    saveRunning.current = true;
    setOpening(true);
    void saveExport(current.exportId).then((result) => {
      saveRunning.current = false;
      setOpening(false);
      if (result.kind === 'opened') return;
      if (result.kind === 'refused') setNotice(t('privacy.export.linkRefused'));
      else if (result.kind === 'failed') setNotice(t('privacy.export.openFailed'));
      else {
        const { key, params } = errorText(result.error, REF);
        setNotice(t(key, params));
        // The export may have expired or been removed since the page was read.
        reload();
      }
    });
  };

  return (
    <View style={{ flex: 1 }}>
      <ExportScreen
        state={state}
        now={new Date()}
        requesting={requesting}
        opening={opening}
        onRequest={onRequest}
        onSave={onSave}
        onBack={onBack}
        onRetry={reload}
        onHelp={() => router.push('/help')}
      />
      {/* The snackbar sits above the bottom inset, over the page. */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: theme.space['0'],
          start: theme.space['0'],
          end: theme.space['0'],
          bottom,
        }}
      >
        <AppSnackbar
          visible={notice !== null}
          message={notice ?? ''}
          onDismiss={() => setNotice(null)}
          testID="privacy-export-notice"
        />
      </View>
    </View>
  );
}
