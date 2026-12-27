// M19 wired (05 M19; B28 part 2b): what `(app)/publish/seats.tsx` shows, the draft's seats; Next goes to M20.
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useFeatureFlag } from '../../../lib/feature-flags';
import { useMyVehicles } from '../../vehicles';
import { usePublishDraft } from '../PublishDraftProvider';
import { useClock } from '../useClock';
import { useDraftShare } from '../useDraftShare';
import { PublishSeatsScreen } from './PublishSeatsScreen';

export function PublishSeatsRoute() {
  const router = useRouter();
  const { form, dispatch, quote, unanswered } = usePublishDraft();
  // The list is read again on coming back from My cars, so a new default shows, and is the one published.
  const { state, retry } = useMyVehicles();
  // Only a known "on" makes the page wait for the cars, or speak of them (05 S-FLAG).
  const flag = useFeatureFlag('vehicles').state;
  const car = state.status === 'ready' ? (state.cars.find((c) => c.isDefault) ?? null) : undefined;
  const off = state.status === 'off' || flag === 'off';
  const chosen = off ? null : car === undefined ? undefined : (car?.id ?? null);
  // While a publish sent without a car has no answer, the draft stays so: cars that only arrive now are not
  // a change the driver made, and the retry finds the trip instead of making a second one. Another car chosen
  // in place of the one sent is a change, like the seats.
  const held = unanswered.read() !== null && ((form.vehicleId ?? null) === null || chosen === null);
  useEffect(() => {
    if (chosen !== undefined && !held) dispatch({ type: 'car', vehicleId: chosen });
  }, [chosen, held, dispatch]);
  const share = useDraftShare(form, quote, state, useClock());
  // Only a driver known to have no car is asked to add one.
  const noCar = state.status === 'ready' && state.cars.length === 0;
  return (
    <PublishSeatsScreen
      form={form}
      dispatch={dispatch}
      // A publish sent without a car shows no row while it has no answer: the retry sends none.
      car={held || off ? undefined : car}
      {...(share === null || held ? {} : { share, noCar })}
      onCar={() => router.push(car === null ? '/profile/vehicles/new' : '/profile/vehicles')}
      carsLoading={flag === 'on' && state.status === 'loading'}
      {...(flag === 'on' && state.status === 'error' ? { onCarsRetry: retry } : {})}
      onBack={() => router.back()}
      onNext={() => router.push('/publish/review')}
    />
  );
}
