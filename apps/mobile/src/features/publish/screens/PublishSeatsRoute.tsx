// M19 wired (05 M19; B28 part 2b): what `(app)/publish/seats.tsx` shows, the draft's seats; Next goes to M20.
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useFeatureFlag } from '../../../lib/feature-flags';
import { useMyVehicles } from '../../vehicles';
import { PriceSheet } from '../components/PriceSheet';
import { chosenShare } from '../price-choice';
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
  const [choosing, setChoosing] = useState(false);
  const price = form.price ?? null;
  // Something to choose: the server has an amount for this driver's car.
  const editable = share?.state === 'priced' && !held;
  // An amount of the driver's own that the suggestion has since fallen to or below is no choice any more, and the
  // server would refuse one above it.
  const outgrown =
    editable &&
    price?.mode === 'lowered' &&
    price.capMinor > share.perSeatMinor &&
    unanswered.read() === null;
  useEffect(() => {
    if (outgrown) dispatch({ type: 'price', price: null });
  }, [outgrown, dispatch]);
  return (
    <>
      <PublishSeatsScreen
        form={form}
        dispatch={dispatch}
        // A publish sent without a car shows no row while it has no answer: the retry sends none.
        car={held || off ? undefined : car}
        {...(share === null || held ? {} : { share: chosenShare(share, price), noCar })}
        {...(editable ? { onShare: () => setChoosing(true) } : {})}
        onCar={() => router.push(car === null ? '/profile/vehicles/new' : '/profile/vehicles')}
        carsLoading={flag === 'on' && state.status === 'loading'}
        {...(flag === 'on' && state.status === 'error' ? { onCarsRetry: retry } : {})}
        onBack={() => router.back()}
        onNext={() => router.push('/publish/review')}
      />
      {editable ? (
        <PriceSheet
          visible={choosing}
          suggestedMinor={share.perSeatMinor}
          share={share}
          car={state.status === 'ready' ? (car ?? null) : null}
          price={price}
          onChoose={(next) => {
            dispatch({ type: 'price', price: next });
            setChoosing(false);
          }}
          onDismiss={() => setChoosing(false)}
        />
      ) : null}
    </>
  );
}
