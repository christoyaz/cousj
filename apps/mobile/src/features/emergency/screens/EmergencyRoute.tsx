// M50's route (05 §3.2 `(public)/emergency`, a modal; X5): no guard, so it opens before sign-in and offline,
// but only while features.urgence is on. A call hands the number to the phone's dialler (`tel:`, no
// permission); where there is none, an alert says to call. Share trip details reads get_trip_share_card for
// the trip it was opened from and opens the OS share sheet with text only; nothing goes anywhere else.
import { getTripShareCard } from '@cousj/api-client';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking, Share } from 'react-native';
import { getSupabase } from '../../../lib/supabase';
import { shareText } from '../share-text';
import { EMERGENCY_TIMEOUT_MS, endedBy, useEmergency } from '../useEmergency';
import { EmergencyScreen } from './EmergencyScreen';

export function EmergencyRoute() {
  const router = useRouter();
  const { t } = useTranslation();
  const { tripId } = useLocalSearchParams<{ tripId?: string }>();
  const { status, numbers } = useEmergency();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // The read in flight: left with the screen, so no share sheet opens over another page.
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  useEffect(() => {
    if (status === 'off') router.replace('/');
  }, [status, router]);

  const call = (number: string) => {
    Linking.openURL(`tel:${number}`).catch(() =>
      Alert.alert(t('emergency.call.fallback', { number })),
    );
  };

  const share = async (id: string) => {
    setBusy(true);
    setFailed(false);
    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(() => controller.abort(), EMERGENCY_TIMEOUT_MS);
    try {
      const card = await endedBy(controller.signal, () =>
        getTripShareCard(getSupabase(), id, controller.signal),
      );
      // Left, or given up: nothing is shared.
      if (card === null || controller.signal.aborted || card.error !== null) setFailed(true);
      // A dismissed or refused share sheet leaves the screen as it is.
      else await Share.share({ message: shareText(card.data, t) }).catch(() => undefined);
    } catch {
      setFailed(true);
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  // Still reading: the title and the way back, and no number until the flag says on.
  return (
    <EmergencyScreen
      numbers={status === 'on' ? numbers : []}
      share={
        status !== 'on' || tripId === undefined ? null : { busy, onPress: () => void share(tripId) }
      }
      shareFailed={failed}
      onCall={call}
      onBack={back}
    />
  );
}
