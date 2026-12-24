// M60's route (05 §3.2 `(account)/privacy/export`; B43): reads get_data_export (queries.ts) and gives the pure
// ExportScreen its state. Request my data asks the export-my-data function for the file and then reads the export
// again, whatever came back: an answer that was lost (a 502, a lost connection, a timeout) is settled by that
// read, so the member never asks twice for one file. Save or share makes a fresh link, downloads the file and opens
// the share sheet, only when the link is on this build's own API origin (queries.ts); the link is never kept.
// A refusal says why in a snackbar (05 §4.4's mapped line). A suspended or banned member reaches the page too
// (05 §3.1).
import type { DataExportRead, ReadError } from '@cousj/api-client';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar } from '../../../ui';
import { removeExportCopy } from '../../../lib/export-file';
import { requestExport, saveExport, useDataExport, type DataExportQuery } from '../queries';
import { ExportScreen, type ExportState } from './ExportScreen';
import { usePrivacyBack } from './PrivacyCentreRoute';

/** The reference errors.unknown shows: this screen's id, until a request id exists (05 §4.4). */
const REF = 'M60';

/** setTimeout's longest delay is about 24.8 days. */
const MAX_DELAY_MS = 2_147_000_000;

/** What a request that got no definite answer may have done: only the read that follows can tell. */
const UNDECIDED = new Set(['network', 'timeout', 'unknown']);

/** The next moment the page's own clock matters: the next export may be asked, or the file stops being offered. */
function nextBoundary(query: DataExportQuery, now: number): number | null {
  if (query.status !== 'ready') return null;
  const times = [query.read.nextAllowedAt, query.read.export?.expiresAt ?? null]
    .map((iso) => (iso === null ? NaN : Date.parse(iso)))
    .filter((at) => at > now);
  return times.length === 0 ? null : Math.min(...times);
}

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
  // What the last request answered, kept on the page until the member asks again (the snackbar is gone in seconds).
  const [requestError, setRequestError] = useState<string | null>(null);
  // True while that line comes from an answer that was lost (it may have been made): a later read that shows the export clears it.
  const lostAnswer = useRef(false);
  // Aborted when the member leaves the page: a link still being made is then never opened.
  const leaving = useRef(new AbortController());
  const [tick, setTick] = useState(0);

  // A copy left by an app that was closed with the share sheet open (lib/export-file.ts).
  useEffect(removeExportCopy, []);
  useEffect(() => {
    const signal = new AbortController();
    leaving.current = signal;
    // Back from another app (or any time away), the export may have moved on (05 M60).
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void reload();
    });
    return () => {
      subscription.remove();
      signal.abort();
    };
  }, [reload]);

  // The page's own clock: when the next export may be asked or the file stops being offered, it draws again.
  useEffect(() => {
    const at = nextBoundary(query, Date.now());
    if (at === null) return undefined;
    const timer = setTimeout(
      () => {
        // Draw again at once, and read the export again: the server decides what the boundary means.
        setTick((tick) => tick + 1);
        void reload();
      },
      Math.min(at - Date.now() + 500, MAX_DELAY_MS),
    );
    return () => clearTimeout(timer);
  }, [query, tick, reload]);

  let state: ExportState;
  if (query.status === 'ready') state = { status: 'ready', read: query.read };
  else if (query.status === 'loading') state = { status: 'loading' };
  else {
    const { key, params } = errorText(query.error, REF);
    state = { status: 'error', text: t(key, params) };
  }

  const refusal = (error: ReadError): string => {
    if (error.code === 'rate_limited') return t('privacy.export.limit');
    const { key, params } = errorText(error, REF);
    return t(key, params);
  };

  const finishRequest = () => {
    requestRunning.current = false;
    setRequesting(false);
  };

  // True after a request whose answer was lost and whose settling read failed too: the next press reads first.
  const unsure = useRef(false);
  const exportBefore = useRef<string | null>(null);

  /** The read shows an export that this page's request made: a new one, being built or ready. */
  const wasMade = (read: DataExportRead | null): boolean =>
    read?.export != null &&
    read.export.exportId !== exportBefore.current &&
    (read.export.status === 'preparing' || read.export.status === 'ready');

  // A line that says the answer was lost goes once a read shows the export was made after all (the app came back to the
  // front, or the poll found it): the button that could clear it is hidden while a file is prepared or ready.
  useEffect(() => {
    if (
      requestError !== null &&
      lostAnswer.current &&
      query.status === 'ready' &&
      wasMade(query.read)
    ) {
      lostAnswer.current = false;
      setRequestError(null);
    }
  }, [requestError, query]);

  const onRequest = () => {
    if (requestRunning.current) return;
    requestRunning.current = true;
    setRequesting(true);
    setRequestError(null);
    lostAnswer.current = false;
    void (async () => {
      if (unsure.current) {
        // The last request may have been made: read before asking again.
        const read = await reload();
        if (leaving.current.signal.aborted) return;
        if (read === null) {
          finishRequest();
          const { key, params } = errorText({ code: 'network' }, REF);
          lostAnswer.current = true;
          setRequestError(t(key, params));
          return;
        }
        unsure.current = false;
        if (wasMade(read)) return finishRequest();
      } else {
        exportBefore.current =
          query.status === 'ready' ? (query.read.export?.exportId ?? null) : null;
      }
      const result = await requestExport();
      // Whatever the answer, the export's own state decides what the page shows next: the page stays busy,
      // and cannot ask again, until that read has answered.
      const read = await reload();
      if (leaving.current.signal.aborted) return;
      finishRequest();
      const undecided = result.error === null || UNDECIDED.has(result.error.code);
      // Neither answer is known: the next press reads before it asks again.
      if (undecided && read === null) {
        unsure.current = true;
        lostAnswer.current = true;
        // A refusal-less success says the connection; a failed answer says what it said.
        if (result.error === null) {
          const { key, params } = errorText({ code: 'network' }, REF);
          setRequestError(t(key, params));
        } else setRequestError(refusal(result.error));
        return;
      }
      if (result.error === null) return;
      // A lost answer says nothing when the read shows the export was made; a definite refusal always does.
      if (undecided && wasMade(read)) return;
      lostAnswer.current = undecided;
      setRequestError(refusal(result.error));
    })();
  };

  const onSave = () => {
    const current = query.status === 'ready' ? query.read.export : null;
    if (saveRunning.current || current === null || current.status !== 'ready') return;
    saveRunning.current = true;
    setOpening(true);
    void saveExport(current.exportId, leaving.current.signal).then((result) => {
      if (result.kind === 'cancelled') return;
      saveRunning.current = false;
      setOpening(false);
      if (result.kind === 'opened') return;
      if (result.kind === 'refused') setNotice(t('privacy.export.linkRefused'));
      else if (result.kind === 'failed') setNotice(t('privacy.export.openFailed'));
      else {
        setNotice(refusal(result.error));
        // The export may have expired or been removed since the page was read.
        void reload();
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
        onRetry={() => void reload()}
        onHelp={() => router.push('/help')}
        requestError={requestError}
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
