// M62's route (05 §3.2 `(app)/report/new?subject=user&id=<id>`, M62 as amended by S0-127; B39): what the person
// card's Report opens. It reads the member's name through usePersonCard (the person card's own read: `not_found`,
// the server's one answer for a member outside the caller's ride context, a blocked one and an unknown id, is M68
// and never says "blocked", 05 M68, 08 §6.4), draws ReportSheet in a modal sheet over a plain page, files
// the report as coming from the profile (useReportMember), confirms in a snackbar and goes back when the snackbar
// goes (to Home once the report also blocked the member). A trip or a message to report (`subject=trip|message`)
// is not built here: until its own part those, a missing subject and a missing or listed id are M68 too, with no
// call. The page is a plain pushed screen, not a `transparentModal`: ModalSheet draws in the root SheetHost's
// portal, and on iOS a transparent modal is presented above the whole root view, so the sheet would sit beneath
// it, out of reach.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar, ErrorState, ModalSheet, Skeleton } from '../../../ui';
import { NotFoundRoute } from '../../boot';
// Read from its own file, not the profile index: the index reaches onboarding, home, trip and chat, which reach
// this feature, and a cycle of barrels loads half-built modules (as useReportMember does for the trip writes).
import { usePersonCard } from '../../profile/profile-reads-queries';
import { ReportSheet } from '../components/ReportSheet';
import type { ReportSubmission } from '../types';
import { CloseRow } from '../components/CloseRow';
import { useReportMember, type ReportOutcome } from '../useReportMember';

/** The reference errors.unknown shows: this screen's id, until a request id exists (05 §4.4). */
const REF = 'M62';

/** What the member sees once the report went in: the report, and how the block (when asked) ended. */
type Filed = Exclude<ReportOutcome, 'failed'>;

export function ReportRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    subject?: string | string[];
    id?: string | string[];
    from?: string;
  }>();
  // Only a member can be reported from here. Anything else asks usePersonCard for no one: it answers notFound.
  const userId = params.subject === 'user' && typeof params.id === 'string' ? params.id : '';
  const { query, retry } = usePersonCard(userId);
  const report = useReportMember(params.from === 'rating' ? 'rating' : 'profile');
  const [open, setOpen] = useState(true);
  const [filed, setFiled] = useState<Filed | null>(null);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const onClose = () => {
    report.reset();
    setOpen(false);
    goBack();
  };

  if (query.status === 'notFound') return <NotFoundRoute />;
  if (query.status !== 'ready') {
    const message = query.status === 'error' ? errorText(query.error, REF) : null;
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <CloseRow onClose={goBack} />
        {/* Scrolls, so a tall error at a large text size never lies over Close. */}
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
          {message === null ? (
            <View testID="report-loading" style={{ paddingHorizontal: theme.space['4'] }}>
              <Skeleton screen={t('person.loading.screen')} rows={1} />
            </View>
          ) : (
            <View style={{ paddingHorizontal: theme.space['4'] }}>
              <ErrorState
                text={t(message.key, message.params)}
                onRetry={retry}
                onHelp={() => router.push('/help')}
                retrying={query.status === 'error' && query.retrying}
                testID="report-error"
              />
            </View>
          )}
        </ScrollView>
      </View>
    );
  }

  const name = `${query.card.firstName} ${query.card.lastName}`;
  const send = async (submission: ReportSubmission) => {
    const outcome = await report.submit(userId, submission);
    if (outcome === null || outcome === 'failed') return;
    setOpen(false);
    setFiled(outcome);
  };
  const filedText: Record<Filed, string> = {
    sent: t('report.sent'),
    sent_blocked: t('report.sent.blocked', { name }),
    sent_block_failed: t('report.sent.blockFailed', { name }),
  };
  return (
    <View style={{ flex: 1 }} testID="report-route">
      <ModalSheet
        visible={open}
        busy={report.status === 'sending'}
        onDismiss={onClose}
        testID="report-sheet-host"
      >
        <ReportSheet
          subjectName={name}
          status={report.status}
          onSubmit={(submission) => void send(submission)}
          onClose={onClose}
        />
      </ModalSheet>
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: theme.space['0'],
          start: theme.space['0'],
          end: theme.space['0'],
          bottom: bottom + theme.space['4'],
        }}
      >
        <AppSnackbar
          visible={filed !== null}
          message={filed === null ? '' : filedText[filed]}
          // Once blocked, the card underneath is out of reach: leave for Home, as M63 does.
          onDismiss={filed === 'sent_blocked' ? () => router.dismissTo('/') : goBack}
          testID="report-sent"
        />
      </View>
    </View>
  );
}
