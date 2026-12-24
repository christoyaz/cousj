// M63's route (05 §3.2 `(app)/block/[userId]`, M63; B39): what the person card's Block opens. It reads the
// member's name through usePersonCard and the shared upcoming trips the block would cancel (useBlockEffects),
// draws BlockSheet in a modal sheet over a plain page, runs `block_user` on Block (useBlockMember), says
// "<name> is blocked." in a snackbar and goes home when it goes (dismissTo, which drops the card and the pages
// above Home from the stack; a replace would leave the card under Home): the card the member came from now belongs
// to a member out of reach, and Back to it would show a stale card. `not_found` from either read (the server's one
// answer for a member outside the caller's ride context, one the caller may not block and an unknown id) and a
// missing or listed id are M68 and never say "blocked" (05 M68, 08 §6.4). The page is a plain pushed screen, not
// a `transparentModal`, for the reason ReportRoute gives: ModalSheet draws in the root SheetHost's portal.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar, ErrorState, ModalSheet, Skeleton } from '../../../ui';
import { NotFoundRoute } from '../../boot';
// Read from its own file, not the profile index (a cycle of barrels loads half-built modules).
import { usePersonCard } from '../../profile/profile-reads-queries';
import { CloseRow } from '../components/CloseRow';
import { BlockSheet } from '../components/BlockSheet';
import type { BlockEffect } from '../types';
import { useBlockEffects } from '../useBlockEffects';
import { useBlockMember } from '../useBlockMember';

/** The reference errors.unknown shows: this screen's id, until a request id exists (05 §4.4). */
const REF = 'M63';

export function BlockRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const params = useLocalSearchParams<{ userId?: string | string[] }>();
  const userId = typeof params.userId === 'string' ? params.userId : '';
  const person = usePersonCard(userId);
  const shared = useBlockEffects(userId);
  const blocking = useBlockMember();
  const [open, setOpen] = useState(true);
  const [done, setDone] = useState(false);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const onClose = () => {
    blocking.reset();
    setOpen(false);
    goBack();
  };

  const { query } = person;
  if (query.status === 'notFound' || shared.query.status === 'notFound') return <NotFoundRoute />;
  if (query.status !== 'ready') {
    const message = query.status === 'error' ? errorText(query.error, REF) : null;
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <CloseRow onClose={goBack} />
        {/* Scrolls, so a tall error at a large text size never lies over Close. */}
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
          {message === null ? (
            <View testID="block-loading" style={{ paddingHorizontal: theme.space['4'] }}>
              <Skeleton screen={t('person.loading.screen')} rows={1} />
            </View>
          ) : (
            <View style={{ paddingHorizontal: theme.space['4'] }}>
              <ErrorState
                text={t(message.key, message.params)}
                onRetry={person.retry}
                onHelp={() => router.push('/help')}
                retrying={query.status === 'error' && query.retrying}
                testID="block-error"
              />
            </View>
          )}
        </ScrollView>
      </View>
    );
  }

  const name = `${query.card.firstName} ${query.card.lastName}`;
  const effects: BlockEffect[] =
    shared.query.status === 'ready'
      ? shared.query.effects.map((effect) => ({
          tripId: effect.tripId,
          departureAt: effect.departureAt,
          label: t(
            effect.direction === 'to_campus' ? 'common.direction.to' : 'common.direction.from',
            { campus: effect.campusShortName },
          ),
        }))
      : [];
  const effectsStatus = shared.query.status === 'ready' ? 'ready' : shared.query.status;
  const confirm = async () => {
    const outcome = await blocking.block(userId);
    if (outcome !== 'blocked') return;
    setOpen(false);
    setDone(true);
  };
  return (
    <View style={{ flex: 1 }} testID="block-route">
      <ModalSheet
        visible={open}
        busy={blocking.status === 'blocking'}
        onDismiss={onClose}
        testID="block-sheet-host"
      >
        <BlockSheet
          personName={name}
          effects={effects}
          effectsStatus={effectsStatus}
          onRetryEffects={shared.retry}
          onConfirm={() => void confirm()}
          onClose={onClose}
          status={blocking.status}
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
          visible={done}
          message={done ? t('block.done', { name }) : ''}
          onDismiss={() => router.dismissTo('/')}
          testID="block-done"
        />
      </View>
    </View>
  );
}
