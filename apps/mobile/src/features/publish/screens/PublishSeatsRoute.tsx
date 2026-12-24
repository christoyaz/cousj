// M19 wired (05 M19; B28 part 2b): what `(app)/publish/seats.tsx` shows, the draft's seats; Next goes to M20.
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useMyVehicles } from '../../vehicles';
import { usePublishDraft } from '../PublishDraftProvider';
import { PublishSeatsScreen } from './PublishSeatsScreen';

export function PublishSeatsRoute() {
  const router = useRouter();
  const { form, dispatch, unanswered } = usePublishDraft();
  // The list is read again on coming back from My cars, so a new default shows, and is the one published.
  const { state } = useMyVehicles();
  const car = state.status === 'ready' ? (state.cars.find((c) => c.isDefault) ?? null) : undefined;
  const chosen = state.status === 'off' ? null : car === undefined ? undefined : (car?.id ?? null);
  // While a publish has no answer the draft stays as it was sent, so the retry finds the trip instead of
  // making a second one: cars that arrive only now do not change it.
  const held = unanswered.read() !== null;
  useEffect(() => {
    if (chosen !== undefined && !held) dispatch({ type: 'car', vehicleId: chosen });
  }, [chosen, held, dispatch]);
  return (
    <PublishSeatsScreen
      form={form}
      dispatch={dispatch}
      car={car}
      onCar={() => router.push('/profile/vehicles')}
      onBack={() => router.back()}
      onNext={() => router.push('/publish/review')}
    />
  );
}
