// M22 "Where to?" wired (05 M22, S0-68, S0-90; B30): what the `(app)/find` route shows. The campus list is the
// active campuses (campuses feature), the Recent rows the member's own (get_my_recent_campuses); a campus given by
// the route (`?campus=<id>`, from Home) is chosen already. The point comes from M17: the place row pushes `/pin`
// with the purpose (pickup to a campus, drop-off from it), the direction and the campus, and when M22 is focused
// again it takes the confirmed point (lib/pin-result.ts), once. Search keeps the search in the find session and
// pushes the results (M23); it runs only on Search, so a search is one search_trips call (08 §14.2's limits).
// The direction opens as the route's link says, else as the member chose it earlier in the session (the find
// session), else by the hour; the point is the member's last used one until they pick another (05 M22).
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { takePinResult, type PinPurpose } from '../../../lib/pin-result';
import { useAppTheme } from '../../../theme/theme';
import { ErrorState, Skeleton } from '../../../ui';
import { useActiveCampuses } from '../../campuses';
import { FindTopBar } from '../components/FindTopBar';
import { SavedRidesSection } from '../components/SavedRidesSection';
import { canSearch, findFormReducer, initialFindForm, type FindFormAction } from '../form';
import { savedRideLines } from '../saved-ride-text';
import { useRecentCampuses, useRecentPickup } from '../search-queries';
import { rememberDirection, rememberedDirection, startSearch } from '../session';
import { useSavedRides } from '../useSavedRides';
import { WhereToScreen } from './WhereToScreen';

/** The code errors.unknown shows: the page's ID. */
const REF = 'M22';

/** The link's `direction`, when it is one of the two. */
function linkedDirection(value: unknown): 'to_campus' | 'from_campus' | null {
  return value === 'to_campus' || value === 'from_campus' ? value : null;
}

export function FindRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ campus?: string; direction?: string }>();
  // The clock M22 opened at: today and the direction of the hour (05 M22).
  const [now] = useState(() => new Date());
  const [form, dispatchForm] = useReducer(findFormReducer, undefined, () =>
    initialFindForm(
      now,
      typeof params.campus === 'string' ? params.campus : null,
      null,
      linkedDirection(params.direction) ?? rememberedDirection() ?? undefined,
    ),
  );
  // A direction the member chooses is remembered for the session; the hour's default is not a choice.
  const dispatch = useCallback((action: FindFormAction) => {
    if (action.type === 'direction') rememberDirection(action.direction);
    dispatchForm(action);
  }, []);
  const lastPoint = useRecentPickup();
  useEffect(() => {
    if (lastPoint !== null) dispatch({ type: 'prefill', place: lastPoint });
  }, [lastPoint, dispatch]);
  const { query: campuses, retry } = useActiveCampuses();
  const { query: recent } = useRecentCampuses();
  const purpose: PinPurpose = form.direction === 'to_campus' ? 'pickup' : 'dropoff';
  // One Search opens one results page: a second tap before M22 is focused again does nothing (search_trips is
  // rate-limited, 08 §14.2; review, Tue 15 Dec 2026).
  const leaving = useRef(false);
  // M22 stays under the results page, where a ride may be saved: read the list again on coming back.
  const { state: saved, retry: rereadSaved } = useSavedRides();
  const focused = useRef(false);

  useFocusEffect(
    useCallback(() => {
      leaving.current = false;
      const point = takePinResult(purpose);
      if (point !== null) {
        dispatch({ type: 'place', place: { label: point.label, lat: point.lat, lng: point.lng } });
      }
    }, [purpose, dispatch]),
  );
  // Its own effect: it must not run again when the direction, and so the purpose, changes.
  useFocusEffect(
    useCallback(() => {
      if (focused.current) rereadSaved();
      focused.current = true;
    }, [rereadSaved]),
  );

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  let body;
  if (campuses.status === 'loading') {
    body = <Skeleton screen={t('find.title')} rows={4} testID="find.loading" />;
  } else if (campuses.status === 'error') {
    const shown = errorText(campuses.error, REF);
    body = (
      <ErrorState
        text={t(shown.key, shown.params)}
        onRetry={retry}
        onHelp={() => router.push('/help')}
        retrying={campuses.retrying}
      />
    );
  } else {
    const list = campuses.campuses;
    const onSearch = () => {
      const campus = list.find((c) => c.id === form.campusId);
      if (
        leaving.current ||
        !canSearch(form) ||
        campus === undefined ||
        form.place === null ||
        form.time === null
      ) {
        return;
      }
      leaving.current = true;
      startSearch({
        query: {
          direction: form.direction,
          campusId: campus.id,
          pin: { lat: form.place.lat, lng: form.place.lng },
          localDate: form.day,
          localTime: form.time,
        },
        campus: { shortName: campus.short_name, code: campus.code },
        place: form.place,
      });
      router.push('/find/results');
    };
    const rows =
      saved.status === 'ready'
        ? saved.rides.flatMap((ride) => {
            const campus = list.find((c) => c.id === ride.campusId);
            return campus === undefined
              ? []
              : [{ id: ride.id, ...savedRideLines(ride, campus.short_name, t) }];
          })
        : [];
    const open = (to: () => void) => {
      if (leaving.current) return;
      leaving.current = true;
      to();
    };
    body = (
      <WhereToScreen
        saved={
          <SavedRidesSection
            rides={rows}
            any={saved.status === 'ready' && saved.rides.length > 0}
            onPressRide={(id) =>
              open(() => router.push({ pathname: '/find/results', params: { saved: id } }))
            }
            onManage={() => open(() => router.push('/saved-searches'))}
          />
        }
        form={form}
        dispatch={dispatch}
        campuses={list}
        recentCampusIds={
          recent.status === 'ready' ? recent.campuses.map((c) => c.campusId) : undefined
        }
        now={now}
        onPressPlace={() => {
          if (form.campusId === null) return;
          router.push({
            pathname: '/pin',
            params: { purpose, direction: form.direction, campus: form.campusId },
          });
        }}
        onSearch={onSearch}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <FindTopBar onBack={onBack} />
      <View style={{ flex: 1 }}>{body}</View>
    </View>
  );
}
