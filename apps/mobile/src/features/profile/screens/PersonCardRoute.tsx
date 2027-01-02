// M35's route (05 §3.2 `(app)/person/[userId]`, M35, M68; B26): what the route file re-exports. It reads the
// card of the `userId` param through usePersonCard (profile-reads-queries.ts) and draws PersonCardScreen under
// a Close button; AppBottomSheet (B27) does not exist yet, so the card is a plain page for now and the sheet
// wraps it when it does. While the read runs, S-LOAD's placeholder (05 §4.1); a failed read, S-ERR with Try
// again (no Get help until M67 exists); `not_found`, the server's one answer for a member outside the caller's
// ride context, a blocked one and an unknown id, and a `userId` that is no id, are M68, which never says
// "blocked" (05 M68, 08 §6.4). Report and Block push 05 §3.2's M62 and M63; M62 is built (B39), and Block lands on
// M68 until its route is. The weekly days wait for the context trip's step (05 M35 as built), so the card has none.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton, ErrorState, Skeleton, photoOf } from '../../../ui';
import { NotFoundRoute } from '../../boot';
import { OfflineNotice } from '../../connection';
import { TripCar } from '../../vehicles';
import { usePersonCard } from '../profile-reads-queries';
import { PersonCardScreen } from './PersonCardScreen';

/** The reference errors.unknown shows: this screen's id, until a request id exists (05 §4.4). */
const REF = 'M35';
const TRIP_CONTEXT = /^trip:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/iu;

export function PersonCardRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    userId?: string | string[];
    context?: string | string[];
  }>();
  // A list or no value is no id: usePersonCard answers notFound for it without a call.
  const userId = typeof params.userId === 'string' ? params.userId : '';
  const { query, retry } = usePersonCard(userId);
  // Opened from a trip's driver row (05 M35 `context=trip:<id>`): that trip's car, as far as the server gives it.
  const context = typeof params.context === 'string' ? params.context : '';
  const tripId = TRIP_CONTEXT.exec(context)?.[1] ?? null;
  if (query.status === 'notFound') return <NotFoundRoute />;

  const onClose = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  let body;
  if (query.status === 'ready') {
    const { card } = query;
    body = (
      <PersonCardScreen
        fullName={`${card.firstName} ${card.lastName}`}
        photo={photoOf(card)}
        verified={card.verified}
        faculty={card.faculty === null ? null : card.faculty.name}
        weeklyDays={null}
        rating={card.rating}
        reliability={card.reliability}
        car={
          tripId === null ? null : (
            <TripCar key={`${userId}:${tripId}`} tripId={tripId} onlyDriver={userId} onCard />
          )
        }
        onReport={() => router.push(`/report/new?subject=user&id=${card.id}`)}
        onBlock={() => router.push(`/block/${card.id}`)}
      />
    );
  } else if (query.status === 'loading') {
    body = (
      <View style={{ paddingHorizontal: theme.space['4'] }}>
        <Skeleton screen={t('person.loading.screen')} rows={1} testID="person-card-loading" />
      </View>
    );
  } else {
    const message = errorText(query.error, REF);
    body = (
      <View style={{ paddingHorizontal: theme.space['4'] }}>
        <ErrorState
          text={t(message.key, message.params)}
          onRetry={retry}
          onHelp={() => router.push('/help')}
          retrying={query.retrying}
          testID="person-card-error"
        />
      </View>
    );
  }
  return (
    <View
      testID="person-card"
      style={{ flex: 1, backgroundColor: theme.colors.surface, paddingBottom: bottom }}
    >
      <View
        style={{
          paddingTop: top,
          paddingHorizontal: theme.space['1'],
          alignItems: 'flex-end',
        }}
      >
        <AppIconButton
          icon="decline"
          accessibilityLabel={t('common.close')}
          onPress={onClose}
          color="onSurface"
          testID="person-card-close"
        />
      </View>
      <OfflineNotice loaded={query.status === 'ready'} />
      {/* Scrolls: in landscape and at large text the card is taller than the page (05 §1.2). */}
      <ScrollView testID="person-card-scroll">{body}</ScrollView>
    </View>
  );
}
