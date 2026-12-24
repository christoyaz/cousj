// What a saved ride's alert opens (/find/results?saved=<id>, review-log X7-2): the ride's search, started as M22's
// Search would, then the results page. A ride deleted since, a closed campus or saved rides off go to M22.
import { Redirect } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Skeleton } from '../../../ui';
import { useActiveCampuses } from '../../campuses';
import { searchFromRide } from '../saved-search';
import { currentSearch, startSearch, type FindSearch } from '../session';
import { useSavedRides } from '../useSavedRides';

export function SavedResults({
  id,
  children,
}: {
  id: string;
  children: (search: FindSearch) => ReactNode;
}) {
  const { t } = useTranslation();
  const { state } = useSavedRides();
  const { query: campuses } = useActiveCampuses();
  const [started, setStarted] = useState<FindSearch | null>(null);

  if (started !== null) return children(started);
  if (state.status === 'error' || campuses.status === 'error') return <Redirect href="/find" />;
  if (state.status === 'loading' || campuses.status === 'loading') {
    return <Skeleton screen={t('find.title')} rows={3} testID="find.saved.loading" />;
  }
  const ride = state.rides.find((row) => row.id === id);
  const campus = campuses.campuses.find((row) => row.id === ride?.campusId);
  const search =
    ride === undefined || campus === undefined ? null : searchFromRide(ride, campus, new Date());
  if (search === null) return <Redirect href="/find" />;
  // Set during render (React's pattern for state that follows what was read): the next render draws the results.
  startSearch(search);
  setStarted(currentSearch());
  return null;
}
