// M21 wired (05 M21, S0-103; B28 part 2b): what `(app)/publish/done.tsx` shows for the trip M20 published.
// Done opens the trip's page (M26); Add the return trip, after a trip to the campus, starts M16 again from the
// campus to the same point on the same day, the time empty (form.ts's returnTripForm). A weekly trip says so (with no date when its series has none yet); its
// Done opens its first trip, or My trips when its series has no date inside the horizon yet (B29). Find passengers
// now opens M28 (B32 M28-P5) on top of the trip's page, so its Back lands there; a series with no trip yet has no
// such button. The notifications sheet (S0-78) comes over this page when the phone was never asked (B25).
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { NotificationsPromptHost } from '../../notifications/NotificationsPromptHost';
import { returnTripForm } from '../form';
import { usePublishDraft } from '../PublishDraftProvider';
import { beirutDate } from '../when';
import { PublishedScreen } from './PublishedScreen';

export function PublishDoneRoute() {
  const router = useRouter();
  const { published, campuses, dispatch, setPublished } = usePublishDraft();
  const [asking, setAsking] = useState(false);
  if (published === null) return null;
  const { form, tripId, firstDepartureAt } = published;
  const campus =
    campuses.status === 'ready'
      ? (campuses.campuses.find(({ id }) => id === form.campusId)?.short_name ?? '')
      : '';
  return (
    <>
      {/* The page is out of the screen reader's reach while the notifications sheet is over it. */}
      <View
        style={{ flex: 1 }}
        accessibilityElementsHidden={asking}
        importantForAccessibility={asking ? 'no-hide-descendants' : 'auto'}
      >
        <PublishedScreen
          day={firstDepartureAt === null ? form.day : beirutDate(new Date(firstDepartureAt))}
          direction={form.direction}
          campus={campus}
          repeat={form.repeat}
          undated={tripId === null}
          onFindPassengers={
            tripId === null
              ? undefined
              : () => {
                  router.replace(`/trip/${tripId}`);
                  router.push({ pathname: '/trip/[tripId]/passengers', params: { tripId } });
                }
          }
          onAddReturn={() => {
            dispatch({ type: 'replace', form: returnTripForm(form) });
            setPublished(null);
            router.replace('/publish');
          }}
          onDone={() => router.replace(tripId === null ? '/trips' : `/trip/${tripId}`)}
        />
      </View>
      <NotificationsPromptHost show context="publish" onVisibleChange={setAsking} />
    </>
  );
}
