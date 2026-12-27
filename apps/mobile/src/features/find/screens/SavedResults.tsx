// What a saved ride's alert opens (/find/results?saved=<id>, review-log X7-2): the ride's search, started as M22's
// Search would, then the results page. A ride deleted since, a closed campus or saved rides off go to M22.
import { Redirect } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Skeleton } from '../../../ui';
import { useActiveCampuses } from '../../campuses';
import { searchFromRide } from '../saved-search';
import { startSavedSearch, type FindSearch } from '../session';
import { useSavedRides } from '../useSavedRides';

export function SavedResults({
  id,
  at,
  children,
}: {
  id: string;
  /** The matched trip's departure, from the alert. */
  at?: string;
  children: (search: FindSearch) => ReactNode;
}) {
  const { t } = useTranslation();
  const { state } = useSavedRides();
  const { query: campuses } = useActiveCampuses();
  // Null: nothing to open (the ride or its campus is gone). Undefined: not read yet.
  const [started, setStarted] = useState<FindSearch | null | undefined>(undefined);
  if (started === undefined && state.status === 'ready' && campuses.status === 'ready') {
    // Set during render, once (React's pattern for state that follows what was read).
    const ride = state.rides.find((row) => row.id === id);
    const campus = campuses.campuses.find((row) => row.id === ride?.campusId);
    setStarted(
      // The time once the reads have answered, not when the page opened.
      ride === undefined || campus === undefined
        ? null
        : searchFromRide(ride, campus, new Date(), at),
    );
  }
  // The find session learns of it after the render (the page's own read answers later still), and forgets it when
  // the page closes.
  useEffect(() => {
    if (started !== undefined && started !== null) return startSavedSearch(started);
    return undefined;
  }, [started]);

  if (started === null || state.status === 'error' || campuses.status === 'error') {
    return <Redirect href="/find" />;
  }
  if (started === undefined) {
    return <Skeleton screen={t('find.title')} rows={3} testID="find.saved.loading" />;
  }
  return children(started);
}
