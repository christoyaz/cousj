// M47's route (05 §3.2 `(app)/profile/vehicles/[vehicleId]`, `new` for a new car; X1): upsert_vehicle and
// delete_vehicle, one key per tap kept for its retry (useWrite, 03 §4.5). A refusal stays on the form.
import { deleteVehicle, upsertVehicle } from '@cousj/api-client';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText, type AppError } from '../../../lib/errors';
import { getSupabase } from '../../../lib/supabase';
import { AppText, ErrorState, Skeleton } from '../../../ui';
import { useTopOffset } from '../../../ui/RibbonFrame';
import { OfflineNotice } from '../../connection';
import { ListPageFrame } from '../../safety';
// Read from their own file, not the trip feature's index (a cycle of barrels, as in useReportMember).
import { appError, useWrite } from '../../trip/request-mutations';
import { useModelSearch } from '../useModelSearch';
import { useMyVehicles } from '../useMyVehicles';
import { CarFormScreen, type CarValues } from './CarFormScreen';

const REF = 'M47';
type Answer = { ok: true } | { ok: false; error: AppError };
const UNKNOWN: Answer = { ok: false, error: { code: 'unknown', params: {} } };

export function CarFormRoute() {
  const router = useRouter();
  const topOffset = useTopOffset();
  const { t } = useTranslation();
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>();
  const id = vehicleId === 'new' ? null : vehicleId;
  const { state, retry } = useMyVehicles();
  const { results, searching, failed, search } = useModelSearch();
  const write = useWrite();
  const [error, setError] = useState<AppError | null>(null);
  const [asking, setAsking] = useState(false);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const send = (asked: string, call: (key: string, signal: AbortSignal) => Promise<Answer>) => {
    setError(null);
    void write
      .run(
        asked,
        (key, signal) => call(key, signal).catch(() => UNKNOWN),
        (answer) => answer.ok,
      )
      .then((answer) => {
        if (answer === null) return;
        if (answer.ok) goBack();
        else setError(answer.error);
      });
  };
  const save = (values: CarValues) =>
    send(JSON.stringify(values), async (clientRequestId, signal) => {
      const result = await upsertVehicle(getSupabase(), { ...values, clientRequestId }, signal);
      return result.error === null ? { ok: true } : { ok: false, error: appError(result.error) };
    });
  const remove = (carId: string) =>
    send(`delete ${carId}`, async (_key, signal) => {
      const result = await deleteVehicle(getSupabase(), carId, signal);
      return result.error === null ? { ok: true } : { ok: false, error: appError(result.error) };
    });

  const car =
    id === null || state.status !== 'ready' ? null : (state.cars.find((c) => c.id === id) ?? null);
  const yearRefused = error?.code === 'invalid_input' && error.params?.['field'] === 'model_year';
  // A car removed elsewhere answers not_found; the refusal's own sentence speaks of a trip.
  const gone = t('vehicles.form.gone');
  let message: string | null = null;
  if (error?.code === 'not_found') message = gone;
  else if (error !== null && !yearRefused) {
    const said = errorText(error, REF);
    message = t(said.key, said.params);
  }
  let body;
  if ((id === null && state.status !== 'off') || car !== null) {
    body = (
      <CarFormScreen
        key={id ?? 'new'}
        car={car}
        results={results}
        searching={searching}
        saving={write.submitting}
        error={message}
        yearRefused={yearRefused}
        onEdit={() => setError(null)}
        searchFailed={failed}
        onSearch={search}
        onSave={save}
        onDelete={id === null ? undefined : () => remove(id)}
        onAsking={setAsking}
      />
    );
  } else if (state.status === 'loading') {
    body = <Skeleton screen={t('vehicles.form.edit.title')} rows={4} />;
  } else if (state.status === 'ready') {
    body = (
      <View style={{ padding: 16 }}>
        <AppText role="body">{gone}</AppText>
      </View>
    );
  } else {
    body = (
      <ErrorState
        text={t('vehicles.error')}
        onRetry={retry}
        onHelp={() => router.push('/help')}
        retrying={state.status === 'error' ? state.retrying : undefined}
      />
    );
  }
  return (
    // Around the header too, so the keyboard's height is measured from the top (the offset is the ribbon's)
    // and it never covers the focused field or Save (05 §14, 07 ActionBar).
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={topOffset} style={{ flex: 1 }}>
      <ListPageFrame
        title={id === null ? t('vehicles.form.add.title') : t('vehicles.form.edit.title')}
        onBack={goBack}
        testID="profile-vehicle"
        barHidden={asking}
        ownsBottomInset={(id === null && state.status !== 'off') || car !== null}
      >
        <View
          accessibilityElementsHidden={asking}
          importantForAccessibility={asking ? 'no-hide-descendants' : 'auto'}
        >
          <OfflineNotice loaded={state.status === 'ready'} />
        </View>
        <View style={{ flex: 1 }}>{body}</View>
      </ListPageFrame>
    </KeyboardAvoidingView>
  );
}
